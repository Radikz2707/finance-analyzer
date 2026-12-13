import XLSX from 'xlsx';
import * as fs from 'fs';
import { QuikOrder, parseQuikOrdersFile } from './quik-orders-parser.js';
import * as config from './xlsx-parser-config.js';
import { PortfolioConfig } from '../../../config/portfolio-config.js';
import {
  MAX_PERCENT_PRICE,
  resolveCompanionPrice,
  resolvePrice,
  type BondPriceReference,
  type PriceSource,
  type PriceUnit,
} from './bond-price-normalizer.js';
import {
  fetchMoexBondQuote,
  fetchMoexBondQuoteByQuery,
  type CouponType,
} from '../../api/moex-api/bond-api.js';
import { fetchSmartLabBondByIsin } from '../../api/smart-lab-api/smart-lab-api.js';
import { parseCalendarDate } from '../../shared/date-utils.js';

export type {
  BondPriceReference,
  PriceSource,
  PriceUnit,
} from './bond-price-normalizer.js';

/** Внешний источник ориентира цены облигации (MOEX ISS → Smart-Lab) */
export type BondQuoteResolver = (
  isin: string,
) => Promise<BondPriceReference | null>;

/**
 * Ориентир цены по умолчанию: MOEX ISS, при неудаче — Smart-Lab.
 *
 * Используется только для разрешения масштаба (рубли / % от номинала)
 * и как фолбэк при нулевой цене. Результат кэшируется внутри API.
 */
async function defaultBondQuoteResolver(
  isin: string,
): Promise<BondPriceReference | null> {
  // Прямой запрос по ISIN/SECID. Если бумага не открывается напрямую
  // (например, ОФЗ 29027 / SU29027RMFS8 или ВИС Ф БП17 / RU000A10GC20),
  // пробуем поиск MOEX по идентификатору — он находит SECID/ISIN.
  let moex = await fetchMoexBondQuote(isin);
  if (!moex || ((moex.nominal ?? 0) <= 0 && moex.pricePct === null)) {
    const byQuery = await fetchMoexBondQuoteByQuery(isin);
    if (byQuery) moex = byQuery;
  }
  if (moex && (moex.pricePct !== null || (moex.nominal ?? 0) > 0)) {
    return {
      nominal: moex.nominal ?? undefined,
      pricePct: moex.pricePct ?? undefined,
      source: 'MOEX_ISS',
    };
  }
  const smartLab = await fetchSmartLabBondByIsin(isin);
  if (smartLab) {
    return {
      nominal: smartLab.nominal,
      pricePct: smartLab.price,
      priceRub: smartLab.priceRUB,
      source: 'SMARTLAB',
    };
  }
  return null;
}

export interface MacroGoals {
  totalBalance: number;
  totalLiquidationValue: number;
  freeCash: number;
  /** Источник кэша: 'EXCEL' (Отчет по сделкам) или 'QUIK' (лист QUIK) */
  cashSource: 'EXCEL' | 'QUIK';
  stocksPercent: number;
  bondsPercent: number;
  stocksDeficitRub: number;
  bondsDeficitRub: number;
  iisOrdersSum: number;
  brokerOrdersSum: number;
  activeOrdersListText: string;
}

/** Параметры инвестора */
export interface InvestorParams {
  horizon: 'short' | 'medium' | 'long';
  goal: 'income' | 'growth' | 'preservation';
  riskProfile: 'conservative' | 'moderate' | 'aggressive';
  maxDrawdown: number;
}

/**
 * Полные рыночные данные по облигационному выпуску из листа «Облигации».
 *
 * Источник: QUIK → Excel, столбцы A:M (~3030 выпусков).
 * Все числовые показатели сохраняются в исходных единицах измерения.
 *
 * ВАЖНО:
 * - yield — НЕ называть YTM без подтверждения семантики QUIK.
 * - duration — НЕ называть модифицированной до подтверждения методики.
 * - couponAmount — не перепутать с couponRub из листа QUIK.
 */
export interface BondReferenceData {
  /** B: ISIN — уникальный идентификатор выпуска */
  isin: string;
  /** G: Номинал — номинальная стоимость одной облигации (RUB) */
  nominal: number;
  /** Источник данных */
  source: 'EXCEL_BONDS';

  // ─── Дополнительные столбцы A:M (P0: читаем все) ───

  /** A: Инструмент — название выпуска */
  instrumentName: string;
  /** C: Листинг — уровень листинга (если есть) */
  listingLevel: string;
  /** D: Цена последняя — рыночная цена */
  lastPrice: number;
  /**
   * E: Доходность — показатель из QUIK.
   * НЕ называть YTM до подтверждения. Единица: %.
   */
  yield: number;
  /**
   * F: Оборот — объём торгов.
   * Единица: RUB, период: уточнить в Excel.
   */
  turnover: number | undefined;
  /**
   * H: Размер купона — денежная выплата на одну облигацию.
   * Единица: RUB (уточнить в Excel).
   */
  couponAmount: number;
  /**
   * I: Длительность купона — период между выплатами (дни).
   */
  couponPeriodDays: number;
  /**
   * J: Дата выплаты купона — ближайшая дата выплаты.
   */
  nextCouponDate: Date | null;
  /**
   * Источник даты купона: EXCEL (лист «Облигации», дата файла),
   * MOEX_ISS (NEXTCOUPON из каталога), SMART_LAB (фолбэк).
   */
  nextCouponDateSource?: 'EXCEL' | 'MOEX_ISS' | 'SMART_LAB';
  /**
   * K: НКД — накопленный купонный доход на одну облигацию.
   * Единица: RUB.
   */
  nkd: number;
  /**
   * L: Дата погашения — срок обращения выпуска.
   */
  maturityDate: Date | null;
  /**
   * M: Дюрация — показатель чувствительности к изменению доходности.
   * НЕ называть модифицированной до подтверждения методики.
   * Единица: годы (уточнить в Excel).
   */
  duration: number;
  /**
   * N: Эмитент — наименование компании-эмитента облигации.
   * Используется для анализа концентрации риска и кредитного скоринга.
   */
  issuer: string;
  /**
   * Тип купона, подтверждённый description MOEX ISS (основной путь)
   * или не подтверждённый (UNKNOWN — эвристика в yield-calculator).
   */
  couponType?: CouponType;
  /** Источник подтверждения типа купона. */
  couponTypeSource?:
    'EXCEL' | 'MOEX_DESCRIPTION' | 'SMART_LAB' | 'OFZ_SERIES_FALLBACK';
  /** Сырое значение типа из ISS (например, «ОФЗ-ПК»). */
  couponTypeRaw?: string | null;
  /**
   * Внутренний рейтинг МОEX (ICBRR).
   * Используется для кредитного скоринга.
   */
  icbrrRating?: string;
  /**
   * Сектор экономики (banks, energy, metals, govmy и т.д.).
   * Используется для анализа отраслевой диверсификации.
   */
  sector?: string;
  /**
   * Спред к ключевой ставке в % (для флоатеров).
   * Реальная ставка = КС + floatSpreadPct.
   */
  floatSpreadPct?: number;
  /**
   * Базовый индекс для флоатера (RU SR, Key Rate, etc.).
   */
  floatIndex?: string;
  /**
   * Есть опцион досрочного погашения (callable).
   */
  hasOption?: boolean;
  /**
   * Дата исполнения опциона (если hasOption = true).
   */
  callDate?: string;
  /**
   * Амортизационный график.
   */
  hasAmortization?: boolean;
  /**
   * Частота купонов в год (2 = полугодие, 4 = квартал).
   */
  couponFrequency?: number;
  /** Дата актуальности рыночных данных */
  asOfDate: Date | null;
}

export interface CurrentAsset {
  name: string;
  ticker: string;
  assetType: string;
  targetPercent?: number;
  liquidationPercent: number;
  balancePercent: number;
  unrealizedProfitRub: number;
  dynamicsPercent: number;
  dailyDynamicsPercent?: number; // Дневная динамика из листа "Акции"
  nkdRub?: number;
  /** Купонная ставка в рублях (для облигаций) */
  couponRub?: number;
  nominal?: number;
  quantity?: number;
  balancePrice?: number;
  currentPrice?: number;
  /** Единица currentPrice: RUB / PERCENT_OF_NOMINAL / UNKNOWN */
  priceUnit?: PriceUnit;
  /** Статус нормализации currentPrice в RUB: true когда priceUnit !== 'UNKNOWN' */
  priceNormalized?: boolean;
  /** Источник цены (QUIK, лист «Облигации», MOEX ISS, Smart-Lab) */
  priceSource?: PriceSource;
  /** Предупреждение о невозможности нормализовать цену */
  priceWarning?: string;
  /** Идентификатор счёта (например, 'S04J3LB' или '403GPBT') */
  accountId?: string;
  /** Тип счёта: ИИС или брокерский */
  accountType?: 'IIS' | 'BROKER';
  /** Запрет на продажу (например, для защитных позиций) */
  holdOnly?: boolean;
  /** Исключить из расчёта stock pool */
  excludeFromStockPool?: boolean;
  /** Флаг конфликта targetPercent между счетами */
  targetPercentConflict?: boolean;
}

/** Позиция на конкретном счёте (для детализации агрегации) */
export interface AccountPosition {
  accountId: string;
  accountType: 'IIS' | 'BROKER';
  liquidationValue: number;
  liquidationPercent: number;
  balancePercent: number;
  targetPercent?: number;
  quantity: number;
  balancePrice: number;
  currentPrice: number;
  /** Балансовая стоимость из Excel (SUM этого поля = totalBalanceValue) */
  balanceValue: number;
  unrealizedProfitRub: number;
  dynamicsPercent: number;
  dailyDynamicsPercent?: number;
  nkdRub?: number;
  nominal?: number;
  /** Единица currentPrice: RUB / PERCENT_OF_NOMINAL / UNKNOWN */
  priceUnit?: PriceUnit;
  /** Источник цены (QUIK, лист «Облигации», MOEX ISS, Smart-Lab) */
  priceSource?: PriceSource;
  /** Предупреждение о невозможности нормализовать цену */
  priceWarning?: string;
  /** Запрет на продажу (например, для защитных позиций) */
  holdOnly?: boolean;
  /** Исключить из расчёта stock pool */
  excludeFromStockPool?: boolean;
}

/** Единица цены для unified price map */
export interface PriceLookup {
  balancePrice: number;
  currentPrice: number;
  liquidationPrice: number;
  priceUnit: PriceUnit;
  /** Статус нормализации currentPrice в RUB: true когда priceUnit !== 'UNKNOWN' */
  priceNormalized: boolean;
  nominal?: number;
  /** Источник цены (QUIK, лист «Облигации», MOEX ISS, Smart-Lab) */
  priceSource?: PriceSource;
  /** Предупреждение о невозможности нормализовать цену */
  priceWarning?: string;
}

/** Агрегированная позиция по тикеру с детализацией по счетам */
export interface AggregatedAsset {
  ticker: string;
  name: string;
  assetType: string;
  totalLiquidationValue: number;
  totalLiquidationPercent: number;
  totalBalancePercent: number;
  targetPercent?: number;
  totalQuantity: number;
  balancePrice: number;
  currentPrice: number;
  totalUnrealizedProfitRub: number;
  dynamicsPercent: number;
  dailyDynamicsPercent?: number;
  nkdRub?: number;
  nominal?: number;
  /** Единица currentPrice: RUB / PERCENT_OF_NOMINAL / UNKNOWN */
  priceUnit?: PriceUnit;
  /** Источник цены (QUIK, лист «Облигации», MOEX ISS, Smart-Lab) */
  priceSource?: PriceSource;
  /** Предупреждение о невозможности нормализовать цену */
  priceWarning?: string;
  /** Цена продажи за 1 единицу в рублях (из QUIK Ликвидационная цена) */
  liquidationPrice: number;
  /** Сумма балансовых стоимостей по всем счетам (SUM balanceValue).
   * averageBalancePrice = totalBalanceValue / totalQuantity
   */
  totalBalanceValue: number;
  /** Запрет на продажу — true, если хотя бы на одном счёте holdOnly=true */
  holdOnly?: boolean;
  /** Исключить из stock pool — true, если хотя бы на одном счёте excludeFromStockPool=true */
  excludeFromStockPool?: boolean;
  /** Флаг конфликта targetPercent между счетами (true = разные target на разных счетах) */
  targetPercentConflict?: boolean;
  accounts: AccountPosition[];
}

/** Результат валидации целевых долей */
export interface TargetValidationResult {
  isValid: boolean;
  errors: string[];
  warnings: string[];
  totalTargetPercent: number;
  cashReservePercent: number;
}

/**
 * Валидирует целевые доли активов, собранные из Excel.
 *
 * Правила:
 *   - Каждая доля ∈ [0, 100]
 *   - Сумма всех долей ≤ 100%
 *   - Расчётный кэш = 100% − сумма долей (может быть отрицательным при ошибке)
 *
 * ВНИМАНИЕ: функция read-only — не изменяет targetPercent, только логирует проблемы.
 */
export function validateTargetPercentages(
  assets: AggregatedAsset[],
): TargetValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  let totalTargetPercent = 0;

  for (const asset of assets) {
    if (asset.targetPercent !== undefined) {
      if (asset.targetPercent < 0) {
        errors.push(
          `Отрицательная целевая доля для ${asset.ticker}: ${asset.targetPercent}%`,
        );
      }
      if (asset.targetPercent > 100) {
        errors.push(
          `Целевая доля > 100% для ${asset.ticker}: ${asset.targetPercent}%`,
        );
      }
      totalTargetPercent += asset.targetPercent;
    }
  }

  if (totalTargetPercent > 100) {
    errors.push(`Сумма целевых долей > 100%: ${totalTargetPercent}%`);
  }

  const cashReservePercent = 100 - totalTargetPercent;

  if (cashReservePercent < 0) {
    warnings.push(`Расчётный кэш отрицательный: ${cashReservePercent}%`);
  }

  return {
    isValid: errors.length === 0,
    errors,
    warnings,
    totalTargetPercent,
    cashReservePercent,
  };
}

export class XlsxParserModule {
  private workbook: XLSX.WorkBook | null = null;
  private cachedActiveOrdersText: string = 'Заявки отсутствуют';
  private cachedIisOrdersSum: number = 0;
  private cachedBrokerOrdersSum: number = 0;
  private cachedFreeCashFromQuikSheet: number = 0;
  public cachedTotalUnrealizedPnL: number = 0;
  public cachedTotalMarketValue: number = 0;
  public cachedTotalPayouts: number = 0;
  public parsedActiveOrders: QuikOrder[] = [];
  private nameToTickerMap: Record<string, string> = {};
  private startDate: Date = new Date();
  /** Кэш справочных данных по облигациям (ISIN → nominal) */
  private bondReferenceData: Map<string, BondReferenceData> = new Map();

  constructor(
    private readonly bondQuoteResolver: BondQuoteResolver = defaultBondQuoteResolver,
  ) {
    this.parsedActiveOrders = [];
  }

  /** Является ли тип актива облигацией (QUIK: «О» / «Облигация») */
  private isBondAssetType(assetType: string): boolean {
    const normalized = assetType.trim().toLowerCase();
    return (
      normalized === 'о' ||
      normalized === 'облигация' ||
      normalized === 'bond' ||
      normalized.includes('облиг')
    );
  }

  /** Похоже ли значение на ISIN (2 буквы + 10 букв/цифр) */
  private looksLikeIsin(value: string): boolean {
    return /^[A-Z]{2}[A-Z0-9]{10}$/.test(value.trim().toUpperCase());
  }

  /**
   * Извлекает «сырую» цену из строки QUIK с указанием источника.
   *
   * Приоритет: «Цена» → «Стоимость» / «Позиция» → «Ликвидационная цена».
   * `rawIsRub` = true только для «Стоимости»: там значение гарантированно
   * в рублях, поэтому масштаб не переопределяется.
   */
  private extractRawPrice(
    row: Record<string, unknown>,
    position: number,
  ): { value: number; source: PriceSource; rawIsRub: boolean } {
    const priceColumn = this.parseValue(row['Цена']);
    if (priceColumn > 0) {
      return { value: priceColumn, source: 'QUIK_PRICE', rawIsRub: false };
    }

    const totalCost = this.parseValue(row['Стоимость']);
    if (totalCost > 0 && position > 0) {
      return {
        value: totalCost / position,
        source: 'QUIK_COST',
        rawIsRub: true,
      };
    }

    const liquidationPrice = this.parseValue(row['Ликвидационная цена']);
    if (liquidationPrice > 0) {
      return {
        value: liquidationPrice,
        source: 'QUIK_LIQ_PRICE',
        rawIsRub: false,
      };
    }

    return { value: 0, source: 'UNKNOWN', rawIsRub: false };
  }

