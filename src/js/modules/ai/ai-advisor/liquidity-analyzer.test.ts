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
    expect(BOND_THRESHOLDS.highRatioMin).toBe(0.05);       // 5%
    expect(BOND_THRESHOLDS.mediumRatioMin).toBe(0.01);     // 1%
    expect(BOND_THRESHOLDS.lowRatioMin).toBe(0.001);       // 0.1%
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
  // marketValue = 500 млн → ratio = turnover / 500M
  // turnover 7.9M → ratio = 1.58% → between 1% and 5% → MEDIUM (по ratio)
  // turnover 7.9M > 5M → MEDIUM (по turnover)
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

  it('null оборот → UNKNOWN', () => {
    const result = analyzer.analyze([
      {
        ticker: 'RU000A10GC20',
        name: 'ГК Ростсельмаш',
        marketValue,
        dailyTurnover: null,
      },
    ]);
    expect(result.assets[0]!.liquidityLevel).toBe('UNKNOWN');
  });

  it('оборот 60 млн → HIGH', () => {
    const result = analyzer.analyze([
      {
        ticker: 'RU000A10GC20',
        name: 'ГК Ростсельмаш',
        marketValue,
        dailyTurnover: 60_000_000,
      },
    ]);
    expect(result.assets[0]!.liquidityLevel).toBe('HIGH');
  });
});

// ──────────────────────────────────────────────
// Сравнение: DEFAULT vs BOND для GC20
// ──────────────────────────────────────────────

describe('BOND_THRESHOLDS — таблица "было → стало" для GC20', () => {
  const marketValue = 500_000_000;
  const bondTurnover = 7_900_000;

  it('DEFAULT (акции): GC20 → MEDIUM (ratio 1.58% > 1% mediumRatioMin)', () => {
    const analyzer = new LiquidityAnalyzer(DEFAULT_THRESHOLDS);
    const result = analyzer.analyze([
      {
        ticker: 'RU000A10GC20',
        name: 'ГК Ростсельмаш',
        marketValue,
        dailyTurnover: bondTurnover,
      },
    ]);
    // turnover 7.9M < 10M (lowTurnoverMin) → не LOW по turnover
    // ratio 1.58% > 1% (mediumRatioMin) → MEDIUM по ratio
    expect(result.assets[0]!.liquidityLevel).toBe('MEDIUM');
  });

  it('BOND: GC20 → MEDIUM', () => {
    const analyzer = new LiquidityAnalyzer(BOND_THRESHOLDS);
    const result = analyzer.analyze([
      {
        ticker: 'RU000A10GC20',
        name: 'ГК Ростсельмаш',
        marketValue,
        dailyTurnover: bondTurnover,
      },
    ]);
    expect(result.assets[0]!.liquidityLevel).toBe('MEDIUM');
  });

  it('таблица "было → стало" для разных оборотов', () => {
    const defaultAnalyzer = new LiquidityAnalyzer(DEFAULT_THRESHOLDS);
    const bondAnalyzer = new LiquidityAnalyzer(BOND_THRESHOLDS);

    const testCases = [
      { turnover: 100_000_000, label: '100 млн' },
      { turnover: 20_000_000, label: '20 млн' },
      { turnover: 7_900_000, label: '7.9 млн (GC20)' },
      { turnover: 3_000_000, label: '3 млн' },
      { turnover: 500_000, label: '500 тыс' },
      { turnover: 50_000, label: '50 тыс' },
    ];

    for (const tc of testCases) {
      const defaultResult = defaultAnalyzer.analyze([
        { ticker: 'BOND', name: 'Bond', marketValue, dailyTurnover: tc.turnover },
      ]);
      const bondResult = bondAnalyzer.analyze([
        { ticker: 'BOND', name: 'Bond', marketValue, dailyTurnover: tc.turnover },
      ]);

      console.log(
        `[BOND_THRESHOLDS_TEST] ${tc.label}: ` +
          `DEFAULT=${defaultResult.assets[0]!.liquidityLevel} → ` +
          `BOND=${bondResult.assets[0]!.liquidityLevel}`,
      );
    }
  });
});

// ──────────────────────────────────────────────
// Edge cases
// ──────────────────────────────────────────────

describe('BOND_THRESHOLDS — граничные значения', () => {
  const testMarketValue = 500_000_000;
  const analyzer = new LiquidityAnalyzer(BOND_THRESHOLDS);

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
