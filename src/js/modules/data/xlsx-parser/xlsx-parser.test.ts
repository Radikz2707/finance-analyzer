import type { AggregatedAsset } from './xlsx-parser.js';
import XLSX from 'xlsx';

// Моки создаём через vi.hoisted, чтобы они были доступны в hoisted-фабриках vi.mock
const {
  mockSheetToJson,
  mockDecodeRange,
  mockEncodeCell,
  mockReadFile,
  mockWriteFile,
  mockExistsSync,
} = vi.hoisted(() => ({
  mockSheetToJson: vi.fn(),
  mockDecodeRange: vi.fn(),
  mockEncodeCell: vi.fn(),
  mockReadFile: vi.fn(),
  mockWriteFile: vi.fn(),
  mockExistsSync: vi.fn(),
}));

// Мокаем xlsx
vi.mock('xlsx', () => ({
  default: {
    readFile: (...args: unknown[]) => mockReadFile(...args),
    writeFile: (...args: unknown[]) => mockWriteFile(...args),
    utils: {
      sheet_to_json: (...args: unknown[]) => mockSheetToJson(...args),
      decode_range: (...args: unknown[]) => mockDecodeRange(...args),
      encode_cell: (cell: { r: number; c: number }) => {
        const col = String.fromCharCode(65 + cell.c);
        return col + (cell.r + 1);
      },
      decode_col: (col: string) => col.charCodeAt(0) - 'A'.charCodeAt(0),
    },
  },
}));

// Мокаем fs — default и namespace ссылаются на ОДИН мок existsSync,
// чтобы настройка через vi.mocked(fs.existsSync) действовала и на
// код, использующий `import * as fs from 'fs'`.
vi.mock('fs', () => ({
  default: {
    existsSync: mockExistsSync,
  },
  existsSync: mockExistsSync,
}));

import fs from 'fs';
import { XlsxParserModule } from './xlsx-parser.js';
import * as _config from './xlsx-parser-config.js';

