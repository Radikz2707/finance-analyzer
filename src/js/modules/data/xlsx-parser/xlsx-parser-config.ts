/**
 * Конфигурация парсера Excel.
 *
 * Содержит ТОЛЬКО пути к файлам, имена листов и ключевые слова для поиска данных.
 * ВСЕ числовые значения должны браться из Excel-файла — никаких fallback-чисел.
 * Если данные не найдены — выбрасывается ошибка.
 */

// ─── Пути и имена ───────────────────────────────────────────────────────────

/** Путь к Excel-файлу с данными портфеля QUIK */
export const EXCEL_FILE_PATH = process.env.EXCEL_FILE_PATH || '';

/** Имя листа Excel с текущими позициями портфеля */
export const QUIK_SHEET_NAME = 'QUIK';

/** Имя листа Excel с целевыми долями активов */
export const GOALS_SHEET_NAME = 'Цели';

/** Имя листа Excel с историей сделок */
export const TRADES_SHEET_NAME = 'Отчет по сделкам';

/** Имя листа Excel с котировками всех акций Московской биржи */
export const QUOTES_SHEET_NAME = 'Акции';

/** Имя листа Excel со справочником облигаций (ISIN + номинал) */
export const BONDS_SHEET_NAME = 'Облигации';

/** Имя листа Excel с параметрами инвестора */
export const PARAMS_SHEET_NAME = 'Параметры';

/** Варианты имён колонки ISIN в листе «Облигации» */
export const BONDS_COLUMN_ISIN = 'ISIN';
export const BONDS_COLUMN_ISIN_ALT1 = 'ISIN-код';
export const BONDS_COLUMN_ISIN_ALT2 = 'Код ISIN';
export const BONDS_COLUMN_ISIN_ALT3 = 'ISIN код';

/** Варианты имён колонки «Код инструмента» (QUIK-тикер) в листе «Облигации» */
export const BONDS_COLUMN_TICKER = 'Код инструмента';
export const BONDS_COLUMN_TICKER_ALT1 = 'Код';

/** Варианты имён колонки номинала в листе «Облигации» */
export const BONDS_COLUMN_NOMINAL = 'Номинал';
export const BONDS_COLUMN_NOMINAL_ALT1 = 'Номинальная стоимость';
export const BONDS_COLUMN_NOMINAL_ALT2 = 'Nominal';
export const BONDS_COLUMN_NOMINAL_ALT3 = 'Номинал облигации';

// ─── Столбцы листа «Облигации» A:M (рыночные данные) ────────────────────────
// Столбец A
export const BONDS_COLUMN_INSTRUMENT = 'Инструмент';
// Столбец B (ISIN — уже определён выше)
// Столбец C
export const BONDS_COLUMN_LISTING = 'Листинг';
// Столбец D — «Цена последняя» + алиасы QUIK (опечатки)
export const BONDS_COLUMN_LAST_PRICE = 'Цена последняя';
export const BONDS_COLUMN_LAST_PRICE_ALT1 = 'Цена послед.';
// Столбец E
export const BONDS_COLUMN_YIELD = 'Доходность';
// Столбец F
export const BONDS_COLUMN_TURNOVER = 'Оборот';
// Столбец G (Номинал — уже определён выше)
// Столбец H
export const BONDS_COLUMN_COUPON_AMOUNT = 'Размер купона';
// Столбец I
export const BONDS_COLUMN_COUPON_PERIOD = 'Длительность купона';
// Столбец J — заголовок в файле пользователя «Дата выпл. куп.»
export const BONDS_COLUMN_COUPON_DATE = 'Дата выпл. куп.';
export const BONDS_COLUMN_COUPON_DATE_ALT1 = 'Дата выплаты купона';
export const BONDS_COLUMN_COUPON_DATE_ALT2 = 'Следующий купон';
export const BONDS_COLUMN_COUPON_DATE_ALT3 = 'Дата следующего купона';
// Столбец K
export const BONDS_COLUMN_NKD = 'НКД';
// Столбец L — «Дата погашения» + алиасы QUIK (опечатка «погашеия», сокращение «Погашение»)
export const BONDS_COLUMN_MATURITY_DATE = 'Дата погашения';
export const BONDS_COLUMN_MATURITY_DATE_ALT1 = 'Дата погашеия';
export const BONDS_COLUMN_MATURITY_DATE_ALT2 = 'Погашение';
// Столбец M
export const BONDS_COLUMN_DURATION = 'Дюрация';

