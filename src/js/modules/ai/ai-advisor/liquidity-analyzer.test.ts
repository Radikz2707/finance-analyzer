import {
  LiquidityAnalyzer,
  DEFAULT_THRESHOLDS,
  BOND_THRESHOLDS,
} from './liquidity-analyzer.js';

// ──────────────────────────────────────────────
// BOND_THRESHOLDS — базовая проверка порогов
// ──────────────────────────────────────────────

describe('BOND_THRESHOLDS — пороги ниже чем для акций', () => {
  it('имеет все обязательные поля', () => {
    expect(BOND_THRESHOLDS.highTurnoverMin).toBe(5e7);    // 50 млн
    expect(BOND_THRESHOLDS.mediumTurnoverMin).toBe(5e6);   // 5 млн
    expect(BOND_THRESHOLDS.lowTurnoverMin).toBe(5e5);      // 500 тыс
    expect(BOND_THRESHOLDS.highRatioMin).toBe(Infinity);   // отключено
    expect(BOND_THRESHOLDS.mediumRatioMin).toBe(Infinity); // отключено
    expect(BOND_THRESHOLDS.lowRatioMin).toBe(Infinity);    // отключено
  });

  it('все пороги ниже DEFAULT_THRESHOLDS', () => {
    expect(BOND_THRESHOLDS.highTurnoverMin).toBeLessThan(DEFAULT_THRESHOLDS.highTurnoverMin);
    expect(BOND_THRESHOLDS.mediumTurnoverMin).toBeLessThan(DEFAULT_THRESHOLDS.mediumTurnoverMin);
    expect(BOND_THRESHOLDS.lowTurnoverMin).toBeLessThan(DEFAULT_THRESHOLDS.lowTurnoverMin);
  });
});

// ──────────────────────────────────────────────
// RU000A10GC20 (GC20) — конкретный кейс из отчёта
// ──────────────────────────────────────────────

