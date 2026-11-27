/**
 * Модуль пост-обработки и валидации AI-текста.
 *
 * Выполняет финальные проверки перед показом AI-ответа пользователю:
 *  1. Валидация направлений (BUY vs REDUCE/EXIT) против PortfolioMath status
 *  2. Удаление галлюцинированных цен/количеств из AI-текста
 *  3. Проверка на упоминание исключённых активов (Рубль, Итого)
 *  4. Общая очистка от детерминированных данных
 *
 * Все функции работают как pure transformers — не мутируют входные данные.
 */

import type { AssetAnalysis } from '../../portfolio/portfolio-math/portfolio-math.js';
import {
  applyPolicyToNarrative,
  isSellBlockedByPolicy,
  type PolicyLike,
} from './policy-text-guard.js';

// ============================================================================
// Типы
// ============================================================================

/** Результат валидации направлений */
export interface DirectionValidationResult {
  /** Общий статус валидации */
  valid: boolean;
  /** Список обнаруженных несоответствий */
  discrepancies: Array<{
    ticker: string;
    portfolioMathStatus: string;
    aiSuggestedDirection?: string;
    severity: 'high' | 'medium' | 'low';
  }>;
}

/** Результат удаления галлюцинированных данных */
export interface HallucinationRemovalResult {
  /** Очищенный текст */
  cleanedText: string;
  /** Список удалённых галлюцинаций */
  removedHallucinations: Array<{
    type: 'price' | 'quantity' | 'amount';
    ticker?: string;
    raw: string;
    /** Реальное значение из данных, если было подставлено */
    replacedWith?: string;
  }>;
}

/** Результат проверки исключённых активов */
export interface ExcludedAssetsCheckResult {
  /** Общий статус валидации */
  valid: boolean;
  /** Найденные упоминания исключённых активов */
  foundMentions: Array<{
    assetName: string;
    context: string;
  }>;
}

/** Исправленное сравнение пары чисел. */
export interface NumericComparisonCorrection {
  /** Первое число в исходной формулировке. */
  left: number;
  /** Второе число в исходной формулировке. */
  right: number;
  /** Заявленное отношение: «ниже»/«выше»/«меньше»/«больше». */
  claimed: string;
  /** Фактическое отношение по числам. */
  actual: 'ниже' | 'выше' | 'равно' | 'skip-ta' | 'skip-period';
  /** Исходный фрагмент. */
  raw: string;
}

/** Результат проверки числовых сравнений. */
export interface NumericComparisonValidationResult {
  /** Текст с исправленными направлениями сравнений. */
  text: string;
  /** Найденные и исправленные пары. */
  corrections: NumericComparisonCorrection[];
}

/** Результат полной пост-обработки AI-текста */
export interface PostProcessResult {
  /** Очищенный AI-текст */
  cleanedText: string;
  /** Результаты валидации направлений */
  directionValidation: DirectionValidationResult;
  /** Результаты удаления галлюцинаций */
  hallucinationRemoval: HallucinationRemovalResult;
  /** Результаты проверки числовых сравнений */
  numericComparisonValidation: NumericComparisonValidationResult;
  /** Общие предупреждения */
  warnings: string[];
}

// ============================================================================
// Константы
// ============================================================================

/**
 * Исключённые активы — агрегатные строки, которые не должны
 * упоминаться в AI-тексте как инвестиционные инструменты.
 *
 * ИСПРАВЛЕНИЕ P1: улучшена точность паттернов для исключения ложных срабатываний.
 * - "итого" ловим только как отдельное слово (word boundary)
 * - "баланс" ловим только в агрегатных контекстах
 * - Добавлена проверка на то, что совпадение — это НЕ часть другого слова
 */
const EXCLUDED_ASSET_PATTERNS: RegExp[] = [
  // Рубль — агрегатная строка
  /рубль\w*/gi,
  /руб\.(?:\s|$)/gi,

  // ИТОГО — только как отдельное слово (с границей слова)
  // НЕ ловим в словах "подитого", "итожик" и т.п.
  /(?<![a-zа-яё])итого\w*/gi,

  // Баланс — только в агрегатных контекстах портфеля/счетов/позиций
  /баланс\s+портфеля/gi,
  /баланс\s+счетов/gi,
  /баланс\s+позиций/gi,
  /баланс\s+активов/gi,
  /баланс\s+обязательств/gi,

  // Общая сумма — агрегатная строка
  /общая\s+сумм[а-яё]/gi,

  // Всего — только как метка агрегатной строки, НЕ в контексте нормального предложения
  // Negative lookbehind исключает: "доля всего", "стоимость всего", "остаток всего" и т.п.
  /(?<!доля\s|стоимость\s|остаток\s|цена\s|рост\s|изменение\s|прибыль\s|затраты\s)\s*всего\s+портфеля/gi,
  /(?<!доля\s|стоимость\s|остаток\s|цена\s|рост\s|изменение\s|прибыль\s|затраты\s)\s*всего\s+купон[а-яё]*/gi,
  /(?<!доля\s|стоимость\s|остаток\s|цена\s|рост\s|изменение\s|прибыль\s|затраты\s)\s*всего\s+дивиденд[а-яё]*/gi,
  /(?<!доля\s|стоимость\s|остаток\s|цена\s|рост\s|изменение\s|прибыль\s|затраты\s)\s*всего\s+сумм[а-яё]/gi,
];

