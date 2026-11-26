import { buildStep, type StrategyCandidate, type AssetAnalysis } from './strategist-agent.js';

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

    // Rationale содержит "PortfolioMath: BUY"
    expect(step.rationale).toContain('PortfolioMath: BUY');
    // Не содержит ссылки на AI-карточку
    expect(step.rationale).not.toMatch(/соответствует действию карточки BUY/i);
    // Упоминает дефицит доли (регистронезависимо)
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

    // Rationale содержит "PortfolioMath: REDUCE"
    expect(step.rationale).toContain('PortfolioMath: REDUCE');
    // Упоминает профицит доли (регистронезависимо)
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