describe('BOND_THRESHOLDS — GC20 (RU000A10GC20) оборот 7.9 млн', () => {
  const marketValue = 500_000_000;
  const analyzer = new LiquidityAnalyzer(BOND_THRESHOLDS);

  it('оборот 7.9 млн → MEDIUM (не UNKNOWN и не CRITICAL)', () => {
    const result = analyzer.analyze([
      {
        ticker: 'RU000A10GC20',
        name: 'ГК Ростсельмаш',
        marketValue,
        dailyTurnover: 7_900_000,
      },
    ]);

    expect(result.assets.length).toBe(1);
    expect(result.assets[0]!.liquidityLevel).toBe('MEDIUM');
    expect(result.assets[0]!.dailyTurnover).toBe(7_900_000);
  });

  it('оборот 3 млн → LOW', () => {
    const result = analyzer.analyze([
      {
        ticker: 'RU000A10GC20',
        name: 'ГК Ростсельмаш',
        marketValue,
        dailyTurnover: 3_000_000,
      },
    ]);
    expect(result.assets[0]!.liquidityLevel).toBe('LOW');
  });

  it('оборот 100 тыс → CRITICAL', () => {
    const result = analyzer.analyze([
      {
        ticker: 'RU000A10GC20',
        name: 'ГК Ростсельмаш',
        marketValue,
        dailyTurnover: 100_000,
      },
    ]);
    expect(result.assets[0]!.liquidityLevel).toBe('CRITICAL');
  });

  it('null оборот → UNKNOWN (нет данных, trigger fallback)', () => {
    const a = new LiquidityAnalyzer(BOND_THRESHOLDS);
    const result = a.analyze([
      {
        ticker: 'RU000A10GC20',
        name: 'ГК Ростсельмаш',
        marketValue: 29_595,
        dailyTurnover: null,
      },
    ]);
    expect(result.assets[0]!.liquidityLevel).toBe('UNKNOWN');
    expect(result.assets[0]!.dailyTurnover).toBe(null);
  });

  it('0 оборот → CRITICAL (нет торгов)', () => {
    const a = new LiquidityAnalyzer(BOND_THRESHOLDS);
    const result = a.analyze([
      {
        ticker: 'RU000A10GC20',
        name: 'ГК Ростсельмаш',
        marketValue: 29_595,
        dailyTurnover: 0,
      },
    ]);
    expect(result.assets[0]!.liquidityLevel).toBe('CRITICAL');
    expect(result.assets[0]!.dailyTurnover).toBe(0);
    expect(result.assets[0]!.warning).toContain('нет торгов');
  });

  it('числовой оборот → уровень по порогам (BOND_THRESHOLDS)', () => {
    const a = new LiquidityAnalyzer(BOND_THRESHOLDS);
    let r = a.analyze([{ ticker: 'A', name: 'A', marketValue: 30_000, dailyTurnover: 51_000_000 }]);
    expect(r.assets[0]!.liquidityLevel).toBe('HIGH');
    r = a.analyze([{ ticker: 'B', name: 'B', marketValue: 30_000, dailyTurnover: 6_000_000 }]);
    expect(r.assets[0]!.liquidityLevel).toBe('MEDIUM');
    r = a.analyze([{ ticker: 'C', name: 'C', marketValue: 30_000, dailyTurnover: 600_000 }]);
    expect(r.assets[0]!.liquidityLevel).toBe('LOW');
    r = a.analyze([{ ticker: 'D', name: 'D', marketValue: 30_000, dailyTurnover: 0 }]);
    expect(r.assets[0]!.liquidityLevel).toBe('CRITICAL');
  });

  it('ровно mediumTurnoverMin (5 млн) → MEDIUM', () => {
    const result = analyzer.analyze([
      { ticker: 'B', name: 'B', marketValue: 30_000, dailyTurnover: 5_000_000 },
    ]);
    expect(result.assets[0]!.liquidityLevel).toBe('MEDIUM');
  });

  it('ровно lowTurnoverMin (500 тыс) → LOW', () => {
    const result = analyzer.analyze([
      { ticker: 'B', name: 'B', marketValue: 30_000, dailyTurnover: 500_000 },
    ]);
    expect(result.assets[0]!.liquidityLevel).toBe('LOW');
  });

  it('ровно highTurnoverMin (50 млн) → HIGH', () => {
    const result = analyzer.analyze([
      { ticker: 'B', name: 'B', marketValue: 30_000, dailyTurnover: 50_000_000 },
    ]);
    expect(result.assets[0]!.liquidityLevel).toBe('HIGH');
  });

  it('на 1 рубль ниже mediumTurnoverMin (4.99 млн) → LOW', () => {
    const result = analyzer.analyze([
      { ticker: 'B', name: 'B', marketValue: 30_000, dailyTurnover: 4_999_999 },
    ]);
    expect(result.assets[0]!.liquidityLevel).toBe('LOW');
  });
  });

  // ─── Таблица "было → стало" для GC20 ───

  describe('BOND_THRESHOLDS — таблица "было → стало" для GC20', () => {
    const defaultAnalyzer = new LiquidityAnalyzer(DEFAULT_THRESHOLDS);
    const bondAnalyzer = new LiquidityAnalyzer(BOND_THRESHOLDS);
    const marketValue = 29_595; // 30 × 986.50

    it('DEFAULT (акции): GC20 → HIGH (ratio 26694% > 10% highRatioMin)', () => {
      const result = defaultAnalyzer.analyze([
        { ticker: 'BOND', name: 'Bond', marketValue, dailyTurnover: 7_900_000 },
      ]);
      expect(result.assets[0]!.liquidityLevel).toBe('HIGH');
    });

    it('BOND: GC20 → MEDIUM', () => {
      const result = bondAnalyzer.analyze([
        { ticker: 'BOND', name: 'Bond', marketValue, dailyTurnover: 7_900_000 },
      ]);
      expect(result.assets[0]!.liquidityLevel).toBe('MEDIUM');
    });

    it('таблица "было → стало" для разных оборотов', () => {
      const testCases = [
        { turnover: 100_000_000, expected: 'HIGH' },
        { turnover: 20_000_000, expected: 'MEDIUM' },
        { turnover: 7_900_000, expected: 'MEDIUM' },
        { turnover: 3_000_000, expected: 'LOW' },
        { turnover: 500_000, expected: 'LOW' },
        { turnover: 50_000, expected: 'CRITICAL' },
      ];
      for (const tc of testCases) {
        const result = bondAnalyzer.analyze([
          { ticker: 'BOND', name: 'Bond', marketValue, dailyTurnover: tc.turnover },
        ]);
        console.log(
          `[BOND_THRESHOLDS_TEST] ${tc.turnover / 1e6} млн: DEFAULT=` +
            defaultAnalyzer.analyze([{ ticker: 'BOND', name: 'Bond', marketValue, dailyTurnover: tc.turnover }]).assets[0]!.liquidityLevel +
            ` → BOND=${result.assets[0]!.liquidityLevel}`,
        );
        expect(result.assets[0]!.liquidityLevel).toBe(tc.expected);
      }
    });
  });

  // ─── Граничные значения ───

  describe('BOND_THRESHOLDS — граничные значения', () => {
    const analyzer = new LiquidityAnalyzer(BOND_THRESHOLDS);
    const testMarketValue = 30_000;

    it('ровно mediumTurnoverMin (5 млн) → MEDIUM', () => {
      const result = analyzer.analyze([
        { ticker: 'B', name: 'B', marketValue: testMarketValue, dailyTurnover: 5_000_000 },
      ]);
      expect(result.assets[0]!.liquidityLevel).toBe('MEDIUM');
    });

    it('ровно lowTurnoverMin (500 тыс) → LOW', () => {
      const result = analyzer.analyze([
        { ticker: 'B', name: 'B', marketValue: testMarketValue, dailyTurnover: 500_000 },
      ]);
      expect(result.assets[0]!.liquidityLevel).toBe('LOW');
    });

    it('ровно highTurnoverMin (50 млн) → HIGH', () => {
      const result = analyzer.analyze([
        { ticker: 'B', name: 'B', marketValue: testMarketValue, dailyTurnover: 50_000_000 },
      ]);
      expect(result.assets[0]!.liquidityLevel).toBe('HIGH');
    });

    it('на 1 рубль ниже mediumTurnoverMin (4.99 млн) → LOW', () => {
      const result = analyzer.analyze([
        { ticker: 'B', name: 'B', marketValue: testMarketValue, dailyTurnover: 4_999_999 },
      ]);
      expect(result.assets[0]!.liquidityLevel).toBe('LOW');
    });
  });

  // ──────────────────────────────────────────────
  // B4: Golden-тест ликвидности — 10 облигаций из baseline-full
  // ──────────────────────────────────────────────