// Столбец N
export const BONDS_COLUMN_ISSUER = 'Эмитент';
export const BONDS_COLUMN_ISSUER_ALT1 = 'Наименование эмитента';
export const BONDS_COLUMN_ISSUER_ALT2 = 'Issuer';

// Столбцы листа "Акции" — левая таблица (сырые данные из QUIK)
export const QUOTES_COLUMN_INSTRUMENT = 'Инструмент';
export const QUOTES_COLUMN_TICKER = 'Код инструмента';
export const QUOTES_COLUMN_TICKER_ALT = 'Код';
export const QUOTES_COLUMN_CURRENT_PRICE = 'Цена';
export const QUOTES_COLUMN_DAILY_DYNAMICS = 'Динамика';
export const QUOTES_COLUMN_DAILY_DYNAMICS_ALT = 'Изменение';
export const QUOTES_COLUMN_TURNOVER = 'Оборот';
export const QUOTES_COLUMN_TURNOVER_ALT1 = 'Оборот, руб';
export const QUOTES_COLUMN_TURNOVER_ALT2 = 'Оборот, руб.';
export const QUOTES_COLUMN_TURNOVER_ALT3 = 'Оборот за день';

// Столбцы листа "Акции" — расширенные данные (правая часть таблицы)
export const QUOTES_COLUMN_MIN_PRICE = 'Мин. цена';
export const QUOTES_COLUMN_MAX_PRICE = 'Макс. цена';
export const QUOTES_COLUMN_RATING_DYNAMIC = 'Рейтинг по динамике';
export const QUOTES_COLUMN_RATING_VOLUME = 'Рейтинг по объему';
export const QUOTES_COLUMN_RATING_TOTAL = 'Общий рейтинг';
export const QUOTES_COLUMN_RANGE_POSITION = 'Позиция в диапазоне';
export const QUOTES_COLUMN_ENTRY_SIGNAL = 'Сигнал входа';
export const QUOTES_COLUMN_IN_PORTFOLIO = 'Портфель';

// ─── Ключевые слова для поиска строк ────────────────────────────────────────

/** Набор ключевых слов для поиска строки «Рубль / Ликвидный кэш» в листе QUIK */
export const FREE_CASH_ROW_KEYWORDS = ['Рубль1', 'Рубль'];

/** Набор ключевых слов для фильтрации служебных строк в листе QUIK */
export const EXCLUDED_ROW_KEYWORDS = [
  'ИТОГО',
  'ИТОГ',
  'БАЛАНС',
  'ДОЛЯ АКЦИЙ',
  'ДОЛЯ ОБЛИГА',
  'РУБЛЬ',
];

/** Набор ключевых слов для поиска строки «Вложенные средства» */
export const INVESTED_FUNDS_KEYWORDS = [
  'ВНЕСЕНО',
  'ВЛОЖЕН',
  'ВНЕШН',
  'СРЕДСТВ',
  'ВНЕС',
  'ВЛОЖЕННЫХ СРЕДСТВ',
  'ЛИЧНО ВНЕСЕНО',
];

/** Набор ключевых слов для поиска объёма покупок */
export const PURCHASES_KEYWORDS = ['КУПЛЯ', 'ПОКУПК'];

/** Набор ключевых слов для поиска объёма продаж */
export const SALES_KEYWORDS = ['ПРОДАЖ'];

/** Набор ключевых слов для поиска комиссий */
export const COMMISSION_KEYWORDS = ['КОМИССИ'];

/** Набор ключевых слов для поиска количества сделок */
export const TRADES_COUNT_KEYWORDS = ['КОЛИЧЕСТВО СДЕЛОК', 'ВСЕГО СДЕЛОК'];

/** Набор ключевых слов для поиска строки прибыли/убытка C10 */
export const PROFIT_C10_KEYWORDS = ['ТЕКУЩАЯ', 'ПРИБЫЛЬ (УБЫТОК)'];

/** Набор ключевых слов для поиска общей оценки активов */
export const TOTAL_BALANCE_KEYWORDS = [
  'ИТОГО АКТИВОВ',
  'ОЦЕНКА ПОРТФЕЛЯ',
  'СТОИМОСТЬ ПОРТФЕЛЯ',
  'ОЦЕНКА АКТИВОВ',
  'АКТИВОВ',
  'ВСЕГО АКТИВОВ',
];

/** Набор ключевых слов для поиска ликвидного кэша */
export const FREE_CASH_KEYWORDS = ['ЛИКВИДН', 'СВОБОДН', 'КАШ', 'БАЛАНС'];

/** Ключевое слово для поиска строки «Целевая доля» на листе «Цели» */
export const TARGET_SHARE_ROW_KEYWORD = 'Целевая доля';

