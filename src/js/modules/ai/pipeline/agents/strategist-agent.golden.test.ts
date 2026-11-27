import {
  buildStep,
  type StrategyCandidate,
  type AssetAnalysis,
  calculateIncomeAnchor,
} from './strategist-agent.js';

// ──────────────────────────────────────────────
// Golden-render: rationale стратегии
//
// Rationale ссылается на PortfolioMath, не на AI-карточку.
// B9-фикс: cardAction берётся из asset.status.
// ──────────────────────────────────────────────

function asset(overrides: Partial<AssetAnalysis> = {}): AssetAnalysis {
  return {
    ticker: 'PLZL',
    name: 'Полюс',
    assetType: 'STOCK',
    currentPercent: 12,
    targetPercent: 8,
    deficitRub: 0,
    status: 'REDUCE',
    dynamicsPercent: -3,
    nkdRub: 0,
    nominal: 0,
    quantity: 10,
    balancePrice: 1000,
    currentPrice: 420,
    unrealizedProfitRub: -5800,
    priority: 0,
    isConcentrated: true,
    ...overrides,
  };
}

describe('Golden-render: rationale стратегии — PortfolioMath', () => {
  it('BUY-шаг: rationale ссылается на PortfolioMath: BUY', () => {
    const a = asset({
      ticker: 'IRAO',
      name: 'Интер РАО',
      status: 'BUY',
      deficitRub: 50000,
      currentPercent: 8,
      targetPercent: 12,
    });

    const candidate: StrategyCandidate = {
      asset: a,
      direction: 'BUY',
      amountRub: 50000,
      deviationPp: 4,
      cardAction: 'BUY',
    };

    const step = buildStep(candidate, 1, 50000);

    expect(step.rationale).toContain('PortfolioMath: BUY');
    expect(step.rationale).not.toMatch(/соответствует действию карточки BUY/i);
    expect(step.rationale.toLowerCase()).toContain('дефицит доли');
  });

  it('SELL-шаг: rationale ссылается на PortfolioMath: REDUCE', () => {
    const a = asset({
      ticker: 'PLZL',
      name: 'Полюс',
      status: 'REDUCE',
      deficitRub: -30000,
      currentPercent: 25,
      targetPercent: 10,
    });

    const candidate: StrategyCandidate = {
      asset: a,
      direction: 'SELL',
      amountRub: 30000,
      deviationPp: 15,
      cardAction: 'REDUCE',
    };

    const step = buildStep(candidate, 1, 30000);

    expect(step.rationale).toContain('PortfolioMath: REDUCE');
    expect(step.rationale.toLowerCase()).toContain('профицит доли');
  });

  it('NEW-шаг: rationale ссылается на PortfolioMath: NEW', () => {
    const a = asset({
      ticker: 'OFEZ26239',
      name: 'ОФЗ 26239',
      status: 'NEW',
      deficitRub: 100000,
      currentPercent: 0,
      targetPercent: 10,
    });

    const candidate: StrategyCandidate = {
      asset: a,
      direction: 'BUY',
      amountRub: 100000,
      deviationPp: 10,
      cardAction: 'NEW',
    };

    const step = buildStep(candidate, 1, 100000);

    expect(step.rationale).toContain('PortfolioMath: NEW');
    expect(step.rationale.toLowerCase()).toContain('дефицит доли');
  });
});

// ──────────────────────────────────────────────
// B18: Golden-тест якоря — LTM vs YTM (числовая семантика)
// ──────────────────────────────────────────────

