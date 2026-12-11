/**
 * Санитайзер свободного текста (narrative) AI-советника.
 *
 * Задача: убрать из текста раздел «Рекомендации по каждому активу»
 * (markdown-таблицу «Актив | Действие | Доля % | Целевая % | …»).
 *
 * Причина: эти данные уже отображаются структурированными карточками,
 * которые рендерятся из валидированного JSON (PortfolioMath + направление).
 * Пересказ чисел в свободной форме:
 *   1) раздувает отчёт;
 *   2) создаёт поверхность для галлюцинаций (числа в тексте никто не валидирует
 *      поформатно);
 *   3) порождает расхождения между таблицей и карточками.
 *
 * Модуль не зависит от DOM/Node API — чистые строковые операции.
 */

/** Максимальная длина строки, которую считаем заголовком секции. */
const MAX_HEADING_LENGTH = 160;

/**
 * Нормализует строку для распознавания заголовков и шапок таблиц:
 * убирает markdown-разметку, нумерацию и лишние пробелы.
 */
function normalizeLine(line: string): string {
  return line
    .trim()
    .replace(/^#{1,6}\s*/, '') // markdown-заголовки
    .replace(/^\*{1,3}\s*/, '') // **жирный**
    .replace(/\*{1,3}\s*$/, '')
    .replace(/^_{1,3}\s*/, '') // __жирный__
    .replace(/_{1,3}\s*$/, '')
    .replace(/^[-–—•]\s*/, '') // маркеры списка
    .replace(/^\d{1,2}[.)]\s*/, '') // 1. / 1)
    .replace(/^[IVX]{1,4}[.)]\s*/i, '') // I. / IV)
    .replace(/^[:\s]+/, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/**
 * Является ли строка заголовком секции рекомендаций по активам.
 * Поддерживает варианты:
 *   «## 2. Рекомендации по каждому активу»
 *   «**2. Рекомендации по активам**»
 *   «2) Рекомендации по каждому инструменту»
 *   «### Рекомендации по активам»
 */
export function isRecommendationsSectionHeading(line: string): boolean {
  const raw = line.trim();
  if (raw.length === 0 || raw.length > MAX_HEADING_LENGTH) {
    return false;
  }

  const normalized = normalizeLine(raw);
  if (normalized.length === 0) {
    return false;
  }

  // Строка должна быть похожа на заголовок, а не на абзац с упоминанием.
  // Точка/восклицательный/вопросительный знак в нормализованной строке
  // означают обычное предложение (номер секции уже отброшен).
  if (/[.!?]/.test(normalized)) {
    return false;
  }

  const hasRecommendationWord = /рекомендаци/.test(normalized);
  const hasAssetWord = /(актив|инструмент|бумаг|позици)/.test(normalized);
  if (hasRecommendationWord && hasAssetWord) {
    return true;
  }

  // Заголовок вида «2. Рекомендации» — только с явной нумерацией 2,
  // чтобы не вырезать, например, «1. Общие рекомендации».
  const startsWithSectionTwo =
    /^\s*(?:#{1,6}\s*)?(?:\*{1,3}\s*)?2\s*[.)]\s*рекомендаци/i.test(raw);
  return startsWithSectionTwo && normalized === 'рекомендации';
}

/**
 * Ключевые слова заголовков секций отчёта. Нужны, чтобы отличить
 * заголовок «3. План ребалансировки» от элемента нумерованного списка
 * «3. SBER — покупать».
 */
const SECTION_KEYWORDS =
  /(макро|ребаланс|стратег|выход|мониторинг|инструмент|резюме|итог)/i;

/**
 * Является ли строка заголовком любой следующей секции.
 * Используется, чтобы понять, где заканчивается вырезаемый блок.
 */
function isAnySectionHeading(line: string): boolean {
  const trimmed = line.trim();
  if (trimmed.length === 0) {
    return false;
  }

  // Markdown-заголовок — всегда граница секции.
  if (/^#{1,6}\s+\S/.test(trimmed)) {
    return true;
  }
  // Жирный заголовок «**3. План …**» — тоже граница.
  if (/^(\*\*|__)\s*\d{1,2}[.)]\s+/.test(trimmed)) {
    return true;
  }
  // Нумерованный заголовок секции — только если он похож на заголовок
  // (короткий и содержит ключевое слово раздела), а не на пункт списка.
  if (/^\d{1,2}[.)]\s+\S/.test(trimmed)) {
    return trimmed.length <= 80 && SECTION_KEYWORDS.test(trimmed);
  }
  if (/^[IVX]{1,4}[.)]\s+\S/i.test(trimmed)) {
    return trimmed.length <= 80 && SECTION_KEYWORDS.test(trimmed);
  }
  return false;
}