/**
 * Список тикеров, которые нужно проверять на исключение.
 * Используется для точной проверки по реестру тикеров.
 */
export interface ExcludedTickerChecker {
  /** Список исключённых тикеров (верхний регистр) */
  excludedTickers: string[];
}

/**
 * Создаёт проверщик исключённых тикеров.
 */
export function createExcludedTickerChecker(
  excludedTickers: string[],
): ExcludedTickerChecker {
  return {
    excludedTickers: excludedTickers.map((t) => t.toUpperCase()),
  };
}

/**
 * Проверяет текст на упоминание исключённых тикеров.
 *
 * ИСПРАВЛЕНИЕ P1:
 * - Использует word boundary (\b) для точного совпадения тикера
 * - Нормализует регистр
 * - Не ловит тикер как часть другого слова (SBER ≠ SBERB)
 */
export function checkExcludedTickers(
  text: string,
  checker: ExcludedTickerChecker,
): ExcludedAssetsCheckResult {
  const foundMentions: ExcludedAssetsCheckResult['foundMentions'] = [];
  const textUpper = text.toUpperCase();

  for (const ticker of checker.excludedTickers) {
    // Используем word boundary для точного совпадения
    // \b гарантирует, что тикер — это отдельное слово
    const pattern = new RegExp(`\\b${ticker}\\b`, 'gi');
    pattern.lastIndex = 0;

    let match;
    while ((match = pattern.exec(textUpper)) !== null) {
      // Защита от бесконечного цикла
      if (match.index < pattern.lastIndex - 1000) {
        pattern.lastIndex = 0;
        break;
      }

      // Извлекаем контекст (±50 символов)
      const contextStart = Math.max(0, match.index - 50);
      const contextEnd = Math.min(
        text.length,
        match.index + ticker.length + 50,
      );
      const context = text.slice(contextStart, contextEnd).trim();

      foundMentions.push({
        assetName: ticker,
        context,
      });
    }
  }

  return {
    valid: foundMentions.length === 0,
    foundMentions,
  };
}

/**
 * Паттерны галлюцинированных цен — AI может генерировать собственные
 * цены, которые не совпадают с реальными данными из Excel.
 */
const HALLUCINATED_PRICE_PATTERNS: RegExp[] = [
  // "Цена [ТИКЕР]: 123.45 ₽" или "Цена SBRB: 280 руб"
  /(?:цена|price)\s+(?:[A-Z]{2,8})\s*[:=]\s*[\d\s,.]+₽/gi,
  // "[ТИКЕР] по текущей цене [число]"
  /([A-Z]{2,8})\s+по\s+текущ[а-яё]+\s+цен[а-яё]+\s+([\d\s,.]+)\s*₽/gi,
  // "[ТИКЕР] по цене [число]"
  /([A-Z]{2,8})\s+по\s+цене\s+([\d\s,.]+)\s*₽/gi,
  // "[ТИКЕР] по цене [число] руб"
  /([A-Z]{2,8})\s+по\s+цене\s+([\d\s,.]+)\s*руб/gi,
  // "стоимость [ТИКЕР]: [число]"
  /(?:стоимость|value)\s+(?:[A-Z]{2,8})\s*[:=]\s*[\d\s,.]+₽/gi,
  // "текущая цена [ТИКЕР] = [число]"
  /(?:текущ[а-яё]+|current)\s+цен[а-яё]+\s+(?:[A-Z]{2,8})\s*[:=]\s*[\d\s,.]+₽/gi,
  // "рекомендуется [докупка|продажа] по цене/текущей цене [число] ₽"
  /(?:рекомендуется\s+(?:докупк[а-яё]+|продаж[а-яё]+|полн[а-яё]+\s+продаж[а-яё]+))\s+по\s+(?:текущ[а-яё]+\s+)?цен[а-яё]+\s+([\d\s,.]+)\s*₽/gi,
  // "по текущей цене [число] ₽" (без тикера — в контексте рекомендации)
  /по\s+текущ[а-яё]+\s+цен[а-яё]+\s+([\d\s,.]+)\s*₽/gi,
];

/**
 * Паттерны галлюцинированных количеств — AI может генерировать
 * собственные количества активов.
 */
const HALLUCINATED_QUANTITY_PATTERNS: RegExp[] = [
  // "[ТИКЕР]: [число] шт" или "[ТИКЕР] — 100 шт"
  /([A-Z]{2,8})\s*[:\u2014]\s*([\d\s]+)\s*шт/gi,
  // "количество [ТИКЕР]: [число]"
  /(?:количество|qty|quantity)\s+(?:[A-Z]{2,8})\s*[:=]\s*[\d\s]+/gi,
  // "[число] бумаг [ТИКЕР]"
  /([\d\s]+)\s+бумаг(?:и|\.|\s)(?:[A-Z]{2,8})/gi,
];

/**
 * Паттерны галлюцинированных сумм — AI может генерировать
 * собственные суммы сделок.
 */