// ─── Ключи столбцов для поиска значений ─────────────────────────────────────

/** Набор альтернативных имён столбцов со значениями в рублях */
export const VALUE_COLUMN_KEYS = ['Сумма', 'Значение', 'C'];

/** Столбец с количеством позиций (ищет по подстроке «КОЛ» в имени) */
export const QUANTITY_COLUMN_SEARCH_KEY = 'КОЛ';

// ─── Столбцы листа QUIK ────────────────────────────────────────────────────

export const QUIK_COLUMN_INSTRUMENT = 'Инструмент';
export const QUIK_COLUMN_TICKER = 'Код инструмента';
export const QUIK_COLUMN_TICKER_ALT1 = 'Код инструмента';
export const QUIK_COLUMN_TICKER_ALT2 = 'Код';
export const QUIK_COLUMN_ASSET_TYPE = 'Вид активов';
export const QUIK_COLUMN_ASSET_TYPE_ALT = 'Тип';
export const QUIK_COLUMN_LIQ_PERCENT =
  '%, активов, по ликвидационной стоимости';
export const QUIK_COLUMN_LIQ_PERCENT_ALT = 'Доля';
export const QUIK_COLUMN_BAL_PERCENT = '%, активов, по балансовой стоимости';
export const QUIK_COLUMN_TARGET_PCT = 'Target Percent';
export const QUIK_COLUMN_TARGET_PCT_ALT1 = 'Целевая доля, %';
export const QUIK_COLUMN_NKD = 'НКД';
export const QUIK_COLUMN_NKD_ALT = 'Накопленный купон';
export const QUIK_COLUMN_COUPON_RATE = 'Купон, %';
export const QUIK_COLUMN_COUPON_RATE_ALT = 'Ставка купона';
export const QUIK_COLUMN_BALANCE_PRICE = 'Балансовая цена';
export const QUIK_COLUMN_LIQ_PRICE = 'Ликвидационная цена';
export const QUIK_COLUMN_DYNAMICS = 'Динамика актива';
export const QUIK_COLUMN_UNREALIZED_PROFIT = 'Нереализованная прибыль';
export const QUIK_COLUMN_COST = 'Стоимость';
export const QUIK_COLUMN_LIQ_COST = 'Ликвидационная стоимость';
export const QUIK_COLUMN_BAL_COST = 'Балансовая стоимость';

// Ключи столбцов параметров инвестора (лист «Параметры»)
export const PARAM_KEY_HORIZON = 'Инвестиционный горизонт';
export const PARAM_KEY_GOAL = 'Цель портфеля';
export const PARAM_KEY_RISK = 'Риск-профиль';
export const PARAM_KEY_MAX_DD = 'Максимальная просадка, %';

// Тикеры, которые считаются «Ядром» портфеля (Core)
export const CORE_TICKERS: string[] = [
  'SBER',
  'GAZP',
  'LKOH',
  'ROSN',
  'VTBR',
  'MGNT',
  'TATN',
  'ALRS',
  'GMKN',
  'SNGS',
  'FESK',
  'MTLR',
  'CHMF',
  'NLMK',
  'MAGN',
  'PHOR',
  'RSTI',
  'AFLT',
  'HYES',
  'MOEX',
  'SBGB',
  'TCSG',
  'BRSB',
  'EAST',
  'SBERP',
  'GAZPM',
  'ROSNP',
  'VTBRP',
  'TATNP',
];

// Столбцы для флагов позиций (опциональные)
export const QUIK_COLUMN_HOLD_ONLY = 'Hold Only';
export const QUIK_COLUMN_HOLD_ONLY_ALT1 = 'Запрет на продажу';
export const QUIK_COLUMN_HOLD_ONLY_ALT2 = 'hold_only';
export const QUIK_COLUMN_HOLD_ONLY_ALT3 = 'holdonly';

export const QUIK_COLUMN_EXCLUDE_STOCK_POOL = 'Exclude From Stock Pool';
export const QUIK_COLUMN_EXCLUDE_STOCK_POOL_ALT1 = 'Исключить из stock pool';
export const QUIK_COLUMN_EXCLUDE_STOCK_POOL_ALT2 = 'exclude_from_stock_pool';
export const QUIK_COLUMN_EXCLUDE_STOCK_POOL_ALT3 = 'excludestockpool';

// ─── Ключи столбцов для чтения сводки «Отчет по сделкам» ──────────────────

/** Столбец с ярлыками (строка 2-16) в листе «Отчет по сделкам» */
export const TRADES_SHEET_LABEL_COLUMN = 'B';