/** Разбить markdown-строку таблицы на ячейки (без внешних `|`). */
function parseTableRow(line: string): string[] {
  let trimmed = line.trim();
  if (trimmed.startsWith('|')) {
    trimmed = trimmed.slice(1);
  }
  if (trimmed.endsWith('|')) {
    trimmed = trimmed.slice(0, -1);
  }
  return trimmed.split('|').map((cell) => cell.trim());
}

/** Строка-разделитель markdown-таблицы (| :--- | ---: |). */
function isTableSeparator(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes('-')) {
    return false;
  }
  return /^\|?[\s:|-]+\|?\s*$/.test(trimmed);
}

/** Строка является началом markdown-таблицы. */
function isTableStart(line: string): boolean {
  return line.trimStart().startsWith('|');
}

/**
 * Похожа ли шапка таблицы на таблицу рекомендаций по активам.
 *
 * Удаляем только таблицы, которые действительно дублируют карточки:
 *   • «Актив | Действие | Доля % | Целевая % | Дефицит/Профицит | Обоснование»
 *   • «Тикер | Тип | Статус»
 *   • «Актив | Рекомендация | Целевая доля»
 *
 * Обычные таблицы («Метрика | Значение», «Сценарий | Доходность») не трогаем.
 */
export function isAssetRecommendationsTableHeader(headerLine: string): boolean {
  const cells = parseTableRow(headerLine).map((cell) =>
    normalizeLine(cell.replace(/\*{1,3}/g, '')),
  );
  if (cells.length === 0) {
    return false;
  }

  const hasAssetColumn = cells.some(
    (cell) =>
      cell === 'актив' ||
      cell === 'активы' ||
      cell === 'тикер' ||
      cell === 'тикеры' ||
      cell === 'инструмент' ||
      cell === 'бумага' ||
      cell === 'позиция' ||
      cell.startsWith('актив ') ||
      cell.startsWith('тикер '),
  );
  if (!hasAssetColumn) {
    return false;
  }

  const hasActionOrShareColumn = cells.some(
    (cell) =>
      cell.includes('действие') ||
      cell.includes('статус') ||
      cell.includes('рекомендац') ||
      cell.includes('решение') ||
      cell.includes('целев') ||
      cell.includes('доля') ||
      cell.includes('дефицит') ||
      cell.includes('профицит') ||
      cell.includes('обоснован'),
  );

  return hasActionOrShareColumn;
}

/**
 * Удаляет блоки markdown-таблиц, которые дублируют карточки рекомендаций.
 * Работает независимо от наличия заголовка секции.
 */
function removeRecommendationTables(lines: string[]): string[] {
  const result: string[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i]!;

    if (!isTableStart(line)) {
      result.push(line);
      i++;
      continue;
    }

    // Ищем строку-разделитель в пределах разумного окна (заголовок может
    // быть разорван на несколько строк).
    let separatorIndex = -1;
    for (let j = i + 1; j < Math.min(i + 6, lines.length); j++) {
      if (isTableSeparator(lines[j]!)) {
        separatorIndex = j;
        break;
      }
    }

    if (separatorIndex === -1) {
      result.push(line);
      i++;
      continue;
    }

    const headerLine = lines
      .slice(i, separatorIndex)
      .map((part) => part.trim())
      .join(' ');

    if (!isAssetRecommendationsTableHeader(headerLine)) {
      // Не наша таблица — оставляем как есть.
      result.push(line);
      i++;
      continue;
    }

    // Пропускаем шапку, разделитель и тело таблицы.
    i = separatorIndex + 1;
    while (i < lines.length) {
      const bodyLine = lines[i]!;
      if (!isTableStart(bodyLine) || bodyLine.trim() === '') {
        break;
      }
      i++;
    }

    // Убираем накопившиеся пустые строки перед удалённой таблицей,
    // чтобы не оставался «дырявый» отступ.
    while (result.length > 0 && result[result.length - 1]!.trim() === '') {
      result.pop();
    }
    // Оставляем один разделитель между соседними абзацами.
    if (result.length > 0) {
      result.push('');
    }
  }

  return result;
}

/**
 * Удаляет секцию «Рекомендации по каждому активу» целиком:
 * заголовок, таблицу и сопутствующий текст до следующего заголовка
 * (или до `---`, или до конца документа).
 */
function removeRecommendationsSections(lines: string[]): string[] {
  const result: string[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i]!;

    if (!isRecommendationsSectionHeading(line)) {
      result.push(line);
      i++;
      continue;
    }

    // Нашли заголовок секции — вырезаем до следующего заголовка/разделителя.
    i++;
    while (i < lines.length) {
      const current = lines[i]!;
      const trimmed = current.trim();

      if (trimmed === '---') {
        // Разделитель остаётся в тексте как граница секций.
        break;
      }
      if (isAnySectionHeading(current)) {
        break;
      }
      i++;
    }

    while (result.length > 0 && result[result.length - 1]!.trim() === '') {
      result.pop();
    }
    if (result.length > 0) {
      result.push('');
    }
  }

  return result;
}