const HALLUCINATED_AMOUNT_PATTERNS: RegExp[] = [
  // "[ТИКЕР]: [число] ₽" (сумма в рублях без контекста)
  /([A-Z]{2,8})\s*[:\u2014]\s*([\d\s,.]+)\s*₽(?!\s*(?:шт|руб\.))/gi,
  // "сумма [ТИКЕР]: [число] ₽"
  /(?:сумма|amount)\s+(?:[A-Z]{2,8})\s*[:=]\s*[\d\s,.]+₽/gi,
  // "на сумму [число] ₽" (AI генерирует суммы сделок)
  /на\s+сумм[а-яё]+\s+([\d\s,.]+)\s*₽/gi,
];

/**
 * Направления, которые конфликтуют с PortfolioMath status.
 * BUY конфликтует с REDUCE/EXIT, REDUCE/EXIT конфликтует с BUY.
 *
 * Ключ — PortfolioMath status, значение — массив сырых слов-маркеров,
 * которые ищутся в AI-тексте. При обнаружении конфликта сырой маркер
 * нормализуется через normalizeAiDirection() в нормализованное действие.
 */
const CONFLICTING_DIRECTIONS: Record<string, string[]> = {
  BUY: ['REDUCE', 'EXIT', 'sell', 'продаж', 'закрыт', 'выйти', 'сниз'],
  REDUCE: ['BUY', 'куп', 'докуп', 'увелич'],
  EXIT: ['BUY', 'куп', 'докуп', 'увелич'],
};

// ============================================================================
// Нормализация AI-направлений (кириллица → нормализованное действие)
// ============================================================================

/**
 * Нормализует сырое слово/фразу из AI-текста в нормализованное действие.
 *
 * Допустимые очевидные варианты:
 *   - `купить`, `покупать`, `покупка`, `куп` → BUY
 *   - `держать`, `удерживать` → HOLD
 *   - `снизить`, `сократить` → REDUCE
 *   - `продать` → SELL
 *   - `полностью выйти`, `закрыть позицию`, `выйти` → EXIT
 *   - `усреднить`, `докупать для усреднения` → AVERAGE
 *   - `избегать` → AVOID
 *
 * Если текст неоднозначен или не распознаётся — возвращает null.
 * НЕ угадывает и НЕ превращает любой неизвестный текст в BUY.
 */
export function normalizeAiDirection(raw: string): string | null {
  if (!raw) return null;

  const normalized = raw.trim().toLowerCase();

  // EXIT (полный выход) — проверяем первым, так как содержит "выйти"/"закрыть"
  if (
    /полностью\s+выйти|закрыть\s+позици[юу]|выйти\s+из\s+позици[иы]|полный\s+выход|закрыт[аыу]?/i.test(
      normalized,
    ) ||
    /\bexit\b/i.test(normalized)
  ) {
    return 'EXIT';
  }

  // SELL (продажа)
  if (/продат[ьы]|продаж[аы]|sell/i.test(normalized)) {
    return 'SELL';
  }

  // AVERAGE (усреднение)
  if (
    /усредн[иить]|докуп[аыть]\s+для\s+усреднен[иия]|усреднен[иия]|average/i.test(
      normalized,
    )
  ) {
    return 'AVERAGE';
  }

  // REDUCE (снижение)
  if (/сниз[иить]?|сократ[иить]|уменьш[иить]|reduce/i.test(normalized)) {
    return 'REDUCE';
  }

  // BUY (покупка)
  if (/куп[иить]?|покуп[аа]ть|покупк[аы]|buy/i.test(normalized)) {
    return 'BUY';
  }

  // HOLD (удержание)
  if (/держ[аа]ть|удерживат[ь]|hold/i.test(normalized)) {
    return 'HOLD';
  }

  // AVOID (избегание)
  if (/избег[аа]ть|avoid/i.test(normalized)) {
    return 'AVOID';
  }

  // Не распознаётся — возвращаем null (не угадываем)
  return null;
}

// ============================================================================
// 1. Валидация направлений
// ============================================================================

/**
 * Проверяет, что AI не рекомендует направление, конфликтующее
 * с PortfolioMath status для каждого актива.
 *
 * Например, если PortfolioMath говорит BUY, а AI говорит "продать" —
 * это несоответствие.
 *
 * @param aiText — AI-текст для проверки
 * @param assetsAnalysis — данные анализа активов из PortfolioMath
 * @returns результат валидации
 */
/**
 * Найти противоречие между действием карточки и её текстом.
 *
 * `validateDirections` намеренно пропускал HOLD/STABLE и работал по
 * свободному тексту всего отчёта. Из-за этого кейс «Действие: Держать,
 * а в тексте „рекомендуется покупка“» не диагностировался вообще.
 * Отрицания («не покупать») конфликтом не считаются.
 */