/** Столбец со значениями (рядом с ярлыками) в листе «Отчет по сделкам» */
export const TRADES_SHEET_VALUE_COLUMN = 'C';

/** Диапазон строк для чтения сводки: B2:C16 */
export const TRADES_SHEET_RANGE_START_ROW = 2;
export const TRADES_SHEET_RANGE_END_ROW = 16;

// Ключевые слова для поиска ярлыков в столбце B (нормализованные, верхний регистр)
/** Имя строки сводки: «Количество сделок» */
export const TRADES_LABEL_TRADE_COUNT = 'КОЛИЧЕСТВО СДЕЛОК';

/** Имя строки сводки: «Купля» */
export const TRADES_LABEL_PURCHASE = 'КУПЛЯ';

/** Имя строки сводки: «Продажа» */
export const TRADES_LABEL_SALE = 'ПРОДАЖА';

/** Имя строки сводки: «Комиссия» */
export const TRADES_LABEL_COMMISSION = 'КОМИССИЯ';

/** Имя строки сводки: «Балансовая стоимость активов» */
export const TRADES_LABEL_BALANCE_VALUE = 'БАЛАНСОВАЯ СТОИМОСТЬ АКТИВОВ';

/** Имя строки сводки: «Рыночная стоимость активов» */
export const TRADES_LABEL_MARKET_VALUE = 'РЫНОЧНАЯ СТОИМОСТЬ АКТИВОВ';

/** Имя строки сводки: «Ликвидные средства» */
export const TRADES_LABEL_FREE_CASH = 'ЛИКВИДНЫЕ СРЕДСТВА';

/** Имя строки сводки: «Выплаты: реинвест + комиссии» */
export const TRADES_LABEL_PAYOUTS = 'ВЫПЛАТЫ: РЕИНВЕСТ + КОМИССИИ';

/** Имя строки сводки: «Результат без учёта выплат» */
export const TRADES_LABEL_RESULT_BEFORE_PAYOUT = 'РЕЗУЛЬТАТ БЕЗ УЧЕТА ВЫПЛАТ';

/** Имя строки сводки: «Разница» (C6, справочный оборот, НЕ PnL) */
export const TRADES_LABEL_DIFFERENCE = 'РАЗНИЦА';

/** Имя строки сводки: «Прибыль/Убыток» (C13, чистый итог) */
export const TRADES_LABEL_CLEAN_RESULT = 'ПРИБЫЛЬ/УБЫТОК';

/** Имя строки сводки: «Доля результата, % от внесённых» (C15) */
export const TRADES_LABEL_RESULT_PERCENT = 'ДОЛЯ РЕЗУЛЬТАТА, % ОТ ВНЕСЕННЫХ';

/** Имя строки сводки: «Внесено своих средств» (investedNet) */
export const TRADES_LABEL_INVESTED_NET = 'ВНЕСЕНО СВОИХ СРЕДСТВ';

/** Имя строки сводки: «Сумма сделок» (C3, справочный оборот) */
export const TRADES_LABEL_SUM_TRANSACTIONS = 'СУММА СДЕЛОК';

/** Имя строки сводки: «Рост до нуля, %» (C16) */
export const TRADES_LABEL_GROWTH_TO_ZERO = 'РОСТ ДО НУЛЯ, %';

/** Результат парсинга сводки «Отчет по сделкам» по карте B2:C16 */
export interface TradesSummary {
  /** C2 — количество сделок */
  tradesCount: number;
  /** C3 — сумма сделок (справочный оборот) */
  sumTransactions: number;
  /** C4 — купля (оборот) */
  purchase: number;
  /** C5 — продажа (оборот) */
  sale: number;
  /** C6 — разница (справочный, НЕ PnL) */
  difference: number;
  /** C7 — комиссия */
  commission: number;
  /** C8 — балансовая стоимость активов */
  balanceValue: number;
  /** C9 — ликвидные средства (кэш) */
  freeCash: number;
  /** C10 — рыночная стоимость активов */
  marketValue: number;
  /** C11 — выплаты: реинвест + комиссии */
  payouts: number;
  /** C12 — результат без учёта выплат (реализованный + нереализованный) */
  resultWithoutPayout: number;
  /** C13 — прибыль/убыток (чистый итог) */
  cleanResult: number;
  /** C14 — внесено своих средств (вложенный капитал нетто) */
  investedNet: number;
  /** C15 — доля результата, % от внесённых */
  resultPercent: number;
  /** C16 — рост до нуля, % */
  growthToZero: number;
  /** Список прочитанных ярлыков для логирования */
  readLabels: string[];
}