  /**
   * Собирает внешние ориентиры цен (лист «Облигации» → MOEX ISS → Smart-Lab)
   * для облигаций, у которых цена или номинал вызывают сомнения.
   *
   * Запросы выполняются параллельно и только по валидным ISIN.
   */
  private async resolvePriceReferences(
    rows: Record<string, unknown>[],
    bondsMap: Map<string, BondReferenceData>,
  ): Promise<Map<string, BondPriceReference[]>> {
    const result = new Map<string, BondPriceReference[]>();
    const needsQuote = new Set<string>();
    // Только облигации ПОРТФЕЛЯ (строки позиций), а не весь справочник
    // листа «Облигации»: подтверждение типа купона по description ISS
    // не должно превращаться в тысячи запросов.
    const portfolioBonds = new Set<string>();

    for (const row of rows) {
      const ticker = String(row['Код инструмента'] || row['Код'] || '')
        .trim()
        .toUpperCase();
      if (!ticker) continue;

      const assetType = String(row['Вид активов'] || row['Тип'] || '').trim();
      if (!this.isBondAssetType(assetType)) continue;

      const references: BondPriceReference[] = [];
      const bondRef = bondsMap.get(ticker);
      if (bondRef) {
        references.push({
          nominal: bondRef.nominal > 0 ? bondRef.nominal : undefined,
          pricePct: bondRef.lastPrice > 0 ? bondRef.lastPrice : undefined,
          source: 'BONDS_SHEET',
        });
      }
      result.set(ticker, references);

      const nominalFromBonds =
        bondRef && bondRef.nominal > 0 ? bondRef.nominal : undefined;
      const nominal = nominalFromBonds ?? this.parseNominalFromRow(row);
      const position = this.parseValue(row['Позиция']);
      const rawPrice = this.extractRawPrice(row, position);
      const suspicious =
        nominal === undefined ||
        rawPrice.value <= 0 ||
        rawPrice.value <= MAX_PERCENT_PRICE;

      if (suspicious && this.looksLikeIsin(ticker)) {
        needsQuote.add(ticker);
      }
      if (this.looksLikeIsin(ticker)) {
        portfolioBonds.add(ticker);
      }
    }

    await Promise.all(
      Array.from(needsQuote).map(async (isin) => {
        try {
          const reference = await this.bondQuoteResolver(isin);
          if (!reference) return;
          const references = result.get(isin) ?? [];
          references.push(reference);
          result.set(isin, references);
        } catch {
          // Внешний источник недоступен — работаем без ориентира.
        }
      }),
    );

    // Тип купона — из description ISS, только по бумагам портфеля.
    // Справочник листа «Облигации» содержит тысячи выпусков: запрос по
    // каждому превращал enrich в бесконечный цикл. Здесь — десятки позиций,
    // а fetchMoexBondQuote кэширует ответ.
    // Fallback: если MOEX недоступен — Smart-Lab.
    let couponConfirmed = 0;
    let couponConfirmedSmartLab = 0;
    const couponConfirmedOzFallback = 0;
    const couponPromises = Array.from(portfolioBonds).map(async (isin) => {
      const bond = bondsMap.get(isin);
      if (!bond) return;
      if (bond.couponType && bond.couponType !== 'UNKNOWN') return;
      // 1. Пробуем MOEX ISS
      try {
        const quote = await fetchMoexBondQuote(isin);
        const info = quote?.couponTypeInfo;
        if (info && info.type !== 'UNKNOWN') {
          bond.couponType = info.type;
          bond.couponTypeSource = 'MOEX_DESCRIPTION';
          bond.couponTypeRaw = info.raw;
          couponConfirmed++;
          return;
        }
      } catch {
        // MOEX недоступен — пробуем Smart-Lab
      }
      // 2. Fallback: Smart-Lab (bondType из заголовка страницы)
      try {
        const { fetchSmartLabBondByIsin } =
          await import('../../api/smart-lab-api/smart-lab-api.js');
        const smartlab = await fetchSmartLabBondByIsin(isin);
        if (smartlab && smartlab.bondType) {
          const bt = smartlab.bondType.toLowerCase();
          let couponType: CouponType | null = null;
          if (bt.includes('фикс')) couponType = 'FIXED';
          else if (bt.includes('флоат') || bt.includes('плав'))
            couponType = 'FLOATER';
          else if (bt.includes('микр')) couponType = 'MICROFIX';
          else if (bt.includes('беск') || bt.includes('беску'))
            couponType = 'ZERO_COUPON';
          if (couponType) {
            bond.couponType = couponType;
            bond.couponTypeSource = 'SMART_LAB' as const;
            bond.couponTypeRaw = smartlab.bondType ?? null;
            couponConfirmedSmartLab++;
          }
        }
      } catch {
        // Smart-Lab недоступен — оставляем UNKNOWN
      }
      // 3. P0: Fallback для ОФЗ по серии (SU-префикс)
      // MOEX и Smart-Lab могут не вернуть couponType для ОФЗ.
      // Серии ОФЗ: 24xxx/29xxx = ОФЗ-ПК (флоатер, RUONIA), 25xxx/26xxx = ОФЗ-ПД (фикс)
      if (!bond.couponType || bond.couponType === 'UNKNOWN') {
        const seriesPrefix = isin.slice(2, 4); // "SU29" → "29"
        const ofzSeriesConfig = PortfolioConfig.bondOfz
          .seriesByPrefix as Record<string, string>;
        const seriesType = ofzSeriesConfig[seriesPrefix];
        if (seriesType) {
          bond.couponType = seriesType as CouponType;
          bond.couponTypeSource = 'OFZ_SERIES_FALLBACK';
          bond.couponTypeRaw = `ОФЗ серии ${seriesPrefix}xx`;
          if (seriesType === 'FLOATER' && !bond.floatIndex) {
            bond.floatIndex = 'RUONIA';
          }
          // Для всех ОФЗ проставляем рейтинг AAA (государственные облигации)
          if (!bond.icbrrRating) {
            bond.icbrrRating = 'AAA';
          }
        }
      }
    });
    await Promise.all(couponPromises);
    if (portfolioBonds.size > 0) {
      console.log(
        `[BondEnrich] тип купона: ISS=${couponConfirmed}/${portfolioBonds.size} ` +
          `Smart-Lab=${couponConfirmedSmartLab}/${portfolioBonds.size} ` +
          `ОФЗ-серия=${couponConfirmedOzFallback}/${portfolioBonds.size}`,
      );
    }

    return result;
  }

  /**
   * Динамическое извлечение информации о счетах из Excel
   * Ищет листы с префиксом "Портфель_" (например: Портфель_403GPBT, Портфель_S04J3LB)
   * Извлекает код счета из имени листа и считает сумму позиций на этом листе
   */
  public async parseAccountsInfo(): Promise<
    Array<{ name: string; value: number }>
  > {
    await this.loadWorkbook();
    const accounts: Array<{ name: string; value: number }> = [];

    if (!this.workbook) return accounts;

    const workbook = this.workbook;

    // Ищем все листы, начинающиеся с "Портфель_"
    const portfolioSheets = workbook.SheetNames.filter(
      (name) =>
        name.toUpperCase().startsWith('ПОРТФЕЛЬ_') ||
        name.toUpperCase().startsWith('ПОРТФ.'),
    );

    portfolioSheets.forEach((sheetName) => {
      // Извлекаем код счета из имени листа (например: "Портфель_403GPBT" → "403GPBT")
      const underscoreIdx = sheetName.indexOf('_');
      if (underscoreIdx < 0) return;

      const accountCode = sheetName.substring(underscoreIdx + 1).trim();
      // Проверяем, что код счета — это 5-7 символов (буквы+цифры)
      if (!accountCode || !/^[A-Z0-9]{5,7}$/i.test(accountCode)) return;

      // Считаем сумму ликвидационных стоимостей на этом листе
      const sheet = workbook.Sheets[sheetName];
      if (!sheet || !sheet['!ref']) return;

      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet);
      let totalValue = 0;
      const seenNames = new Set<string>();

      rows.forEach((row) => {
        const name = String(row['Инструмент'] || '').trim();
        // Пропускаем служебные строки
        if (
          !name ||
          config.EXCLUDED_ROW_KEYWORDS.some((kw) =>
            name.toUpperCase().includes(kw),
          )
        )
          return;
        if (name.startsWith('-') || !isNaN(Number(name)) || name.length > 30)
          return;

        // Проверяем дубликаты на одном листе
        const cleanName = name.toLowerCase().trim();
        if (seenNames.has(cleanName)) return;
        seenNames.add(cleanName);

        // Суммируем ликвидационную стоимость
        const liqCost = this.parseValue(
          row['Ликвидационная стоимость'] ||
            row['Стоимость'] ||
            row['Балансовая стоимость'],
        );
        if (liqCost > 0) {
          totalValue += liqCost;
        }
      });

      if (totalValue > 0) {
        accounts.push({ name: accountCode, value: totalValue });
      }
    });