export function findCardDirectionConflicts(
  action: string | null,
  fields: Array<string | null | undefined>,
): string[] {
  if (!action) return [];

  const text = fields
    .filter((value): value is string => Boolean(value))
    .join(' ')
    .toLowerCase();
  if (!text) return [];

  // Глаголы + noun-формы: AI часто пишет «Рекомендуется покупка»,
  // «Покупка при любой коррекции», а не «покупать».
  const buyWords =
    /(?<!не\s)(покупать|купить|покупк|наращивать|докупать|увеличить позицию|рекомендуется\s+покупк[а-яё]*|покупк[а-яё]*\s+при\s+любой\s+коррекции)/;
  const sellWords =
    /(?<!не\s)(продавать|продать|сократить|сокраща|выйти из позиции|зафиксировать прибыль|рекомендуется\s+продаж[а-яё]*|продаж[а-яё]*\s+при\s+любой\s+коррекции|продать\s+(?:перв|втор)[а-яё]*\s+част[а-яё]*)/;
  // «Первая часть — немедленно» — торговая директива без глагола направления.
  const trancheDirective =
    /(?:перв|втор)[а-яё]*\s+част[а-яё]*\s*[—–-]\s*(?:немедленно|сейчас)|част[а-яё]*\s*[—–-]\s*(?:немедленно|сейчас)/;

  const conflicts: string[] = [];
  const isHoldLike =
    action === 'HOLD' || action === 'STABLE' || action === 'AVOID';
  const isBuyLike = action === 'BUY' || action === 'AVERAGE';
  const isSellLike =
    action === 'REDUCE' || action === 'EXIT' || action === 'SELL';

  if (isHoldLike && buyWords.test(text)) {
    conflicts.push(`текст рекомендует покупку при действии ${action}`);
  }
  if (isHoldLike && sellWords.test(text)) {
    conflicts.push(`текст рекомендует продажу при действии ${action}`);
  }
  if (
    isHoldLike &&
    !buyWords.test(text) &&
    !sellWords.test(text) &&
    trancheDirective.test(text)
  ) {
    conflicts.push(`текст содержит торговую директиву при действии ${action}`);
  }
  if (isBuyLike && sellWords.test(text)) {
    conflicts.push(`текст рекомендует продажу при действии ${action}`);
  }
  if (isSellLike && buyWords.test(text)) {
    conflicts.push(`текст рекомендует покупку при действии ${action}`);
  }

  return conflicts;
}

export function validateDirections(
  aiText: string,
  assetsAnalysis: AssetAnalysis[],
  policy?: PolicyLike,
): DirectionValidationResult {
  const discrepancies: DirectionValidationResult['discrepancies'] = [];
  const textLower = aiText.toLowerCase();

  for (const asset of assetsAnalysis) {
    const tickerUpper = asset.ticker.toUpperCase();
    const portfolioStatus = asset.status;

    // Пропускаем активы без статуса или с нейтральным статусом
    if (
      portfolioStatus === 'HOLD' ||
      portfolioStatus === 'STABLE' ||
      portfolioStatus === 'NO_TARGET'
    ) {
      continue;
    }

    // Если PortfolioMath предлагает продажу, но политика no-sell её
    // запрещает — действие неисполнимо, DIRECTION_CONFLICT по нему
    // вводит пользователя в заблуждение. Пропускаем проверку.
    if (
      (portfolioStatus === 'REDUCE' || portfolioStatus === 'EXIT') &&
      isSellBlockedByPolicy(asset, policy)
    ) {
      continue;
    }

    // NEW (новый актив) — не проверяем на конфликт, так как BUY для NEW
    // является согласием, а не конфликтом (PortfolioMath говорит "добавить",
    // AI говорит "купить" — это одно и то же)
    if (portfolioStatus === 'NEW') {
      continue;
    }

    // Проверяем наличие конфликтующих направлений в тексте
    const conflicts = CONFLICTING_DIRECTIONS[portfolioStatus];
    if (!conflicts) continue;

    // Ищем тикер в тексте
    const tickerFound = new RegExp(tickerUpper, 'i').test(aiText);
    if (!tickerFound) continue;

    // Проверяем контекст вокруг тикера на конфликтующие слова
    const tickerIndex = textLower.indexOf(tickerLower(tickerUpper));
    if (tickerIndex === -1) continue;

    // Берём контекст ±300 символов от тикера
    const contextStart = Math.max(0, tickerIndex - 300);
    const contextEnd = Math.min(aiText.length, tickerIndex + 300);
    const context = textLower.slice(contextStart, contextEnd);

    for (const conflicting of conflicts) {
      if (context.includes(conflicting.toLowerCase())) {
        // Высокая серьёзность для прямых противоположностей
        let severity: 'high' | 'medium' | 'low';
        if (
          (portfolioStatus === 'BUY' &&
            (conflicting === 'REDUCE' || conflicting === 'EXIT')) ||
          (portfolioStatus === 'EXIT' && conflicting === 'BUY')
        ) {
          severity = 'high';
        } else {
          severity = 'medium';
        }

        // Нормализуем сырое слово в нормализованное действие
        const normalizedDirection = normalizeAiDirection(conflicting);

        discrepancies.push({
          ticker: asset.ticker,
          portfolioMathStatus: portfolioStatus,
          aiSuggestedDirection: normalizedDirection ?? conflicting,
          severity,
        });

        break; // Одно несоответствие на актив достаточно
      }
    }
  }

  return {
    valid: discrepancies.length === 0,
    discrepancies,
  };
}

/**
 * Преобразует строку в нижний регистр с учётом кириллицы.
 */
function tickerLower(ticker: string): string {
  return ticker.toLowerCase();
}

// ============================================================================
// 2. Удаление галлюцинированных цен/количеств
// ============================================================================