describe('B4: Golden-тест ликвидности — 10 облигаций из baseline-full', () => {
  const analyzer = new LiquidityAnalyzer(BOND_THRESHOLDS);

  const bondAssets = [
    { ticker: 'RU000A109L49', name: 'АЛРОСА1Р1', mv: 33 * 998.30, turnover: 62_771_000 },
    { ticker: 'RU000A10FZ16', name: 'ДелПорт',   mv: 35 * 998.60, turnover: 72_180_000 },
    { ticker: 'RU000A10ER66', name: 'ФосАгро',   mv: 54 * 982.10, turnover: 12_032_000 },
    { ticker: 'RU000A10FXF8', name: 'ГТЛК',      mv: 59 * 998.80, turnover: 10_428_000 },
    { ticker: 'RU000A10DCF7', name: 'Новотр',    mv: 50 * 990.00, turnover: 8_567_000 },
    { ticker: 'RU000A10GC20', name: 'ВИС Ф БП17',mv: 30 * 986.50, turnover: 7_900_000 },
    { ticker: 'RU000A10C8F3', name: 'Брус-001P', mv: 25 * 850.60, turnover: 7_707_000 },
    { ticker: 'SU29027RMFS8', name: 'ОФЗ 29027', mv: 50 * 949.88, turnover: 4_322_000 },
    { ticker: 'RU000A10EC22', name: 'Селигдар',  mv: 60 * 952.70, turnover: 4_166_000 },
    { ticker: 'RU000A10EVJ7', name: 'Газпнф5P6R',mv: 34 * 1002.00, turnover: 2_412_000 },
  ];

  it('ровно 2 HIGH (ДелПорт, АЛРОСА)', () => {
    const results = analyzer.analyze(
      bondAssets.map((b) => ({
        ticker: b.ticker,
        name: b.name,
        marketValue: b.mv,
        dailyTurnover: b.turnover,
      })),
    );
    const high = results.assets.filter((a) => a.liquidityLevel === 'HIGH');
    expect(high.map((a) => a.ticker)).toContain('RU000A109L49');
    expect(high.map((a) => a.ticker)).toContain('RU000A10FZ16');
    expect(high.length).toBe(2);
  });

  it('ровно 5 MEDIUM (ФосАгро, ГТЛК, Новотр, ВИС, Брус)', () => {
    const results = analyzer.analyze(
      bondAssets.map((b) => ({
        ticker: b.ticker,
        name: b.name,
        marketValue: b.mv,
        dailyTurnover: b.turnover,
      })),
    );
    const medium = results.assets.filter((a) => a.liquidityLevel === 'MEDIUM');
    const mediumTickers = medium.map((a) => a.ticker);
    expect(mediumTickers).toContain('RU000A10ER66');
    expect(mediumTickers).toContain('RU000A10FXF8');
    expect(mediumTickers).toContain('RU000A10DCF7');
    expect(mediumTickers).toContain('RU000A10GC20');
    expect(mediumTickers).toContain('RU000A10C8F3');
    expect(medium.length).toBe(5);
  });

  it('ровно 3 LOW (ОФЗ, Селигдар, Газпнф)', () => {
    const results = analyzer.analyze(
      bondAssets.map((b) => ({
        ticker: b.ticker,
        name: b.name,
        marketValue: b.mv,
        dailyTurnover: b.turnover,
      })),
    );
    const low = results.assets.filter((a) => a.liquidityLevel === 'LOW');
    const lowTickers = low.map((a) => a.ticker);
    expect(lowTickers).toContain('SU29027RMFS8');
    expect(lowTickers).toContain('RU000A10EC22');
    expect(lowTickers).toContain('RU000A10EVJ7');
    expect(low.length).toBe(3);
  });

  it('нет UNKNOWN/CRITICAL среди 10 облигаций', () => {
    const results = analyzer.analyze(
      bondAssets.map((b) => ({
        ticker: b.ticker,
        name: b.name,
        marketValue: b.mv,
        dailyTurnover: b.turnover,
      })),
    );
    const unknownOrCritical = results.assets.filter(
      (a) => a.liquidityLevel === 'UNKNOWN' || a.liquidityLevel === 'CRITICAL',
    );
    expect(unknownOrCritical.length).toBe(0);
  });

  it('ratio для всех облигаций > 0.05, но level определяется turnover, не ratio', () => {
    const results = analyzer.analyze(
      bondAssets.map((b) => ({
        ticker: b.ticker,
        name: b.name,
        marketValue: b.mv,
        dailyTurnover: b.turnover,
      })),
    );
    for (const asset of results.assets) {
      expect(asset.turnoverToValueRatio).toBeGreaterThan(0.05);
    }
  });

  it('ВИС (RU000A10GC20) turnover 2,9 млн → LOW (не MEDIUM)', () => {
    const results = analyzer.analyze([
      {
        ticker: 'RU000A10GC20',
        name: 'ВИС Ф БП17',
        marketValue: 30 * 986.50,
        dailyTurnover: 2_900_000,
      },
    ]);
    expect(results.assets[0]!.liquidityLevel).toBe('LOW');
    expect(results.assets[0]!.dailyTurnover).toBe(2_900_000);
  });

  // ─── B4: Golden-тест ВИС (Excel 0 + MOEX null + Smart-Lab 7,7M → MEDIUM) ───

  it('ВИС: turnover 7,7 млн → MEDIUM (Smart-Lab fallback)', () => {
    // ВИС: marketValue = 30 × 986.50 = 29 595 ₽
    // Smart-Lab turnover = 7 700 000 > 5M → MEDIUM
    const results = analyzer.analyze([
      {
        ticker: 'RU000A10GC20',
        name: 'ВИС Ф БП17',
        marketValue: 30 * 986.50,
        dailyTurnover: 7_700_000,
      },
    ]);
    expect(results.assets[0]!.liquidityLevel).toBe('MEDIUM');
    expect(results.assets[0]!.dailyTurnover).toBe(7_700_000);
  });

  it('все три источника 0 → CRITICAL (нет торгов)', () => {
    const results = analyzer.analyze([
      {
        ticker: 'BOND',
        name: 'Бесоборотная',
        marketValue: 30_000,
        dailyTurnover: 0,
      },
    ]);
    expect(results.assets[0]!.liquidityLevel).toBe('CRITICAL');
    expect(results.assets[0]!.warning).toContain('нет торгов');
  });

  it('все три источника null → UNKNOWN (нет данных)', () => {
    const results = analyzer.analyze([
      {
        ticker: 'BOND',
        name: 'Без данных',
        marketValue: 30_000,
        dailyTurnover: null,
      },
    ]);
    expect(results.assets[0]!.liquidityLevel).toBe('UNKNOWN');
  });
});