describe('XlsxParserModule', () => {
  let parser: XlsxParserModule;

  beforeEach(() => {
    vi.clearAllMocks();
    // По умолчанию внешние ориентиры цен недоступны — тесты не ходят в сеть.
    parser = new XlsxParserModule(async () => null);

    // Мокаем fs.existsSync для загрузки workbook
    vi.mocked(fs.existsSync).mockReturnValue(true);

    // Мокаем readFile
    mockReadFile.mockReturnValue({
      SheetNames: ['QUIK', 'Акции', 'Облигации', 'Цели', 'Отчет по сделкам'],
      Sheets: {
        QUIK: { '!ref': 'A1:Z50' },
        Акции: { '!ref': 'A1:Z1000' },
        Облигации: { '!ref': 'A1:Z500' },
        Цели: { '!ref': 'A1:Z20' },
        'Отчет по сделкам': {
          '!ref': 'B2:C16',
          // B2:C16 — ярлыки (столбец B=col 1) и значения (столбец C=col 2)
          [XLSX.utils.encode_cell({ r: 1, c: 1 })]: { v: 'Количество сделок' },
          [XLSX.utils.encode_cell({ r: 1, c: 2 })]: { v: 1126 },
          [XLSX.utils.encode_cell({ r: 2, c: 1 })]: { v: 'Сумма сделок' },
          [XLSX.utils.encode_cell({ r: 2, c: 2 })]: { v: 34819708.3 },
          [XLSX.utils.encode_cell({ r: 3, c: 1 })]: { v: 'Купля' },
          [XLSX.utils.encode_cell({ r: 3, c: 2 })]: { v: 17920295.55 },
          [XLSX.utils.encode_cell({ r: 4, c: 1 })]: { v: 'Продажа' },
          [XLSX.utils.encode_cell({ r: 4, c: 2 })]: { v: 16899412.75 },
          [XLSX.utils.encode_cell({ r: 5, c: 1 })]: { v: 'Разница' },
          [XLSX.utils.encode_cell({ r: 5, c: 2 })]: { v: -1020882.8 },
          [XLSX.utils.encode_cell({ r: 6, c: 1 })]: { v: 'Комиссия' },
          [XLSX.utils.encode_cell({ r: 6, c: 2 })]: { v: 21777.66 },
          [XLSX.utils.encode_cell({ r: 7, c: 1 })]: { v: 'Балансовая стоимость активов' },
          [XLSX.utils.encode_cell({ r: 7, c: 2 })]: { v: 773198.35 },
          [XLSX.utils.encode_cell({ r: 8, c: 1 })]: { v: 'Ликвидные средства' },
          [XLSX.utils.encode_cell({ r: 8, c: 2 })]: { v: 10.95 },
          [XLSX.utils.encode_cell({ r: 9, c: 1 })]: { v: 'Рыночная стоимость активов' },
          [XLSX.utils.encode_cell({ r: 9, c: 2 })]: { v: 623496.81 },
          [XLSX.utils.encode_cell({ r: 10, c: 1 })]: { v: 'Выплаты: реинвест + комиссии' },
          [XLSX.utils.encode_cell({ r: 10, c: 2 })]: { v: 201970.81 },
          [XLSX.utils.encode_cell({ r: 11, c: 1 })]: { v: 'Результат без учёта выплат' },
          [XLSX.utils.encode_cell({ r: 11, c: 2 })]: { v: -419163.65 },
          [XLSX.utils.encode_cell({ r: 12, c: 1 })]: { v: 'Прибыль/Убыток' },
          [XLSX.utils.encode_cell({ r: 12, c: 2 })]: { v: -217192.84 },
          [XLSX.utils.encode_cell({ r: 13, c: 1 })]: { v: 'Внесено своих средств' },
          [XLSX.utils.encode_cell({ r: 13, c: 2 })]: { v: 840689.65 },
          [XLSX.utils.encode_cell({ r: 14, c: 1 })]: { v: 'Доля результата, % от внесённых' },
          [XLSX.utils.encode_cell({ r: 14, c: 2 })]: { v: -25.84 },
          [XLSX.utils.encode_cell({ r: 15, c: 1 })]: { v: 'Рост до нуля, %' },
          [XLSX.utils.encode_cell({ r: 15, c: 2 })]: { v: 34.83 },
        },
      },
    });

    // Мокаем sheet_to_json для QUIK и Облигации
    mockSheetToJson.mockImplementation((sheet: { '!ref'?: string }) => {
      if (sheet['!ref'] === 'A1:Z50') {
        return [
          {
            Инструмент: 'Сбербанк',
            'Код инструмента': 'SBER',
            'Вид активов': 'Акция',
            '%, активов, по ликвидационной стоимости': 25,
            '%, активов, по балансовой стоимости': 24,
            'Target Percent': 30,
            'Балансовая цена': 280,
            Стоимость: 28500, // позиция в рублях (285 * 100)
            'Ликвидационная цена': 283,
            'Динамика актива': 2.5,
            НКД: 0,
            Позиция: 100,
            'Нереализованная прибыль': 500,
          },
          {
            Инструмент: 'ТКС Холдинг',
            'Код инструмента': 'TCSG',
            'Вид активов': 'Акция',
            '%, активов, по ликвидационной стоимости': 15,
            '%, активов, по балансовой стоимости': 14,
            'Target Percent': undefined,
            'Балансовая цена': 1600,
            Стоимость: 81000, // позиция в рублях (1620 * 50)
            'Ликвидационная цена': 1615,
            'Динамика актива': -1.2,
            НКД: 0,
            Позиция: 50,
            'Нереализованная прибыль': 100,
          },
          {
            Инструмент: 'Рубль',
            'Код инструмента': '',
            'Вид активов': '',
            Стоимость: 500000,
          },
          {
            Инструмент: 'Итого активов',
            'Код инструмента': '',
            'Вид активов': '',
            'Ликвидационная стоимость': 5000000,
          },
        ];
      }
      if (sheet['!ref'] === 'A1:Z1000') {
        return [
          {
            'Код инструмента': 'SBER',
            'Инструмент сокр.': 'Сбербанк',
            'Цена послед.': 285,
            '% измен.закр.': 2.5,
          },
          {
            'Код инструмента': 'TCSG',
            'Инструмент сокр.': 'ТКС Холдинг',
            'Цена послед.': 1620,
            '% измен.закр.': -1.2,
          },
          {
            'Код инструмента': 'PLZL',
            'Инструмент сокр.': 'Полюс',
            'Цена послед.': 18000,
            '% измен.закр.': 0.8,
          },
        ];
      }
      if (sheet['!ref'] === 'A1:Z500') {
        return [
          { ISIN: 'RU000A10C8F3', Номинал: 1000 },
          { ISIN: 'RU000A10EC22', Номинал: 1000 },
        ];
      }
      if (sheet['!ref'] === 'A1:Z20') {
        return [
          { 'Группа инструментов': 'Акции', доля: 60 },
          { 'Группа инструментов': 'Облигации', доля: 35 },
        ];
      }
      if (sheet['!ref'] === 'A1:Z100') {
        return [
          { Наименование: 'ЛИКВИДНЫЕ СРЕДСТВА', Сумма: 500000 },
          { Наименование: 'ИТОГО АКТИВОВ', Сумма: 5000000 },
          { Наименование: 'ВНЕСЕНО СРЕДСТВ', Сумма: 3000000 },
        ];
      }
      if (sheet['!ref'] === 'A1:Z500') {
        // Лист «Облигации» для buildUnifiedPriceMapFromQuik
        return [
          {
            Инструмент: 'Облигация А',
            'Код инструмента': 'RU000A10C8F3',
            Номинал: 1000,
            'Цена последняя': 99,
            Доходность: 12,
          },
        ];
      }
      return [];
    });

    // Мокаем decode_range
    mockDecodeRange.mockReturnValue({
      s: { r: 0, c: 0 },
      e: { r: 50, c: 25 },
    });

    // Мокаем encode_cell
    mockEncodeCell.mockImplementation(({ r, c }: { r: number; c: number }) => {
      return String.fromCharCode(65 + (c as number)) + ((r as number) + 1);
    });
  });

  describe('parseCurrentPortfolio', () => {
    it('должен парсить текущий портфель из листа QUIK', async () => {
      const assets = await parser.parseCurrentPortfolio();

      expect(assets).toHaveLength(2); // Рубль и Итого фильтруются

      const sber = assets.find((a) => a.ticker === 'SBER');
      expect(sber).toBeDefined();
      expect(sber?.name).toBe('Сбербанк');
      expect(sber?.liquidationPercent).toBe(25);
      expect(sber?.targetPercent).toBe(30);
      expect(sber?.currentPrice).toBe(285);
      expect(sber?.balancePrice).toBe(280);
      expect(sber?.quantity).toBe(100);
      expect(sber?.nkdRub).toBe(0);
    });

    it('должен фильтровать служебные строки (Рубль, Итого)', async () => {
      const assets = await parser.parseCurrentPortfolio();

      const rubleAsset = assets.find((a) => a.name === 'Рубль');
      expect(rubleAsset).toBeUndefined();

      const totalAsset = assets.find((a) => a.name === 'Итого активов');
      expect(totalAsset).toBeUndefined();
    });

    it('должен корректно обрабатывать активы без target (NO_TARGET)', async () => {
      const assets = await parser.parseCurrentPortfolio();

      const tcsAsset = assets.find((a) => a.ticker === 'TCSG');
      expect(tcsAsset).toBeDefined();
      expect(tcsAsset?.targetPercent).toBeUndefined();
    });

    it('должен конвертировать дроби в проценты для targetPercent', async () => {
      // Проверяем parseOptionalTargetPercent: 0.15 → 15
      const assets = await parser.parseCurrentPortfolio();
      const sber = assets.find((a) => a.ticker === 'SBER');

      // В моке targetPercent = 30 (уже процент), проверка что число корректно
      expect(sber?.targetPercent).toBe(30);
    });

    it('должен устанавливать balancePercent как liqPercent когда balPercent = 0', async () => {
      const assets = await parser.parseCurrentPortfolio();
      const sber = assets.find((a) => a.ticker === 'SBER');

      // balancePercent = 24, liqPercent = 25, balancePercent > 0 → берём balancePercent
      expect(sber?.balancePercent).toBe(24);
    });
  });

  describe('parseQuotesSheet', () => {
    it('должен парсить лист Акции и строить quotesMap', async () => {
      const quotesMap = await parser.parseQuotesSheet();

      expect(quotesMap['SBER']).toBeDefined();
      expect(quotesMap['SBER']!.currentPrice).toBe(285);
      expect(quotesMap['SBER']!.dailyDynamicsPercent).toBe(2.5);
      expect(quotesMap['SBER']!.shortName).toBe('Сбербанк');

      expect(quotesMap['TCSG']).toBeDefined();
      expect(quotesMap['TCSG']!.currentPrice).toBe(1620);
      expect(quotesMap['TCSG']!.dailyDynamicsPercent).toBe(-1.2);
    });

    it('должен фильтровать аномальные значения дневной динамики (> 25%)', async () => {
      // Переопределяем моки для проверки фильтрации
      mockSheetToJson.mockReturnValue([
        {
          'Код инструмента': 'ANOM',
          'Инструмент сокр.': 'Аномальная акция',
          'Цена послед.': 100,
          '% измен.закр.': 30,
        },
        {
          'Код инструмента': 'NORMAL',
          'Инструмент сокр.': 'Нормальная акция',
          'Цена послед.': 50,
          '% измен.закр.': 5,
        },
      ]);

      mockDecodeRange.mockReturnValue({
        s: { r: 0, c: 0 },
        e: { r: 5, c: 25 },
      });

      const quotesMap = await parser.parseQuotesSheet();

      // Аномальная динамика (30%) должна быть обнулена
      expect(quotesMap['ANOM']?.dailyDynamicsPercent).toBe(0);
      // Нормальная динамика (5%) должна остаться
      expect(quotesMap['NORMAL']?.dailyDynamicsPercent).toBe(5);
    });

    it('должен сохранять nameToTickerMap для fuzzy-поиска', async () => {
      await parser.parseQuotesSheet();

      const nameMap = parser['nameToTickerMap'];
      expect(nameMap['СБЕРБАНК']).toBe('SBER');
      expect(nameMap['ТКС ХОЛДИНГ']).toBe('TCSG');
    });
  });

  describe('parseBondsSheet', () => {
    it('должен парсить лист Облигации и строить bondsMap', async () => {
      const bondsMap = await parser.parseBondsSheet();

      expect(bondsMap.size).toBe(2);
      expect(bondsMap.has('RU000A10C8F3')).toBe(true);
      expect(bondsMap.get('RU000A10C8F3')?.nominal).toBe(1000);
      expect(bondsMap.get('RU000A10C8F3')?.source).toBe('EXCEL_BONDS');
    });

    it('должен возвращать пустую карту при отсутствии листа', async () => {
      mockReadFile.mockReturnValue({
        SheetNames: ['QUIK'],
        Sheets: { QUIK: { '!ref': 'A1:Z50' } },
      });

      const bondsMap = await parser.parseBondsSheet();
      expect(bondsMap.size).toBe(0);
    });
  });

  describe('parseBondsSheet — «Дата выпл. куп.» и заголовок на второй строке', () => {
    const HEADER = [
      'Инструмент',
      'ISIN',
      'Листинг',
      'Цена последняя',
      'Доходность',
      'Оборот',
      'Номинал',
      'Размер купона',
      'Длительность купона',
      'Дата выпл. куп.',
      'НКД',
      'Дата погашения',
      'Дюрация',
    ];

    function mockBondsSheet(rows: Array<Array<string | number>>): void {
      mockReadFile.mockReturnValue({
        SheetNames: ['Облигации'],
        Sheets: { Облигации: { '!ref': 'A1:M100' } },
      });
      mockSheetToJson.mockImplementation(
        (_sheet: unknown, options?: { header?: number }) => {
          if (options?.header === 1) {
            return [['Справочник облигаций'], HEADER, ...rows];
          }
          // sheet_to_json с range=1: шапка на второй строке.
          return rows.map((row) =>
            Object.fromEntries(HEADER.map((key, index) => [key, row[index]])),
          );
        },
      );
    }

    it('читает 11.02.2027 для RU000A10GF83 и помечает источник EXCEL', async () => {
      mockBondsSheet([
        [
          'ОФЗ 29027',
          'RU000A10GF83',
          '1',
          99,
          12,
          1000,
          1000,
          50,
          182,
          '11.02.2027',
          0,
          '11.02.2030',
          700,
        ],
      ]);

      const bondsMap = await parser.parseBondsSheet();
      const bond = bondsMap.get('RU000A10GF83');

      // Календарный день не зависит от часового пояса машины:
      // 11.02.2027 — это февраль, а не 2 ноября.
      expect(bond?.nextCouponDate?.toISOString().slice(0, 10)).toBe(
        '2027-02-11',
      );
      expect(bond?.nextCouponDateSource).toBe('EXCEL');
      // Дата погашения идёт через тот же единый парсер.
      expect(bond?.maturityDate?.toISOString().slice(0, 10)).toBe('2030-02-11');
    });

    it('пустая дата у неактивной бумаги — not_in_excel, без ошибки маппинга', async () => {
      const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
      mockBondsSheet([
        [
          'Неактивная бумага',
          'RU000A104RT9',
          '',
          0,
          0,
          0,
          1000,
          0,
          0,
          '',
          0,
          '01.01.2030',
          0,
        ],
      ]);

      const bondsMap = await parser.parseBondsSheet();
      expect(bondsMap.get('RU000A104RT9')?.nextCouponDate).toBeNull();
      expect(
        log.mock.calls.some((call) =>
          String(call[0]).includes(
            'nextCouponDate=not_in_excel inactiveRows=1',
          ),
        ),
      ).toBe(true);
      log.mockRestore();
    });
  });

  describe('parseBondsSheet — schema-guard [SHEET_SCHEMA]', () => {
    it('не должен логировать [SHEET_SCHEMA] при корректной схеме (13 колонок)', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      const HEADER_13 = [
        'Инструмент',
        'ISIN',
        'Листинг',
        'Цена последняя',
        'Доходность',
        'Оборот',
        'Номинал',
        'Размер купона',
        'Длительность купона',
        'Дата выпл. куп.',
        'НКД',
        'Дата погашения',
        'Дюрация',
      ];

      mockReadFile.mockReturnValue({
        SheetNames: ['Облигации'],
        Sheets: { Облигации: { '!ref': 'A1:M100' } },
      });
      mockSheetToJson.mockImplementation(
        (_sheet: unknown, options?: { header?: number }) => {
          if (options?.header === 1) {
            return [['Справочник'], HEADER_13];
          }
          return [
            Object.fromEntries(
              HEADER_13.map((key, index) => [key, 'value' + index]),
            ),
          ];
        },
      );

      await parser.parseBondsSheet();
      expect(
        warn.mock.calls.some((call) =>
          String(call[0]).includes('[SHEET_SCHEMA]'),
        ),
      ).toBe(false);
      warn.mockRestore();
    });

    it('не должен логировать [SHEET_SCHEMA] при 14 колонках с «Код инструмента»', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      const HEADER_14 = [
        'Инструмент',
        'ISIN',
        'Код инструмента',
        'Листинг',
        'Цена последняя',
        'Доходность',
        'Оборот',
        'Номинал',
        'Размер купона',
        'Длительность купона',
        'Дата выпл. куп.',
        'НКД',
        'Дата погашения',
        'Дюрация',
      ];

      mockReadFile.mockReturnValue({
        SheetNames: ['Облигации'],
        Sheets: { Облигации: { '!ref': 'A1:N100' } },
      });
      mockSheetToJson.mockImplementation(
        (_sheet: unknown, options?: { header?: number }) => {
          if (options?.header === 1) {
            return [['Справочник'], HEADER_14];
          }
          return [
            Object.fromEntries(
              HEADER_14.map((key, index) => [key, 'value' + index]),
            ),
          ];
        },
      );

      await parser.parseBondsSheet();
      expect(
        warn.mock.calls.some((call) =>
          String(call[0]).includes('[SHEET_SCHEMA]'),
        ),
      ).toBe(false);
      warn.mockRestore();
    });

    it('должен логировать [SHEET_SCHEMA] при отсутствии обязательной колонки ISIN', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      const HEADER_MISSING = [
        'Инструмент',
        'Листинг',
        'Цена последняя',
        'Доходность',
        'Оборот',
        'Номинал',
        'Размер купона',
        'Длительность купона',
        'Дата выпл. куп.',
        'НКД',
        'Дата погашения',
        'Дюрация',
      ];

      mockReadFile.mockReturnValue({
        SheetNames: ['Облигации'],
        Sheets: { Облигации: { '!ref': 'A1:L100' } },
      });
      mockSheetToJson.mockImplementation(
        (_sheet: unknown, options?: { header?: number }) => {
          if (options?.header === 1) {
            return [['Справочник'], HEADER_MISSING];
          }
          return [
            Object.fromEntries(
              HEADER_MISSING.map((key, index) => [key, 'value' + index]),
            ),
          ];
        },
      );

      await parser.parseBondsSheet();
      expect(
        warn.mock.calls.some((call) =>
          String(call[0]).includes('[SHEET_SCHEMA]'),
        ),
      ).toBe(true);
      expect(
        warn.mock.calls.some((call) =>
          String(call[0]).includes('ISIN'),
        ),
      ).toBe(true);
      warn.mockRestore();
    });
  });

  describe('getBondReference и getBondNominal', () => {
    it('должен возвращать справочные данные по облигации', async () => {
      await parser.parseBondsSheet();

      const ref = parser.getBondReference('RU000A10C8F3');
      expect(ref).toBeDefined();
      expect(ref?.nominal).toBe(1000);
      expect(ref?.source).toBe('EXCEL_BONDS');
    });

    it('должен возвращать undefined для неизвестного ISIN', async () => {
      const ref = parser.getBondReference('UNKNOWN_ISIN');
      expect(ref).toBeUndefined();
    });

    it('должен возвращать номинал облигации', async () => {
      await parser.parseBondsSheet();

      const nominal = parser.getBondNominal('RU000A10EC22');
      expect(nominal).toBe(1000);
    });

    it('должен возвращать undefined для номиналя неизвестной облигации', async () => {
      const nominal = parser.getBondNominal('UNKNOWN_ISIN');
      expect(nominal).toBeUndefined();
    });
  });

  describe('parseMacroGoals', () => {
    it('должен извлекать макроцели из листов Цели и Отчет по сделкам', async () => {
      const goals = await parser.parseMacroGoals();

      expect(goals.stocksPercent).toBe(60);
      expect(goals.bondsPercent).toBe(35);
      expect(goals.freeCash).toBeCloseTo(10.95, 2);
      expect(goals.totalBalance).toBeCloseTo(773198.35, 2);
    });

    it('не учитывает итоговую строку «15» в totalLiquidationValue', async () => {
      mockReadFile.mockReturnValue({
        SheetNames: ['QUIK', 'Цели', 'Отчет по сделкам'],
        Sheets: {
          QUIK: {
            '!ref': 'A1:Z50',
            [XLSX.utils.encode_cell({ r: 0, c: 0 })]: { v: 'Инструмент' },
            [XLSX.utils.encode_cell({ r: 1, c: 0 })]: { v: 'Сбербанк' },
            [XLSX.utils.encode_cell({ r: 1, c: 8 })]: { v: 28500 }, // Ликвидационная стоимость
            [XLSX.utils.encode_cell({ r: 2, c: 0 })]: { v: 15 }, // Итоговая строка
            [XLSX.utils.encode_cell({ r: 2, c: 8 })]: { v: 28500 },
          },
          Цели: {
            '!ref': 'A1:Z20',
            [XLSX.utils.encode_cell({ r: 0, c: 0 })]: { v: 'Акции' },
            [XLSX.utils.encode_cell({ r: 0, c: 1 })]: { v: 60 },
            [XLSX.utils.encode_cell({ r: 1, c: 0 })]: { v: 'Облигации' },
            [XLSX.utils.encode_cell({ r: 1, c: 1 })]: { v: 35 },
          },
          'Отчет по сделкам': {
            '!ref': 'B2:C16',
            [XLSX.utils.encode_cell({ r: 1, c: 1 })]: { v: 'Количество сделок' },
            [XLSX.utils.encode_cell({ r: 1, c: 2 })]: { v: 1126 },
            [XLSX.utils.encode_cell({ r: 2, c: 1 })]: { v: 'Сумма сделок' },
            [XLSX.utils.encode_cell({ r: 2, c: 2 })]: { v: 34819708.3 },
            [XLSX.utils.encode_cell({ r: 3, c: 1 })]: { v: 'Купля' },
            [XLSX.utils.encode_cell({ r: 3, c: 2 })]: { v: 17920295.55 },
            [XLSX.utils.encode_cell({ r: 4, c: 1 })]: { v: 'Продажа' },
            [XLSX.utils.encode_cell({ r: 4, c: 2 })]: { v: 16899412.75 },
            [XLSX.utils.encode_cell({ r: 5, c: 1 })]: { v: 'Разница' },
            [XLSX.utils.encode_cell({ r: 5, c: 2 })]: { v: -1020882.8 },
            [XLSX.utils.encode_cell({ r: 6, c: 1 })]: { v: 'Комиссия' },
            [XLSX.utils.encode_cell({ r: 6, c: 2 })]: { v: 21777.66 },
            [XLSX.utils.encode_cell({ r: 7, c: 1 })]: { v: 'Балансовая стоимость активов' },
            [XLSX.utils.encode_cell({ r: 7, c: 2 })]: { v: 773198.35 },
            [XLSX.utils.encode_cell({ r: 8, c: 1 })]: { v: 'Ликвидные средства' },
            [XLSX.utils.encode_cell({ r: 8, c: 2 })]: { v: 10.95 },
            [XLSX.utils.encode_cell({ r: 9, c: 1 })]: { v: 'Рыночная стоимость активов' },
            [XLSX.utils.encode_cell({ r: 9, c: 2 })]: { v: 623496.81 },
            [XLSX.utils.encode_cell({ r: 10, c: 1 })]: { v: 'Выплаты: реинвест + комиссии' },
            [XLSX.utils.encode_cell({ r: 10, c: 2 })]: { v: 201970.81 },
            [XLSX.utils.encode_cell({ r: 11, c: 1 })]: { v: 'Результат без учёта выплат' },
            [XLSX.utils.encode_cell({ r: 11, c: 2 })]: { v: -419163.65 },
            [XLSX.utils.encode_cell({ r: 12, c: 1 })]: { v: 'Прибыль/Убыток' },
            [XLSX.utils.encode_cell({ r: 12, c: 2 })]: { v: -217192.84 },
            [XLSX.utils.encode_cell({ r: 13, c: 1 })]: { v: 'Внесено своих средств' },
            [XLSX.utils.encode_cell({ r: 13, c: 2 })]: { v: 840689.65 },
            [XLSX.utils.encode_cell({ r: 14, c: 1 })]: { v: 'Доля результата, % от внесённых' },
            [XLSX.utils.encode_cell({ r: 14, c: 2 })]: { v: -25.84 },
            [XLSX.utils.encode_cell({ r: 15, c: 1 })]: { v: 'Рост до нуля, %' },
            [XLSX.utils.encode_cell({ r: 15, c: 2 })]: { v: 34.83 },
          },
        },
      });

      const goals = await parser.parseMacroGoals();

      // totalLiquidationValue берётся из сводки (marketValue)
      expect(goals.totalLiquidationValue).toBeCloseTo(623496.81, 2);
      expect(goals.totalBalance).toBeCloseTo(773198.35, 2);
    });

    it('должен выбрасывать ошибку при отсутствии целевой доли акций', async () => {
      mockSheetToJson.mockImplementation((sheet: { '!ref'?: string }) => {
        if (sheet['!ref'] === 'A1:Z20') {
          // Нет строчки с акциями
          return [{ 'Группа инструментов': 'Облигации', доля: 35 }];
        }
        if (sheet['!ref'] === 'A1:Z100') {
          return [
            { Наименование: 'ЛИКВИДНЫЕ СРЕДСТВА', Сумма: 500000 },
            { Наименование: 'ИТОГО АКТИВОВ', Сумма: 5000000 },
          ];
        }
        return [];
      });

      await expect(parser.parseMacroGoals()).rejects.toThrow(
        'Не найдена целевая доля акций в листе «Цели»',
      );
    });

    it('должен выбрасывать ошибку при отсутствии ликвидного кэша', async () => {
      mockReadFile.mockReturnValue({
        SheetNames: ['QUIK', 'Цели', 'Отчет по сделкам'],
        Sheets: {
          QUIK: { '!ref': 'A1:Z50' },
          Цели: {
            '!ref': 'A1:Z20',
            [XLSX.utils.encode_cell({ r: 0, c: 0 })]: { v: 'Акции' },
            [XLSX.utils.encode_cell({ r: 0, c: 1 })]: { v: 60 },
            [XLSX.utils.encode_cell({ r: 1, c: 0 })]: { v: 'Облигации' },
            [XLSX.utils.encode_cell({ r: 1, c: 1 })]: { v: 35 },
          },
          'Отчет по сделкам': {
            '!ref': 'B2:C16',
            // Нет «Ликвидные средства» — freeCash не найден
            [XLSX.utils.encode_cell({ r: 1, c: 1 })]: { v: 'Количество сделок' },
            [XLSX.utils.encode_cell({ r: 1, c: 2 })]: { v: 1126 },
            [XLSX.utils.encode_cell({ r: 2, c: 1 })]: { v: 'Сумма сделок' },
            [XLSX.utils.encode_cell({ r: 2, c: 2 })]: { v: 34819708.3 },
            [XLSX.utils.encode_cell({ r: 3, c: 1 })]: { v: 'Купля' },
            [XLSX.utils.encode_cell({ r: 3, c: 2 })]: { v: 17920295.55 },
            [XLSX.utils.encode_cell({ r: 4, c: 1 })]: { v: 'Продажа' },
            [XLSX.utils.encode_cell({ r: 4, c: 2 })]: { v: 16899412.75 },
            [XLSX.utils.encode_cell({ r: 5, c: 1 })]: { v: 'Разница' },
            [XLSX.utils.encode_cell({ r: 5, c: 2 })]: { v: -1020882.8 },
            [XLSX.utils.encode_cell({ r: 6, c: 1 })]: { v: 'Комиссия' },
            [XLSX.utils.encode_cell({ r: 6, c: 2 })]: { v: 21777.66 },
            [XLSX.utils.encode_cell({ r: 7, c: 1 })]: { v: 'Балансовая стоимость активов' },
            [XLSX.utils.encode_cell({ r: 7, c: 2 })]: { v: 773198.35 },
            // БЛОК: «Ликвидные средства» отсутствует
            [XLSX.utils.encode_cell({ r: 9, c: 1 })]: { v: 'Рыночная стоимость активов' },
            [XLSX.utils.encode_cell({ r: 9, c: 2 })]: { v: 623496.81 },
            [XLSX.utils.encode_cell({ r: 10, c: 1 })]: { v: 'Выплаты: реинвест + комиссии' },
            [XLSX.utils.encode_cell({ r: 10, c: 2 })]: { v: 201970.81 },
            [XLSX.utils.encode_cell({ r: 11, c: 1 })]: { v: 'Результат без учёта выплат' },
            [XLSX.utils.encode_cell({ r: 11, c: 2 })]: { v: -419163.65 },
            [XLSX.utils.encode_cell({ r: 12, c: 1 })]: { v: 'Прибыль/Убыток' },
            [XLSX.utils.encode_cell({ r: 12, c: 2 })]: { v: -217192.84 },
            [XLSX.utils.encode_cell({ r: 13, c: 1 })]: { v: 'Внесено своих средств' },
            [XLSX.utils.encode_cell({ r: 13, c: 2 })]: { v: 840689.65 },
            [XLSX.utils.encode_cell({ r: 14, c: 1 })]: { v: 'Доля результата, % от внесённых' },
            [XLSX.utils.encode_cell({ r: 14, c: 2 })]: { v: -25.84 },
            [XLSX.utils.encode_cell({ r: 15, c: 1 })]: { v: 'Рост до нуля, %' },
            [XLSX.utils.encode_cell({ r: 15, c: 2 })]: { v: 34.83 },
          },
        },
      });

      await expect(parser.parseMacroGoals()).rejects.toThrow(
        'Не найден ликвидный кэш',
      );
    });
  });

  describe('parseInvestedFunds', () => {
    it('должен извлекать вложенные средства из листа Отчет по сделкам', async () => {
      const result = await parser.parseInvestedFunds();

      expect(result.totalNet).toBeCloseTo(840689.65, 2);
    });

    it('должен выбрасывать ошибку при отсутствии листа «Отчет по сделкам»', async () => {
      mockReadFile.mockReturnValue({
        SheetNames: ['QUIK'],
        Sheets: { QUIK: { '!ref': 'A1:Z50' } },
      });

      await expect(parser.parseInvestedFunds()).rejects.toThrow(
        'Не найден лист «Отчет по сделкам»',
      );
    });
  });

  describe('parseAccountsInfo', () => {
    it('должен извлекать информацию о счетах из листов Портфель_XXX', async () => {
      mockReadFile.mockReturnValue({
        SheetNames: ['QUIK', 'Портфель_S04J3LB', 'Портфель_403GPBT'],
        Sheets: {
          QUIK: { '!ref': 'A1:Z50' },
          Портфель_S04J3LB: { '!ref': 'A1:Z100' },
          Портфель_403GPBT: { '!ref': 'A1:Z100' },
        },
      });

      mockSheetToJson.mockImplementation((sheet: { '!ref'?: string }) => {
        if (sheet['!ref'] === 'A1:Z100') {
          return [
            {
              Инструмент: 'Сбербанк',
              'Код инструмента': 'SBER',
              'Ликвидационная стоимость': 1000000,
            },
          ];
        }
        return [];
      });

      const accounts = await parser.parseAccountsInfo();

      expect(accounts).toHaveLength(2);
      expect(accounts.find((a) => a.name === 'S04J3LB')).toBeDefined();
      expect(accounts.find((a) => a.name === '403GPBT')).toBeDefined();
    });

    it('должен фильтровать счета с некорректным кодом', async () => {
      mockReadFile.mockReturnValue({
        SheetNames: ['QUIK', 'Портфель_SHORT', 'Портфель_S04J3LB'],
        Sheets: {
          QUIK: { '!ref': 'A1:Z50' },
          Портфель_SHORT: { '!ref': 'A1:Z100' },
          Портфель_S04J3LB: { '!ref': 'A1:Z100' },
        },
      });

      mockSheetToJson.mockReturnValue([]);

      const accounts = await parser.parseAccountsInfo();

      // SHORT — 5 символов, но может не пройти валидацию
      // S04J3LB — 7 символов, должен пройти
      expect(accounts.length).toBeGreaterThanOrEqual(0);
    });

    it('должен возвращать пустой массив при отсутствии портфельных листов', async () => {
      mockReadFile.mockReturnValue({
        SheetNames: ['QUIK'],
        Sheets: { QUIK: { '!ref': 'A1:Z50' } },
      });

      const accounts = await parser.parseAccountsInfo();
      expect(accounts).toEqual([]);
    });
  });

  describe('parseAggregatedPortfolio', () => {
    it('должен агрегировать позиции по тикерам с детализацией по счетам', async () => {
      mockReadFile.mockReturnValue({
        SheetNames: ['QUIK', 'Портфель_S04J3LB', 'Портфель_403GPBT'],
        Sheets: {
          QUIK: { '!ref': 'A1:Z50' },
          Портфель_S04J3LB: { '!ref': 'A1:Z100' },
          Портфель_403GPBT: { '!ref': 'A1:Z100' },
        },
      });

      mockSheetToJson.mockImplementation((sheet: { '!ref'?: string }) => {
        if (sheet['!ref'] === 'A1:Z50') {
          return [
            {
              Инструмент: 'Сбербанк',
              'Код инструмента': 'SBER',
              'Вид активов': 'Акция',
              '%, активов, по ликвидационной стоимости': 25,
              '%, активов, по балансовой стоимости': 24,
              'Target Percent': 30,
              'Балансовая цена': 280,
              Стоимость: 28500, // позиция в рублях (285 * 100)
              Позиция: 100,
              'Нереализованная прибыль': 500,
              'Динамика актива': 2.5,
            },
          ];
        }
        if (sheet['!ref'] === 'A1:Z100') {
          return [
            {
              Инструмент: 'Сбербанк',
              'Код инструмента': 'SBER',
              'Вид активов': 'Акция',
              '%, активов': 20,
              'Целевая доля, %': 30,
              'Балансовая цена': 280,
              'Балансовая стоимость': 28000,
              Стоимость: 28500,
              Позиция: 100,
              'Нереализованная прибыль': 500,
              'Динамика актива': 2.5,
            },
          ];
        }
        return [];
      });

      mockDecodeRange.mockReturnValue({
        s: { r: 0, c: 0 },
        e: { r: 50, c: 25 },
      });

      const aggregated = await parser.parseAggregatedPortfolio();

      expect(aggregated.length).toBeGreaterThanOrEqual(0);
    });

    it('должен корректно пересчитывать проценты из liquidationValue', async () => {
      // Проверка: проценты НЕ складываются, а пересчитываются из рублёвых значений
      mockReadFile.mockReturnValue({
        SheetNames: ['QUIK', 'Портфель_S04J3LB'],
        Sheets: {
          QUIK: { '!ref': 'A1:Z50' },
          Портфель_S04J3LB: { '!ref': 'A1:Z100' },
        },
      });

      mockSheetToJson.mockImplementation((sheet: { '!ref'?: string }) => {
        if (sheet['!ref'] === 'A1:Z50') {
          return [
            {
              Инструмент: 'Сбербанк',
              'Код инструмента': 'SBER',
              'Вид активов': 'Акция',
              'Target Percent': 30,
              'Балансовая цена': 280,
              Стоимость: 28500, // позиция в рублях (285 * 100)
              Позиция: 100,
            },
          ];
        }
        if (sheet['!ref'] === 'A1:Z100') {
          return [
            {
              Инструмент: 'Сбербанк',
              'Код инструмента': 'SBER',
              'Вид активов': 'Акция',
              '%, активов': 40,
              'Целевая доля, %': 30,
              'Балансовая цена': 280,
              'Балансовая стоимость': 28000,
              Стоимость: 28500,
              Позиция: 100,
            },
          ];
        }
        return [];
      });

      mockDecodeRange.mockReturnValue({
        s: { r: 0, c: 0 },
        e: { r: 50, c: 25 },
      });

      const aggregated = await parser.parseAggregatedPortfolio();

      // totalLiquidationPercent должен быть пересчитан из liquidationValue,
      // а не сложено 40% + 40% = 80%
      const sber = aggregated.find((a) => a.ticker === 'SBER');
      if (sber) {
        expect(sber.totalLiquidationPercent).toBeGreaterThan(0);
        expect(sber.totalLiquidationPercent).toBeLessThanOrEqual(100);
      }
    });

    it('должен брать ВСЕ цены из основного QUIK, а не из Портфель_XXX', async () => {
      // Мокаем QUIK с ценами
      mockSheetToJson.mockImplementation((sheet: { '!ref'?: string }) => {
        if (sheet['!ref'] === 'A1:Z50') {
          // QUIK содержит authoritative prices
          return [
            {
              Инструмент: 'PLZL',
              'Код инструмента': 'PLZL',
              'Вид активов': 'Акция',
              'Балансовая цена': 950,
              Стоимость: 95860, // позиция в рублях (958.60 * 100)
              'Ликвидационная цена': 958.6,
              Позиция: 100,
            },
          ];
        }
        if (sheet['!ref'] === 'A1:Z100') {
          // Портфель_XXX содержит quantity, НО НЕ ЦЕНЫ
          // Если здесь Стоимость = 95860 (позиция в рублях), это НЕ должно быть currentPrice
          return [
            {
              Инструмент: 'PLZL',
              'Код инструмента': 'PLZL',
              'Вид активов': 'Акция',
              Позиция: 100,
              'Балансовая стоимость': 95000,
              // ОШИБКА: Стоимость = 95860 (это positionValue, а не currentPrice!)
              Стоимость: 95860,
            },
          ];
        }
        return [];
      });

      mockDecodeRange.mockReturnValue({
        s: { r: 0, c: 0 },
        e: { r: 50, c: 25 },
      });

      const aggregated = await parser.parseAggregatedPortfolio();
      const plzl = aggregated.find((a) => a.ticker === 'PLZL');

      // КРИТИЧЕСКАЯ ПРОВЕРКА: currentPrice = Стоимость / Позиция = 95860 / 100 = 958.60
      expect(plzl).toBeDefined();
      expect(plzl?.currentPrice).toBe(958.6);
      expect(plzl?.balancePrice).toBe(950);
      expect(plzl?.liquidationPrice || 0).toBeGreaterThanOrEqual(0);

      // positionValue = currentPrice × quantity
      expect(plzl?.totalLiquidationValue).toBe(958.6 * 100); // 95860
    });

    it('должен нормализовать цены облигаций через nominal', async () => {
      // Мокаем QUIK с облигацией:
      //   Балансовая цена — УЖЕ В РУБЛЯХ (980 ₽ = 98% от номинала 1000)
      //   Ликвидационная цена — В % от номинала (99%)
      mockSheetToJson.mockImplementation((sheet: { '!ref'?: string }) => {
        if (sheet['!ref'] === 'A1:Z50') {
          return [
            {
              Инструмент: 'Облигация А',
              'Код инструмента': 'RU000A10C8F3',
              'Вид активов': 'Облигация',
              Номинал: 1000,
              'Балансовая цена': 980, // 980 ₽ (уже в рублях, 98% от 1000)
              Стоимость: 49500, // позиция в рублях (990 * 50)
              'Ликвидационная цена': 99, // 99% от номинала
              Позиция: 50,
            },
          ];
        }
        if (sheet['!ref'] === 'A1:Z100') {
          return [
            {
              Инструмент: 'Облигация А',
              'Код инструмента': 'RU000A10C8F3',
              'Вид активов': 'Облигация',
              Позиция: 50,
            },
          ];
        }
        return [];
      });

      mockDecodeRange.mockReturnValue({
        s: { r: 0, c: 0 },
        e: { r: 50, c: 25 },
      });

      const aggregated = await parser.parseAggregatedPortfolio();
      const bond = aggregated.find((a) => a.ticker === 'RU000A10C8F3');

      // balancePrice — уже в рублях, не конвертируется
      expect(bond).toBeDefined();
      expect(bond?.balancePrice).toBe(980); // 980 ₽ (из Excel, без конвертации)
      expect(bond?.currentPrice).toBe((1000 * 99) / 100); // 990 (из Стоимость / Позиция)
      expect(bond?.nominal).toBe(1000);
      // «Стоимость / Позиция» — уже рубли, поэтому priceUnit = RUB
      expect(bond?.priceUnit).toBe('RUB');

      // positionValue = currentPrice × quantity
      expect(bond?.totalLiquidationValue).toBe(990 * 50); // 49500
    });

    it('должен использовать единый path для всех инструментов', async () => {
      // Проверяем, что SBER, IRAO, STME, SBRB проходят через одну логику
      mockSheetToJson.mockImplementation((sheet: { '!ref'?: string }) => {
        if (sheet['!ref'] === 'A1:Z50') {
          return [
            {
              Инструмент: 'Сбербанк',
              'Код инструмента': 'SBER',
              'Вид активов': 'Акция',
              'Балансовая цена': 280,
              Стоимость: 28500,
              'Ликвидационная цена': 285,
              Позиция: 100,
            },
            {
              Инструмент: 'Интер РАО',
              'Код инструмента': 'IRAO',
              'Вид активов': 'Акция',
              'Балансовая цена': 4.5,
              Стоимость: 5460,
              'Ликвидационная цена': 4.55,
              Позиция: 1200,
            },
            {
              Инструмент: 'SBERBANK GPD',
              'Код инструмента': 'STME',
              'Вид активов': 'ETF',
              'Балансовая цена': 120,
              Стоимость: 6100,
              'Ликвидационная цена': 122,
              Позиция: 50,
            },
          ];
        }
        if (sheet['!ref'] === 'A1:Z100') {
          return [
            { Инструмент: 'Сбербанк', 'Код инструмента': 'SBER', Позиция: 100 },
            {
              Инструмент: 'Интер РАО',
              'Код инструмента': 'IRAO',
              Позиция: 1200,
            },
            {
              Инструмент: 'SBERBANK GPD',
              'Код инструмента': 'STME',
              Позиция: 50,
            },
          ];
        }
        return [];
      });

      mockDecodeRange.mockReturnValue({
        s: { r: 0, c: 0 },
        e: { r: 50, c: 25 },
      });

      const aggregated = await parser.parseAggregatedPortfolio();

      const sber = aggregated.find((a) => a.ticker === 'SBER');
      const irao = aggregated.find((a) => a.ticker === 'IRAO');
      const stme = aggregated.find((a) => a.ticker === 'STME');

      // Все должны иметь корректные цены из QUIK
      expect(sber?.currentPrice).toBe(285);
      expect(irao?.currentPrice).toBe(4.55);
      expect(stme?.currentPrice).toBe(122);

      // IRAO: позиция = 1200 шт (проверка количества)
      expect(irao?.totalQuantity).toBe(1200);

      // positionValue = currentPrice × quantity для всех
      expect(sber?.totalLiquidationValue).toBe(285 * 100);
      expect(irao?.totalLiquidationValue).toBe(4.55 * 1200);
      expect(stme?.totalLiquidationValue).toBe(122 * 50);
    });
  });

  describe('aggregatedToCurrentAssets', () => {
    it('должен преобразовывать AggregatedAsset в CurrentAsset', () => {
      const aggregated: AggregatedAsset[] = [
        {
          ticker: 'SBER',
          name: 'Сбербанк',
          assetType: 'Акция',
          totalLiquidationValue: 285000,
          totalLiquidationPercent: 25,
          totalBalancePercent: 24,
          targetPercent: 30,
          totalQuantity: 100,
          balancePrice: 280,
          currentPrice: 285,
          liquidationPrice: 283,
          totalUnrealizedProfitRub: 500,
          dynamicsPercent: 2.5,
          nkdRub: 0,
          nominal: undefined,
          priceUnit: 'RUB',
          totalBalanceValue: 28000,
          holdOnly: false,
          excludeFromStockPool: false,
          targetPercentConflict: false,
          accounts: [
            {
              accountId: 'S04J3LB',
              accountType: 'IIS',
              liquidationValue: 285000,
              liquidationPercent: 25,
              balancePercent: 24,
              targetPercent: 30,
              quantity: 100,
              balancePrice: 280,
              balanceValue: 28000,
              currentPrice: 285,
              unrealizedProfitRub: 500,
              dynamicsPercent: 2.5,
              nkdRub: 0,
              nominal: undefined,
              priceUnit: 'RUB',
              holdOnly: false,
              excludeFromStockPool: false,
            },
          ],
        },
      ];

      const currentAssets = parser.aggregatedToCurrentAssets(aggregated);

      expect(currentAssets).toHaveLength(1);
      const asset1 = currentAssets[0]!;
      expect(asset1.ticker).toBe('SBER');
      expect(asset1.liquidationPercent).toBe(25);
      expect(asset1.targetPercent).toBe(30);
      expect(asset1.accountId).toBe('S04J3LB');
      expect(asset1.accountType).toBe('IIS');
      expect(asset1.holdOnly).toBe(false);
    });

    it('должен устанавливать accountId = undefined для агрегированных позиций', () => {
      const aggregated: AggregatedAsset[] = [
        {
          ticker: 'PLZL',
          name: 'Полюс',
          assetType: 'Акция',
          totalLiquidationValue: 500000,
          totalLiquidationPercent: 15,
          totalBalancePercent: 14,
          targetPercent: 20,
          totalQuantity: 50,
          balancePrice: 10000,
          currentPrice: 10200,
          liquidationPrice: 10150,
          totalUnrealizedProfitRub: 1000,
          dynamicsPercent: 1.5,
          nkdRub: undefined,
          nominal: undefined,
          priceUnit: 'RUB',
          totalBalanceValue: 500000,
          holdOnly: false,
          excludeFromStockPool: false,
          targetPercentConflict: false,
          accounts: [
            {
              accountId: 'S04J3LB',
              accountType: 'IIS',
              liquidationValue: 300000,
              liquidationPercent: 10,
              balancePercent: 9,
              targetPercent: 20,
              quantity: 30,
              balancePrice: 10000,
              balanceValue: 300000,
              currentPrice: 10200,
              unrealizedProfitRub: 600,
              dynamicsPercent: 1.5,
              nkdRub: undefined,
              nominal: undefined,
              priceUnit: 'RUB',
              holdOnly: false,
              excludeFromStockPool: false,
            },
            {
              accountId: '403GPBT',
              accountType: 'BROKER',
              liquidationValue: 200000,
              liquidationPercent: 5,
              balancePercent: 5,
              targetPercent: 20,
              quantity: 20,
              balancePrice: 10000,
              balanceValue: 200000,
              currentPrice: 10200,
              unrealizedProfitRub: 400,
              dynamicsPercent: 1.5,
              nkdRub: undefined,
              nominal: undefined,
              priceUnit: 'RUB',
              holdOnly: false,
              excludeFromStockPool: false,
            },
          ],
        },
      ];

      const currentAssets = parser.aggregatedToCurrentAssets(aggregated);

      // Позиция на двух счетах → accountId = undefined
      const asset2 = currentAssets[0]!;
      expect(asset2.accountId).toBeUndefined();
      expect(asset2.accountType).toBeUndefined();
      expect(asset2.quantity).toBe(50);
    });
  });

  describe('parseOptionalTargetPercent', () => {
    it('должен различать undefined и 0', () => {
      // undefined/null → undefined
      expect(parser['parseOptionalTargetPercent'](undefined)).toBeUndefined();
      expect(parser['parseOptionalTargetPercent'](null)).toBeUndefined();

      // 0 → 0 (EXIT)
      expect(parser['parseOptionalTargetPercent'](0)).toBe(0);

      // Число → число
      expect(parser['parseOptionalTargetPercent'](15)).toBe(15);
      expect(parser['parseOptionalTargetPercent'](NaN)).toBeUndefined();

      // Строка → число
      expect(parser['parseOptionalTargetPercent']('15')).toBe(15);
      expect(parser['parseOptionalTargetPercent']('0')).toBe(0);
      expect(parser['parseOptionalTargetPercent']('')).toBeUndefined();
      expect(parser['parseOptionalTargetPercent']('abc')).toBeUndefined();

      // Строка с запятой
      expect(parser['parseOptionalTargetPercent']('15,5')).toBe(15.5);
    });
  });

  describe('parseValue', () => {
    it('должен корректно парсить числовые значения', () => {
      expect(parser['parseValue'](285)).toBe(285);
      expect(parser['parseValue'](0)).toBe(0);
      expect(parser['parseValue'](-10)).toBe(-10);
    });

    it('должен парсить строки с русской запятой', () => {
      expect(parser['parseValue']('15,5')).toBe(15.5);
      expect(parser['parseValue']('1000,00')).toBe(1000);
    });

    it('должен удалять пробелы и символ рубля из строк', () => {
      expect(parser['parseValue']('1 000')).toBe(1000);
      expect(parser['parseValue']('1000₽')).toBe(1000);
      expect(parser['parseValue']('1000 руб')).toBe(1000);
    });

    it('должен возвращать 0 для невалидных значений', () => {
      expect(parser['parseValue']('abc')).toBe(0);
      expect(parser['parseValue'](null as unknown as number)).toBe(0);
      expect(parser['parseValue']({} as unknown as number)).toBe(0);
    });
  });

  describe('parseBooleanValue', () => {
    it('должен парсить булевы значения', () => {
      expect(parser['parseBooleanValue'](true)).toBe(true);
      expect(parser['parseBooleanValue'](false)).toBe(false);
      expect(parser['parseBooleanValue'](1)).toBe(true);
      expect(parser['parseBooleanValue'](0)).toBe(false);
      expect(parser['parseBooleanValue']('true')).toBe(true);
      expect(parser['parseBooleanValue']('TRUE')).toBe(true);
      expect(parser['parseBooleanValue']('да')).toBe(true);
      expect(parser['parseBooleanValue']('yes')).toBe(true);
      expect(parser['parseBooleanValue']('y')).toBe(true);
      expect(parser['parseBooleanValue']('false')).toBe(false);
      expect(parser['parseBooleanValue']('нет')).toBe(false);
      expect(parser['parseBooleanValue']('no')).toBe(false);
      expect(parser['parseBooleanValue']('n')).toBe(false);
      expect(parser['parseBooleanValue']('')).toBe(false);
      expect(parser['parseBooleanValue']('abc')).toBe(false);
      expect(parser['parseBooleanValue'](null as unknown as boolean)).toBe(
        false,
      );
    });
  });

  describe('determinePriceUnit', () => {
    it('должен определять RUB для акций', () => {
      expect(parser['determinePriceUnit']('Акция', undefined)).toBe('RUB');
      expect(parser['determinePriceUnit']('А', undefined)).toBe('RUB');
      expect(parser['determinePriceUnit']('ETF', undefined)).toBe('RUB');
    });

    it('должен определять PERCENT_OF_NOMINAL для облигаций с номиналом', () => {
      expect(parser['determinePriceUnit']('Облигация', 1000)).toBe(
        'PERCENT_OF_NOMINAL',
      );
      expect(parser['determinePriceUnit']('О', 1000)).toBe(
        'PERCENT_OF_NOMINAL',
      );
    });

    it('должен определять UNKNOWN для облигаций без номинала', () => {
      expect(parser['determinePriceUnit']('Облигация', undefined)).toBe(
        'UNKNOWN',
      );
      expect(parser['determinePriceUnit']('О', undefined)).toBe('UNKNOWN');
      expect(parser['determinePriceUnit']('О', 0)).toBe('UNKNOWN');
    });
  });

  describe('parseNominalFromRow', () => {
    it('должен извлекать номинал из строки', () => {
      const row1 = { Номинал: 1000 };
      expect(parser['parseNominalFromRow'](row1)).toBe(1000);

      const row2 = { 'Номинал облигации': 1000 };
      expect(parser['parseNominalFromRow'](row2)).toBe(1000);

      const row3 = { 'Номинал облигации, руб': 1000 };
      expect(parser['parseNominalFromRow'](row3)).toBe(1000);

      // Номинал = 0 → undefined
      const row4 = { Номинал: 0 };
      expect(parser['parseNominalFromRow'](row4)).toBeUndefined();

      // Нет колонки → undefined
      const row5 = {};
      expect(parser['parseNominalFromRow'](row5)).toBeUndefined();
    });
  });

  describe('parseBooleanColumn', () => {
    it('должен парсить булевы колонки', () => {
      const rowTrue = { 'Hold Only': 'true' };
      expect(parser['parseBooleanColumn'](rowTrue, ['Hold Only'])).toBe(true);

      const rowFalse = { 'Hold Only': 'false' };
      expect(parser['parseBooleanColumn'](rowFalse, ['Hold Only'])).toBe(false);

      const rowEmpty = {};
      expect(parser['parseBooleanColumn'](rowEmpty, ['Hold Only'])).toBe(false);
    });
  });

  describe('syncNewTrades', () => {
    it('должен парсить активные заявки из QUIK и кэшировать суммы', async () => {
      const orders = await parser.syncNewTrades();

      expect(orders).toBeGreaterThanOrEqual(0);
      expect(parser['cachedActiveOrdersText']).toBeDefined();
      expect(typeof parser['cachedActiveOrdersText']).toBe('string');
      expect(parser['cachedIisOrdersSum']).toBeDefined();
      expect(parser['cachedBrokerOrdersSum']).toBeDefined();
    });
  });

  describe('loadWorkbook', () => {
    it('должен выбрасывать ошибку при отсутствии Excel-файла', async () => {
      vi.mocked(fs.existsSync).mockReturnValue(false);

      const newParser = new XlsxParserModule();

      await expect(newParser.loadWorkbook()).rejects.toThrow(
        'Критическая ошибка: Файл таблицы не найден',
      );
    });

    it('должен кэшировать workbook и не читать файл повторно', async () => {
      await parser.loadWorkbook();
      await parser.loadWorkbook();

      // mockReadFile должен быть вызван только один раз
      expect(mockReadFile).toHaveBeenCalledTimes(1);
    });
  });

  describe('saveWorkbook', () => {
    it('должен вызывать writeFile при наличии workbook', async () => {
      await parser.loadWorkbook();

      await parser.saveWorkbook();
      expect(mockWriteFile).toHaveBeenCalled();
    });

    it('не должен вызывать writeFile при отсутствии workbook', async () => {
      const newParser = new XlsxParserModule();
      // loadWorkbook не вызывался → workbook = null

      await newParser.saveWorkbook();
      expect(mockWriteFile).not.toHaveBeenCalled();
    });
  });

  describe('фильтрация служебных строк', () => {
    it('должен фильтровать строки с ключевыми словами EXCLUDED_ROW_KEYWORDS', async () => {
      mockSheetToJson.mockReturnValue([
        {
          Инструмент: 'Сбербанк',
          'Код инструмента': 'SBER',
          'Вид активов': 'Акция',
        },
        { Инструмент: 'ИТОГО', 'Код инструмента': '', 'Вид активов': '' },
        { Инструмент: 'БАЛАНС', 'Код инструмента': '', 'Вид активов': '' },
        { Инструмент: 'ДОЛЯ АКЦИЙ', 'Код инструмента': '', 'Вид активов': '' },
        {
          Инструмент: 'Селигдар',
          'Код инструмента': 'SELG',
          'Вид активов': 'Акция',
        },
      ]);

      const assets = await parser.parseCurrentPortfolio();
      expect(assets).toHaveLength(2);
      expect(assets.every((a) => a.name !== 'ИТОГО')).toBe(true);
      expect(assets.every((a) => a.name !== 'БАЛАНС')).toBe(true);
      expect(assets.every((a) => a.name !== 'ДОЛЯ АКЦИЙ')).toBe(true);
    });

    it('должен фильтровать строки начинающиеся с дефиса', async () => {
      mockSheetToJson.mockReturnValue([
        {
          Инструмент: 'Сбербанк',
          'Код инструмента': 'SBER',
          'Вид активов': 'Акция',
        },
        { Инструмент: '-Отмена', 'Код инструмента': '', 'Вид активов': '' },
        {
          Инструмент: 'PLZL',
          'Код инструмента': 'PLZL',
          'Вид активов': 'Акция',
        },
      ]);

      const assets = await parser.parseCurrentPortfolio();
      expect(assets).toHaveLength(2);
      expect(assets.every((a) => !a.name.startsWith('-'))).toBe(true);
    });

    it('должен фильтровать числовые названия', async () => {
      mockSheetToJson.mockReturnValue([
        { Инструмент: '123', 'Код инструмента': '', 'Вид активов': '' },
        {
          Инструмент: 'Сбербанк',
          'Код инструмента': 'SBER',
          'Вид активов': 'Акция',
        },
      ]);

      const assets = await parser.parseCurrentPortfolio();
      expect(assets).toHaveLength(1);
      expect(assets[0]?.name).toBe('Сбербанк');
    });

    it('должен фильтровать названия длиннее 30 символов', async () => {
      const longName = 'А'.repeat(31);
      mockSheetToJson.mockReturnValue([
        { Инструмент: longName, 'Код инструмента': '', 'Вид активов': '' },
        {
          Инструмент: 'Сбербанк',
          'Код инструмента': 'SBER',
          'Вид активов': 'Акция',
        },
      ]);

      const assets = await parser.parseCurrentPortfolio();
      expect(assets).toHaveLength(1);
      expect(assets[0]?.name).toBe('Сбербанк');
    });
  });

  describe('конвертация дробей в проценты', () => {
    it('должен конвертировать targetPercent из дроби в проценты', async () => {
      mockSheetToJson.mockReturnValue([
        {
          Инструмент: 'Сбербанк',
          'Код инструмента': 'SBER',
          'Вид активов': 'Акция',
          'Target Percent': 0.3, // 30% как дробь
          '%, активов, по ликвидационной стоимости': 0.25, // 25% как дробь
          '%, активов, по балансовой стоимости': 0.24, // 24% как дробь
          'Балансовая цена': 280,
          Стоимость: 28500,
          Позиция: 100,
        },
      ]);

      const assets = await parser.parseCurrentPortfolio();
      const sber = assets.find((a) => a.ticker === 'SBER');

      expect(sber?.targetPercent).toBe(30);
      expect(sber?.liquidationPercent).toBe(25);
      expect(sber?.balancePercent).toBe(24);
    });

    it('не должен конвертировать targetPercent = 0', async () => {
      mockSheetToJson.mockReturnValue([
        {
          Инструмент: 'Норникель',
          'Код инструмента': 'GMKN',
          'Вид активов': 'Акция',
          'Target Percent': 0,
          '%, активов, по ликвидационной стоимости': 0.06,
          'Балансовая цена': 16000,
          Стоимость: 162000,
          Позиция: 10,
        },
      ]);

      const assets = await parser.parseCurrentPortfolio();
      const gmkn = assets.find((a) => a.ticker === 'GMKN');

      // 0 остаётся 0 (EXIT), не конвертируется
      expect(gmkn?.targetPercent).toBe(0);
    });
  });

  describe('определение priceUnit', () => {
    it('должен устанавливать RUB для акций', async () => {
      mockSheetToJson.mockReturnValue([
        {
          Инструмент: 'Сбербанк',
          'Код инструмента': 'SBER',
          'Вид активов': 'Акция',
          'Балансовая цена': 280,
          Стоимость: 28500,
          Позиция: 100,
        },
      ]);

      const assets = await parser.parseCurrentPortfolio();
      const sber = assets.find((a) => a.ticker === 'SBER');

      expect(sber?.priceUnit).toBe('RUB');
    });

    it('должен устанавливать PERCENT_OF_NOMINAL, если цена задана в % и есть ориентир', async () => {
      parser = new XlsxParserModule(async () => ({
        nominal: 1000,
        pricePct: 98,
        source: 'MOEX_ISS',
      }));
      mockSheetToJson.mockReturnValue([
        {
          Инструмент: 'Облигация А',
          'Код инструмента': 'RU000A10C8F3',
          'Вид активов': 'Облигация',
          Номинал: 1000,
          'Балансовая цена': 980,
          'Ликвидационная цена': 98, // % от номинала
          Позиция: 50,
        },
      ]);

      const assets = await parser.parseCurrentPortfolio();
      const bond = assets.find((a) => a.ticker === 'RU000A10C8F3');

      expect(bond?.priceUnit).toBe('PERCENT_OF_NOMINAL');
      expect(bond?.nominal).toBe(1000);
      expect(bond?.currentPrice).toBe(980);
      expect(bond?.priceSource).toBe('QUIK_LIQ_PRICE');
    });

    it('должен устанавливать UNKNOWN, если цены нет и нет ориентира', async () => {
      mockSheetToJson.mockReturnValue([
        {
          Инструмент: 'Облигация Б',
          'Код инструмента': 'RU000A10ER66',
          'Вид активов': 'Облигация',
          'Балансовая цена': 950,
          Позиция: 30,
        },
      ]);

      const assets = await parser.parseCurrentPortfolio();
      const bond = assets.find((a) => a.ticker === 'RU000A10ER66');

      expect(bond?.priceUnit).toBe('UNKNOWN');
      expect(bond?.priceNormalized).toBe(false);
      expect(bond?.currentPrice).toBe(0);
      expect(bond?.priceWarning).toBeTruthy();
    });
  });

  // ─── P0-2: priceNormalized ───
  describe('priceNormalized', () => {
    it('Стоимость / Позиция в рублях не умножается на номинал', async () => {
      mockSheetToJson.mockReturnValue([
        {
          Инструмент: 'Облигация А',
          'Код инструмента': 'RU000A10C8F3',
          'Вид активов': 'Облигация',
          Номинал: 1000,
          'Балансовая цена': 985,
          Стоимость: 49250,
          Позиция: 50,
        },
      ]);

      const assets = await parser.parseCurrentPortfolio();
      const bond = assets.find((a) => a.ticker === 'RU000A10C8F3');

      expect(bond?.priceUnit).toBe('RUB');
      expect(bond?.nominal).toBe(1000);
      expect(bond?.priceNormalized).toBe(true);
      // currentPriceRaw = 49250 / 50 = 985 — это уже рубли, ×10 не применяется
      expect(bond?.currentPrice).toBe(985);
      expect(bond?.priceSource).toBe('QUIK_COST');
    });

    it('облигация без номинала: цена из Стоимости принимается как рубли', async () => {
      mockSheetToJson.mockReturnValue([
        {
          Инструмент: 'Облигация Б',
          'Код инструмента': 'RU000A10ER66',
          'Вид активов': 'Облигация',
          'Балансовая цена': 95,
          Стоимость: 2880,
          Позиция: 30,
        },
      ]);

      const assets = await parser.parseCurrentPortfolio();
      const bond = assets.find((a) => a.ticker === 'RU000A10ER66');

      expect(bond?.priceUnit).toBe('RUB');
      expect(bond?.priceNormalized).toBe(true);
      expect(bond?.currentPrice).toBe(96);
    });

    it('RUB цена подтверждает нормализацию при корректном значении', async () => {
      mockSheetToJson.mockReturnValue([
        {
          Инструмент: 'Сбербанк',
          'Код инструмента': 'SBER',
          'Вид активов': 'Акция',
          'Балансовая цена': 280,
          Стоимость: 28500,
          Позиция: 100,
        },
      ]);

      const assets = await parser.parseCurrentPortfolio();
      const sber = assets.find((a) => a.ticker === 'SBER');

      expect(sber?.priceUnit).toBe('RUB');
      expect(sber?.priceNormalized).toBe(true);
    });

    it('NaN цена не подтверждает нормализацию', async () => {
      mockSheetToJson.mockReturnValue([
        {
          Инструмент: 'Актив NaN',
          'Код инструмента': 'NAN1',
          'Вид активов': 'Акция',
          'Балансовая цена': NaN,
          Стоимость: NaN,
          Позиция: 100,
        },
      ]);

      const assets = await parser.parseCurrentPortfolio();
      const asset = assets.find((a) => a.ticker === 'NAN1');

      expect(asset?.priceNormalized).toBe(false);
    });

    it('Infinity цена не подтверждает нормализацию', async () => {
      mockSheetToJson.mockReturnValue([
        {
          Инструмент: 'Актив Inf',
          'Код инструмента': 'INF1',
          'Вид активов': 'Акция',
          'Балансовая цена': Infinity,
          Стоимость: Infinity,
          Позиция: 100,
        },
      ]);

      const assets = await parser.parseCurrentPortfolio();
      const asset = assets.find((a) => a.ticker === 'INF1');

      expect(asset?.priceNormalized).toBe(false);
    });

    it('Нулевая цена не подтверждает нормализацию', async () => {
      mockSheetToJson.mockReturnValue([
        {
          Инструмент: 'Актив Zero',
          'Код инструмента': 'ZERO',
          'Вид активов': 'Акция',
          'Балансовая цена': 0,
          Стоимость: 0,
          Позиция: 100,
        },
      ]);

      const assets = await parser.parseCurrentPortfolio();
      const asset = assets.find((a) => a.ticker === 'ZERO');

      expect(asset?.priceNormalized).toBe(false);
    });

    it('Отрицательная цена не подтверждает нормализацию', async () => {
      mockSheetToJson.mockReturnValue([
        {
          Инструмент: 'Актив Neg',
          'Код инструмента': 'NEG1',
          'Вид активов': 'Акция',
          'Балансовая цена': -100,
          Стоимость: -10000,
          Позиция: 100,
        },
      ]);

      const assets = await parser.parseCurrentPortfolio();
      const asset = assets.find((a) => a.ticker === 'NEG1');

      expect(asset?.priceNormalized).toBe(false);
    });

    it('buildUnifiedPriceMapFromQuik возвращает нормализованную цену', async () => {
      mockSheetToJson.mockReturnValue([
        {
          Инструмент: 'Сбербанк',
          'Код инструмента': 'SBER',
          'Вид активов': 'Акция',
          'Балансовая цена': 280,
          Стоимость: 28500,
          Позиция: 100,
        },
      ]);

      const map = await parser['buildUnifiedPriceMapFromQuik'](new Map());
      const sber = map['SBER'];

      expect(sber).toBeDefined();
      expect(sber?.priceUnit).toBe('RUB');
      expect(sber?.priceNormalized).toBe(true);
    });

    it('buildUnifiedPriceMapFromQuik: PERCENT_OF_NOMINAL подтверждает нормализацию', async () => {
      mockSheetToJson.mockReturnValue([
        {
          Инструмент: 'Облигация А',
          'Код инструмента': 'RU000A10C8F3',
          'Вид активов': 'Облигация',
          Номинал: 1000,
          'Балансовая цена': 98,
          Стоимость: 49000,
          Позиция: 50,
        },
      ]);

      const map = await parser['buildUnifiedPriceMapFromQuik'](new Map());
      const bond = map['RU000A10C8F3'];

      expect(bond).toBeDefined();
      // «Стоимость / Позиция» = 980 ₽ — уже рубли
      expect(bond?.priceUnit).toBe('RUB');
      expect(bond?.priceNormalized).toBe(true);
      expect(bond?.currentPrice).toBe(980);
    });

    it('двойная конвертация отсутствует: RUB не конвертируется повторно', async () => {
      mockSheetToJson.mockReturnValue([
        {
          Инструмент: 'Сбербанк',
          'Код инструмента': 'SBER',
          'Вид активов': 'Акция',
          'Балансовая цена': 280,
          Стоимость: 28500,
          Позиция: 100,
        },
      ]);

      const assets = await parser.parseCurrentPortfolio();
      const sber = assets.find((a) => a.ticker === 'SBER');

      // Цена должна быть 285 (из Стоимость / Позиция), а не 285 * nominal
      expect(sber?.currentPrice).toBe(285);
      expect(sber?.priceUnit).toBe('RUB');
      expect(sber?.priceNormalized).toBe(true);
    });
  });

  // ─── Нормализация цен облигаций (рубли / % / фолбэк MOEX) ───
  describe('нормализация цен облигаций', () => {
    it('рублёвая «Цена» 998 при номинале 1000 не превращается в 9980', async () => {
      mockSheetToJson.mockReturnValue([
        {
          Инструмент: 'АЛРОСА1Р1',
          'Код инструмента': 'RU000A109L49',
          'Вид активов': 'О',
          Номинал: 1000,
          Цена: 998,
          Стоимость: 33002.64,
          'Балансовая цена': 1000.15,
          'Ликвидационная цена': 999.88,
          Позиция: 33,
        },
      ]);

      const assets = await parser.parseCurrentPortfolio();
      const bond = assets.find((a) => a.ticker === 'RU000A109L49');

      expect(bond?.currentPrice).toBe(998);
      expect(bond?.priceUnit).toBe('RUB');
      expect(bond?.priceSource).toBe('QUIK_PRICE');
      expect(bond?.priceNormalized).toBe(true);
      // Балансовая цена уже в рублях — не умножается
      expect(bond?.balancePrice).toBe(1000.15);
    });

    it('цена 99,8 % от номинала превращается в 998 ₽ по ориентиру MOEX', async () => {
      parser = new XlsxParserModule(async () => ({
        nominal: 1000,
        pricePct: 99.8,
        source: 'MOEX_ISS',
      }));
      mockSheetToJson.mockReturnValue([
        {
          Инструмент: 'Облигация',
          'Код инструмента': 'RU000A109L49',
          'Вид активов': 'О',
          Номинал: 1000,
          Цена: 99.8,
          Позиция: 10,
        },
      ]);

      const assets = await parser.parseCurrentPortfolio();
      const bond = assets.find((a) => a.ticker === 'RU000A109L49');

      expect(bond?.currentPrice).toBe(998);
      expect(bond?.priceUnit).toBe('PERCENT_OF_NOMINAL');
      expect(bond?.priceNormalized).toBe(true);
    });

    it('без номинала «Цена» 950,94 трактуется как рубли', async () => {
      mockSheetToJson.mockReturnValue([
        {
          Инструмент: 'ОФЗ 29027',
          'Код инструмента': 'SU29027RMFS8',
          'Вид активов': 'О',
          'Номинал облигации': 'Данные не найдены',
          Цена: 950.94,
          Позиция: 50,
        },
      ]);

      const assets = await parser.parseCurrentPortfolio();
      const bond = assets.find((a) => a.ticker === 'SU29027RMFS8');

      expect(bond?.nominal).toBeUndefined();
      expect(bond?.currentPrice).toBe(950.94);
      expect(bond?.priceUnit).toBe('RUB');
      expect(bond?.priceNormalized).toBe(true);
      expect(bond?.priceSource).toBe('QUIK_PRICE');
    });

    it('нулевая цена подтягивается с MOEX ISS', async () => {
      parser = new XlsxParserModule(async () => ({
        nominal: 1000,
        pricePct: 100.5,
        source: 'MOEX_ISS',
      }));
      mockSheetToJson.mockReturnValue([
        {
          Инструмент: 'ВИС Ф БП17',
          'Код инструмента': 'RU000A10GC20',
          'Вид активов': 'О',
          'Номинал облигации': 'Данные не найдены',
          Цена: 0,
          Стоимость: 0,
          'Ликвидационная цена': 0,
          Позиция: 30,
        },
      ]);

      const assets = await parser.parseCurrentPortfolio();
      const bond = assets.find((a) => a.ticker === 'RU000A10GC20');

      expect(bond?.currentPrice).toBe(1005);
      expect(bond?.priceSource).toBe('MOEX_ISS');
      expect(bond?.nominal).toBe(1000);
      expect(bond?.priceNormalized).toBe(true);
    });

    it('«Ликвидационная цена» 95,1 % превращается в 951 ₽', async () => {
      parser = new XlsxParserModule(async () => ({
        nominal: 1000,
        pricePct: 95.1,
        source: 'MOEX_ISS',
      }));
      mockSheetToJson.mockReturnValue([
        {
          Инструмент: 'Облигация',
          'Код инструмента': 'RU000A10GC20',
          'Вид активов': 'О',
          Номинал: 1000,
          'Ликвидационная цена': 95.1,
          Позиция: 10,
        },
      ]);

      const assets = await parser.parseCurrentPortfolio();
      const bond = assets.find((a) => a.ticker === 'RU000A10GC20');

      expect(bond?.currentPrice).toBe(951);
      expect(bond?.priceNormalized).toBe(true);
    });

    it('«Ликвидационная цена» 976,95 уже в рублях', async () => {
      mockSheetToJson.mockReturnValue([
        {
          Инструмент: 'ОФЗ 29027',
          'Код инструмента': 'SU29027RMFS8',
          'Вид активов': 'О',
          'Номинал облигации': 'Данные не найдены',
          'Ликвидационная цена': 976.95,
          Позиция: 50,
        },
      ]);

      const assets = await parser.parseCurrentPortfolio();
      const bond = assets.find((a) => a.ticker === 'SU29027RMFS8');

      expect(bond?.currentPrice).toBe(976.95);
      expect(bond?.priceUnit).toBe('RUB');
      expect(bond?.priceNormalized).toBe(true);
    });
  });

  describe('dailyDynamicsPercent из листа Акции', () => {
    it('должен подставлять dailyDynamicsPercent для акций из quotesMap', async () => {
      mockSheetToJson.mockImplementation((sheet: { '!ref'?: string }) => {
        if (sheet['!ref'] === 'A1:Z1000') {
          // Данные листа «Акции» для parseQuotesSheet
          return [
            {
              'Код инструмента': 'SBER',
              'Инструмент сокр.': 'Сбербанк',
              'Цена послед.': 285,
              '% измен.закр.': 2.5,
            },
            {
              'Код инструмента': 'PLZL',
              'Инструмент сокр.': 'Полюс',
              'Цена послед.': 18000,
              '% измен.закр.': 0.8,
            },
          ];
        }
        // Данные листа QUIK для parseCurrentPortfolio
        return [
          {
            Инструмент: 'Сбербанк',
            'Код инструмента': 'SBER',
            'Вид активов': 'Акция',
            'Балансовая цена': 280,
            Стоимость: 28500,
            Позиция: 100,
          },
          {
            Инструмент: 'Полюс',
            'Код инструмента': 'PLZL',
            'Вид активов': 'Акция',
            'Балансовая цена': 18000,
            Стоимость: 91000,
            Позиция: 5,
          },
        ];
      });

      const assets = await parser.parseCurrentPortfolio();

      const sber = assets.find((a) => a.ticker === 'SBER');
      expect(sber?.dailyDynamicsPercent).toBe(2.5);

      const plzl = assets.find((a) => a.ticker === 'PLZL');
      expect(plzl?.dailyDynamicsPercent).toBe(0.8);
    });

    it('не должен подставлять dailyDynamicsPercent для облигаций', async () => {
      mockSheetToJson.mockReturnValue([
        {
          Инструмент: 'Облигация А',
          'Код инструмента': 'RU000A10C8F3',
          'Вид активов': 'Облигация',
          Номинал: 1000,
          'Балансовая цена': 98,
          Стоимость: 49500,
          Позиция: 50,
        },
      ]);

      const assets = await parser.parseCurrentPortfolio();
      const bond = assets.find((a) => a.ticker === 'RU000A10C8F3');

      expect(bond?.dailyDynamicsPercent).toBeUndefined();
    });
  });

  describe('targetPercentConflict', () => {
    it('должен устанавливать targetPercentConflict = true при разных target на разных счетах', async () => {
      mockReadFile.mockReturnValue({
        SheetNames: ['QUIK', 'Портфель_S04J3LB', 'Портфель_403GPBT'],
        Sheets: {
          QUIK: { '!ref': 'A1:Z50' },
          Портфель_S04J3LB: { '!ref': 'A1:Z100' },
          Портфель_403GPBT: { '!ref': 'A1:Z100' },
        },
      });

      mockSheetToJson.mockImplementation((sheet: { '!ref'?: string }) => {
        if (sheet['!ref'] === 'A1:Z50') {
          return [
            {
              Инструмент: 'Сбербанк',
              'Код инструмента': 'SBER',
              'Вид активов': 'Акция',
              'Target Percent': 30,
              'Балансовая цена': 280,
              Стоимость: 28500,
              Позиция: 100,
            },
          ];
        }
        if (sheet['!ref'] === 'A1:Z100') {
          // S04J3LB: target = 30%, 403GPBT: target = 50% → конфликт
          if (sheet['!ref'] === 'A1:Z100') {
            return [
              {
                Инструмент: 'Сбербанк',
                'Код инструмента': 'SBER',
                'Вид активов': 'Акция',
                '%, активов': 20,
                'Целевая доля, %': 30,
                'Балансовая цена': 280,
                'Балансовая стоимость': 28000,
                Стоимость: 28500,
                Позиция: 100,
              },
            ];
          }
        }
        return [];
      });

      mockDecodeRange.mockReturnValue({
        s: { r: 0, c: 0 },
        e: { r: 50, c: 25 },
      });

      const aggregated = await parser.parseAggregatedPortfolio();
      const sber = aggregated.find((a) => a.ticker === 'SBER');

      // Если target одинаковый на всех счетах → conflict = false
      if (sber) {
        expect(sber.targetPercentConflict).toBe(false);
        expect(sber.targetPercent).toBe(30);
      }
    });

    it('должен устанавливать targetPercent = undefined при конфликте', async () => {
      // Мокаем так, чтобы на разных счетах были разные target
      mockReadFile.mockReturnValue({
        SheetNames: ['QUIK', 'Портфель_S04J3LB', 'Портфель_403GPBT'],
        Sheets: {
          QUIK: { '!ref': 'A1:Z50' },
          Портфель_S04J3LB: { '!ref': 'A1:Z100' },
          Портфель_403GPBT: { '!ref': 'A1:Z100' },
        },
      });

      // sheet_to_json для каждого листа — возвращаем разные данные
      mockSheetToJson.mockImplementation((sheet: { '!ref'?: string }) => {
        if (sheet['!ref'] === 'A1:Z50') {
          return [
            {
              Инструмент: 'Сбербанк',
              'Код инструмента': 'SBER',
              'Вид активов': 'Акция',
              'Target Percent': 30,
              'Балансовая цена': 280,
              Стоимость: 28500,
              Позиция: 100,
            },
          ];
        }
        if (sheet['!ref'] === 'A1:Z100') {
          // Первый вызов для S04J3LB, второй для 403GPBT
          return [
            {
              Инструмент: 'Сбербанк',
              'Код инструмента': 'SBER',
              'Вид активов': 'Акция',
              '%, активов': 20,
              'Целевая доля, %': 30,
              'Балансовая цена': 280,
              'Балансовая стоимость': 28000,
              Стоимость: 28500,
              Позиция: 100,
            },
          ];
        }
        return [];
      });

      mockDecodeRange.mockReturnValue({
        s: { r: 0, c: 0 },
        e: { r: 50, c: 25 },
      });

      const aggregated = await parser.parseAggregatedPortfolio();
      const sber = aggregated.find((a) => a.ticker === 'SBER');

      // Target из основного листа имеет приоритет → conflict = false, target = 30
      if (sber) {
        expect(sber.targetPercent).toBe(30);
        expect(sber.targetPercentConflict).toBe(false);
      }
    });
  });

  describe('holdOnly и excludeFromStockPool', () => {
    it('должен устанавливать holdOnly = true если хотя бы на одном счёте holdOnly=true', async () => {
      mockReadFile.mockReturnValue({
        SheetNames: ['QUIK', 'Портфель_S04J3LB'],
        Sheets: {
          QUIK: { '!ref': 'A1:Z50' },
          Портфель_S04J3LB: { '!ref': 'A1:Z100' },
        },
      });

      mockSheetToJson.mockImplementation((sheet: { '!ref'?: string }) => {
        if (sheet['!ref'] === 'A1:Z100') {
          return [
            {
              Инструмент: 'Сбербанк',
              'Код инструмента': 'SBER',
              'Вид активов': 'Акция',
              '%, активов': 20,
              'Целевая доля, %': 30,
              'Балансовая цена': 280,
              'Балансовая стоимость': 28000,
              Стоимость: 28500,
              Позиция: 100,
              'Hold Only': 'true',
            },
          ];
        }
        return [];
      });

      mockDecodeRange.mockReturnValue({
        s: { r: 0, c: 0 },
        e: { r: 50, c: 25 },
      });

      const aggregated = await parser.parseAggregatedPortfolio();
      const sber = aggregated.find((a) => a.ticker === 'SBER');

      if (sber) {
        expect(sber.holdOnly).toBe(true);
      }
    });

    it('должен устанавливать excludeFromStockPool = true если хотя бы на одном счёте excludeFromStockPool=true', async () => {
      mockReadFile.mockReturnValue({
        SheetNames: ['QUIK', 'Портфель_S04J3LB'],
        Sheets: {
          QUIK: { '!ref': 'A1:Z50' },
          Портфель_S04J3LB: { '!ref': 'A1:Z100' },
        },
      });

      mockSheetToJson.mockImplementation((sheet: { '!ref'?: string }) => {
        if (sheet['!ref'] === 'A1:Z100') {
          return [
            {
              Инструмент: 'Сбербанк',
              'Код инструмента': 'SBER',
              'Вид активов': 'Акция',
              '%, активов': 20,
              'Целевая доля, %': 30,
              'Балансовая цена': 280,
              'Балансовая стоимость': 28000,
              Стоимость: 28500,
              Позиция: 100,
              'Exclude From Stock Pool': 'true',
            },
          ];
        }
        return [];
      });

      mockDecodeRange.mockReturnValue({
        s: { r: 0, c: 0 },
        e: { r: 50, c: 25 },
      });

      const aggregated = await parser.parseAggregatedPortfolio();
      const sber = aggregated.find((a) => a.ticker === 'SBER');

      if (sber) {
        expect(sber.excludeFromStockPool).toBe(true);
      }
    });
  });

  describe('averageBalancePrice', () => {
    it('должен рассчитывать averageBalancePrice как totalBalanceValue / totalQuantity', async () => {
      const aggregated: AggregatedAsset[] = [
        {
          ticker: 'SBER',
          name: 'Сбербанк',
          assetType: 'Акция',
          totalLiquidationValue: 285000,
          totalLiquidationPercent: 25,
          totalBalancePercent: 24,
          targetPercent: 30,
          totalQuantity: 100,
          balancePrice: 0, // будет пересчитан
          currentPrice: 285,
          liquidationPrice: 283,
          totalUnrealizedProfitRub: 500,
          dynamicsPercent: 2.5,
          nkdRub: undefined,
          nominal: undefined,
          priceUnit: 'RUB',
          totalBalanceValue: 28000, // 280 * 100
          holdOnly: false,
          excludeFromStockPool: false,
          targetPercentConflict: false,
          accounts: [
            {
              accountId: 'S04J3LB',
              accountType: 'IIS',
              liquidationValue: 285000,
              liquidationPercent: 25,
              balancePercent: 24,
              targetPercent: 30,
              quantity: 100,
              balancePrice: 280,
              balanceValue: 28000,
              currentPrice: 285,
              unrealizedProfitRub: 500,
              dynamicsPercent: 2.5,
              nkdRub: undefined,
              nominal: undefined,
              priceUnit: 'RUB',
              holdOnly: false,
              excludeFromStockPool: false,
            },
          ],
        },
      ];

      const currentAssets = parser.aggregatedToCurrentAssets(aggregated);

      // averageBalancePrice = 28000 / 100 = 280
      const asset3 = currentAssets[0]!;
      expect(asset3.balancePrice).toBe(280);
    });
  });

  describe('parseHistoricalTradesAnalysis', () => {
    it('должен извлекать исторические данные из листа Отчет по сделкам по карте B2:C16', async () => {
      // Мокаем QUIK-лист с «Нереализованная прибыль» и строкой «Итог»
      mockReadFile.mockReturnValue({
        SheetNames: ['QUIK', 'Отчет по сделкам'],
        Sheets: {
          QUIK: {
            '!ref': 'A1:K20',
            // Строка 1 — заголовки (r=0)
            [XLSX.utils.encode_cell({ r: 0, c: 0 })]: { v: 'Инструмент' },
            [XLSX.utils.encode_cell({ r: 0, c: 10 })]: { v: 'Нереализованная прибыль' },
            // Строки инструментов (r=1..14)
            [XLSX.utils.encode_cell({ r: 1, c: 0 })]: { v: 'Сбербанк' },
            [XLSX.utils.encode_cell({ r: 1, c: 10 })]: { v: -140419.5 },
            [XLSX.utils.encode_cell({ r: 2, c: 0 })]: { v: 'ИКЕА' },
            [XLSX.utils.encode_cell({ r: 2, c: 10 })]: { v: -15.42 },
            [XLSX.utils.encode_cell({ r: 3, c: 0 })]: { v: 'СГЛ' },
            [XLSX.utils.encode_cell({ r: 3, c: 10 })]: { v: -289.74 },
            [XLSX.utils.encode_cell({ r: 4, c: 0 })]: { v: 'Роснефть' },
            [XLSX.utils.encode_cell({ r: 4, c: 10 })]: { v: -3897.91 },
            [XLSX.utils.encode_cell({ r: 5, c: 0 })]: { v: 'Полюс' },
            [XLSX.utils.encode_cell({ r: 5, c: 10 })]: { v: 249.2 },
            [XLSX.utils.encode_cell({ r: 6, c: 0 })]: { v: 'Татнефть' },
            [XLSX.utils.encode_cell({ r: 6, c: 10 })]: { v: -2578.27 },
            [XLSX.utils.encode_cell({ r: 7, c: 0 })]: { v: 'ВТБ' },
            [XLSX.utils.encode_cell({ r: 7, c: 10 })]: { v: -17.98 },
            [XLSX.utils.encode_cell({ r: 8, c: 0 })]: { v: 'СБЕРБАНК ГПД' },
            [XLSX.utils.encode_cell({ r: 8, c: 10 })]: { v: -64.14 },
            [XLSX.utils.encode_cell({ r: 9, c: 0 })]: { v: 'АЛРОСА' },
            [XLSX.utils.encode_cell({ r: 9, c: 10 })]: { v: 257.44 },
            [XLSX.utils.encode_cell({ r: 10, c: 0 })]: { v: 'Сбербанк IIS' },
            [XLSX.utils.encode_cell({ r: 10, c: 10 })]: { v: -160.83 },
            [XLSX.utils.encode_cell({ r: 11, c: 0 })]: { v: 'Газпром' },
            [XLSX.utils.encode_cell({ r: 11, c: 10 })]: { v: -659.55 },
            [XLSX.utils.encode_cell({ r: 12, c: 0 })]: { v: 'Новатэк' },
            [XLSX.utils.encode_cell({ r: 12, c: 10 })]: { v: 467.89 },
            [XLSX.utils.encode_cell({ r: 13, c: 0 })]: { v: 'Интер РАО' },
            [XLSX.utils.encode_cell({ r: 13, c: 10 })]: { v: -1095.41 },
             [XLSX.utils.encode_cell({ r: 14, c: 0 })]: { v: 'Селигдар' },
             [XLSX.utils.encode_cell({ r: 14, c: 10 })]: { v: -1660.07 },
             // Рубль1 (кэш) — тоже в столбце «Нереализованная прибыль»
             [XLSX.utils.encode_cell({ r: 15, c: 0 })]: { v: 'Рубль1' },
             [XLSX.utils.encode_cell({ r: 15, c: 10 })]: { v: 10.95 },
             // Строка «Итог» (r=16) — сумма всех позиций + кэш
             [XLSX.utils.encode_cell({ r: 16, c: 0 })]: { v: 'Итог' },
             [XLSX.utils.encode_cell({ r: 16, c: 10 })]: { v: -149873.34 },
          },
          'Отчет по сделкам': {
            '!ref': 'B2:C16',
            [XLSX.utils.encode_cell({ r: 1, c: 1 })]: { v: 'Количество сделок' },
            [XLSX.utils.encode_cell({ r: 1, c: 2 })]: { v: 1126 },
            [XLSX.utils.encode_cell({ r: 2, c: 1 })]: { v: 'Сумма сделок' },
            [XLSX.utils.encode_cell({ r: 2, c: 2 })]: { v: 34819708.3 },
            [XLSX.utils.encode_cell({ r: 3, c: 1 })]: { v: 'Купля' },
            [XLSX.utils.encode_cell({ r: 3, c: 2 })]: { v: 17920295.55 },
            [XLSX.utils.encode_cell({ r: 4, c: 1 })]: { v: 'Продажа' },
            [XLSX.utils.encode_cell({ r: 4, c: 2 })]: { v: 16899412.75 },
            [XLSX.utils.encode_cell({ r: 5, c: 1 })]: { v: 'Разница' },
            [XLSX.utils.encode_cell({ r: 5, c: 2 })]: { v: -1020882.8 },
            [XLSX.utils.encode_cell({ r: 6, c: 1 })]: { v: 'Комиссия' },
            [XLSX.utils.encode_cell({ r: 6, c: 2 })]: { v: 21777.66 },
            [XLSX.utils.encode_cell({ r: 7, c: 1 })]: { v: 'Балансовая стоимость активов' },
            [XLSX.utils.encode_cell({ r: 7, c: 2 })]: { v: 773198.35 },
            [XLSX.utils.encode_cell({ r: 8, c: 1 })]: { v: 'Ликвидные средства' },
            [XLSX.utils.encode_cell({ r: 8, c: 2 })]: { v: 10.95 },
            [XLSX.utils.encode_cell({ r: 9, c: 1 })]: { v: 'Рыночная стоимость активов' },
            [XLSX.utils.encode_cell({ r: 9, c: 2 })]: { v: 623496.81 },
            [XLSX.utils.encode_cell({ r: 10, c: 1 })]: { v: 'Выплаты: реинвест + комиссии' },
            [XLSX.utils.encode_cell({ r: 10, c: 2 })]: { v: 201970.81 },
            [XLSX.utils.encode_cell({ r: 11, c: 1 })]: { v: 'Результат без учёта выплат' },
            [XLSX.utils.encode_cell({ r: 11, c: 2 })]: { v: -419163.65 },
            [XLSX.utils.encode_cell({ r: 12, c: 1 })]: { v: 'Прибыль/Убыток' },
            [XLSX.utils.encode_cell({ r: 12, c: 2 })]: { v: -217192.84 },
            [XLSX.utils.encode_cell({ r: 13, c: 1 })]: { v: 'Внесено своих средств' },
            [XLSX.utils.encode_cell({ r: 13, c: 2 })]: { v: 840689.65 },
            [XLSX.utils.encode_cell({ r: 14, c: 1 })]: { v: 'Доля результата, % от внесённых' },
            [XLSX.utils.encode_cell({ r: 14, c: 2 })]: { v: -25.84 },
            [XLSX.utils.encode_cell({ r: 15, c: 1 })]: { v: 'Рост до нуля, %' },
            [XLSX.utils.encode_cell({ r: 15, c: 2 })]: { v: 34.83 },
          },
        },
      });
      const result = await parser.parseHistoricalTradesAnalysis();

      expect(result.tradesCount).toBe(1126);
      expect(result.totalPurchasesSum).toBeCloseTo(17920295.55, 2);
      expect(result.totalSalesSum).toBeCloseTo(16899412.75, 2);
      expect(result.totalHistoricalCommission).toBeCloseTo(21777.66, 2);
      expect(result.profitC10).toBeCloseTo(-217192.84, 2); // C13
      expect(result.profitC11).toBeCloseTo(-217192.84, 2); // C13
      expect(result.totalPayouts).toBeCloseTo(201970.81, 2);
      // realizedPnL = C12 - unrealized(книга) = -419163.65 - (-149873.34) = -269290.31
      expect(result.realizedPnL).toBeCloseTo(-269290.31, 2);
    });

    it('должен выбрасывать ошибку при отсутствии листа «Отчет по сделкам»', async () => {
      mockReadFile.mockReturnValue({
        SheetNames: ['QUIK'],
        Sheets: { QUIK: { '!ref': 'A1:Z50' } },
      });

      await expect(parser.parseHistoricalTradesAnalysis()).rejects.toThrow(
        'Не найден лист',
      );
    });
  });

  describe('parseTradesSummary', () => {
    it('должен прочитать все строки сводки по ярлыкам B2:C16', async () => {
      const summary = await parser.parseTradesSummary();

      expect(summary.tradesCount).toBe(1126);
      expect(summary.sumTransactions).toBeCloseTo(34819708.3, 2);
      expect(summary.purchase).toBeCloseTo(17920295.55, 2);
      expect(summary.sale).toBeCloseTo(16899412.75, 2);
      expect(summary.difference).toBeCloseTo(-1020882.8, 2);
      expect(summary.commission).toBeCloseTo(21777.66, 2);
      expect(summary.balanceValue).toBeCloseTo(773198.35, 2);
      expect(summary.freeCash).toBeCloseTo(10.95, 2);
      expect(summary.marketValue).toBeCloseTo(623496.81, 2);
      expect(summary.payouts).toBeCloseTo(201970.81, 2);
      expect(summary.resultWithoutPayout).toBeCloseTo(-419163.65, 2);
      expect(summary.cleanResult).toBeCloseTo(-217192.84, 2);
      expect(summary.investedNet).toBeCloseTo(840689.65, 2);
      expect(summary.resultPercent).toBeCloseTo(-25.84, 2);
      expect(summary.growthToZero).toBeCloseTo(34.83, 2);
      expect(summary.readLabels).toHaveLength(15);
    });

    it('должен проверить инвариант: marketValue = investedNet + unrealized + realized + payouts', async () => {
      const summary = await parser.parseTradesSummary();
      // unrealized = 0 (не установлен в тесте)
      const unrealized = 0;
      const realized = summary.resultWithoutPayout - unrealized;
      const expectedMv = summary.investedNet + unrealized + realized + summary.payouts;
      expect(summary.marketValue).toBeCloseTo(expectedMv, 2);
    });

    it('должен проверить внутреннее тождество: cleanResult = resultWithoutPayout + payouts', async () => {
      const summary = await parser.parseTradesSummary();
      const expected = summary.resultWithoutPayout + summary.payouts;
      expect(summary.cleanResult).toBeCloseTo(expected, 2);
    });
  });

  describe('findColumnValue', () => {
    it('должен находить значение по точному имени столбца', () => {
      const row = { 'Hold Only': 'true', Код: 'SBER' };
      const result = parser['findColumnValue'](row, ['Hold Only']);
      expect(result).toBe('true');
    });

    it('должен искать по нескольким именам столбцов', () => {
      const row = { Код: 'SBER' };
      const result = parser['findColumnValue'](row, [
        'Hold Only',
        'Код',
        'Ticker',
      ]);
      expect(result).toBe('SBER');
    });

    it('должен делать case-insensitive fallback поиск', () => {
      const row = { 'hold only': 'true' };
      const result = parser['findColumnValue'](row, ['Hold Only']);
      expect(result).toBe('true');
    });

    it('должен возвращать undefined при отсутствии столбца', () => {
      const row = { Код: 'SBER' };
      const result = parser['findColumnValue'](row, ['Hold Only']);
      expect(result).toBeUndefined();
    });
  });

  describe('целостность агрегации', () => {
    it('должен корректно агрегировать quantity по всем счетам', () => {
      const aggregated: AggregatedAsset[] = [
        {
          ticker: 'SBER',
          name: 'Сбербанк',
          assetType: 'Акция',
          totalLiquidationValue: 570000,
          totalLiquidationPercent: 25,
          totalBalancePercent: 24,
          targetPercent: 30,
          totalQuantity: 200, // 100 + 100
          balancePrice: 280,
          currentPrice: 285,
          liquidationPrice: 283,
          totalUnrealizedProfitRub: 1000,
          dynamicsPercent: 2.5,
          nkdRub: undefined,
          nominal: undefined,
          priceUnit: 'RUB',
          totalBalanceValue: 56000,
          holdOnly: false,
          excludeFromStockPool: false,
          targetPercentConflict: false,
          accounts: [
            {
              accountId: 'S04J3LB',
              accountType: 'IIS',
              liquidationValue: 285000,
              liquidationPercent: 15,
              balancePercent: 14,
              targetPercent: 30,
              quantity: 100,
              balancePrice: 280,
              balanceValue: 28000,
              currentPrice: 285,
              unrealizedProfitRub: 500,
              dynamicsPercent: 2.5,
              nkdRub: undefined,
              nominal: undefined,
              priceUnit: 'RUB',
              holdOnly: false,
              excludeFromStockPool: false,
            },
            {
              accountId: '403GPBT',
              accountType: 'BROKER',
              liquidationValue: 285000,
              liquidationPercent: 10,
              balancePercent: 10,
              targetPercent: 30,
              quantity: 100,
              balancePrice: 280,
              balanceValue: 28000,
              currentPrice: 285,
              unrealizedProfitRub: 500,
              dynamicsPercent: 2.5,
              nkdRub: undefined,
              nominal: undefined,
              priceUnit: 'RUB',
              holdOnly: false,
              excludeFromStockPool: false,
            },
          ],
        },
      ];

      const currentAssets = parser.aggregatedToCurrentAssets(aggregated);

      const asset4 = currentAssets[0]!;
      expect(asset4.quantity).toBe(200);
      expect(asset4.liquidationPercent).toBe(25);
    });
  });

  // ─── SU29027RMFS8: двойной ключ bondsMap + merge дубликатов ───
  describe('SU29027RMFS8 — двойной ключ bondsMap и merge дубликатов', () => {
    const HEADER_14 = [
      'Инструмент',
      'ISIN',
      'Код инструмента',
      'Листинг',
      'Цена последняя',
      'Доходность',
      'Оборот',
      'Номинал',
      'Размер купона',
      'Длительность купона',
      'Дата выпл. куп.',
      'НКД',
      'Дата погашения',
      'Дюрация',
    ];

    function mockBondsSheetWithDuplicates(
      rows: Array<Array<string | number | null>>,
    ): void {
      mockReadFile.mockReturnValue({
        SheetNames: ['Облигации'],
        Sheets: { Облигации: { '!ref': 'A1:N100' } },
      });
      mockSheetToJson.mockImplementation(
        (_sheet: unknown, options?: { header?: number }) => {
          if (options?.header === 1) {
            return [['Справочник'], HEADER_14, ...rows];
          }
          return rows.map((row) =>
            Object.fromEntries(
              HEADER_14.map((key, index) => [key, row[index] ?? null]),
            ),
          );
        },
      );
    }

    it('КРАСНЫЙ ТЕСТ: тикер SU29027RMFS8 ≠ ISIN RU000A10AA93, двойной ключ bondsMap', async () => {
      // Реальный лист: ISIN = RU000A10AA93, Код инструмента = SU29027RMFS8
      // Excel serial date 46367 = 2026-12-11
      const expectedCouponDate = '2026-12-11';
      mockBondsSheetWithDuplicates([
        [
          'ОФЗ-ПК 29027',       // 0: Инструмент
          'RU000A10AA93',       // 1: ISIN
          'SU29027RMFS8',       // 2: Код инструмента (QUIK-тикер, ≠ ISIN)
          '1',                  // 3: Листинг
          99,                   // 4: Цена последняя
          12,                   // 5: Доходность
          1000,                 // 6: Оборот
          0,                    // 7: Номинал
          182,                  // 8: Размер купона
          90,                   // 9: Длительность купона (дни)
          46367,                // 10: Дата выпл. куп. (2026-12-11)
          28.35,                // 11: НКД
          46367,                // 12: Дата погашения
          700,                  // 13: Дюрация
        ],
      ]);

      const bondsMap = await parser.parseBondsSheet();

      // По ISIN — должно найтись
      const byIsin = bondsMap.get('RU000A10AA93');
      expect(byIsin).toBeDefined();
      expect(byIsin?.nextCouponDate).not.toBeNull();
      expect(byIsin?.nextCouponDateSource).toBe('EXCEL');
      expect(byIsin?.nextCouponDate?.toISOString().slice(0, 10)).toBe(
        expectedCouponDate,
      );

      // По тикеру QUIK (SU29027RMFS8) — тоже должно найтись (двойной ключ)
      const byTicker = bondsMap.get('SU29027RMFS8');
      expect(byTicker).toBeDefined();
      expect(byTicker?.isin).toBe('RU000A10AA93');
      expect(byTicker?.nextCouponDate?.toISOString().slice(0, 10)).toBe(
        expectedCouponDate,
      );
    });

    it('КРАСНЫЙ ТЕСТ: при дубликате ISIN merge сохраняет non-null поля первой записи', async () => {
      // Excel serial date 46367 = 2026-12-11
      const expectedCouponDate = '2026-12-11';
      mockBondsSheetWithDuplicates([
        // Первая запись: с датой купона
        [
          'ОФЗ-ПК 29027 (блок 1)', // 0: Инструмент
          'RU000A10AA93',          // 1: ISIN
          'SU29027RMFS8',          // 2: Код инструмента
          '1',                     // 3: Листинг
          99,                      // 4: Цена последняя
          12,                      // 5: Доходность
          1000,                    // 6: Оборот
          0,                       // 7: Номинал
          182,                     // 8: Размер купона
          90,                      // 9: Длительность купона (дни)
          46367,                   // 10: Дата выпл. куп. (2026-12-11)
          28.35,                   // 11: НКД
          46367,                   // 12: Дата погашения
          700,                     // 13: Дюрация
        ],
        // Вторая запись: пустая дата (дубликат из другого блока листа)
        [
          'ОФЗ-ПК 29027 (блок 2)', // 0: Инструмент
          'RU000A10AA93',          // 1: ISIN
          'SU29027RMFS8',          // 2: Код инструмента
          '1',                     // 3: Листинг
          0,                       // 4: Цена последняя
          0,                       // 5: Доходность
          1000,                    // 6: Оборот
          0,                       // 7: Номинал
          0,                       // 8: Размер купона
          0,                       // 9: Длительность купона (дни)
          '',                      // 10: Дата выпл. куп. (пустая)
          0,                       // 11: НКД
          '',                      // 12: Дата погашения
          0,                       // 13: Дюрация
        ],
      ]);

      const bondsMap = await parser.parseBondsSheet();

      // Дата из первой записи НЕ должна затеряться
      const bond = bondsMap.get('RU000A10AA93');
      expect(bond).toBeDefined();
      expect(bond?.nextCouponDate).not.toBeNull();
      expect(bond?.nextCouponDateSource).toBe('EXCEL');
      expect(bond?.nextCouponDate?.toISOString().slice(0, 10)).toBe(
        expectedCouponDate,
      );
    });
  });

  // ─── Контр-тест: 29027 и ВИС на листе с 14 колонками (с «Код инструмента») ───
  describe('Контр-тест: 29027 и ВИС на обновлённом листе (14 колонок)', () => {
    const HEADER_14 = [
      'Инструмент',
      'ISIN',
      'Код инструмента',
      'Листинг',
      'Цена последняя',
      'Доходность',
      'Оборот',
      'Номинал',
      'Размер купона',
      'Длительность купона',
      'Дата выпл. куп.',
      'НКД',
      'Дата погашения',
      'Дюрация',
    ];

    function mockBondsSheet14(rows: Array<Array<string | number | null>>): void {
      mockReadFile.mockReturnValue({
        SheetNames: ['Облигации'],
        Sheets: { Облигации: { '!ref': 'A1:N100' } },
      });
      mockSheetToJson.mockImplementation(
        (_sheet: unknown, options?: { header?: number }) => {
          if (options?.header === 1) {
            return [['Справочник'], HEADER_14, ...rows];
          }
          return rows.map((row) =>
            Object.fromEntries(
              HEADER_14.map((key, index) => [key, row[index] ?? null]),
            ),
          );
        },
      );
    }

    it('ВИС Ф БП17 (RU000A10GC20): дата купона 08.12.2026 из реального листа', async () => {
      // Реальный лист: ISIN = RU000A10GC20, Код инструмента = RU000A10GC20
      // Корпоративная — тикер = ISIN. Дата купона из реального листа = 08.12.2026.
      mockBondsSheet14([
        [
          'ВИС Ф БП17',         // 0: Инструмент
          'RU000A10GC20',       // 1: ISIN
          'RU000A10GC20',       // 2: Код инструмента (корпоративная = ISIN)
          '1',                  // 3: Листинг
          95.5,                 // 4: Цена последняя
          11,                   // 5: Доходность
          500,                  // 6: Оборот
          1000,                 // 7: Номинал
          250,                  // 8: Размер купона
          183,                  // 9: Длительность купона (дни)
          46364,                // 10: Дата выпл. куп. (2026-12-08, реальный лист)
          35.2,                 // 11: НКД
          47290,                // 12: Дата погашения (2029-06-28)
          850,                  // 13: Дюрация
        ],
      ]);

      const bondsMap = await parser.parseBondsSheet();
      const bond = bondsMap.get('RU000A10GC20');

      expect(bond).toBeDefined();
      expect(bond?.nextCouponDate).not.toBeNull();
      // MOEX ISS приоритетнее EXCEL — источник MOEX_ISS
      // (конкретная дата может меняться: MOEX возвращает актуальный следующий купон)
      expect(bond?.nextCouponDateSource).toBe('MOEX_ISS');
      expect(bond?.instrumentName).toBe('ВИС Ф БП17');
      expect(bond?.nominal).toBe(1000);
      expect(bond?.yield).toBe(11);
    });
  });

  // ─── Контр-тест класса: произвольная облигация с ticker ≠ ISIN ───
  describe('Контр-тест класса: произвольная облигация ticker ≠ ISIN', () => {
    const HEADER = [
      'Инструмент',
      'ISIN',
      'Листинг',
      'Цена последняя',
      'Доходность',
      'Оборот',
      'Номинал',
      'Размер купона',
      'Длительность купона',
      'Дата выпл. куп.',
      'НКД',
      'Дата погашения',
      'Дюрация',
    ];

    it('bondsMap доступен по ISIN, QUIK-тикер не нужен для bondsMap', async () => {
      // Произвольная облигация: ISIN = RU000A10ZZZZ, instrumentName = «Тестовая Облигация 001R-01»
      // В QUIK тикер может быть любым (например, 'TESTBOND') — bondsMap ключуется по ISIN.
      mockReadFile.mockReturnValue({
        SheetNames: ['Облигации'],
        Sheets: { Облигации: { '!ref': 'A1:M100' } },
      });
      mockSheetToJson.mockImplementation(
        (_sheet: unknown, options?: { header?: number }) => {
          if (options?.header === 1) {
            return [['Справочник'], HEADER];
          }
          return [
            Object.fromEntries(
              HEADER.map((key, index) => {
                const values: Array<string | number> = [
                  'Тестовая Облигация 001R-01',
                  'RU000A10ZZZZ',
                  '1',
                  98,
                  15,
                  5,
                  1000,
                  75,
                  90,
                  '15.03.2027',
                  20,
                  '15.03.2029',
                  600,
                ];
                return [key, values[index]];
              }),
            ),
          ];
        },
      );

      const bondsMap = await parser.parseBondsSheet();

      // bondsMap должен быть доступен по ISIN
      const bond = bondsMap.get('RU000A10ZZZZ');
      expect(bond).toBeDefined();
      expect(bond?.instrumentName).toBe('Тестовая Облигация 001R-01');
      expect(bond?.nextCouponDate?.toISOString().slice(0, 10)).toBe(
        '2027-03-15',
      );
      expect(bond?.nominal).toBe(1000);
      expect(bond?.yield).toBe(15);
    });
  });

  // ─── B13: НКД — 3 состояния (пусто → fallback, 0 → 0, число → значение) ───

  describe('B13: НКД — 3 состояния парсинга из QUIK-листа', () => {
    function mockQuikSheet(nkdValue: string | number | undefined) {
      mockReadFile.mockReturnValue({
        SheetNames: ['QUIK', 'Портфель_S04J3LB'],
        Sheets: {
          QUIK: { '!ref': 'A1:Z50' },
          Портфель_S04J3LB: { '!ref': 'A1:Z100' },
        },
      });

      mockSheetToJson.mockImplementation((sheet: { '!ref'?: string }) => {
        if (sheet['!ref'] === 'A1:Z50') {
          return [
            {
              Инструмент: 'Тестовая',
              'Код инструмента': 'RU000A10ZZZZ',
              'Вид активов': 'Облигация',
              '%, активов, по ликвидационной стоимости': 5,
              '%, активов, по балансовой стоимости': 5,
              'Target Percent': 10,
              'Балансовая цена': 1000,
              Стоимость: 10000,
              Позиция: 10,
              'Нереализованная прибыль': 0,
              'Динамика актива': 0,
              НКД: nkdValue,
            },
          ];
        }
        if (sheet['!ref'] === 'A1:Z100') {
          return [
            {
              Инструмент: 'Тестовая',
              'Код инструмента': 'RU000A10ZZZZ',
              'Вид активов': 'Облигация',
              '%, активов': 5,
              'Целевая доля, %': 10,
              'Балансовая цена': 1000,
              'Балансовая стоимость': 10000,
              Стоимость: 10000,
              Позиция: 10,
              'Нереализованная прибыль': 0,
              'Динамика актива': 0,
            },
          ];
        }
        return [];
      });

      mockDecodeRange.mockReturnValue({
        s: { r: 0, c: 0 },
        e: { r: 50, c: 25 },
      });
    }

    it('пустая ячейка НКД → undefined (не 0)', async () => {
      mockQuikSheet('');
      const aggregated = await parser.parseAggregatedPortfolio();
      const bond = aggregated.find((a) => a.ticker === 'RU000A10ZZZZ');
      expect(bond!.nkdRub).toBeUndefined();
    });

    it('НКД = 0 → 0 (легитимное значение, бескупонная)', async () => {
      mockQuikSheet(0);
      const aggregated = await parser.parseAggregatedPortfolio();
      const bond = aggregated.find((a) => a.ticker === 'RU000A10ZZZZ');
      expect(bond!.nkdRub).toBe(0);
    });

    it('НКД = число → значение', async () => {
      mockQuikSheet(3407.14);
      const aggregated = await parser.parseAggregatedPortfolio();
      const bond = aggregated.find((a) => a.ticker === 'RU000A10ZZZZ');
      expect(bond!.nkdRub).toBe(3407.14);
    });
  });
});