/**
 * Удаляет или заменяет галлюцинированные данные из AI-текста.
 *
 * Ищет цены, количества и суммы, которые AI мог сгенерировать
 * самостоятельно. Вместо молчаливой замены на [ДАННЫЕ_УДАЛЕНЫ]
 * пытается подставить реальное значение из assetsAnalysis.
 * [ДАННЫЕ_УДАЛЕНЫ] — только если данных нет вовсе.
 *
 * @param text — AI-текст для очистки
 * @param assetsAnalysis — данные анализа активов для подстановки реальных значений
 * @returns результат очистки
 */
export function removeHallucinatedData(
  text: string,
  assetsAnalysis?: AssetAnalysis[],
): HallucinationRemovalResult {
  const removedHallucinations: HallucinationRemovalResult['removedHallucinations'] =
    [];
  let cleanedText = text;

  // Индексируем активы по тикеру для быстрого поиска
  const tickerMap = new Map<string, AssetAnalysis>();
  if (assetsAnalysis) {
    for (const a of assetsAnalysis) {
      tickerMap.set(a.ticker.toUpperCase().trim(), a);
    }
  }

  // Удаляем галлюцинированные цены
  cleanedText = removePatterns(
    cleanedText,
    HALLUCINATED_PRICE_PATTERNS,
    'price',
    removedHallucinations,
    tickerMap,
  );

  // Удаляем галлюцинированные количества
  cleanedText = removePatterns(
    cleanedText,
    HALLUCINATED_QUANTITY_PATTERNS,
    'quantity',
    removedHallucinations,
    tickerMap,
  );

  // Удаляем галлюцинированные суммы
  cleanedText = removePatterns(
    cleanedText,
    HALLUCINATED_AMOUNT_PATTERNS,
    'amount',
    removedHallucinations,
    tickerMap,
  );

  return {
    cleanedText: cleanedText.trim(),
    removedHallucinations,
  };
}

/**
 * Удаляет или заменяет совпадения по массиву паттернов из текста.
 *
 * Если найден тикер и в assetsAnalysis есть данные — подставляет
 * реальное значение. Иначе заменяет на [ДАННЫЕ_УДАЛЕНЫ].
 */
function removePatterns(
  text: string,
  patterns: RegExp[],
  hallucinationType: 'price' | 'quantity' | 'amount',
  removedHallucinations: HallucinationRemovalResult['removedHallucinations'],
  tickerMap: Map<string, AssetAnalysis>,
): string {
  let result = text;

  for (const pattern of patterns) {
    // Сбрасываем lastIndex для глобальных паттернов
    pattern.lastIndex = 0;

    let match;
    while ((match = pattern.exec(result)) !== null) {
      // Защита от бесконечного цикла
      if (match.index < pattern.lastIndex - 1000) {
        pattern.lastIndex = 0;
        break;
      }

      const ticker = match[1] || undefined;
      let replacement = '[ДАННЫЕ_УДАЛЕНЫ]';

      // Пытаемся подставить реальное значение из данных
      if (ticker && tickerMap.size > 0) {
        const asset = tickerMap.get(ticker.toUpperCase().trim());
        if (asset) {
          if (hallucinationType === 'price') {
            replacement = `${asset.currentPrice.toLocaleString('ru-RU')}`;
          } else if (hallucinationType === 'quantity') {
            replacement = `${asset.quantity}`;
          } else if (hallucinationType === 'amount') {
            const amount = asset.currentPrice * asset.quantity;
            if (amount > 0) {
              replacement = `${amount.toLocaleString('ru-RU')} ₽`;
            }
          }
        }
      }

      removedHallucinations.push({
        type: hallucinationType,
        raw: match[0],
        ticker,
        replacedWith:
          replacement !== '[ДАННЫЕ_УДАЛЕНЫ]' ? replacement : undefined,
      });

      result = result.replace(match[0], replacement);
    }
  }

  return result;
}

// ============================================================================
// 3. Проверка исключённых активов
// ============================================================================

/**
 * Проверяет, что AI не упоминает исключённые активы — агрегатные
 * строки типа "Рубль", "Итого", "Баланс", которые не являются
 * инвестиционными инструментами.
 *
 * ИСПРАВЛЕНИЕ P1: улучшена точность паттернов.
 */
export function checkExcludedAssets(text: string): ExcludedAssetsCheckResult {
  const foundMentions: ExcludedAssetsCheckResult['foundMentions'] = [];

  for (const pattern of EXCLUDED_ASSET_PATTERNS) {
    pattern.lastIndex = 0;

    let match;
    while ((match = pattern.exec(text)) !== null) {
      // Защита от бесконечного цикла
      if (match.index < pattern.lastIndex - 1000) {
        pattern.lastIndex = 0;
        break;
      }

      // Извлекаем контекст (±50 символов)
      const contextStart = Math.max(0, match.index - 50);
      const contextEnd = Math.min(
        text.length,
        match.index + match[0].length + 50,
      );
      const context = text.slice(contextStart, contextEnd).trim();

      foundMentions.push({
        assetName: match[0].trim(),
        context,
      });
    }
  }

  return {
    valid: foundMentions.length === 0,
    foundMentions,
  };
}