    return accounts;
  }

  public async loadWorkbook(): Promise<void> {
    if (this.workbook) return;
    if (!fs.existsSync(config.EXCEL_FILE_PATH)) {
      throw new Error('Критическая ошибка: Файл таблицы не найден');
    }
    this.workbook = XLSX.readFile(config.EXCEL_FILE_PATH);
  }

  public async saveWorkbook(): Promise<void> {
    if (this.workbook) XLSX.writeFile(this.workbook, config.EXCEL_FILE_PATH);
  }

  /**
   * Полностью динамическая синхронизация торговых приказов из QUIK на основе живой карты инструментов Excel
   */
  public async syncNewTrades(): Promise<number> {
    const instrumentMap: Record<string, string> = {};
    try {
      const currentAssets = await this.parseCurrentPortfolio();

      currentAssets.forEach((asset) => {
        if (asset.name && asset.ticker) {
          const cleanName = asset.name
            .replace(/[^A-Za-z0-9А-Яа-я-]/g, '')
            .toLowerCase()
            .trim();
          const cleanTicker = asset.ticker
            .replace(/[^A-Za-z0-9-]/g, '')
            .toLowerCase()
            .trim();

          // Зашиваем в динамическую карту все возможные варианты написания, которые может отдать QUIK
          if (cleanName) instrumentMap[cleanName] = asset.name;
          if (cleanTicker) instrumentMap[cleanTicker] = asset.name;
        }
      });
    } catch {
      // Резервный переход, если книга заблокирована процессами Excel
    }

    const orders = parseQuikOrdersFile(instrumentMap);
    this.parsedActiveOrders = orders;

    let totalIis = 0;
    let totalBroker = 0;
    let textSummary = '';

    orders.forEach((order) => {
      if (order.status === 'АКТИВНА' || order.status === 'GTC (ПЕРЕНОС)') {
        const accountType =
          PortfolioConfig.accountTypeMapping[
            order.account as keyof typeof PortfolioConfig.accountTypeMapping
          ];
        const isIis = accountType === 'IIS';
        if (isIis) {
          totalIis += order.sum;
        } else {
          totalBroker += order.sum;
        }
        textSummary += `- ${order.account} | ${order.ticker}: ${order.operation} ${order.qty} шт. (${order.status})\n`;
      }
    });

    this.cachedIisOrdersSum = totalIis;
    this.cachedBrokerOrdersSum = totalBroker;
    this.cachedActiveOrdersText = textSummary || 'Активные заявки отсутствуют';

    return this.parsedActiveOrders?.length || 0;
  }

  /**
   * Построчный обход сырого листа QUIK с автоматической фильтрацией служебных строк
   */
  public async parseCurrentPortfolio(): Promise<CurrentAsset[]> {
    await this.loadWorkbook();

    // Загружаем котировки из листа "Акции" — мапа тикер -> { currentPrice, dailyDynamicsPercent }
    const quotesMap = await this.parseQuotesSheet();

    const assets: CurrentAsset[] = [];
    const sheetName = this.workbook?.SheetNames.find(
      (name) => name === config.QUIK_SHEET_NAME,
    );
    if (!sheetName || !this.workbook) return [];

    // Загружаем справочник облигаций
    const bondsMap = await this.parseBondsSheet();

    const sheet = this.workbook.Sheets[sheetName];
    if (!sheet) return [];
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet);

    // Внешние ориентиры цен (лист «Облигации» → MOEX ISS → Smart-Lab)
    // нужны только для облигаций с «подозрительной» ценой/номиналом.
    const referenceMap = await this.resolvePriceReferences(rows, bondsMap);

    for (const row of rows) {
      const name = String(row['Инструмент'] || '').trim();
      if (
        !name ||
        config.EXCLUDED_ROW_KEYWORDS.some((kw) =>
          name.toUpperCase().includes(kw),
        )
      )
        continue;
      if (name.startsWith('-') || !isNaN(Number(name)) || name.length > 30)
        continue;

      if (config.FREE_CASH_ROW_KEYWORDS.some((kw) => name === kw)) {
        // P0: суммируем кэш всех счетов (ИИС + брокерский), а не перезаписываем
        this.cachedFreeCashFromQuikSheet += this.parseValue(
          row['Стоимость'] ||
            row['Ликвидационная стоимость'] ||
            row['Балансовая стоимость'],
        );
        continue;
      }

      let liqPercent = this.parseValue(
        row['%, активов, по ликвидационной стоимости'] ?? row['Доля'],
      );
      if (liqPercent > 0 && liqPercent <= 1) {
        liqPercent = Math.round(liqPercent * 100 * 100) / 100;
      }

      let balPercent = this.parseValue(
        row['%, активов, по балансовой стоимости'],
      );
      if (balPercent > 0 && balPercent <= 1) {
        balPercent = Math.round(balPercent * 100 * 100) / 100;
      }

      const targetPct = this.parseOptionalTargetPercent(
        this.findColumnValue(row, [
          config.QUIK_COLUMN_TARGET_PCT_ALT1,
          config.QUIK_COLUMN_TARGET_PCT,
        ]),
      );
      // parseOptionalTargetPercent уже конвертирует дроби (0.15 → 15)

      const nkd = this.parseValue(row['НКД'] ?? row['Накопленный купон']);
      const couponRate = this.parseValue(
        row['Купон, %'] ?? row['Ставка купона'],
      );

      // ─── Цена текущая и цена входа ─────────────────────────────────
      // Приоритет источников: «Цена» → «Стоимость» / «Позиция» →
      // «Ликвидационная цена» → лист «Облигации» → MOEX ISS → Smart-Lab.
      const ticker = String(row['Код инструмента'] || row['Код'] || '').trim();
      const assetType = String(row['Вид активов'] || row['Тип'] || '').trim();
      const isBond = this.isBondAssetType(assetType);

      // Количество берётся из колонки «Позиция» (реальное имя в QUIK).
      // Fallback: колонка, содержащая «КОЛ» в названии.
      let position = this.parseValue(row['Позиция']);
      if (position === 0) {
        const quantityKey = Object.keys(row).find((k) =>
          k.toUpperCase().includes('КОЛ'),
        );
        if (quantityKey) position = this.parseValue(row[quantityKey]);
      }
      const quantity = position;

      const rawPrice = this.extractRawPrice(row, position);
      const references = referenceMap.get(ticker) ?? [];

      const nominalFromQuik = this.parseNominalFromRow(row);
      const nominalFromBondsRef = bondsMap.get(ticker)?.nominal;
      const nominalFromReference = references
        .map((ref) => ref.nominal)
        .find((value): value is number => !!value && value > 0);

      // Приоритет: справочник «Облигации» (учитывает амортизацию) > QUIK > MOEX
      const nominal =
        (nominalFromBondsRef && nominalFromBondsRef > 0
          ? nominalFromBondsRef
          : undefined) ??
        nominalFromQuik ??
        nominalFromReference;

      if (
        isBond &&
        nominalFromReference !== undefined &&
        !(nominalFromBondsRef && nominalFromBondsRef > 0) &&
        nominalFromQuik === undefined
      ) {
        console.log(
          `[BOND_NOMINAL_FALLBACK] ${ticker}: номинал ${nominalFromReference} ₽ ` +
            'получен с MOEX ISS (в Excel/QUIK отсутствует)',
        );
      }

      const resolvedCurrent = resolvePrice({
        rawPrice: rawPrice.value,
        nominal,
        isBond,
        rawIsRub: rawPrice.rawIsRub,
        source: rawPrice.source,
        references,
      });
      const finalCurrentPrice = resolvedCurrent.priceRub;
      const priceNormalized = resolvedCurrent.priceNormalized;
      const priceUnit = resolvedCurrent.priceUnit;
      const priceSource = resolvedCurrent.priceSource;
      const priceWarning = resolvedCurrent.priceWarning;

      // Балансовая цена — цена входа одной единицы в рублях.
      // Для облигаций приводим к рублям тем же арбитражем, что и текущую.
      const balancePrice = this.parseValue(row['Балансовая цена']);
      const finalBalancePrice = isBond
        ? resolveCompanionPrice(balancePrice, nominal, references)
        : balancePrice;

      const dynamicsPercent = this.parseValue(row['Динамика актива']);

      // Ищем дневную динамику — только для акций
      const isStock =
        assetType === 'А' ||
        assetType === 'Акция' ||
        assetType.includes('Акция');
      let dailyDynamicsPercent: number | undefined = undefined;

      if (isStock && Object.keys(quotesMap).length > 0) {
        // 1. Точное совпадение по QUIK-тикеру (IRAO → IRAO, SBER → SBER)
        const upperTicker = ticker.toUpperCase();
        if (quotesMap[upperTicker]) {
          dailyDynamicsPercent = quotesMap[upperTicker].dailyDynamicsPercent;
        } else {
          // 2. Fuzzy-поиск по названию через nameToTickerMap
          const cleanName = name.replace(/\s+/g, ' ').trim().toUpperCase();
          let foundTicker = this.nameToTickerMap[cleanName];

          // Fuzzy: частичное совпадение
          if (!foundTicker) {
            for (const [key, val] of Object.entries(this.nameToTickerMap)) {
              if (cleanName.includes(key) || key.includes(cleanName)) {
                foundTicker = val;
                break;
              }
            }
          }

          const quote = foundTicker ? quotesMap[foundTicker] : undefined;
          if (quote) {
            dailyDynamicsPercent = quote.dailyDynamicsPercent;
          }
        }
      }

      assets.push({
        name,
        ticker,
        assetType,
        targetPercent: targetPct,
        liquidationPercent: liqPercent,
        balancePercent: balPercent > 0 ? balPercent : liqPercent,
        unrealizedProfitRub: this.parseValue(row['Нереализованная прибыль']),
        dynamicsPercent: dynamicsPercent,
        dailyDynamicsPercent,
        nkdRub: nkd,
        couponRub: couponRate,
        nominal,
        priceUnit,
        priceNormalized,
        priceSource,
        priceWarning,
        quantity: quantity,
        balancePrice: finalBalancePrice,
        currentPrice: finalCurrentPrice,
      });
    }

    return assets;
  }

  /**
   * Построение карты целевых долей из основного листа (QUIK).
   *
   * Читает колонки:
   *   "Инструмент" → ticker (из "Код инструмента"/"Код")
   *   "Целевая доля, %" → targetPercent
   *
   * Возвращает Record< tickerUpper, targetPercent | undefined >
   *   undefined → target отсутствует в Excel
   *   0 → явный target 0 (EXIT)
   *   15 → целевая доля 15%
   */
  private async parseTargetMapFromMainSheet(): Promise<
    Record<string, number | undefined>
  > {
    await this.loadWorkbook();
    if (!this.workbook) return {};

    const sheetName = this.workbook?.SheetNames.find(
      (name) => name === config.QUIK_SHEET_NAME,
    );
    if (!sheetName || !this.workbook) return {};

    const sheet = this.workbook.Sheets[sheetName];
    if (!sheet || !sheet['!ref']) return {};

    // Читаем как массив массивов для точного позиционирования по столбцам
    const rowsRaw = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1 });
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet);
    const targetMap: Record<string, number | undefined> = {};

    // Находим индексы столбцов из первой строки (заголовки)
    let targetColIndex = -1;
    let instrumentColIndex = -1;
    let tickerColIndex = -1;

    if (rowsRaw.length > 0) {
      const headerRow = rowsRaw[0] as unknown[] | undefined;
      if (headerRow) {
        for (let i = 0; i < headerRow.length; i++) {
          const h = String(headerRow[i] ?? '')
            .toLowerCase()
            .trim();
          if (h.includes('целевая доля') || h.includes('доля, %')) {
            targetColIndex = i;
          }
          if (h.includes('инструмент')) {
            instrumentColIndex = i;
          }
          if (h.includes('код') && !h.includes('инструмент')) {
            tickerColIndex = i;
          }
        }
      }
    }

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      if (!row) continue;

      // Получаем name и ticker
      let name = String(row['Инструмент'] || '').trim();
      let ticker = String(row['Код инструмента'] || row['Код'] || '')
        .trim()
        .toUpperCase();

      // Fallback: используем индексы столбцов из rowsRaw
      if (!name && instrumentColIndex >= 0) {
        const rawRow = rowsRaw[i + 1]; // +1 т.к. rowsRaw[0] — заголовок
        if (rawRow) {
          name = String(rawRow[instrumentColIndex] || '').trim();
        }
      }
      if (!ticker && tickerColIndex >= 0) {
        const rawRow = rowsRaw[i + 1];
        if (rawRow) {
          ticker = String(rawRow[tickerColIndex] || '')
            .trim()
            .toUpperCase();
        }
      }

      if (
        !name ||
        config.EXCLUDED_ROW_KEYWORDS.some((kw) =>
          name.toUpperCase().includes(kw),
        )
      )
        continue;
      if (name.startsWith('-') || !isNaN(Number(name)) || name.length > 30)
        continue;
      if (config.FREE_CASH_ROW_KEYWORDS.some((kw) => name === kw)) continue;
      if (!ticker) continue;

      // Читаем целевую долю
      let targetRaw = this.findColumnValue(row, [
        config.QUIK_COLUMN_TARGET_PCT_ALT1,
        config.QUIK_COLUMN_TARGET_PCT,
      ]);

      // Fallback: используем индекс столбца
      if (targetRaw === undefined && targetColIndex >= 0) {
        const rawRow = rowsRaw[i + 1];
        if (rawRow) {
          targetRaw = rawRow[targetColIndex];
        }
      }

      let targetPct = this.parseOptionalTargetPercent(targetRaw);

      // Excel хранит дроби (0.15), конвертируем в проценты (15)
      // 0 остаётся 0 (EXIT), undefined остаётся undefined
      if (targetPct !== undefined && targetPct > 0 && targetPct <= 1) {
        targetPct = Math.round(targetPct * 100 * 100) / 100;
      }

      targetMap[ticker] = targetPct;
    }

    return targetMap;
  }

  /**
   * Построение единой карты цен из основного листа QUIK.
   *
   * ВСЕ цены берутся ТОЛЬКО из основного листа QUIK:
   *   balancePrice  = QUIK 'Балансовая цена'
   *   currentPrice  = QUIK 'Стоимость'
   *   liquidationPrice = QUIK 'Ликвидационная цена'
   *
   * Портфель_XXX НЕ содержит цен — только quantity, account, position data.
   */
  private async buildUnifiedPriceMapFromQuik(
    bondsMap: Map<string, BondReferenceData>,
  ): Promise<Record<string, PriceLookup>> {
    await this.loadWorkbook();
    if (!this.workbook) return {};

    const sheetName = this.workbook?.SheetNames.find(
      (name) => name === config.QUIK_SHEET_NAME,
    );
    if (!sheetName || !this.workbook) return {};

    const sheet = this.workbook.Sheets[sheetName];
    if (!sheet || !sheet['!ref']) return {};

    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet);
    const priceMap: Record<string, PriceLookup> = {};
    const referenceMap = await this.resolvePriceReferences(rows, bondsMap);

    for (const row of rows) {
      const name = String(row['Инструмент'] || '').trim();
      if (
        !name ||
        config.EXCLUDED_ROW_KEYWORDS.some((kw) =>
          name.toUpperCase().includes(kw),
        )
      )
        continue;
      if (name.startsWith('-') || !isNaN(Number(name)) || name.length > 30)
        continue;
      if (config.FREE_CASH_ROW_KEYWORDS.some((kw) => name === kw)) continue;

      const ticker = String(row['Код инструмента'] || row['Код'] || '')
        .trim()
        .toUpperCase();
      if (!ticker) continue;

      const assetType = String(row['Вид активов'] || row['Тип'] || '').trim();
      const isBond = this.isBondAssetType(assetType);
      const position = this.parseValue(row['Позиция']);
      const references = referenceMap.get(ticker) ?? [];

      // Парсим номинал
      const nominalFromQuik = this.parseNominalFromRow(row);
      const nominalFromBondsRef = bondsMap.get(ticker)?.nominal;
      const nominalFromReference = references
        .map((ref) => ref.nominal)
        .find((value): value is number => !!value && value > 0);
      // Приоритет: справочник «Облигации» (учитывает амортизацию) > QUIK > MOEX
      const nominal =
        (nominalFromBondsRef && nominalFromBondsRef > 0
          ? nominalFromBondsRef
          : undefined) ??
        nominalFromQuik ??
        nominalFromReference;

      if (
        isBond &&
        nominalFromReference !== undefined &&
        !(nominalFromBondsRef && nominalFromBondsRef > 0) &&
        nominalFromQuik === undefined
      ) {
        console.log(
          `[BOND_NOMINAL_FALLBACK] ${ticker}: номинал ${nominalFromReference} ₽ ` +
            'получен с MOEX ISS (в Excel/QUIK отсутствует)',
        );
      }

      const rawPrice = this.extractRawPrice(row, position);
      const resolvedCurrent = resolvePrice({
        rawPrice: rawPrice.value,
        nominal,
        isBond,
        rawIsRub: rawPrice.rawIsRub,
        source: rawPrice.source,
        references,
      });

      const rawBalancePrice = this.parseValue(row['Балансовая цена']);
      const balancePriceRub = isBond
        ? resolveCompanionPrice(rawBalancePrice, nominal, references)
        : rawBalancePrice;

      const rawLiquidationPrice = this.parseValue(row['Ликвидационная цена']);
      const liquidationPriceRub =
        rawLiquidationPrice > 0
          ? isBond
            ? resolveCompanionPrice(rawLiquidationPrice, nominal, references)
            : rawLiquidationPrice
          : resolvedCurrent.priceRub;

      priceMap[ticker] = {
        balancePrice: balancePriceRub,
        currentPrice: resolvedCurrent.priceRub,
        liquidationPrice: liquidationPriceRub,
        priceUnit: resolvedCurrent.priceUnit,
        priceNormalized: resolvedCurrent.priceNormalized,
        priceSource: resolvedCurrent.priceSource,
        priceWarning: resolvedCurrent.priceWarning,
        nominal,
      };
    }

    return priceMap;
  }

  /**
   * Парсинг позиций по каждому счёту из отдельных листов "Портфель_XXX"
   * Возвращает мапу: тикер → агрегированная позиция с детализацией по счетам
   *
   * КРИТИЧЕСКОЕ ПРАВИЛО: проценты НЕ складываются!
   * Сначала агрегируем liquidationValue (руб.), затем пересчитываем проценты.
   *
   * Пример:
   *   IIS:   SBER = 100 000 ₽, IIS total = 500 000 ₽  → 20%
   *   BROKER: SBER = 100 000 ₽, BROKER total = 1 000 000 ₽ → 10%
   *   ИТОГО:  SBER = 200 000 ₽, Portfolio total = 1 500 000 ₽ → 13.33%
   *   НЕ 20% + 10% = 30%!
   */
  public async parseAggregatedPortfolio(): Promise<AggregatedAsset[]> {
    await this.loadWorkbook();
    if (!this.workbook) return [];

    const workbook = this.workbook;

    // 0. Загружаем справочник облигаций
    const bondsMap = await this.parseBondsSheet();

    // 0.1 Строим единую карту цен из основного листа (QUIK)
    const unifiedPriceMap = await this.buildUnifiedPriceMapFromQuik(bondsMap);

    // 0.2 Строим карту целевых долей из основного листа (QUIK)
    const targetMap = await this.parseTargetMapFromMainSheet();

    // [DIAGNOSTIC] Сколько активов в unifiedPriceMap из QUIK
    // silent

    const accountsMap = new Map<
      string,
      { code: string; type: 'IIS' | 'BROKER' }
    >();

    // 1. Собираем список счетов из листов "Портфель_XXX"
    const portfolioSheets = workbook.SheetNames.filter(
      (name) =>
        name.toUpperCase().startsWith('ПОРТФЕЛЬ_') ||
        name.toUpperCase().startsWith('ПОРТФ.'),
    );

    // silent — portfolio sheets

    portfolioSheets.forEach((sheetName) => {
      const underscoreIdx = sheetName.indexOf('_');
      if (underscoreIdx < 0) return;
      const accountCode = sheetName.substring(underscoreIdx + 1).trim();
      if (!accountCode || !/^[A-Z0-9]{5,7}$/i.test(accountCode)) return;

      const accountType =
        PortfolioConfig.accountTypeMapping[
          accountCode as keyof typeof PortfolioConfig.accountTypeMapping
        ];
      accountsMap.set(accountCode, {
        code: accountCode,
        type: accountType === 'IIS' ? 'IIS' : 'BROKER',
      });
    });

    // 2. Парсим позиции из QUIK (ОСНОВНОЙ источник)
    const quikSheetName = workbook.SheetNames.find(
      (n) => n === config.QUIK_SHEET_NAME,
    );
    if (!quikSheetName) return [];
    const quikSheet = workbook.Sheets[quikSheetName];
    if (!quikSheet || !quikSheet['!ref']) return [];
    const quikRows =
      XLSX.utils.sheet_to_json<Record<string, unknown>>(quikSheet);

    const tickerMap = new Map<
      string,
      {
        ticker: string;
        name: string;
        assetType: string;
        totalLiquidationValue: number;
        totalQuantity: number;
        totalBalanceValue: number;
        totalUnrealizedProfitRub: number;
        balancePrice: number;
        currentPrice: number;
        liquidationPrice: number;
        dynamicsPercent: number;
        dailyDynamicsPercent?: number;
        nkdRub?: number;
        /** Купонная ставка в рублях (для облигаций) */
        couponRub?: number;
        nominal?: number;
        priceUnit?: PriceUnit;
        priceSource?: PriceSource;
        priceWarning?: string;
        targetPercentValues: Set<number | undefined>;
        holdOnly: boolean;
        excludeFromStockPool: boolean;
        accounts: AccountPosition[];
      }
    >();

    for (const row of quikRows) {
      const name = String(row['Инструмент'] || '').trim();
      // Отбрасываем: пустые имена, чисто числовые строки (мусор вроде '11', '-0.23'),
      // и аномально длинные строки. Валидные названия инструментов (например 'Сбербанк')
      // НЕ являются числами, поэтому Number(name) === NaN — и они должны проходить дальше.
      if (!name || !isNaN(Number(name)) || name.length > 30) {
        // silent
        continue;
      }
      if (config.FREE_CASH_ROW_KEYWORDS.some((kw) => name === kw)) {
        // silent
        continue;
      }
      if (
        config.EXCLUDED_ROW_KEYWORDS.some((kw) =>
          name.toUpperCase().includes(kw),
        )
      ) {
        // silent
        continue;
      }

      const ticker = String(row['Код инструмента'] || row['Код'] || '')
        .trim()
        .toUpperCase();
      if (!ticker) {
        // silent
        continue;
      }

      const assetType = String(row['Вид активов'] || row['Тип'] || '').trim();
      const quantity = this.parseValue(row['Позиция']);
      if (quantity <= 0) {
        // silent
        continue;
      }

      const priceLookup = unifiedPriceMap[ticker];
      if (!priceLookup) {
        // silent
        continue;
      }

      const balancePrice = priceLookup.balancePrice;
      const currentPrice = priceLookup.currentPrice;
      const liquidationPrice = priceLookup.liquidationPrice;
      const nominal = priceLookup.nominal;
      const priceUnit = priceLookup.priceUnit;
      const priceSource = priceLookup.priceSource;
      const priceWarning = priceLookup.priceWarning;

      let liqPercent = this.parseValue(
        row['%, активов, по ликвидационной стоимости'] ?? row['Доля'],
      );
      if (liqPercent > 0 && liqPercent <= 1)
        liqPercent = Math.round(liqPercent * 100 * 100) / 100;

      let balPercent = this.parseValue(
        row['%, активов, по балансовой стоимости'],
      );
      if (balPercent > 0 && balPercent <= 1)
        balPercent = Math.round(balPercent * 100 * 100) / 100;

      const targetPct = this.parseOptionalTargetPercent(
        this.findColumnValue(row, [
          config.QUIK_COLUMN_TARGET_PCT_ALT1,
          config.QUIK_COLUMN_TARGET_PCT,
        ]),
      );

      const nkdRaw = row['НКД'] ?? row['Накопленный купон'];
      const nkd =
        nkdRaw != null && String(nkdRaw).trim() !== ''
          ? this.parseValue(nkdRaw)
          : undefined;
      const dynamicsPercent = this.parseValue(row['Динамика актива']);
      const liqValue = currentPrice * quantity;

      let holdOnly = false;
      let excludeFromStockPool = false;
      const accounts: AccountPosition[] = [];

      for (const [accountCode, accountInfo] of accountsMap) {
        const sheetName = portfolioSheets.find((s) => {
          const idx = s.indexOf('_');
          if (idx < 0) return false;
          const code = s
            .substring(idx + 1)
            .trim()
            .toUpperCase();
          return code === accountCode.toUpperCase();
        });
        if (!sheetName) continue;

        const sheet = workbook.Sheets[sheetName];
        if (!sheet || !sheet['!ref']) continue;

        const sheetRows =
          XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet);
        const sheetRow = sheetRows.find((r) => {
          const t = String(r['Код инструмента'] || r['Код'] || '')
            .trim()
            .toUpperCase();
          return t === ticker;
        });

        if (sheetRow) {
          const sheetQuantity = this.parseValue(sheetRow['Позиция']);
          const sheetBalanceValue = this.parseValue(
            sheetRow['Балансовая стоимость'],
          );
          const sheetLiqValue = currentPrice * sheetQuantity;
          const sheetLiqPercent = this.parseValue(
            sheetRow['%, активов'] ||
              sheetRow['%, активов, по ликвидационной стоимости'] ||
              sheetRow['Доля'],
          );
          const sheetTargetPct = this.parseOptionalTargetPercent(
            this.findColumnValue(sheetRow, [
              config.QUIK_COLUMN_TARGET_PCT_ALT1,
              config.QUIK_COLUMN_TARGET_PCT,
            ]),
          );
          const sheetHoldOnly = this.parseBooleanColumn(sheetRow, [
            config.QUIK_COLUMN_HOLD_ONLY,
            config.QUIK_COLUMN_HOLD_ONLY_ALT1,
            config.QUIK_COLUMN_HOLD_ONLY_ALT2,
            config.QUIK_COLUMN_HOLD_ONLY_ALT3,
          ]);
          const sheetExcludeFromStockPool = this.parseBooleanColumn(sheetRow, [
            config.QUIK_COLUMN_EXCLUDE_STOCK_POOL,
            config.QUIK_COLUMN_EXCLUDE_STOCK_POOL_ALT1,
            config.QUIK_COLUMN_EXCLUDE_STOCK_POOL_ALT2,
            config.QUIK_COLUMN_EXCLUDE_STOCK_POOL_ALT3,
          ]);

          holdOnly = holdOnly || sheetHoldOnly;
          excludeFromStockPool =
            excludeFromStockPool || sheetExcludeFromStockPool;

          accounts.push({
            accountId: accountCode,
            accountType: accountInfo.type,
            liquidationValue: sheetLiqValue,
            liquidationPercent: sheetLiqPercent,
            balancePercent: balPercent > 0 ? balPercent : sheetLiqPercent,
            targetPercent: sheetTargetPct,
            quantity: sheetQuantity,
            balancePrice: balancePrice,
            balanceValue: sheetBalanceValue,
            currentPrice: currentPrice,
            unrealizedProfitRub: 0,
            dynamicsPercent: dynamicsPercent,
            nkdRub: nkd,
            nominal: nominal,
            priceUnit: priceUnit,
            priceSource: priceSource,
            priceWarning: priceWarning,
            holdOnly: sheetHoldOnly,
            excludeFromStockPool: sheetExcludeFromStockPool,
          });
        }
      }

      if (accounts.length === 0) {
        accounts.push({
          accountId: 'QUIK',
          accountType: 'BROKER',
          liquidationValue: liqValue,
          liquidationPercent: liqPercent,
          balancePercent: balPercent,
          targetPercent: targetPct,
          quantity: quantity,
          balancePrice: balancePrice,
          balanceValue: balancePrice * quantity,
          currentPrice: currentPrice,
          unrealizedProfitRub: 0,
          dynamicsPercent: dynamicsPercent,
          nkdRub: nkd,
          nominal: nominal,
          priceUnit: priceUnit,
          priceSource: priceSource,
          priceWarning: priceWarning,
          holdOnly: false,
          excludeFromStockPool: false,
        });
      }

      if (tickerMap.has(ticker)) {
        const existing = tickerMap.get(ticker)!;
        existing.totalLiquidationValue += liqValue;
        existing.totalQuantity += quantity;
        existing.totalBalanceValue += balancePrice * quantity;
        // ─── P0-1: Обновляем unrealizedProfitRub при агрегации ───
        if (currentPrice > 0 && balancePrice > 0) {
          existing.totalUnrealizedProfitRub +=
            (currentPrice - balancePrice) * quantity;
        }
        existing.holdOnly = existing.holdOnly || holdOnly;
        existing.excludeFromStockPool =
          existing.excludeFromStockPool || excludeFromStockPool;
        existing.accounts.push(...accounts);
        existing.targetPercentValues.add(targetPct);
      } else {
        tickerMap.set(ticker, {
          ticker: ticker,
          name: name,
          assetType: assetType,
          totalLiquidationValue: liqValue,
          totalQuantity: quantity,
          totalBalanceValue: balancePrice * quantity,
          // ─── P0-1: Расчёт unrealizedProfitRub из реальных цен ───
          totalUnrealizedProfitRub:
            currentPrice > 0 && balancePrice > 0
              ? (currentPrice - balancePrice) * quantity
              : 0,
          balancePrice: balancePrice,
          currentPrice: currentPrice,
          liquidationPrice: liquidationPrice,
          dynamicsPercent: dynamicsPercent,
          nkdRub: nkd,
          nominal: nominal,
          priceUnit: priceUnit,
          priceSource: priceSource,
          priceWarning: priceWarning,
          targetPercentValues: new Set([targetPct]),
          holdOnly: holdOnly,
          excludeFromStockPool: excludeFromStockPool,
          accounts: accounts,
        });
      }
    }

    // silent

    // 3. Считаем ОБЩУЮ ликвидационную стоимость всего портфеля
    let totalPortfolioLiqValue = 0;
    for (const asset of tickerMap.values()) {
      totalPortfolioLiqValue += asset.totalLiquidationValue;
    }

    // 4. Пересчитываем проценты из агрегированных liquidationValue
    const result: AggregatedAsset[] = [];

    for (const asset of tickerMap.values()) {
      // Правильный пересчёт: totalLiqValue / totalPortfolioLiqValue * 100
      const totalLiquidationPercent =
        totalPortfolioLiqValue > 0
          ? Math.round(
              (asset.totalLiquidationValue / totalPortfolioLiqValue) *
                100 *
                100,
            ) / 100
          : 0;

      // Аналогично для balancePercent — собираем balanceValue из accounts
      let totalBalanceValue = 0;
      for (const acc of asset.accounts) {
        totalBalanceValue +=
          acc.balancePercent > 0
            ? (acc.balancePercent * acc.liquidationValue) /
              (acc.liquidationPercent > 0 ? acc.liquidationPercent : 1)
            : acc.liquidationValue;
      }
      const totalBalancePercent =
        totalPortfolioLiqValue > 0
          ? Math.round(
              (totalBalanceValue / totalPortfolioLiqValue) * 100 * 100,
            ) / 100
          : 0;

      // averageBalancePrice = SUM(balanceValue) / SUM(quantity)
      // balanceValue берётся из Excel колонки «Балансовая стоимость»
      // Округляем до 2 знаков после запятой
      const averageBalancePrice =
        asset.totalQuantity > 0
          ? Math.round((asset.totalBalanceValue / asset.totalQuantity) * 100) /
            100
          : 0;

      // Обработка targetPercent
      // Приоритет: targetMap из основного листа > account sheets
      //
      // undefined + undefined → undefined (TARGET_NOT_SET)
      // 15 + 15 → 15 (совпадение)
      // 15 + 8 → undefined + conflict (TARGET_CONFLICT)
      const targetValues = Array.from(asset.targetPercentValues);
      const definedTargets = targetValues.filter((v) => v !== undefined);
      let targetPercent: number | undefined;
      let targetPercentConflict: boolean;

      // 1. Проверяем targetMap из основного листа (QUIK sheet)
      const mainSheetTarget = targetMap[asset.ticker];

      if (mainSheetTarget !== undefined) {
        // Target найден в основном листе → используем его
        targetPercent = mainSheetTarget;
        targetPercentConflict = false;
      } else if (definedTargets.length === 0) {
        // Target отсутствует и в основном листе, и на счетах → TARGET_NOT_SET
        targetPercent = undefined;
        targetPercentConflict = false;
      } else if (definedTargets.length === 1 && targetValues.length === 1) {
        // Одинаковый target на всех счетах (но нет в основном листе)
        targetPercent = definedTargets[0];
        targetPercentConflict = false;
      } else if (definedTargets.length > 1) {
        // КОНФЛИКТ: разные target на разных счетах
        targetPercentConflict = true;
        targetPercent = undefined;

        const accountDetails = asset.accounts
          .map((a) => `${a.accountId}(${a.accountType}): ${a.targetPercent}`)
          .join(', ');
        console.warn(
          `⚠️ [AGGREGATE] TARGET_CONFLICT: ticker=${asset.ticker}, ` +
            `targets=[${definedTargets.join(', ')}], details=[${accountDetails}]`,
        );
      } else {
        // definedTargets.length === 1, но targetValues.length > 1
        // Например: один счёт имеет target=15, другой — undefined
        targetPercent = definedTargets[0];
        targetPercentConflict = false;
      }

      result.push({
        ticker: asset.ticker,
        name: asset.name,
        assetType: asset.assetType,
        totalLiquidationValue: asset.totalLiquidationValue,
        totalLiquidationPercent,
        totalBalancePercent,
        targetPercent,
        totalQuantity: asset.totalQuantity,
        balancePrice: averageBalancePrice,
        currentPrice: asset.currentPrice,
        liquidationPrice: asset.liquidationPrice,
        totalUnrealizedProfitRub: asset.totalUnrealizedProfitRub,
        dynamicsPercent: asset.dynamicsPercent,
        nkdRub: asset.nkdRub,
        nominal: asset.nominal,
        priceUnit: asset.priceUnit,
        priceSource: asset.priceSource,
        priceWarning: asset.priceWarning,
        totalBalanceValue: asset.totalBalanceValue,
        holdOnly: asset.holdOnly,
        excludeFromStockPool: asset.excludeFromStockPool,
        targetPercentConflict,
        accounts: asset.accounts,
      });
    }

    // [DIAGNOSTIC] Показать все собранные активы
    // silent — allTickers больше не используется

    // ─── Валидация целевых долей (D0-1) ───
    const targetValidation = validateTargetPercentages(result);
    if (targetValidation.errors.length > 0) {
      for (const err of targetValidation.errors) {
        console.error(`[XLSX-PARSER] Ошибка валидации целевых долей: ${err}`);
      }
    }
    if (targetValidation.warnings.length > 0) {
      for (const warn of targetValidation.warnings) {
        console.warn(
          `[XLSX-PARSER] Предупреждение валидации целевых долей: ${warn}`,
        );
      }
    }
    // Логирование итоговой сводки (не влияет на бизнес-логику)
    if (targetValidation.isValid) {
      console.log(
        `[XLSX-PARSER] Целевые доли валидны: сумма=${targetValidation.totalTargetPercent.toFixed(2)}%, ` +
          `кэш-резерв=${targetValidation.cashReservePercent.toFixed(2)}%`,
      );
    }

    return result;
  }

  /**
   * Преобразует агрегированный портфель в массив CurrentAsset
   * для совместимости с существующей бизнес-логикой
   *
   * Использует ПРАВИЛЬНО пересчитанные totalLiquidationPercent
   * из parseAggregatedPortfolio(), а не суммирует проценты счетов.
   */
  public aggregatedToCurrentAssets(
    aggregated: AggregatedAsset[],
  ): CurrentAsset[] {
    return aggregated.map((agg) => {
      const totalQty = agg.totalQuantity;

      // accountId: для агрегированного портфеля не используем формат "A,B"
      // Если позиция на одном счёте — берём его ID, иначе undefined
      const accountId =
        agg.accounts.length === 1 ? agg.accounts[0]!.accountId : undefined;

      const accountType =
        agg.accounts.length === 1 ? agg.accounts[0]!.accountType : undefined;

      // Рассчитываем среднюю balancePrice из totalBalanceValue / totalQuantity,
      // если balancePrice = 0 (не рассчитано на уровне агрегации)
      let balancePrice = agg.balancePrice;
      if (balancePrice === 0 && totalQty > 0 && agg.totalBalanceValue > 0) {
        balancePrice =
          Math.round((agg.totalBalanceValue / totalQty) * 100) / 100;
      }

      return {
        name: agg.name,
        ticker: agg.ticker,
        assetType: agg.assetType,
        targetPercent: agg.targetPercent,
        liquidationPercent: agg.totalLiquidationPercent,
        balancePercent: agg.totalBalancePercent,
        unrealizedProfitRub: agg.totalUnrealizedProfitRub,
        dynamicsPercent: agg.dynamicsPercent,
        dailyDynamicsPercent: agg.dailyDynamicsPercent,
        nkdRub: agg.nkdRub,
        nominal: agg.nominal,
        priceUnit: agg.priceUnit,
        priceNormalized:
          agg.priceUnit !== undefined && agg.priceUnit !== 'UNKNOWN',
        priceSource: agg.priceSource,
        priceWarning: agg.priceWarning,
        quantity: totalQty,
        balancePrice: balancePrice,
        currentPrice: agg.currentPrice,
        accountId,
        accountType,
        holdOnly: agg.holdOnly || false,
        excludeFromStockPool: agg.excludeFromStockPool || false,
        targetPercentConflict: agg.targetPercentConflict || false,
      };
    });
  }

  /**
   * Парсинг листа "Акции" — котировки всех акций Московской биржи.
   * Структура таблицы:
   *   L: Код инструмента (тикер: SELG, GAZP, SBER...)
   *   M: Инструмент сокр. (Селигдар, Полюс, Сбербанк...)
   *   O: Цена послед.
   *   Q: % измен.закр.
   * Возвращает мапу: тикер -> { currentPrice, dailyDynamicsPercent }
   */
  public async parseQuotesSheet(): Promise<
    Record<
      string,
      {
        currentPrice: number;
        dailyDynamicsPercent: number;
        shortName: string;
        volumeTodayRub?: number | null;
        minPrice?: number | null;
        maxPrice?: number | null;
        ratingDynamic?: number | null;
        ratingVolume?: number | null;
        ratingTotal?: number | null;
        rangePosition?: number | null;
        entrySignal?: string | null;
        inPortfolio?: boolean;
        /** B25: число строк (эмитентов) в таблице акций */
        totalIssuersCount?: number;
      }
    >
  > {
    await this.loadWorkbook();
    const quotesMap: Record<
      string,
      {
        currentPrice: number;
        dailyDynamicsPercent: number;
        shortName: string;
        volumeTodayRub?: number | null;
        minPrice?: number | null;
        maxPrice?: number | null;
        ratingDynamic?: number | null;
        ratingVolume?: number | null;
        ratingTotal?: number | null;
        rangePosition?: number | null;
        entrySignal?: string | null;
        inPortfolio?: boolean;
        /** B25: число строк (эмитентов) в таблице акций */
        totalIssuersCount?: number;
      }
    > = {};
    const nameToTicker: Record<string, string> = {};

    const sheetName = this.workbook?.SheetNames.find(
      (name) => name === config.QUOTES_SHEET_NAME,
    );
    if (!sheetName || !this.workbook) return quotesMap;

    const sheet = this.workbook.Sheets[sheetName];
    if (!sheet || !sheet['!ref']) return quotesMap;

    // Заголовок в файле пользователя — может быть не на первой строке.
    // Ищем первую строку с «Код инструмента» в первых 10 строках.
    const headerRow = this.findQuotesHeaderRow(sheet);
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
      range: headerRow,
    });
    if (rows.length === 0) return quotesMap;

    // Guard: проверяем, что это действительно лист «Акции» по наличию ключевых колонок.
    // Иначе моки могут подменить данные (например, QUIK-данные вместо котировок).
    const firstRow = rows[0]!;

    const hasQuotesColumns =
      firstRow['Цена послед.'] !== undefined ||
      firstRow['Цена'] !== undefined ||
      firstRow['% измен.закр.'] !== undefined ||
      firstRow['Динамика'] !== undefined ||
      firstRow['Изменение'] !== undefined;
    if (!hasQuotesColumns) return quotesMap;

    for (const row of rows) {
      // Тикер из столбца "Код инструмента"
      const ticker = String(
        row[config.QUOTES_COLUMN_TICKER] ||
          row[config.QUOTES_COLUMN_TICKER_ALT] ||
          '',
      )
        .trim()
        .toUpperCase();
      if (!ticker || ticker.length < 2) continue;

      // Название из столбца "Инструмент сокр."
      const rawName = String(
        row['Инструмент сокр.'] || row['Инструмент'] || '',
      ).trim();
      const cleanName = rawName.replace(/\s+/g, ' ').trim();

      // Текущая цена
      const currentPrice = this.parseValue(row['Цена послед.'] ?? row['Цена']);

      // Пропускаем строки без цены (заголовки, пустые строки)
      if (currentPrice <= 0) continue;

      // Дневная динамика
      const rawDynamics = this.parseValue(
        row['% измен.закр.'] ?? row['Динамика'] ?? row['Изменение'],
      );
      // Фильтр аномальных значений (лимит Мосбиржи 20%, ставим 25% с запасом)
      const dailyDynamicsPercent =
        rawDynamics > 25 || rawDynamics < -25 ? 0 : rawDynamics;

      // Дневной оборот в рублях (из столбца «Оборот»)
      const turnoverKey =
        config.QUOTES_COLUMN_TURNOVER ||
        config.QUOTES_COLUMN_TURNOVER_ALT1 ||
        config.QUOTES_COLUMN_TURNOVER_ALT2 ||
        config.QUOTES_COLUMN_TURNOVER_ALT3;
      const rawTurnover = row[turnoverKey];
      const volumeTodayRubRaw = this.parseValue(rawTurnover);
      const volumeTodayRub =
        volumeTodayRubRaw != null && volumeTodayRubRaw > 0
          ? volumeTodayRubRaw
          : undefined;

      // Дополнительные столбцы: Min/Max цена
      const minPrice = this.parseValue(row[config.QUOTES_COLUMN_MIN_PRICE]);
      const maxPrice = this.parseValue(row[config.QUOTES_COLUMN_MAX_PRICE]);

      // Рейтинги
      const ratingDynamic = this.parseValue(
        row[config.QUOTES_COLUMN_RATING_DYNAMIC],
      );
      const ratingVolume = this.parseValue(
        row[config.QUOTES_COLUMN_RATING_VOLUME],
      );
      const ratingTotal = this.parseValue(
        row[config.QUOTES_COLUMN_RATING_TOTAL],
      );

      // Позиция в диапазоне (%)
      const rangePosition = this.parseValue(
        row[config.QUOTES_COLUMN_RANGE_POSITION],
      );

      // Сигнал входа
      const entrySignal = String(
        row[config.QUOTES_COLUMN_ENTRY_SIGNAL] || '',
      ).trim();

      // Портфель
      const inPortfolio = String(row[config.QUOTES_COLUMN_IN_PORTFOLIO] || '')
        .trim()
        .toLowerCase()
        .includes('в портфеле');

      quotesMap[ticker] = {
        currentPrice,
        dailyDynamicsPercent,
        shortName: cleanName,
        volumeTodayRub,
        minPrice: minPrice > 0 ? minPrice : null,
        maxPrice: maxPrice > 0 ? maxPrice : null,
        ratingDynamic: ratingDynamic > 0 ? ratingDynamic : null,
        ratingVolume: ratingVolume > 0 ? ratingVolume : null,
        ratingTotal: ratingTotal > 0 ? ratingTotal : null,
        rangePosition:
          rangePosition > 0
            ? rangePosition > 1
              ? rangePosition
              : rangePosition * 100
            : null,
        entrySignal: entrySignal ? entrySignal : null,
        inPortfolio,
      };

      // Маппим название → тикер для fuzzy-поиска
      if (cleanName) {
        nameToTicker[cleanName.toUpperCase()] = ticker;
      }
    }

    // B25: число эмитентов = число строк с тикером в таблице акций
    const totalIssuersCount = Object.keys(quotesMap).length;
    for (const ticker of Object.keys(quotesMap)) {
      const entry = quotesMap[ticker];
      if (entry) entry.totalIssuersCount = totalIssuersCount;
    }

    // Сохраняем nameToTicker для fuzzy-поиска
    this.nameToTickerMap = nameToTicker;

    return quotesMap;
  }

  /**
   * Парсинг листа «Параметры» — инвестиционный профиль пользователя.
   *
   * Структура таблицы:
   *   - Инвестиционный горизонт: short / medium / long
   *   - Цель портфеля: income / growth / preservation
   *   - Риск-профиль: conservative / moderate / aggressive
   *   - Максимальная просадка, %: число
   *
   * Возвращает InvestorParams | null (если лист не найден)
   */
  public async parseInvestorParams(): Promise<InvestorParams | null> {
    await this.loadWorkbook();

    const sheetName = this.workbook?.SheetNames.find(
      (name) => name === config.PARAMS_SHEET_NAME,
    );
    if (!sheetName || !this.workbook) {
      console.warn(
        '⚠️ [INVESTOR_PARAMS] Лист «' +
          config.PARAMS_SHEET_NAME +
          '» не найден — используются параметры по умолчанию',
      );
      return null;
    }

    const sheet = this.workbook.Sheets[sheetName];
    if (!sheet || !sheet['!ref']) {
      console.warn('⚠️ [INVESTOR_PARAMS] Лист пуст');
      return null;
    }

    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet);
    const params: Record<string, unknown> = {};

    for (const row of rows) {
      const key = String(row['__EMPTY'] ?? '').trim();
      const value = row['__EMPTY_1'];
      if (key && value !== undefined) {
        params[key] = value;
      }
    }

    // Парсим горизонт
    const horizonRaw = String(
      params[config.PARAM_KEY_HORIZON] ?? '',
    ).toLowerCase();
    let horizon: 'short' | 'medium' | 'long' = 'medium';
    if (horizonRaw.includes('short') || horizonRaw.includes('краткосрочн'))
      horizon = 'short';
    else if (horizonRaw.includes('long') || horizonRaw.includes('долгосрочн'))
      horizon = 'long';

    // Парсим цель
    const goalRaw = String(params[config.PARAM_KEY_GOAL] ?? '').toLowerCase();
    let goal: 'income' | 'growth' | 'preservation' = 'growth';
    if (
      goalRaw.includes('income') ||
      goalRaw.includes('доход') ||
      goalRaw.includes('купо')
    )
      goal = 'income';
    else if (
      goalRaw.includes('preservation') ||
      goalRaw.includes('сохранен') ||
      goalRaw.includes('защит')
    )
      goal = 'preservation';

    // Парсим риск-профиль
    const riskRaw = String(params[config.PARAM_KEY_RISK] ?? '').toLowerCase();
    let riskProfile: 'conservative' | 'moderate' | 'aggressive' = 'moderate';
    if (
      riskRaw.includes('conservative') ||
      riskRaw.includes('консервативн') ||
      riskRaw.includes('низк')
    )
      riskProfile = 'conservative';
    else if (
      riskRaw.includes('aggressive') ||
      riskRaw.includes('агрессивн') ||
      riskRaw.includes('высок')
    )
      riskProfile = 'aggressive';

    // Парсим макс. просадку
    const maxDdRaw = params[config.PARAM_KEY_MAX_DD];
    let maxDrawdown = 20; // default
    if (typeof maxDdRaw === 'number') maxDrawdown = maxDdRaw;
    else if (typeof maxDdRaw === 'string') {
      const parsed = parseFloat(maxDdRaw.replace(',', '.'));
      if (!isNaN(parsed)) maxDrawdown = parsed;
    }

    return { horizon, goal, riskProfile, maxDrawdown };
  }

  /**
   * Нормализовать заголовок колонки: регистр, ё→е, точки и лишние пробелы.
   * «Дата выпл. куп.» и «Дата выплаты купона» должны сравниваться одинаково.
   */
  private normalizeHeaderLabel(value: string): string {
    return value
      .toLowerCase()
      .replace(/ё/g, 'е')
      .replace(/[.\s]+/g, ' ')
      .trim();
  }

  /**
   * Найти строку заголовков листа «Облигации».
   *
   * В файле пользователя заголовок стоит на ВТОРОЙ строке таблицы, поэтому
   * sheet_to_json без range принимал бы первую строку за шапку и все
   * заголовки превращались бы в __EMPTY. Ищем первую строку с ячейкой ISIN
   * в первых 10 строках.
   */
  private findBondsHeaderRow(sheet: Record<string, unknown>): number {
    const aoa = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      raw: true,
      blankrows: false,
    });
    const limit = Math.min(Array.isArray(aoa) ? aoa.length : 0, 10);
    for (let index = 0; index < limit; index++) {
      const row = aoa[index];
      if (!Array.isArray(row)) continue;
      if (
        row.some(
          (cell) =>
            String(cell ?? '')
              .trim()
              .toUpperCase() === 'ISIN',
        )
      ) {
        return index;
      }
    }
    return 0;
  }

  /** Найти строку заголовка листа «Акции» (первая строка с «Код инструмента»). */
  private findQuotesHeaderRow(sheet: Record<string, unknown>): number {
    const aoa = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      raw: true,
      blankrows: false,
    });
    const limit = Math.min(Array.isArray(aoa) ? aoa.length : 0, 10);
    for (let index = 0; index < limit; index++) {
      const row = aoa[index];
      if (!Array.isArray(row)) continue;
      if (
        row.some(
          (cell) =>
            String(cell ?? '')
              .trim()
              .toUpperCase() === 'КОД ИНСТРУМЕНТА',
        )
      ) {
        return index;
      }
    }
    return 0;
  }

  /** Найти ключ строки по вариантам заголовка (с нормализацией). */
  private resolveRowKey(
    row: Record<string, unknown>,
    variants: readonly string[],
    fuzzy?: (normalizedKey: string) => boolean,
  ): string | undefined {
    const keys = Object.keys(row);
    const normalized = new Map(
      keys.map((key) => [this.normalizeHeaderLabel(key), key]),
    );
    for (const variant of variants) {
      const found = normalized.get(this.normalizeHeaderLabel(variant));
      if (found) return found;
    }
    return fuzzy
      ? keys.find((key) => fuzzy(this.normalizeHeaderLabel(key)))
      : undefined;
  }

  /**
   * Проверка схемы листа «Облигации»: наличие обязательных колонок.
   *
   * Если набор колонок отличается от ожидаемого — выводит громкий лог
   * [SHEET_SCHEMA] с перечнем фактических заголовков.
   */
  private validateBondsSheetSchema(row: Record<string, unknown>): void {
    // Проверяем наличие хотя бы ОДНОЙ из альтернатив для каждой колонки
    const lastPriceFound =
      this.resolveRowKey(row, [
        config.BONDS_COLUMN_LAST_PRICE,
        config.BONDS_COLUMN_LAST_PRICE_ALT1,
      ]) !== undefined;
    const maturityDateFound =
      this.resolveRowKey(row, [
        config.BONDS_COLUMN_MATURITY_DATE,
        config.BONDS_COLUMN_MATURITY_DATE_ALT1,
        config.BONDS_COLUMN_MATURITY_DATE_ALT2,
      ]) !== undefined;

    const expectedKeys = [
      config.BONDS_COLUMN_INSTRUMENT,
      config.BONDS_COLUMN_ISIN,
      config.BONDS_COLUMN_YIELD,
      config.BONDS_COLUMN_NKD,
    ];

    const actualKeys = Object.keys(row);
    const missingKeys = expectedKeys.filter(
      (expected) => !this.resolveRowKey(row, [expected]),
    );
    if (!lastPriceFound) missingKeys.push(config.BONDS_COLUMN_LAST_PRICE);
    if (!maturityDateFound) missingKeys.push(config.BONDS_COLUMN_MATURITY_DATE);

    if (missingKeys.length > 0) {
      console.warn(
        '[SHEET_SCHEMA] Ожидаемые колонки не найдены в листе «' +
          config.BONDS_SHEET_NAME +
          '»:\n' +
          '  Ожидаются: ' +
          expectedKeys.join(', ') +
          '\n' +
          '  Фактически: ' +
          actualKeys.join(', ') +
          '\n' +
          '  Отсутствуют: ' +
          missingKeys.join(', '),
      );
    }
  }

  /**
   * Парсинг листа «Облигации» — полные рыночные данные по облигационным выпускам.
   *
   * Структура таблицы (динамический поиск заголовков):
   *   A: Инструмент
   *   B: ISIN / ISIN-код / Код ISIN / ISIN код
   *   C: Код инструмента (QUIK-тикер, у корпоративных = ISIN, у ОФЗ = SU29027RMFS8)
   *   D: Листинг
   *   E: Цена последняя
   *   F: Доходность
   *   G: Оборот
   *   H: Номинал / Номинальная стоимость / Nominal / Номинал облигации
   *   I: Размер купона
   *   J: Длительность купона
   *   K: Дата выплаты купона
   *   L: НКД
   *   M: Дата погашения
   *   N: Дюрация
   *
   * Возвращает Map<ISIN, BondReferenceData>
   */
  public async parseBondsSheet(): Promise<Map<string, BondReferenceData>> {
    // Кэш: парсим один раз за прогон, enriched данные сохраняются
    if (this.bondReferenceData.size > 0) {
      return this.bondReferenceData;
    }
    await this.loadWorkbook();
    const bondsMap = new Map<string, BondReferenceData>();

    const sheetName = this.workbook?.SheetNames.find(
      (name) => name === config.BONDS_SHEET_NAME,
    );
    if (!sheetName || !this.workbook) {
      console.warn(
        '⚠️ [BOND_REFERENCE] Лист «' + config.BONDS_SHEET_NAME + '» не найден',
      );
      return bondsMap;
    }

    const sheet = this.workbook.Sheets[sheetName];
    if (!sheet || !sheet['!ref']) {
      console.warn(
        '⚠️ [BOND_REFERENCE] Лист «' + config.BONDS_SHEET_NAME + '» пуст',
      );
      return bondsMap;
    }

    // Заголовок в файле пользователя — на второй строке таблицы.
    const headerRow = this.findBondsHeaderRow(sheet);
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
      range: headerRow,
    });

    // Schema-guard: проверяем первую непустую строку на наличие обязательных колонок.
    const firstDataRow = rows.find(
      (r) => r && typeof r === 'object' && Object.keys(r).length > 0,
    );
    if (firstDataRow) {
      this.validateBondsSheetSchema(firstDataRow);
    }
    let inactiveWithoutDate = 0;

    for (const row of rows) {
      // ISIN из любой из допустимых колонок (по вариантам заголовка)
      const isinKey = this.resolveRowKey(row, [
        config.BONDS_COLUMN_ISIN,
        config.BONDS_COLUMN_ISIN_ALT1,
        config.BONDS_COLUMN_ISIN_ALT2,
        config.BONDS_COLUMN_ISIN_ALT3,
      ]);
      const isin = String(isinKey ? row[isinKey] : '')
        .trim()
        .toUpperCase();
      if (!isin || isin.length < 10) continue;

      // P2: тикер QUIK — из колонки «Код инструмента» (если есть).
      // bondsMap будет доступен по ISIN и по тикеру QUIK (двойной ключ).
      const tickerKey = this.resolveRowKey(row, [
        config.BONDS_COLUMN_TICKER,
        config.BONDS_COLUMN_TICKER_ALT1,
      ]);
      const ticker = String(tickerKey ? row[tickerKey] : '')
        .trim()
        .toUpperCase();

      // Номинал из любой из допустимых колонок
      const nominal = this.parseNominalFromRow(row) ?? 0;

      // A: Инструмент
      const instrumentNameKey = this.resolveRowKey(row, [
        config.BONDS_COLUMN_INSTRUMENT,
      ]);
      const instrumentName = String(
        instrumentNameKey ? row[instrumentNameKey] : '',
      ).trim();

      // C: Листинг
      const listingKey = this.resolveRowKey(row, [config.BONDS_COLUMN_LISTING]);
      const listingLevel = String(listingKey ? row[listingKey] : '').trim();

      // D: Цена последняя (QUIK: «Цена послед.»)
      const lastPriceKey = this.resolveRowKey(row, [
        config.BONDS_COLUMN_LAST_PRICE,
        config.BONDS_COLUMN_LAST_PRICE_ALT1,
      ]);
      const lastPrice = lastPriceKey
        ? (this.parseValue(row[lastPriceKey]) ?? 0)
        : 0;

      // E: Доходность
      const yieldKey = this.resolveRowKey(row, [config.BONDS_COLUMN_YIELD]);
      const yield_ = yieldKey ? (this.parseValue(row[yieldKey]) ?? 0) : 0;

      // F: Оборот — пустая ячейка → undefined (trigger fallback), 0 → «нет торгов»
      const turnoverKey = this.resolveRowKey(row, [
        config.BONDS_COLUMN_TURNOVER,
      ]);
      const turnoverRaw = turnoverKey ? row[turnoverKey] : undefined;
      const turnover =
        turnoverRaw != null && String(turnoverRaw).trim() !== ''
          ? this.parseValue(turnoverRaw)
          : undefined;

      // H: Размер купона
      const couponAmountKey = this.resolveRowKey(row, [
        config.BONDS_COLUMN_COUPON_AMOUNT,
      ]);
      const couponAmount = couponAmountKey
        ? (this.parseValue(row[couponAmountKey]) ?? 0)
        : 0;

      // I: Длительность купона (дни)
      const couponPeriodKey = this.resolveRowKey(row, [
        config.BONDS_COLUMN_COUPON_PERIOD,
      ]);
      const couponPeriodDays = couponPeriodKey
        ? (this.parseValue(row[couponPeriodKey]) ?? 0)
        : 0;

      // J: Дата выплаты купона. Заголовок «Дата выпл. куп.» + вариации,
      // значение — дата Excel или строка ДД.ММ.ГГГГ.
      const couponDateKey = this.resolveRowKey(
        row,
        [
          config.BONDS_COLUMN_COUPON_DATE,
          config.BONDS_COLUMN_COUPON_DATE_ALT1,
          config.BONDS_COLUMN_COUPON_DATE_ALT2,
          config.BONDS_COLUMN_COUPON_DATE_ALT3,
        ],
        (key) =>
          key.includes('дата') && (key.includes('куп') || key.includes('выпл')),
      );
      const rawCouponDate = couponDateKey ? row[couponDateKey] : undefined;
      let nextCouponDate: Date | null = null;
      if (
        rawCouponDate !== undefined &&
        rawCouponDate !== null &&
        String(rawCouponDate).trim() !== ''
      ) {
        nextCouponDate = this.parseExcelDate(rawCouponDate);
      }

      if (!nextCouponDate) {
        // Пустая дата у неактивной бумаги (нулевые цена/доходность/купон) —
        // не ошибка маппинга: такие строки пропускаем пачкой, без шквала логов.
        const inactive = lastPrice === 0 && yield_ === 0 && couponAmount === 0;
        if (inactive) {
          inactiveWithoutDate++;
        } else {
          console.log(
            `[BOND_CARD] isin=${isin} nextCouponDate=not_in_excel ` +
              `reason=${rawCouponDate ? 'unparsed_value' : 'empty_cell'}`,
          );
        }
      }

      // K: НКД
      const nkdKey = this.resolveRowKey(row, [config.BONDS_COLUMN_NKD]);
      const nkd = nkdKey ? (this.parseValue(row[nkdKey]) ?? 0) : 0;

      // L: Дата погашения (QUIK: «Дата погашеия», «Погашение»)
      let maturityDate: Date | null = null;
      const rawMaturityDateKey = this.resolveRowKey(row, [
        config.BONDS_COLUMN_MATURITY_DATE,
        config.BONDS_COLUMN_MATURITY_DATE_ALT1,
        config.BONDS_COLUMN_MATURITY_DATE_ALT2,
      ]);
      const rawMaturityDate = rawMaturityDateKey
        ? row[rawMaturityDateKey]
        : undefined;
      if (
        rawMaturityDate !== undefined &&
        rawMaturityDate !== null &&
        rawMaturityDate !== ''
      ) {
        maturityDate = this.parseExcelDate(rawMaturityDate);
      }

      // M: Дюрация
      const durationKey = this.resolveRowKey(row, [
        config.BONDS_COLUMN_DURATION,
      ]);
      const duration = durationKey
        ? (this.parseValue(row[durationKey]) ?? 0)
        : 0;

      // N: Эмитент — ищем столбец по ключу, содержащему «Эмитент» или «Issuer»
      let issuer = '';
      for (const key of Object.keys(row)) {
        const keyLower = key.toLowerCase();
        if (
          keyLower.includes('эмитент') ||
          keyLower.includes('issuer') ||
          keyLower.includes('эмит')
        ) {
          issuer = String(row[key] || '').trim();
          break;
        }
      }

      // P1: предупреждение при дублировании ISIN — вторая запись перезапишет первую
      if (bondsMap.has(isin)) {
        const existing = bondsMap.get(isin);
        const hadDate =
          existing?.nextCouponDate !== null &&
          existing?.nextCouponDate !== undefined;
        console.warn(
          `[BOND_CARD] isin=${isin} дубликат в листе «Облигации»: ` +
            `перезапись (старый: ${existing?.instrumentName ?? '?'}, ` +
            `новый: ${instrumentName}), ` +
            `nextCouponDate=${hadDate ? 'была' : 'не было'} → ` +
            `${nextCouponDate ? 'будет' : 'останется пустой'}`,
        );
      }

      // P1: merge вместо перезаписи — non-null/non-empty поля первой записи
      // не затираются пустыми значениями второй.
      // Используем ?? для числовых полей (0 — валидное значение).
      const existingBond = bondsMap.get(isin);
      const isNew = !existingBond;
      const merged: BondReferenceData = {
        isin,
        nominal: isNew ? nominal : (existingBond!.nominal ?? nominal),
        source: 'EXCEL_BONDS',
        instrumentName: isNew
          ? instrumentName
          : existingBond!.instrumentName || instrumentName,
        listingLevel: isNew
          ? listingLevel
          : existingBond!.listingLevel || listingLevel,
        lastPrice: isNew ? lastPrice : (existingBond!.lastPrice ?? lastPrice),
        yield: isNew ? yield_ : (existingBond!.yield ?? yield_),
        turnover: isNew ? turnover : (existingBond!.turnover ?? turnover),
        couponAmount: isNew
          ? couponAmount
          : (existingBond!.couponAmount ?? couponAmount),
        couponPeriodDays: isNew
          ? couponPeriodDays
          : (existingBond!.couponPeriodDays ?? couponPeriodDays),
        nextCouponDate: isNew
          ? nextCouponDate
          : (existingBond!.nextCouponDate ?? nextCouponDate),
        nextCouponDateSource: isNew
          ? nextCouponDate
            ? 'EXCEL'
            : undefined
          : (existingBond!.nextCouponDateSource ??
            (nextCouponDate ? 'EXCEL' : undefined)),
        nkd: isNew ? nkd : (existingBond!.nkd ?? nkd),
        maturityDate: isNew
          ? maturityDate
          : (existingBond!.maturityDate ?? maturityDate),
        duration: isNew ? duration : (existingBond!.duration ?? duration),
        issuer: isNew ? issuer : existingBond!.issuer || issuer,
        asOfDate: null, // Дата актуальности определяется при загрузке книги
      };

      bondsMap.set(isin, merged);

      // P2: двойной ключ — дублируем entry по тикеру QUIK, если он отличается от ISIN
      if (ticker && ticker !== isin) {
        bondsMap.set(ticker, merged);
      }
    }

    if (inactiveWithoutDate > 0) {
      console.log(
        `[BOND_CARD] nextCouponDate=not_in_excel inactiveRows=${inactiveWithoutDate} ` +
          '(пустая дата у неактивных бумаг — не ошибка маппинга)',
      );
    }

    // Сохраняем в кэш
    this.bondReferenceData = bondsMap;

    // Обогащаем данные из MOEX (эмитенты, типы купонов и т.д.)
    await this.enrichBondsFromMoex(bondsMap);

    return bondsMap;
  }

  /**
   * Обогащение данных из Excel данными с MOEX ISS API.
   * Загружает эмитентов, типы купонов, частоту выплат и другие поля.
   */
  private async enrichBondsFromMoex(
    bondsMap: Map<string, BondReferenceData>,
  ): Promise<void> {
    try {
      const isins = Array.from(bondsMap.keys());
      if (isins.length === 0) return;

      console.log(
        `[BondEnrich] Загрузка данных с MOEX для ${isins.length} облигаций...`,
      );

      // Загружаем справочник с MOEX
      const { fetchBondCatalog } =
        await import('../../api/moex-api/bond-api.js');
      const catalog = await fetchBondCatalog();

      const moexMap = new Map<
        string,
        import('../../api/moex-api/bond-api.js').BondInfo
      >();

      if (catalog.length > 0) {
        // Основной путь: каталог загрузился — обогащаем все облигации
        for (const bond of catalog) {
          moexMap.set(bond.isin, bond);
        }
        await this.applyMoexEnrichment(bondsMap, moexMap);
      } else {
        // Fallback: каталог пустой (MOEX недоступен) — загружаем каждую
        // облигацию портфеля по отдельности через fetchBondByIsin
        console.warn(
          '[BondEnrich] ⚠️ MOEX каталог пуст — fallback на поштучную загрузку',
        );
        let enriched = 0;
        const portfolioIsins = Array.from(bondsMap.keys()).filter(
          (isin) => isin.startsWith('RU') || isin.startsWith('BYM'),
        );
        for (const isin of portfolioIsins) {
          try {
            const { fetchBondByIsin } =
              await import('../../api/moex-api/bond-api.js');
            const bondInfo = await fetchBondByIsin(isin);
            if (bondInfo) {
              const bond = bondsMap.get(isin);
              if (bond) {
                if (bondInfo.issuerName && !bond.issuer) {
                  bond.issuer = bondInfo.issuerName;
                }
                if (bondInfo.icbrrRating && !bond.icbrrRating) {
                  bond.icbrrRating = bondInfo.icbrrRating;
                }
                if (bondInfo.sector && !bond.sector) {
                  bond.sector = bondInfo.sector;
                }
                if (
                  bondInfo.floatSpreadPct != null &&
                  bondInfo.floatSpreadPct > 0 &&
                  bondInfo.floatSpreadPct <= 8
                ) {
                  bond.floatSpreadPct = bondInfo.floatSpreadPct;
                  enriched++;
                } else if (
                  bondInfo.floatSpreadPct != null &&
                  bondInfo.floatSpreadPct > 8
                ) {
                  // P1: отбрасываем мусорное значение (ставка купона вместо спреда)
                }
                if (bondInfo.floatIndex && !bond.floatIndex) {
                  bond.floatIndex = bondInfo.floatIndex;
                }
                if (bondInfo.hasOption && !bond.hasOption) {
                  bond.hasOption = bondInfo.hasOption;
                }
                if (bondInfo.callDate && !bond.callDate) {
                  bond.callDate = bondInfo.callDate;
                }
                if (bondInfo.hasAmortization && !bond.hasAmortization) {
                  bond.hasAmortization = bondInfo.hasAmortization;
                }
                if (
                  bondInfo.couponFrequency &&
                  bondInfo.couponFrequency > 0 &&
                  !bond.couponFrequency
                ) {
                  bond.couponFrequency = bondInfo.couponFrequency;
                }
                enriched++;
              }
            }
          } catch {
            // Ошибка одной бумаги не блокирует остальные
          }
        }
        console.log(
          `[BondEnrich] ✅ Fallback: обогащено ${enriched}/${portfolioIsins.length} облигаций`,
        );
      }
    } catch (error) {
      console.warn('[BondEnrich] ⚠️ Ошибка обогащения из MOEX:', error);
      // Не блокируем парсинг, если MOEX недоступен
    }
  }

  /**
   * Применяет обогащение из каталога MOEX к bondsMap.
   */
  private async applyMoexEnrichment(
    bondsMap: Map<string, BondReferenceData>,
    moexMap: Map<string, import('../../api/moex-api/bond-api.js').BondInfo>,
  ): Promise<void> {
    let enriched = 0;
    let matched = 0;

    for (const [isin, bond] of bondsMap) {
      const moex = moexMap.get(isin);
      if (moex) {
        matched++;

        // Обновляем эмитента из MOEX (самое важное)
        if (!bond.issuer && moex.issuerName) {
          bond.issuer = moex.issuerName;
        }

        // Дата купона: приоритет MOEX_ISS → EXCEL (NEXTCOUPON из каталога
        // достовернее Excel, который берётся из QUIK с задержкой).
        if (moex.nextCouponDate) {
          const parsed = parseCalendarDate(moex.nextCouponDate);
          if (parsed) {
            // Если Excel-даты нет — ставим MOEX_ISS
            // Если Excel-дата есть — оставляем MOEX_ISS (более свежая)
            const oldSource = bond.nextCouponDateSource;
            bond.nextCouponDate = parsed;
            bond.nextCouponDateSource = 'MOEX_ISS';
            enriched++;
            console.log(
              `[BOND_MOEX] isin=${bond.isin} nextCouponDate=${parsed.toISOString().slice(0, 10)} ` +
                `source: ${oldSource ?? 'none'} → MOEX_ISS`,
            );
          }
        } else if (bond.nextCouponDateSource !== 'MOEX_ISS') {
          // MOEX ISS не дал дату — логируем для отладки
          console.log(
            `[BOND_MOEX] isin=${bond.isin} nextCouponDate=none ` +
              `excelSource=${bond.nextCouponDateSource ?? 'none'}`,
          );
        }

        // Тип купона из каталога /securities.json не подтверждён:
        // COUPONPERIOD — число дней, а не тип. Подтверждение — ниже,
        // отдельным запросом description /iss/securities/{ISIN}.json.

        // Обновляем рейтинг МОEX
        if (!bond.icbrrRating && moex.icbrrRating) {
          bond.icbrrRating = moex.icbrrRating;
          enriched++;
        }

        // Обновляем сектор
        if (!bond.sector && moex.sector) {
          bond.sector = moex.sector;
          enriched++;
        }

        // Обновляем спред к КС (для флоатеров) с валидацией диапазона
        // P1: MOEX может возвращать ставку купона вместо спреда (напр. 12.49% для АЛРОСА1Р1)
        // Принимаем floatSpreadPct только если 0 < spread <= 8%
        if (
          moex.floatSpreadPct != null &&
          moex.floatSpreadPct > 0 &&
          moex.floatSpreadPct <= 8
        ) {
          bond.floatSpreadPct = moex.floatSpreadPct;
          enriched++;
        } else if (moex.floatSpreadPct != null && moex.floatSpreadPct > 8) {
          console.warn(
            `[BOND_SPREAD_VALIDATION] isin=${bond.isin} ` +
              `floatSpreadPct=${moex.floatSpreadPct}% > 8% — отбрасываем как мусорное значение ` +
              '(вероятно, это ставка купона, а не спред к КС)',
          );
        }

        // Обновляем базовый индекс
        if (!bond.floatIndex && moex.floatIndex) {
          bond.floatIndex = moex.floatIndex;
          enriched++;
        }

        // Обновляем опцион
        if (moex.hasOption && !bond.hasOption) {
          bond.hasOption = moex.hasOption;
          enriched++;
        }

        // Обновляем дату опциона
        if (moex.callDate && !bond.callDate) {
          bond.callDate = moex.callDate;
          enriched++;
        }

        // Обновляем амортизацию
        if (moex.hasAmortization && !bond.hasAmortization) {
          bond.hasAmortization = moex.hasAmortization;
          enriched++;
        }

        // Обновляем частоту купонов
        if (
          !bond.couponFrequency &&
          moex.couponFrequency &&
          moex.couponFrequency > 0
        ) {
          bond.couponFrequency = moex.couponFrequency;
          enriched++;
        }
      }
    }

    console.log(
      `[BondEnrich] ✅ Совпадений: ${matched}/${moexMap.size}, обновлено: ${enriched}`,
    );

    // P0: ОФЗ-фоллбэк для всех облигаций справочника (не только портфеля)
    // Если MOEX не дал couponType — определяем по серии SU-префикса
    let ofzFallbackCount = 0;
    const ofzSeriesConfig = PortfolioConfig.bondOfz.seriesByPrefix as Record<
      string,
      string
    >;
    for (const [key, bond] of bondsMap) {
      if (!bond.couponType || bond.couponType === 'UNKNOWN') {
        const seriesPrefix = key.slice(2, 4);
        const seriesType = ofzSeriesConfig[seriesPrefix];
        if (seriesType) {
          bond.couponType = seriesType as CouponType;
          bond.couponTypeSource = 'OFZ_SERIES_FALLBACK';
          bond.couponTypeRaw = `ОФЗ серии ${seriesPrefix}xx`;
          if (seriesType === 'FLOATER' && !bond.floatIndex) {
            bond.floatIndex = 'RUONIA';
          }
          if (!bond.icbrrRating) {
            bond.icbrrRating = 'AAA';
          }
          ofzFallbackCount++;
        }
      }
    }
    if (ofzFallbackCount > 0) {
      console.log(
        `[BondEnrich] ОФЗ-фоллбэк применён к ${ofzFallbackCount} облигациям справочника`,
      );
    }
  }

  /**
   * Безопасная конвертация значения Excel в Date.
   *
   * Делегирует единому парсеру календарных дат: он разбирает ДД.ММ.ГГГГ
   * явно (V8 иначе меняет местами месяц и день), Excel serial и ISO.
   * Все точки входа с датами из Excel обязаны идти через него.
   */
  private parseExcelDate(val: unknown): Date | null {
    return parseCalendarDate(val);
  }

  /**
   * Получить справочные данные по облигации по ISIN.
   */
  public getBondReference(isin: string): BondReferenceData | undefined {
    return this.bondReferenceData.get(isin.toUpperCase());
  }

  /**
   * Получить номинал облигации по ISIN из справочника.
   * Возвращает nominal или undefined, если не найден.
   */
  public getBondNominal(isin: string): number | undefined {
    const ref = this.bondReferenceData.get(isin.toUpperCase());
    if (ref && ref.nominal > 0) {
      return ref.nominal;
    }
    return undefined;
  }
  /**
   * Динамическое извлечение макроцелей и ликвидного кэша по текстовым маркерам
   * Если данные не найдены — выбрасывает ошибку
   */
  public async parseMacroGoals(): Promise<MacroGoals> {
    await this.loadWorkbook();
    let stocksPercent: number | undefined;
    let bondsPercent: number | undefined;

    // 1. Ищем целевые доли на листе «Цели»
    const goalsSheet = this.workbook?.Sheets[config.GOALS_SHEET_NAME];
    if (goalsSheet) {
      const rows =
        XLSX.utils.sheet_to_json<Record<string, unknown>>(goalsSheet);

      // Структура листа «Цели» — таблица с __EMPTY ключами
      // Нужно найти:
      // - Строку заголовков (где есть 'Акции', 'Облигации')
      // - Строку «Целевая доля активов, в %»
      let headerRowIndex = -1;
      let targetRowIndex = -1;
      let headerRow: Record<string, unknown> | undefined;

      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        if (!row) continue;
        const rowStr = Object.values(row)
          .map((v) => String(v ?? ''))
          .join(' ');

        // Ищем строку заголовков
        if (
          rowStr.includes('Акции') &&
          rowStr.includes('Облигации') &&
          headerRowIndex === -1
        ) {
          headerRowIndex = i;
          headerRow = row;
        }

        // Ищем строку «Целевая доля активов, в %»
        if (
          String(row['__EMPTY'] ?? '')
            .toLowerCase()
            .includes('целевая доля активов, в %')
        ) {
          targetRowIndex = i;
        }
      }

      // Если нашли целевую долю — парсим по индексам заголовков
      if (targetRowIndex >= 0 && headerRow) {
        const targetRow = rows[targetRowIndex];
        if (targetRow) {
          const headerKeys = Object.keys(headerRow);

          for (const key of headerKeys) {
            const headerVal = String(headerRow[key] ?? '').toLowerCase();
            if (headerVal.includes('акции') && key !== '__EMPTY') {
              const val = this.parseValue(targetRow[key]);
              if (val > 0 && val <= 1) {
                stocksPercent = val * 100;
              } else if (val > 1) {
                stocksPercent = val;
              }
            }
            if (headerVal.includes('облиг') && key !== '__EMPTY') {
              const val = this.parseValue(targetRow[key]);
              if (val > 0 && val <= 1) {
                bondsPercent = val * 100;
              } else if (val > 1) {
                bondsPercent = val;
              }
            }
          }
        }
      }

      // Fallback: старый поиск по строкам
      if (stocksPercent === undefined || bondsPercent === undefined) {
        for (const row of rows) {
          const key = String(
            row['Группа инструментов'] || row['Тип'] || '',
          ).toUpperCase();

          const val = this.parseValue(
            this.findColumnValue(row, ['Целевая доля', 'Процент', 'Доля']),
          );
          if (val === 0) continue;

          if (key.includes('АКЦИ')) {
            stocksPercent = val > 1 ? val : val * 100;
          }
          if (key.includes('ОБЛИГ')) {
            bondsPercent = val > 1 ? val : val * 100;
          }
        }
      }

      // Альтернативный поиск по строке «Целевая доля»
      if (stocksPercent === undefined || bondsPercent === undefined) {
        const targetRow = rows.find((row) => {
          const nameVal = this.findColumnValue(row, [
            'Группа инструментов',
            'Тип',
            'Наименование',
          ]);
          return (
            typeof nameVal === 'string' && nameVal.includes('Целевая доля')
          );
        });

        if (targetRow) {
          const bondsVal = this.parseValue(
            this.findColumnValue(targetRow, ['Облигации', 'Bonds']),
          );
          const stocksVal = this.parseValue(
            this.findColumnValue(targetRow, ['Акции', 'Stocks']),
          );

          if (stocksVal > 0 && stocksPercent === undefined) {
            stocksPercent = stocksVal > 1 ? stocksVal : stocksVal * 100;
          }
          if (bondsVal > 0 && bondsPercent === undefined) {
            bondsPercent = bondsVal > 1 ? bondsVal : bondsVal * 100;
          }
        }
      }
    }

    // 2. freeCash и totalBalance берём из листа «Отчет по сделкам»
    let freeCash: number | undefined;
    let totalBalance: number | undefined;
    let totalLiquidationValue: number | undefined;

    try {
      const summary = await this.parseTradesSummary();
      freeCash = summary.freeCash;
      totalBalance = summary.balanceValue;
      totalLiquidationValue = summary.marketValue;
      this.cachedTotalMarketValue = summary.marketValue;
      console.log(
        `[CASH_SOURCE_PARSE] Found in "Отчет по сделкам": freeCash=${freeCash} totalBalance=${totalBalance}`,
      );
    } catch {
      // Сводка не прочитана — freeCash/totalBalance останутся undefined
      // ниже будет QUIK fallback
    }

    // Fallback: если не нашли в «Отчете по сделкам», ищем в QUIK
    let cashSource: 'EXCEL' | 'QUIK' = 'EXCEL';
    if (freeCash === undefined || freeCash === 0) {
      freeCash = this.cachedFreeCashFromQuikSheet;
      cashSource = 'QUIK';
    }

    // Логируем источник кэша для отладки
    console.log(
      `[CASH_SOURCE] source=${cashSource} value=${Math.round(freeCash)}₽ ` +
        `(freeCash=${freeCash}, cachedQuik=${this.cachedFreeCashFromQuikSheet})`,
    );

    if (totalBalance === undefined || totalBalance === 0) {
      // Считаем как сумму ликвидационных стоимостей всех позиций из QUIK
      const quikSheet = this.workbook?.Sheets[config.QUIK_SHEET_NAME];
      if (quikSheet && quikSheet['!ref']) {
        const quikRows =
          XLSX.utils.sheet_to_json<Record<string, unknown>>(quikSheet);

        for (const row of quikRows) {
          const name = String(row['Инструмент'] || '').trim();

          if (
            !name ||
            config.EXCLUDED_ROW_KEYWORDS.some((kw) =>
              name.toUpperCase().includes(kw),
            )
          )
            continue;

          if (config.FREE_CASH_ROW_KEYWORDS.some((kw) => name === kw)) continue;

          // Пропускаем итоговые/служебные строки: у них нет позиции
          // (например, строка «15» / «Итог» с суммарной стоимостью).
          const position = this.parseValue(row['Позиция']);
          if (!isNaN(Number(name)) || position <= 0) continue;

          const liqCost = this.parseValue(
            row['Ликвидационная стоимость'] ||
              row['Стоимость'] ||
              row['Балансовая стоимость'],
          );

          if (liqCost === 0) {
            const liqPrice = this.parseValue(row['Ликвидационная цена']);
            const quantityKey = Object.keys(row).find((k) =>
              k.toUpperCase().includes('КОЛ'),
            );
            const quantity = quantityKey
              ? this.parseValue(row[quantityKey])
              : 0;
            totalBalance = (totalBalance || 0) + liqPrice * quantity;
          } else {
            totalBalance = (totalBalance || 0) + liqCost;
          }
        }
      }
    }

    // Рассчитываем totalLiquidationValue из QUIK (ликвидационная стоимость портфеля)
    if (totalLiquidationValue === undefined || totalLiquidationValue === 0) {
      const quikSheet = this.workbook?.Sheets[config.QUIK_SHEET_NAME];
      if (quikSheet && quikSheet['!ref']) {
        const quikRows =
          XLSX.utils.sheet_to_json<Record<string, unknown>>(quikSheet);

        for (const row of quikRows) {
          const name = String(row['Инструмент'] || '').trim();

          if (
            !name ||
            config.EXCLUDED_ROW_KEYWORDS.some((kw) =>
              name.toUpperCase().includes(kw),
            )
          )
            continue;

          if (config.FREE_CASH_ROW_KEYWORDS.some((kw) => name === kw)) continue;

          // Пропускаем итоговые/служебные строки: у них нет позиции
          // (например, строка «15» / «Итог» с суммарной стоимостью).
          const position = this.parseValue(row['Позиция']);
          if (!isNaN(Number(name)) || position <= 0) continue;

          const liqCost = this.parseValue(
            row['Ликвидационная стоимость'] ||
              row['Стоимость'] ||
              row['Балансовая стоимость'],
          );

          if (liqCost === 0) {
            const liqPrice = this.parseValue(row['Ликвидационная цена']);
            const quantityKey = Object.keys(row).find((k) =>
              k.toUpperCase().includes('КОЛ'),
            );
            const quantity = quantityKey
              ? this.parseValue(row[quantityKey])
              : 0;
            totalLiquidationValue =
              (totalLiquidationValue || 0) + liqPrice * quantity;
          } else {
            totalLiquidationValue = (totalLiquidationValue || 0) + liqCost;
          }
        }
      }
    }

    // 3. ВАЛИДАЦИЯ: все значения должны быть найдены в Excel
    if (stocksPercent === undefined) {
      throw new Error(
        'Не найдена целевая доля акций в листе «Цели». Укажите значение в столбце с ключевым словом "доля" или "Процент".',
      );
    }
    if (bondsPercent === undefined) {
      throw new Error(
        'Не найдена целевая доля облигаций в листе «Цели». Укажите значение в столбце с ключевым словом "доля" или "Процент".',
      );
    }
    if (freeCash === undefined || freeCash === 0) {
      throw new Error(
        'Не найден ликвидный кэш (свободные средства). ' +
          'Добавьте строку "Ликвидные средства" в лист «Отчет по сделкам» или "Рубль" в лист QUIK.',
      );
    }
    if (totalBalance === undefined || totalBalance === 0) {
      throw new Error(
        'Не удалось рассчитать totalBalance. ' +
          'Добавьте строку "Итого активов" в лист «Отчет по сделкам» или проверьте данные в QUIK.',
      );
    }

    return {
      totalBalance,
      totalLiquidationValue: totalLiquidationValue ?? 0,
      freeCash,
      cashSource,
      stocksPercent,
      bondsPercent,
      stocksDeficitRub: 0,
      bondsDeficitRub: 0,
      iisOrdersSum: this.cachedIisOrdersSum,
      brokerOrdersSum: this.cachedBrokerOrdersSum,
      activeOrdersListText: this.cachedActiveOrdersText,
    };
  }

  /**
   * Чтение нереализованной прибыли из листа QUIK — строка «Итог»,
   * столбец «Нереализованная прибыль».
   * НЕ вычислять! Читать из книги.
   * Столбец ищется ПО ЗАГОЛОВКУ (строка 1), строка — по значению первой колонки.
   */
  public async parseUnrealizedPnLFromBook(): Promise<number> {
    await this.loadWorkbook();
    if (!this.workbook) return 0;

    // 1. Найти QUIK-лист
    const quikSheetName = this.workbook.SheetNames.find(
      (n) => n === config.QUIK_SHEET_NAME,
    );
    if (!quikSheetName) {
      throw new Error(
        '[UNREALIZED] Не найден QUIK-лист для чтения нереализованной прибыли.',
      );
    }
    const sheet = this.workbook.Sheets[quikSheetName];
    if (!sheet || !sheet['!ref']) {
      throw new Error('[UNREALIZED] QUIK-лист пуст или не имеет диапазона.');
    }

    const range = XLSX.utils.decode_range(sheet['!ref']);

    // 2. Найти столбец «НЕРЕАЛИЗОВАННАЯ ПРИБЫЛЬ» по заголовку (строка 1)
    let targetCol = -1;
    let targetColLetter = '';
    for (let c = range.s.c; c <= range.e.c; c++) {
      const cell = sheet[XLSX.utils.encode_cell({ r: 0, c })];
      const header = cell?.v;
      if (typeof header === 'string') {
        const norm = header.trim().replace(/ё/g, 'е').toUpperCase();
        if (norm.includes('НЕРЕАЛИЗОВАН')) {
          targetCol = c;
          targetColLetter = XLSX.utils
            .encode_cell({ r: 0, c })
            .replace(/[0-9]/g, '');
          break;
        }
      }
    }

    if (targetCol < 0) {
      throw new Error(
        '[UNREALIZED] Столбец «Нереализованная прибыль» не найден в QUIK-листе — ' +
          'заголовок не найден ни в одной колонке строки 1.',
      );
    }

    // 3. Найти строку «Итог» в первой колонке (Инструмент)
    let totalRow = -1;
    for (let r = range.s.r + 1; r <= range.e.r; r++) {
      const cell = sheet[XLSX.utils.encode_cell({ r, c: 0 })];
      const name = cell?.v;
      if (typeof name === 'string') {
        const norm = name.trim().replace(/ё/g, 'е').toUpperCase();
        if (norm === 'ИТОГ') {
          totalRow = r;
          break;
        }
      }
    }

    if (totalRow < 0) {
      throw new Error(
        '[UNREALIZED] Строка «Итог» не найдена в первой колонке QUIK-листа.',
      );
    }

    // 4. Прочитать ячейку пересечения (Итог × Нереализованная прибыль)
    const totalCell =
      sheet[XLSX.utils.encode_cell({ r: totalRow, c: targetCol })];
    const totalValue = this.parseValue(totalCell?.v);

    console.log(
      '[UNREALIZED-TOTAL] column=' +
        targetColLetter +
        ' totalRow=' +
        totalRow +
        ' total=' +
        totalValue.toFixed(2),
    );

    // 5. Перекрёстная проверка: суммируем столбец по строкам инструментов
    // P2: исключаем строки с денежными средствами (Рубль1) из суммирования
    let sumUnrealized = 0;
    let rowsProcessed = 0;

    for (let r = range.s.r + 1; r < totalRow; r++) {
      // P2: пропускаем строки денежных средств — у них нет нереализованного PnL
      const nameCell = sheet[XLSX.utils.encode_cell({ r, c: 0 })];
      const name = String(nameCell?.v || '')
        .trim()
        .toUpperCase();
      const isCashRow = config.FREE_CASH_ROW_KEYWORDS.some((kw) =>
        name.includes(kw.toUpperCase()),
      );
      if (isCashRow) {
        continue;
      }

      const cell = sheet[XLSX.utils.encode_cell({ r, c: targetCol })];
      if (cell?.v !== undefined && cell?.v !== null) {
        const val = this.parseValue(cell.v);
        sumUnrealized += val;
        rowsProcessed++;
      }
    }

    console.log(
      '[UNREALIZED-SUM] sum=' +
        sumUnrealized.toFixed(2) +
        ' rows=' +
        rowsProcessed,
    );

    // 6. Проверка расхождения: суммируем все строки включая Рубль1 —
    // сумма обязана совпасть с «Итог» до копейки
    const diff = Math.abs(sumUnrealized - totalValue);
    if (diff > 0.01) {
      throw new Error(
        '[UNREALIZED] Расхождение сумм: столбец=' +
          sumUnrealized.toFixed(2) +
          '₽, Итог=' +
          totalValue.toFixed(2) +
          '₽, разница=' +
          diff.toFixed(2) +
          '₽',
      );
    }

    return totalValue;
  }

  /**
   * Чтение сводки «Отчет по сделкам» по точной карте ячеек B2:C16.
   * Итерация по координатам, сопоставление «ярлык из B → значение из C».
   * Непрочитанный ярлык → ошибка с названием строки.
   */
  public async parseTradesSummary(): Promise<config.TradesSummary> {
    await this.loadWorkbook();

    const sheet = this.workbook?.Sheets[config.TRADES_SHEET_NAME];
    if (!sheet || !sheet['!ref']) {
      throw new Error(
        `Не найден лист «${config.TRADES_SHEET_NAME}» для чтения сводки.`,
      );
    }

    const labelCol = config.TRADES_SHEET_LABEL_COLUMN; // 'B'
    const valueCol = config.TRADES_SHEET_VALUE_COLUMN; // 'C'
    const startRow = config.TRADES_SHEET_RANGE_START_ROW; // 2
    // P2: динамический endRow — ищем последнюю непустую строку в столбце B
    const sheetRange = XLSX.utils.decode_range(sheet['!ref']);
    const labelColIdx = XLSX.utils.decode_col(labelCol);
    let endRow = config.TRADES_SHEET_RANGE_END_ROW; // fallback: 16
    // sheetRange.e.r — последний 0-based индекс строки
    for (let r0 = sheetRange.e.r; r0 >= startRow - 1; r0--) {
      const cell = sheet[XLSX.utils.encode_cell({ r: r0, c: labelColIdx })];
      if (cell?.v !== undefined && String(cell.v).trim()) {
        endRow = r0 + 1; // конвертируем 0-based → 1-based
        break;
      }
    }

    // Определяем 0-based индексы столбцов
    const valueColIdx = XLSX.utils.decode_col(valueCol);

    // Карта: нормализованный ярлык → значение
    const labelMap = new Map<string, number>();
    const rawLabels: string[] = [];

    for (let r = startRow; r <= endRow; r++) {
      const labelCell =
        sheet[XLSX.utils.encode_cell({ r: r - 1, c: labelColIdx })];
      const valueCell =
        sheet[XLSX.utils.encode_cell({ r: r - 1, c: valueColIdx })];

      const labelRaw = labelCell?.v;
      if (labelRaw === undefined || labelRaw === null) {
        // Пустая строка в столбце B — пропускаем
        continue;
      }

      const labelRawStr = String(labelRaw).trim();
      if (!labelRawStr) {
        // Пустой ярлык (пустая строка) — пропускаем
        continue;
      }

      // Нормализация: Ё→Е + верхний регистр (toUpperCase НЕ заменяет Ё→Е)
      const labelNorm = labelRawStr.replace(/ё/g, 'е').toUpperCase();
      rawLabels.push(labelRawStr);

      const value = this.parseValue(valueCell?.v);
      labelMap.set(labelNorm, value);
    }

    // DEBUG: вывести все прочитанные ярлыки для диагностики
    console.log(
      '[TRADES-SUMMARY] Прочитано строк: ' +
        rawLabels.length +
        ' | Ярлыки: [' +
        rawLabels.join(', ') +
        ']',
    );
    console.log(
      '[TRADES-SUMMARY] labelMap: [' +
        [...labelMap.entries()].map(([k, v]) => `${k}=${v}`).join(', ') +
        ']',
    );

    // Извлекаем значения по ярлыкам
    const readLabels: string[] = [];

    const getOrFail = (labelConst: string, rowName: string): number => {
      // Нормализуем константу так же, как прочитанный ярлык
      const normConst = labelConst.replace(/ё/g, 'е').toUpperCase();
      const val = labelMap.get(normConst);
      if (val === undefined) {
        throw new Error(
          `Сводка: не прочитан ярлык «${rowName}» (ожидалось в столбце B, строка ${startRow}–${endRow}). ` +
            `Нормализованная константа: «${normConst}». Найдено ярлыков: ${[...labelMap.keys()].join(', ')}.`,
        );
      }
      readLabels.push(rowName);
      return val;
    };

    return {
      tradesCount: getOrFail(
        config.TRADES_LABEL_TRADE_COUNT,
        'Количество сделок',
      ),
      sumTransactions: getOrFail(
        config.TRADES_LABEL_SUM_TRANSACTIONS,
        'Сумма сделок',
      ),
      purchase: getOrFail(config.TRADES_LABEL_PURCHASE, 'Купля'),
      sale: getOrFail(config.TRADES_LABEL_SALE, 'Продажа'),
      difference: getOrFail(config.TRADES_LABEL_DIFFERENCE, 'Разница'),
      commission: getOrFail(config.TRADES_LABEL_COMMISSION, 'Комиссия'),
      balanceValue: getOrFail(
        config.TRADES_LABEL_BALANCE_VALUE,
        'Балансовая стоимость активов',
      ),
      freeCash: getOrFail(config.TRADES_LABEL_FREE_CASH, 'Ликвидные средства'),
      marketValue: getOrFail(
        config.TRADES_LABEL_MARKET_VALUE,
        'Рыночная стоимость активов',
      ),
      payouts: getOrFail(
        config.TRADES_LABEL_PAYOUTS,
        'Выплаты: реинвест + комиссии',
      ),
      resultWithoutPayout: getOrFail(
        config.TRADES_LABEL_RESULT_BEFORE_PAYOUT,
        'Результат без учёта выплат',
      ),
      cleanResult: getOrFail(
        config.TRADES_LABEL_CLEAN_RESULT,
        'Прибыль/Убыток',
      ),
      investedNet: getOrFail(
        config.TRADES_LABEL_INVESTED_NET,
        'Внесено своих средств',
      ),
      resultPercent: getOrFail(
        config.TRADES_LABEL_RESULT_PERCENT,
        'Доля результата, % от внесённых',
      ),
      growthToZero: getOrFail(
        config.TRADES_LABEL_GROWTH_TO_ZERO,
        'Рост до нуля, %',
      ),
      readLabels,
    };
  }

  /**
   * Динамический парсинг объема лично внесенных средств по имени категории
   * Если данные не найдены — выбрасывает ошибку
   */
  public async parseInvestedFunds(): Promise<{ totalNet: number }> {
    const summary = await this.parseTradesSummary();
    return { totalNet: summary.investedNet };
  }

  /**
   * Сквозной исторический анализ оборотов
   * Читает данные напрямую из ячеек Excel по названиям строк
   */
  public async parseHistoricalTradesAnalysis(): Promise<{
    tradesCount: number;
    totalPurchasesSum: number;
    totalSalesSum: number;
    totalWithdrawalsSum: number;
    totalDepositsSum: number;
    totalHistoricalCommission: number;
    marketValue: number;
    totalUnrealizedPnL: number;
    realizedPnL: number;
    profitC10: number;
    profitC11: number;
    totalPayouts: number;
    averageMonthlyDeposit: number;
    anomalousDepositsTotal: number;
    currentMonthDeposits: number;
    lastMonthDeposits: number;
    currentYearDeposits: number;
    lastYearDeposits: number;
    allDeposits: Array<{ value: number; date: Date }>;
    /** Выводы с датами из журнала «Средства» (для XIRR) */
    withdrawalsWithDates: Array<{ value: number; date: Date }>;
  }> {
    await this.loadWorkbook();

    // 1. Читаем сводку по точной карте B2:C16
    const summary = await this.parseTradesSummary();
    const totalPurchasesSum = summary.purchase;
    const totalSalesSum = summary.sale;
    const totalHistoricalCommission = summary.commission;
    const tradesCount = summary.tradesCount;
    const profitC10 = summary.cleanResult; // C13 — чистый итог
    const profitC11 = summary.cleanResult; // C13 — то же поле
    const totalPayouts = summary.payouts;
    const resultWithoutPayout = summary.resultWithoutPayout; // C12

    console.log(
      '[XLSX-PARSER] resultWithoutPayout(C12)=' +
        resultWithoutPayout +
        ' cleanResult(C13)=' +
        summary.cleanResult +
        ' payouts(C11)=' +
        summary.payouts +
        ' investedNet(C14)=' +
        summary.investedNet,
    );

    // 2. realizedPnL = C12 − unrealizedPnL (ЧИТАЕМ ИЗ КНИГИ, не вычисляем)
    const unrealizedPnL = await this.parseUnrealizedPnLFromBook();
    const realizedPnL = resultWithoutPayout - unrealizedPnL;

    // 3. Парсим таблицу "Денежные средства" для сумм ввода/вывода
    const cashFlow = await this.parseCashFlowSheet();
    const currentMonthDeposits = cashFlow.currentMonthDeposits;
    const lastMonthDeposits = cashFlow.lastMonthDeposits;
    const currentYearDeposits = cashFlow.currentYearDeposits;
    const lastYearDeposits = cashFlow.lastYearDeposits;
    const allDeposits = cashFlow.allDeposits;
    const withdrawalsWithDates = cashFlow.allWithdrawals;

    let totalWithdrawalsSum: number = 0;
    let totalDepositsSum: number = 0;

    if (cashFlow.totalWithdrawals > 0) {
      totalWithdrawalsSum = cashFlow.totalWithdrawals;
    }
    if (cashFlow.totalDeposits > 0) {
      totalDepositsSum = cashFlow.totalDeposits;
    }

    // 4. Определяем startDate — первый новый взнос после 23.12.2021
    const firstValidDepositDate = allDeposits.find(
      (d) => d.date > new Date(2021, 11, 23),
    );
    if (firstValidDepositDate) {
      this.startDate = firstValidDepositDate.date;
    } else {
      this.startDate = new Date();
    }

    // 5. Валидация: покупки и продажи обязаны быть
    if (totalPurchasesSum === 0) {
      throw new Error('Не удалось рассчитать объем покупок.');
    }
    if (totalSalesSum === 0) {
      throw new Error('Не удалось рассчитать объем продаж.');
    }

    // 6. Кэшируем payouts для гейта
    this.cachedTotalPayouts = totalPayouts;

    // Рассчитываем averageMonthlyDeposit и anomalousDepositsTotal
    // averageMonthlyDeposit = (totalDepositsSum - anomalousDepositsTotal) / months
    let anomalousDepositsTotal: number = 0;
    const monthsSinceStart = Math.max(
      1,
      Math.floor(
        (Date.now() - this.startDate.getTime()) / (30 * 24 * 60 * 60 * 1000),
      ),
    );

    // Считаем аномальные взносы: отклонение от среднего больше 2 стандартных отклонений
    if (allDeposits.length > 0) {
      const values = allDeposits.map((d) => d.value);
      const mean = values.reduce((sum, v) => sum + v, 0) / values.length;
      const variance =
        values.reduce((sum, v) => sum + Math.pow(v - mean, 2), 0) /
        values.length;
      const stdDev = Math.sqrt(variance);
      const threshold = mean + 2 * stdDev; // Аномальные — те, что больше среднего + 2σ

      for (const deposit of allDeposits) {
        if (deposit.value > threshold) {
          anomalousDepositsTotal += deposit.value;
        }
      }
    }

    const nonAnomalousDeposits = totalDepositsSum - anomalousDepositsTotal;
    const averageMonthlyDeposit = nonAnomalousDeposits / monthsSinceStart;

    // Если totalWithdrawalsSum не найден — считаем как 0
    if (totalWithdrawalsSum === undefined) totalWithdrawalsSum = 0;
    if (totalDepositsSum === undefined) totalDepositsSum = 0;

    return {
      tradesCount: tradesCount || 0,
      totalPurchasesSum,
      totalSalesSum,
      totalWithdrawalsSum,
      totalDepositsSum,
      totalHistoricalCommission: totalHistoricalCommission || 0,
      marketValue: summary.marketValue,
      totalUnrealizedPnL: unrealizedPnL,
      realizedPnL,
      profitC10,
      profitC11,
      totalPayouts,
      averageMonthlyDeposit: Math.round(averageMonthlyDeposit),
      anomalousDepositsTotal,
      currentMonthDeposits,
      lastMonthDeposits,
      currentYearDeposits,
      lastYearDeposits,
      allDeposits,
      withdrawalsWithDates: withdrawalsWithDates || [],
    };
  }

  private parseValue(val: unknown): number {
    if (typeof val === 'number') return val;
    if (typeof val === 'string') {
      // Заменяем русскую запятую на точку для десятичных дробей
      let normalized = val.replace(',', '.');
      // Удаляем пробелы (разделители тысяч) и символ рубля
      normalized = normalized
        .replace(/\s/g, '')
        .replace('₽', '')
        .replace('руб', '');
      const parsed = parseFloat(normalized);
      return isNaN(parsed) ? 0 : parsed;
    }
    return 0;
  }

  /**
   * Парсинг таблицы "Денежные средства" из Excel
   * Возвращает суммы по периодам + массив всех взносов для расчёта среднего
   * Таблица: строка 4 - заголовок, строка 5+ - данные
   * Столбцы: A=№, B=Дата, C=начальный, D=ввод, E=вывод, F=конечный
   */
  private async parseCashFlowSheet(): Promise<{
    totalDeposits: number;
    totalWithdrawals: number;
    currentMonthDeposits: number;
    lastMonthDeposits: number;
    currentYearDeposits: number;
    lastYearDeposits: number;
    allDeposits: Array<{ value: number; date: Date }>;
    /** Выводы с датами из журнала «Средства» (для XIRR) */
    allWithdrawals: Array<{ value: number; date: Date }>;
  }> {
    await this.loadWorkbook();
    if (!this.workbook)
      return {
        totalDeposits: 0,
        totalWithdrawals: 0,
        currentMonthDeposits: 0,
        lastMonthDeposits: 0,
        currentYearDeposits: 0,
        lastYearDeposits: 0,
        allDeposits: [],
        allWithdrawals: [],
      };

    // Ищем лист "Средства"
    const sheetName = this.workbook.SheetNames.find(
      (name) => name.toLowerCase() === 'средства',
    );

    if (!sheetName)
      return {
        totalDeposits: 0,
        totalWithdrawals: 0,
        currentMonthDeposits: 0,
        lastMonthDeposits: 0,
        currentYearDeposits: 0,
        lastYearDeposits: 0,
        allDeposits: [],
        allWithdrawals: [],
      };

    const sheet = this.workbook.Sheets[sheetName];
    if (!sheet || !sheet['!ref'])
      return {
        totalDeposits: 0,
        totalWithdrawals: 0,
        currentMonthDeposits: 0,
        lastMonthDeposits: 0,
        currentYearDeposits: 0,
        lastYearDeposits: 0,
        allDeposits: [],
        allWithdrawals: [],
      };

    const range = XLSX.utils.decode_range(sheet['!ref']);

    let totalDeposits = 0;
    let totalWithdrawals = 0;
    let currentMonthDeposits = 0;
    let lastMonthDeposits = 0;
    let currentYearDeposits = 0;
    let lastYearDeposits = 0;
    const allDeposits: Array<{ value: number; date: Date }> = [];
    const allWithdrawals: Array<{ value: number; date: Date }> = [];

    // Календарные даты листа — UTC-полночь, поэтому и «сегодня» берём в UTC,
    // чтобы сравнение года/месяца не зависело от часового пояса машины.
    const now = new Date();
    const currentYear = now.getUTCFullYear();
    const currentMonth = now.getUTCMonth();
    const lastMonth = currentMonth === 0 ? 11 : currentMonth - 1;
    const lastMonthYear = currentMonth === 0 ? currentYear - 1 : currentYear;

    // P2: ищем ПОСЛЕДНЕЕ вхождение "Итог" — первое может быть промежуточным
    let lastTotalRow = -1;
    for (let r = range.s.r; r <= range.e.r; r++) {
      const cellA = sheet[XLSX.utils.encode_cell({ r, c: 0 })];
      if (!cellA) continue;

      const cellText = String(cellA.v || '')
        .trim()
        .toLowerCase();
      if (cellText === 'итог' || cellText === 'итого') {
        lastTotalRow = r;
      }
    }
    if (lastTotalRow >= 0) {
      const cellD = sheet[XLSX.utils.encode_cell({ r: lastTotalRow, c: 3 })]; // ввод средств
      const cellE = sheet[XLSX.utils.encode_cell({ r: lastTotalRow, c: 4 })]; // вывод средств
      totalDeposits = this.parseValue(cellD?.v || 0);
      totalWithdrawals = this.parseValue(cellE?.v || 0);
    }

    // Суммируем по периодам из всех строк с 5-й (индекс 4)
    for (let r = 4; r <= range.e.r; r++) {
      const cellA = sheet[XLSX.utils.encode_cell({ r, c: 0 })]; // №
      const cellB = sheet[XLSX.utils.encode_cell({ r, c: 1 })]; // Дата
      const cellD = sheet[XLSX.utils.encode_cell({ r, c: 3 })]; // ввод средств

      if (!cellA || !cellB) continue;

      // Пропускаем заголовки (строки с текстом в столбце A)
      const rowNum = cellA.v;
      if (typeof rowNum !== 'number' || rowNum < 1) continue;

      const dateVal = cellB.v;
      if (!dateVal) continue;

      // Единый парсер: Excel serial, ДД.ММ.ГГГГ, ISO. Свой разбор здесь
      // повторял ошибку V8 «11.02.2027 → 2 ноября».
      const parsedDate = parseCalendarDate(dateVal);
      if (!parsedDate) continue;

      const depositVal = this.parseValue(cellD?.v || 0);

      // Сохраняем все взносы для расчёта среднего и аномалий
      if (depositVal > 0) {
        allDeposits.push({ value: depositVal, date: parsedDate });
      }

      // Считаем выводы с датами (столбец E — индекс 4)
      const withdrawalCell = sheet[XLSX.utils.encode_cell({ r, c: 4 })];
      const withdrawalVal = this.parseValue(withdrawalCell?.v || 0);
      if (withdrawalVal > 0) {
        allWithdrawals.push({ value: withdrawalVal, date: parsedDate });
      }

      if (
        parsedDate.getUTCFullYear() === currentYear &&
        parsedDate.getUTCMonth() === currentMonth
      ) {
        currentMonthDeposits += depositVal;
      } else if (
        parsedDate.getUTCFullYear() === lastMonthYear &&
        parsedDate.getUTCMonth() === lastMonth
      ) {
        lastMonthDeposits += depositVal;
      }
      if (parsedDate.getUTCFullYear() === currentYear) {
        currentYearDeposits += depositVal;
      } else if (parsedDate.getUTCFullYear() === currentYear - 1) {
        lastYearDeposits += depositVal;
      }
    }

    return {
      totalDeposits,
      totalWithdrawals,
      currentMonthDeposits,
      lastMonthDeposits,
      currentYearDeposits,
      lastYearDeposits,
      allDeposits,
      allWithdrawals,
    };
  }

  /**
   * Парсинг целевой доли с различением undefined и 0.
   *
   *   undefined / null / '' → undefined (target не указан в Excel)
   *   0 → 0 (target явно равен нулю → EXIT)
   *   15 → 15 (обычная целевая доля)
   */
  private parseOptionalTargetPercent(val: unknown): number | undefined {
    if (val === undefined || val === null) return undefined;
    if (typeof val === 'number') {
      // NaN → undefined, 0 → 0 (EXIT)
      if (isNaN(val)) return undefined;
      // P2: конвертируем дробь в процент: 0.15 → 15
      // 0 остаётся 0, 15 остаётся 15
      if (val > 0 && val <= 1) {
        return Math.round(val * 100 * 100) / 100;
      }
      return val;
    }
    if (typeof val === 'string') {
      const trimmed = val.trim();
      if (trimmed === '') return undefined;
      const normalized = trimmed.replace(',', '.');
      const parsed = parseFloat(normalized);
      if (isNaN(parsed)) return undefined;
      // P2: конвертируем дробь в процент: "0.15" → 15
      if (parsed > 0 && parsed <= 1) {
        return Math.round(parsed * 100 * 100) / 100;
      }
      return parsed;
    }
    return undefined;
  }

  /**
   * Поиск значения в строке Excel по нескольким возможным именам столбцов.
   * Возвращает значение первого найденного столбца или undefined.
   * Поддерживает case-insensitive поиск.
   * НЕ использует __EMPTY fallback — это для реальных заголовков.
   */
  private findColumnValue(
    row: Record<string, unknown>,
    columnNames: string[],
  ): unknown {
    for (const name of columnNames) {
      if (row[name] !== undefined && row[name] !== null) {
        return row[name];
      }
    }
    // Case-insensitive поиск по ключам
    const rowKeys = Object.keys(row);
    for (const name of columnNames) {
      const found = rowKeys.find(
        (k) => k.toLowerCase().trim() === name.toLowerCase().trim(),
      );
      if (found && row[found] !== undefined && row[found] !== null) {
        return row[found];
      }
    }
    // Частичное совпадение: ищем ключ, содержащий name
    for (const name of columnNames) {
      const found = rowKeys.find((k) =>
        k.toLowerCase().includes(name.toLowerCase()),
      );
      if (found && row[found] !== undefined && row[found] !== null) {
        return row[found];
      }
    }
    // Больше нет fallback — возвращаем undefined если заголовки не найдены
    return undefined;
  }

  /**
   * Парсинг булева значения из Excel-колонки по нескольким возможным именам.
   * Поддерживает: true/false, 1/0, TRUE/FALSE, да/нет, yes/no
   * Default: false если колонка отсутствует.
   */
  private parseBooleanColumn(
    row: Record<string, unknown>,
    columnNames: string[],
  ): boolean {
    const val = this.findColumnValue(row, columnNames);
    return this.parseBooleanValue(val);
  }

  /**
   * Безопасный парсинг булева значения.
   */
  private parseBooleanValue(val: unknown): boolean {
    if (typeof val === 'boolean') return val;
    if (typeof val === 'number') return val === 1;
    if (typeof val !== 'string') return false;

    const normalized = val.trim().toLowerCase();
    const trueValues = ['true', '1', 'да', 'yes', 'y'];
    const falseValues = ['false', '0', 'нет', 'no', 'n'];

    if (trueValues.includes(normalized)) return true;
    if (falseValues.includes(normalized)) return false;

    return false;
  }

  /**
   * Динамический поиск колонки «Номинал» в строке Excel.
   * Возвращает значение номинала или undefined, если колонка отсутствует.
   *
   * Приоритет колонок:
   *   1. Номинал облигации (ваш новый столбец)
   *   2. Номинал облигации, руб
   *   3. Номинал
   */
  private parseNominalFromRow(
    row: Record<string, unknown>,
  ): number | undefined {
    // Проверяем наличие значения в каждой колонке (не используем ||, чтобы отличить 0 от undefined)
    const val =
      row['Номинал облигации'] ??
      row['Номинал облигации, руб'] ??
      row['Номинал'];

    if (val === undefined || val === null || val === '') return undefined;
    // Excel может содержать текстовую заглушку вместо номинала.
    if (typeof val === 'string' && /данные\s+не\s+найдены/i.test(val)) {
      return undefined;
    }

    const nominal = this.parseValue(val);
    return nominal > 0 ? nominal : undefined;
  }

  /**
   * Определение priceUnit для актива.
   * Для облигаций (assetType === 'О'):
   *   - nominal известен → 'PERCENT_OF_NOMINAL'
   *   - nominal неизвестен → 'UNKNOWN'
   * Для остальных (акции, ETF) → 'RUB'
   */
  public determinePriceUnit(
    assetType: string,
    nominal: number | undefined,
  ): PriceUnit {
    const isBond = assetType === 'О' || assetType === 'Облигация';
    if (!isBond) return 'RUB';
    if (nominal !== undefined && nominal > 0) return 'PERCENT_OF_NOMINAL';
    return 'UNKNOWN';
  }

  /**
   * Очистка кэша и освобождение памяти.
   *
   * XLSX (SheetJS) загружает ВЕСЬ файл в RAM (~50-300 МБ).
   * После парсинга нужно освободить workbook, чтобы не держать память.
   * bondReferenceData НЕ очищается — данные нужны для AI-контекста.
   * Вызывается после завершения всех операций с парсером.
   */
  public cleanup(): void {
    this.workbook = null;
    this.cachedActiveOrdersText = 'Заявки отсутствуют';
    this.cachedIisOrdersSum = 0;
    this.cachedBrokerOrdersSum = 0;
    this.cachedFreeCashFromQuikSheet = 0;
    this.parsedActiveOrders = [];
    this.nameToTickerMap = {};
    // bondReferenceData НЕ очищается — BondMarketData передаётся в AI
    console.log('[XlsxParser] 🧹 Кэш очищен, workbook освобождён');
  }
}