/** Схлопывает 3+ подряд пустые строки до одной пустой строки. */
function collapseBlankLines(lines: string[]): string[] {
  const result: string[] = [];
  let blankCount = 0;

  for (const line of lines) {
    if (line.trim() === '') {
      blankCount++;
      if (blankCount > 1) {
        continue;
      }
    } else {
      blankCount = 0;
    }
    result.push(line);
  }

  return result;
}

/**
 * Удаляет небайтовские символы (CJK-иероглифы, арабскую вязь,
 * эмодзи-мусор и т.п.) из AI-текста.
 *
 * Разрешённые диапазоны:
 *   - ASCII (U+0000–U+007F)
 *   - Латиница/Кириллица/Пробелы/пунктуация (U+0080–U+04FF)
 *   - Основные символы (U+2000–U+206F, U+2190–U+21FF)
 *   - Евро (U+20AC)
 *
 * Всё остальное — потенциальный артефакт генерации модели — заменяется на пробел.
 */
export function stripNonAsciiChars(text: string): string {
  if (!text) return text;
  // Разрешённые Unicode-диапазоны
  return text
    // CJK (китайские, японские, корейские иероглифы)
    .replace(/[\u3000-\u9FFF]/g, ' ')
    // Hiragana/Katakana
    .replace(/[\u3040-\u30FF]/g, ' ')
    // Hangul (корейский)
    .replace(/[\uAC00-\uD7AF]/g, ' ')
    // Arabic
    .replace(/[\u0600-\u06FF]/g, ' ')
    // Thai
    .replace(/[\u0E00-\u0E7F]/g, ' ')
    // Devanagari (хинди)
    .replace(/[\u0900-\u097F]/g, ' ')
    // Vietnamese diacritics (отдельно, т.к. могут быть в латинице)
    .replace(/[\u1EA0-\u1EF9]/g, (match) => {
      // Пытаемся восстановить базовую латинскую букву
      const map: Record<string, string> = {
        '\u1EB0': 'a', '\u1EB2': 'a', '\u1EB4': 'a', '\u1EB6': 'a',
        '\u1EB8': 'a', '\u1EBA': 'a', '\u1EBC': 'a', '\u1EBE': 'a',
        '\u1EC0': 'a', '\u1EC2': 'a', '\u1EC4': 'a', '\u1EC6': 'a',
        '\u1EC8': 'a', '\u1ECA': 'a', '\u1ECC': 'a', '\u1ECE': 'a',
        '\u1ED0': 'a', '\u1ED2': 'a', '\u1ED4': 'a', '\u1ED6': 'a',
        '\u1ED8': 'a', '\u1EDA': 'a', '\u1EDC': 'a', '\u1EDE': 'a',
        '\u1EE0': 'a', '\u1EE2': 'a', '\u1EE4': 'a', '\u1EE6': 'a',
        '\u1EE8': 'a', '\u1eea': 'a', '\u1eec': 'a', '\u1eee': 'a',
        '\u1ef0': 'a', '\u1ef2': 'a', '\u1ef4': 'a', '\u1ef6': 'a',
        '\u1ef8': 'a', '\u1efa': 'a', '\u1efc': 'a', '\u1efe': 'a',
        '\u1EE1': 'e', '\u1EE3': 'e', '\u1EE5': 'e', '\u1EE7': 'e',
        '\u1EE9': 'e', '\u1EEB': 'e', '\u1EED': 'e', '\u1EEF': 'e',
        '\u1EF1': 'e', '\u1EF3': 'e', '\u1EF5': 'e', '\u1EF7': 'e',
        '\u1EF9': 'e',
      };
      return map[match] || ' ';
    })
    // Остальные не-ASCII non-CJK символы (оставляем только разрешённые)
    // − (U+2212, Unicode minus) — критичен для B21/B29 FACT_CHECK
    // ₽ (U+20BD, Ruble sign) — критичен для B21 P&L pattern
    .replace(/[^\x20-\x7F\xA0-\u04FF\u2000-\u206F\u2190-\u21FF\u20AC\u2010-\u2015\u2018-\u201F\u2026\u2030-\u203E\u2122\u2212\u20BD\uFEFF\uFFFD]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Удаляет из свободного текста AI-советника раздел с рекомендациями
 * по каждому активу (таблицу, дублирующую структурированные карточки).
 *
 * Функция идемпотентна: повторный вызов не меняет уже очищенный текст.
 */
export function stripRecommendationsTableFromNarrative(text: string): string {
  if (!text) {
    return text;
  }

  const normalized = text.replace(/\r\n?/g, '\n');
  const originalLines = normalized.split('\n');

  let lines = removeRecommendationsSections(originalLines);
  lines = removeRecommendationTables(lines);
  lines = collapseBlankLines(lines);

  const cleaned = lines.join('\n').trim();

  // Если после очистки не осталось содержательного текста — возвращаем
  // пустую строку, а не исходный narrative с дублирующей таблицей.
  return cleaned;
}