describe('B18: Golden-тест якоря — LTM vs YTM (числовая семантика)', () => {
  function makeBond(overrides: Partial<AssetAnalysis> = {}): AssetAnalysis {
    return {
      ticker: 'RU000A10GC20',
      name: 'ВИС',
      assetType: 'О',
      currentPercent: 4.8,
      targetPercent: 4.2,
      deficitRub: -3000,
      status: 'STABLE',
      dynamicsPercent: -2,
      nkdRub: 431.4,
      nominal: 1000,
      quantity: 30,
      balancePrice: 1009.22,
      currentPrice: 986.5,
      priceUnit: 'PERCENT_OF_NOMINAL',
      priceNormalized: true,
      priceSource: 'MOEX_ISS',
      unrealizedProfitRub: -681,
      priority: 0,
      isConcentrated: false,
      ...overrides,
    };
  }

  function makeStock(overrides: Partial<AssetAnalysis> = {}): AssetAnalysis {
    return {
      ticker: 'SBER',
      name: 'Сбербанк',
      assetType: 'А',
      currentPercent: 10.9,
      targetPercent: 11.5,
      deficitRub: -3000,
      status: 'STABLE',
      dynamicsPercent: 1,
      nkdRub: 0,
      nominal: 0,
      quantity: 234,
      balancePrice: 282.62,
      currentPrice: 284.94,
      priceUnit: 'RUB',
      priceNormalized: true,
      priceSource: 'MOEX_ISS',
      unrealizedProfitRub: 699,
      priority: 0,
      isConcentrated: false,
      ...overrides,
    };
  }

  it('anchor.text начинается с «Купонно-дивидендный доход (LTM):»', () => {
    const bonds = [makeBond()];
    const stocks = [makeStock()];
    const all = [...bonds, ...stocks];

    const anchor = calculateIncomeAnchor(
      all,
      { 'RU000A10GC20': 13.2 },
      undefined,
      7.0,
      { 'SBER': 3.7 },
    );

    expect(anchor.text).toMatch(/^Купонно-дивидендный доход \(LTM\):/);
  });

  it('anchor.text: LTM-купон ~7,0%, YTM-композит ~13,2%', () => {
    const bonds = [makeBond()];
    const stocks = [makeStock()];
    const all = [...bonds, ...stocks];

    const anchor = calculateIncomeAnchor(
      all,
      { 'RU000A10GC20': 13.2 },
      undefined,
      7.0,
      { 'SBER': 3.7 },
    );

    expect(anchor.text).toContain('LTM-купон:');
    expect(anchor.text).toContain('YTM-композит:');
    expect(anchor.text).toMatch(/LTM-купон: ~7,0%/);
    expect(anchor.text).not.toMatch(/LTM-купон: ~13/);
  });

  it('anchor.text: нет «~13» в купонной части (только YTM)', () => {
    const bonds = [makeBond()];
    const stocks = [makeStock()];
    const all = [...bonds, ...stocks];

    const anchor = calculateIncomeAnchor(
      all,
      { 'RU000A10GC20': 13.2 },
      undefined,
      7.0,
      { 'SBER': 3.7 },
    );

    expect(anchor.text).not.toMatch(/LTM-купон: ~13/);
  });

  it('bondLtmYieldPercent = 7.0 (прямое, не взвешенное)', () => {
    const bonds = [makeBond()];
    const stocks = [makeStock()];
    const all = [...bonds, ...stocks];

    const anchor = calculateIncomeAnchor(
      all,
      { 'RU000A10GC20': 13.2 },
      undefined,
      7.0,
      { 'SBER': 3.7 },
    );

    expect(anchor.bondLtmYieldPercent).toBe(7.0);
    expect(anchor.bondYieldPercent).toBe(13.2 * (4.8 / 100));
    expect(anchor.bondYieldPercent).not.toBe(anchor.bondLtmYieldPercent);
  });

  it('anchor.text: общий доход ~7,4% (LTM 7.0 + вклад акций 0.4%)', () => {
    const bonds = [makeBond()];
    const stocks = [makeStock()];
    const all = [...bonds, ...stocks];

    const anchor = calculateIncomeAnchor(
      all,
      { 'RU000A10GC20': 13.2 },
      undefined,
      7.0,
      { 'SBER': 3.7 },
    );

    // bondLtmYieldPercent = 7.0 (вклад облигаций в портфель)
    // dividendPart = 3.7 * 10.9/100 = 0.4 (вклад акций в портфель)
    // Итого: 7.0 + 0.4 = 7.4
    expect(anchor.text).toMatch(/7,4%/);
    expect(anchor.text).not.toMatch(/16,9%/);
  });
});