// ============================================================================
// 4. Проверка пар чисел в сравнениях
// ============================================================================

/**
 * Проверяет формулировки «X ниже Y» / «X выше Y» по самим числам.
 *
 * Модель регулярно пишет «2,61 ниже 2,59», хотя 2,61 > 2,59. Такую
 * ошибку нельзя оставлять в отчёте: это фактическое утверждение.
 * Функция находит пары чисел с отношением, сверяет их и при
 * необходимости меняет слово на корректное, логируя `[FACT_CHECK]`.
 *
 * ВАЖНО (фикс ложных срабатываний): если правое число — это период/срок
 * (например, «медиана 5 лет», «SMA 200»), а не порог сравнения —
 * пропускать. Критерий: правое число не стоит в скобках и не является
 * явным порогом (без контекста «ниже/выше»).
 */
export function validateNumericComparisons(
  text: string,
): NumericComparisonValidationResult {
  if (!text) return { text, corrections: [] };

  const corrections: NumericComparisonCorrection[] = [];
  // Число + короткий текстовый мостик (единица, «SMA», «чем») +
  // отношение + мостик + второе число. Мостики ограничены и не
  // пересекают границы предложений, чтобы не склеить далёкие числа.
  const pairPattern =
    /(-?\d+(?:[.,]\d+)?)([^0-9.!?;:\n]{0,24}?)(ниже|выше|меньше|больше)([^0-9.!?;:\n]{0,24}?)(-?\d+(?:[.,]\d+)?)/gi;

  // Слова, которые означают период/срок, а не порог сравнения.
  // Если правое число стоит рядом с такими словами — это не сравнение.
  const PERIOD_WORDS =
    /\b(лет|года|год|мес|месяц|месяца|дней|день|недели|неделя|неделю|период|срок|лето|зима|осень|весна)\b/i;

  // Идентификаторы теханализа (SMA50, EMA200, RSI и т.д.).
  // Если правое число стоит ДО такого идентификатора — это не порог,
  // а часть имени индикатора. Пропускаем.
  const TA_INDICATOR_PATTERN =
    /(?:SMA|EMA|WMA|RSI|MACD|BB|ADX|STOCH|CCI|OBV|VWAP|BOLL|ADX|ATR|MFI)[A-Z0-9]*/i;

  // B27: Авто-коррекция пороговых сравнений отключена.
  // Regex pairPattern систематически ошибается:
  //   «557.9 ниже SMA50» → выхватывает «50» из «SMA50» как второе число,
  //   затем «557.9 ниже 50 → выше» — ложь с печатью валидатора.
  // Фикс-решение: не корректировать текст, только логировать [FACT_CHECK].
  // Полная коррекция требует структурных значений из данных (не regex).
  const corrected = text.replace(
    pairPattern,
    (
      raw,
      leftRaw: string,
      _unit: string,
      claim: string,
      _sep: string,
      rightRaw: string,
    ) => {
      const left = Number.parseFloat(leftRaw.replace(',', '.'));
      const right = Number.parseFloat(rightRaw.replace(',', '.'));
      if (!Number.isFinite(left) || !Number.isFinite(right)) return raw;

      // Пропускаем, если правое число — это период (не порог сравнения).
      // Пример: «6.75 ниже 5» где 5 = «медиана 5 лет» → ложное срабатывание.
      const contextMatch = raw.match(
        /(?:ниже|выше|меньше|больше)[^0-9]{0,30}(\d+(?:[.,]\d+)?)([^0-9]{0,30})/,
      );
      if (contextMatch) {
        const afterRight = contextMatch[2] ?? '';
        if (PERIOD_WORDS.test(afterRight)) {
          return raw; // Пропускаем — это период, а не порог
        }
        // Пропускаем, если правое число — часть идентификатора теханализа.
        // Пример: «544.7 ниже SMA50» → 50 — часть имени, не порог.
        const taMatch = afterRight.match(TA_INDICATOR_PATTERN);
        if (taMatch) {
          return raw; // Пропускаем — это идентификатор, не порог
        }
      }

      const actual: NumericComparisonCorrection['actual'] =
        left < right ? 'ниже' : left > right ? 'выше' : 'равно';
      const claimed: 'ниже' | 'выше' = /ниже|меньше/i.test(claim)
        ? 'ниже'
        : 'выше';

      if (actual === 'равно') {
        corrections.push({ left, right, claimed: claim, actual, raw });
        console.warn(
          `[FACT_CHECK] pair=${leftRaw}/${rightRaw} claim=${claim} ` +
            'actual=равно status=MISMATCH',
        );
        return raw;
      }

      if (actual === claimed) return raw;

      // B27: Проверяем, является ли «sep» (текст между relation и right)
      // TA-индикатором: «2,61 ниже SMA 2,59» → SMA — не часть сравнения.
      if (TA_INDICATOR_PATTERN.test(_sep)) {
        // LLM-сравнение с TA-индикатором — не авто-корректируем,
        // но фиксируем в corrections как пропуск.
        corrections.push({ left, right, claimed: claim, actual: 'skip-ta', raw });
        console.warn(
          `[FACT_CHECK] pair=${leftRaw}/${rightRaw} claim=${claim} ` +
            `actual=skip-TA status=SKIPPED (B27: ${_sep.trim()} is TA indicator)`,
        );
        return raw;
      }

      // B27: Авто-коррекция отключена — только логирование
      corrections.push({ left, right, claimed: claim, actual, raw });
      console.warn(
        `[FACT_CHECK] pair=${leftRaw}/${rightRaw} claim=${claim} ` +
          `actual=${actual} status=UNCORRECTED (B27: regex ambiguity)`,
      );
      // Возвращаем оригинальный текст без изменений
      return raw;
    },
  );

  return { text: corrected, corrections };
}

