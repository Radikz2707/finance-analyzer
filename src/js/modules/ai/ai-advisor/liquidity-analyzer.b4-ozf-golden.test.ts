import { describe, it, expect } from 'vitest';
import { LiquidityAnalyzer, BOND_THRESHOLDS } from './liquidity-analyzer.js';

// ─── B4-OФЗ: Golden-тест SU-префикс → bond-путь ───

describe('B4-OФЗ: SU-префикс → bond-путь (не stock-путь)', () => {
  it('ОФЗ SU29027RMFS8: turnover 25,5 млн → MEDIUM (bond-пороги)', () => {
    // ОФЗ: marketValue = 50 × 949.88 = 47 494 ₽
    // turnover = 25 512 000 (из живого прогона)
    // MEDIUM-порог: > 5M → MEDIUM
    const analyzer = new LiquidityAnalyzer(BOND_THRESHOLDS);
    const results = analyzer.analyze([
      {
        ticker: 'SU29027RMFS8',
        name: 'ОФЗ 29027',
        marketValue: 50 * 949.88,
        dailyTurnover: 25_512_000,
      },
    ]);
    expect(results.assets[0]!.liquidityLevel).toBe('MEDIUM');
    expect(results.assets[0]!.dailyTurnover).toBe(25_512_000);
  });

  it('ОФЗ: turnover 25,5 млн НЕ HIGH (HIGH > 50M)', () => {
    const analyzer = new LiquidityAnalyzer(BOND_THRESHOLDS);
    const results = analyzer.analyze([
      {
        ticker: 'SU29027RMFS8',
        name: 'ОФЗ 29027',
        marketValue: 50 * 949.88,
        dailyTurnover: 25_512_000,
      },
    ]);
    expect(results.assets[0]!.liquidityLevel).not.toBe('HIGH');
  });

  it('ОФЗ: ratio = 25.5M / 47.5K = 537 >> 0.05, но BOND_THRESHOLDS ratio=Infinity', () => {
    const analyzer = new LiquidityAnalyzer(BOND_THRESHOLDS);
    const results = analyzer.analyze([
      {
        ticker: 'SU29027RMFS8',
        name: 'ОФЗ 29027',
        marketValue: 50 * 949.88,
        dailyTurnover: 25_512_000,
      },
    ]);
    // ratio = 25 512 000 / 47 494 = 537
    expect(results.assets[0]!.turnoverToValueRatio).toBeGreaterThan(500);
  });
});