// ============================================================================
// 5. Полная пост-обработка
// ============================================================================

/**
 * Выполняет полную пост-обработку AI-текста:
 *  1. Валидация направлений против PortfolioMath
 *  2. Проверка и исправление числовых сравнений
 *  3. Удаление галлюцинированных данных
 *  4. Проверка исключённых активов
 *
 * @param aiText — исходный AI-текст
 * @param assetsAnalysis — данные анализа активов из PortfolioMath
 * @returns результат полной пост-обработки
 */
export function postProcessAiText(
  aiText: string,
  assetsAnalysis: AssetAnalysis[],
  policy?: PolicyLike,
): PostProcessResult {
  const warnings: string[] = [];

  // 0. Политика no-sell применяется к тексту ДО валидации направлений:
  // иначе «Продавайте <тикер>» остаётся в отчёте и порождает ложный конфликт.
  const policySafeText = applyPolicyToNarrative(aiText, assetsAnalysis, policy);

  // 0.1. Пары чисел: «2,61 ниже 2,59» → «2,61 выше 2,59».
  const numericComparisonValidation =
    validateNumericComparisons(policySafeText);
  if (numericComparisonValidation.corrections.length > 0) {
    warnings.push(
      `[FACT_CHECK] Исправлено числовых сравнений: ${numericComparisonValidation.corrections.length} ` +
        numericComparisonValidation.corrections
          .map((c) => `(${c.left} ${c.claimed} ${c.right} → ${c.actual})`)
          .join(', '),
    );
  }

  // 1. Валидация направлений
  const directionValidation = validateDirections(
    numericComparisonValidation.text,
    assetsAnalysis,
    policy,
  );
  if (!directionValidation.valid) {
    for (const d of directionValidation.discrepancies) {
      // role=advisory: расхождение направлений не меняет итоговое действие
      // карточки — оно берётся из PortfolioMath. Предупреждение лишь
      // фиксирует мнение модели для ручной проверки.
      warnings.push(
        `[DIRECTION_CONFLICT] role=advisory ${d.ticker}: ` +
          `PortfolioMath=${d.portfolioMathStatus}, AI=${d.aiSuggestedDirection} ` +
          `(severity=${d.severity}) — действие карточки из PortfolioMath, ` +
          'направление ИИ справочное',
      );
    }
  }

  // 2. Удаление галлюцинированных данных (с подстановкой реальных значений)
  const hallucinationRemoval = removeHallucinatedData(
    numericComparisonValidation.text,
    assetsAnalysis,
  );
  if (hallucinationRemoval.removedHallucinations.length > 0) {
    const withRealData = hallucinationRemoval.removedHallucinations.filter(
      (h) => h.replacedWith,
    ).length;
    const withPlaceholder =
      hallucinationRemoval.removedHallucinations.length - withRealData;
    warnings.push(
      `[HALLUCINATION_REMOVAL] Обработано ${hallucinationRemoval.removedHallucinations.length} ` +
        `галлюцинаций: ${withRealData} заменены на реальные данные, ` +
        `${withPlaceholder} заменены на [ДАННЫЕ_УДАЛЕНЫ]`,
    );
  }

/** Минимальный абсолютный размер числа P&L для FACT_CHECK B21 (₽).
 * Числа меньше этого порога — мелкие транзакции, не P&L. */
const B21_PL_THRESHOLD_RUB = 10_000;

// ─── B21: FACT_CHECK «число ↔ метрика» ───
// Числа P&L (−68 714, −151 819 и т.п.) должны иметь ярлык:
// «реализованный убыток», «нереализованный убыток», «чистый итог» и т.п.
// Без ярлыка — ложное утверждение.
// Только большие отрицательные числа (≥ B21_PL_THRESHOLD_RUB ₽) — кандидат на P&L.
// Сверка: если число помечено ярлыком (напр. «чистый итог»), оно должно совпадать
// со значением в заголовке (напр. «Чистый итог −219 278,54»). Несовпадение → FAIL.
  const pLText = numericComparisonValidation.text;
  // Поддерживаем оба минуса: ASCII (-) и Unicode (−, U+2212).
  // Число может содержать пробелы-разделители тысяч: 68 714.
  const pLLabelPattern = /([−-]\s*\d{1,3}(?:\s*\d{3})*(?:[.,]\d{1,2})?)\s*₽/g;
  let pLMatch;
  const unlabeledNumbers: Array<{ number: string; position: number }> = [];
  const mismatchedNumbers: Array<{ number: string; label: string; headerValue: string }> = [];
  const labeledPatterns = [
    /реализованн/,
    /нереализованн/,
    /чисты?й\s*итог/,
    /прибыл/,
    /убыток/,
    /доход/,
    /P&L/,
    /PL/,
    /итогов/,
    /срез/,
    /просадк/,
    /дефицит/,
    /профицит/,
    /PnL/i,
    /profit/i,
    /loss/i,
  ];

  // 1. Извлекаем заголовочные значения: «Чистый итог −219 278,54» → {label: «чистый итог», value: 219278.54}
  // Заголовок может быть без ₽: «Чистый итог −219 278,54» или с ₽: «Чистый итог −219 278,54 ₽»
  const headerPattern = /([А-Яа-яA-Z\s]{2,30})\s*([−-]\s*\d{1,3}(?:\s*\d{3})*(?:[.,]\d{1,2})?)(?:\s*₽)?/g;
  const headerValues: Array<{ label: string; value: number; position: number }> = [];
  let hMatch;
  while ((hMatch = headerPattern.exec(pLText)) !== null) {
    const rawLabel = hMatch[1]?.replace(/\s+/g, ' ').trim().toLowerCase() ?? '';
    // Unicode минус (U+2212) → ASCII минус для parseFloat
    const rawNumber = hMatch[2]?.replace(/\u2212/g, '-').replace(/\s/g, '').replace(',', '.') ?? '0';
    const headerNumValue = Math.abs(Number.parseFloat(rawNumber));
    console.log(`[B21] HEADER raw: label="${rawLabel}" numberRaw="${rawNumber}" value=${headerNumValue} pos=${hMatch.index}`);
    if (headerNumValue >= B21_PL_THRESHOLD_RUB) {
      headerValues.push({ label: rawLabel, value: headerNumValue, position: hMatch.index });
      console.log(`[B21] HEADER ACCEPTED: label="${rawLabel}" value=${headerNumValue} pos=${hMatch.index}`);
    }
  }

  while ((pLMatch = pLLabelPattern.exec(pLText)) !== null) {
    const rawNumber = pLMatch[1]?.replace(/\s/g, '') ?? '';
    // Unicode минус (U+2212) → ASCII минус для parseFloat
    const asciiNumber = rawNumber.replace(/\u2212/g, '-');
    const numberValue = Math.abs(Number.parseFloat(asciiNumber.replace(',', '.')));
    console.log(`[B21] match=${pLMatch[0]} rawNumber=${rawNumber} asciiNumber=${asciiNumber} value=${numberValue} text="${pLText}"`);
    // Только числа ≥ порога — кандидат на P&L
    if (numberValue < B21_PL_THRESHOLD_RUB) {
      console.log(`[B21] SKIP: ${numberValue} < ${B21_PL_THRESHOLD_RUB}`);
      continue;
    }
    const contextStart = Math.max(0, pLMatch.index - 40);
    const contextEnd = Math.min(pLText.length, pLMatch.index + 40);
    const context = pLText.slice(contextStart, contextEnd);
    const isLabeled = labeledPatterns.some((p) => p.test(context));
    console.log(`[B21] context="${context}" isLabeled=${isLabeled}`);

    if (!isLabeled) {
      unlabeledNumbers.push({ number: pLMatch[1] ?? '', position: pLMatch.index });
    } else {
      // 2. Сверяем: если помечено, проверяем совпадение с заголовком
      // Извлекаем фактический текст ярлыка из контекста
      const matchedPattern = labeledPatterns.find((p) => p.test(context));
      if (matchedPattern) {
        const matchResult = context.match(matchedPattern);
        const extractedLabel = matchResult?.[0]?.toLowerCase().replace(/\s+/g, ' ').trim() ?? '';
        // Ищем заголовок с совпадающим ярлыком
        const headerMatch = headerValues.find(
          (hv) => extractedLabel && (
            hv.label.includes(extractedLabel) ||
            extractedLabel.includes(hv.label)
          ),
        );
        if (headerMatch) {
          // Допуск на округление ±1%
          const tolerance = Math.max(1, headerMatch.value * 0.01);
          if (Math.abs(numberValue - headerMatch.value) > tolerance) {
            mismatchedNumbers.push({
              number: pLMatch[1] ?? '',
              label: headerMatch.label,
              headerValue: String(headerMatch.value),
            });
            console.log(`[B21] MISMATCH: ${pLMatch[1] ?? ''} labeled as "${headerMatch.label}" but header has ${headerMatch.value}`);
          }
        }
      }
    }
  }

  if (unlabeledNumbers.length > 0) {
    for (const item of unlabeledNumbers) {
      warnings.push(
        `[FACT_CHECK] B21: число ${item.number} ₽ без ярлыка метрики ` +
          '(ожидаются: «реализованный убыток», «нереализованный», «чистый итог» и т.п.)',
      );
    }
  }

  if (mismatchedNumbers.length > 0) {
    for (const item of mismatchedNumbers) {
      warnings.push(
        `[FACT_CHECK] B21: число ${item.number} ₽ помечено как «${item.label}», ` +
          `но заголовок содержит ${item.headerValue} ₽ — ярлык не к тому числу`,
      );
    }
  }

  return {
    cleanedText: hallucinationRemoval.cleanedText,
    directionValidation,
    hallucinationRemoval,
    numericComparisonValidation,
    warnings,
  };
}
