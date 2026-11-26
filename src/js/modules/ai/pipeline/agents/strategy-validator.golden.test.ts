import { resolveCardAction, type AssetAnalysis, type StrategistDecision } from './strategy-validator.js';

// ──────────────────────────────────────────────
// Golden-render: B10 — симметричное правило карточки
//
// Карточка всегда определяется PortfolioMath status.
// AI-решение — advisory, не влияет на карточку.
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

function decision(overrides: Partial<StrategistDecision> = {}): StrategistDecision {
  return {
    ticker: 'PLZL',
    name: 'Полюс',
    suggestedAction: 'SELL',
    finalAction: 'SELL',
    drawdownPercent: -30,
    concentrationPercent: 12,
    note: '',
    hasConflict: false,
    ...overrides,
  };
}

describe('B10: resolveCardAction — симметричное правило', () => {
  it('BUY → карточка BUY, даже если AI советует SELL', () => {
    const a = asset({
      ticker: 'IRAO',
      name: 'Интер РАО',
      status: 'BUY',
      deficitRub: 50000,
      currentPercent: 8,
      targetPercent: 12,
    });
    const d = decision({
      ticker: 'IRAO',
      name: 'Интер РАО',
      suggestedAction: 'SELL',
      finalAction: 'SELL',
    });

    // PortfolioMath BUY → карточка BUY
    expect(resolveCardAction(a, d)).toBe('BUY');
  });

  it('STABLE → карточка HOLD, даже если AI советует BUY', () => {
    const a = asset({
      ticker: 'OFEZ',
      name: 'ОФЗ 29027',
      status: 'STABLE',
      deficitRub: 5000,
      currentPercent: 15,
      targetPercent: 14,
    });
    const d = decision({
      ticker: 'OFEZ',
      name: 'ОФЗ 29027',
      suggestedAction: 'BUY',
      finalAction: 'BUY',
    });

    // PortfolioMath STABLE → карточка HOLD
    expect(resolveCardAction(a, d)).toBe('HOLD');
  });

  it('STABLE (SBER) → карточка HOLD, даже если AI советует SELL', () => {
    const a = asset({
      ticker: 'SBER',
      name: 'Сбербанк',
      status: 'STABLE',
      deficitRub: 3000,
      currentPercent: 20,
      targetPercent: 19.4,
    });
    const d = decision({
      ticker: 'SBER',
      name: 'Сбербанк',
      suggestedAction: 'SELL',
      finalAction: 'SELL',
    });

    // PortfolioMath STABLE → карточка HOLD
    expect(resolveCardAction(a, d)).toBe('HOLD');
  });

  it('REDUCE → карточка REDUCE, даже если AI советует BUY', () => {
    const a = asset({
      ticker: 'PLZL',
      name: 'Полюс',
      status: 'REDUCE',
      deficitRub: -30000,
      currentPercent: 25,
      targetPercent: 10,
    });
    const d = decision({
      ticker: 'PLZL',
      name: 'Полюс',
      suggestedAction: 'BUY',
      finalAction: 'BUY',
    });

    // PortfolioMath REDUCE → карточка REDUCE
    expect(resolveCardAction(a, d)).toBe('REDUCE');
  });

  it('NEW → карточка BUY', () => {
    const a = asset({
      ticker: 'OFEZ26239',
      name: 'ОФЗ 26239',
      status: 'NEW',
      deficitRub: 100000,
      currentPercent: 0,
      targetPercent: 10,
    });

    // PortfolioMath NEW → карточка BUY
    expect(resolveCardAction(a)).toBe('BUY');
  });

  it('HOLD (holdOnly) → карточка HOLD', () => {
    const a = asset({
      ticker: 'VTB',
      name: 'ВТБ',
      status: 'HOLD',
      deficitRub: 0,
      currentPercent: 5,
      targetPercent: 5,
      holdOnly: true,
    });

    expect(resolveCardAction(a)).toBe('HOLD');
  });

  it('EXIT → карточка EXIT', () => {
    const a = asset({
      ticker: 'BAD',
      name: 'Плохая бумага',
      status: 'EXIT',
      deficitRub: -50000,
      currentPercent: 10,
      targetPercent: 0,
    });

    expect(resolveCardAction(a)).toBe('EXIT');
  });

  it('без decision — fallback на PortfolioMath status', () => {
    const a = asset({
      ticker: 'TEST',
      name: 'Тест',
      status: 'BUY',
      deficitRub: 10000,
      currentPercent: 5,
      targetPercent: 10,
    });

    // Без decision → fallback на status
    expect(resolveCardAction(a, undefined)).toBe('BUY');
    expect(resolveCardAction(asset({ status: 'REDUCE' }), undefined)).toBe('REDUCE');
    expect(resolveCardAction(asset({ status: 'STABLE' }), undefined)).toBe('HOLD');
  });
});

describe('B10: таблица по всем 14 активам (симуляция)', () => {
  it('PortfolioMath определяет карточку симметрично', () => {
    // Симуляция 14 активов из отчёта
    const cases = [
      { ticker: 'IRAO', pmStatus: 'BUY', aiAction: 'SELL', card: 'BUY' },
      { ticker: 'TATN', pmStatus: 'BUY', aiAction: 'HOLD', card: 'BUY' },
      { ticker: 'OFEZ29027', pmStatus: 'STABLE', aiAction: 'BUY', card: 'HOLD' },
      { ticker: 'SBER', pmStatus: 'STABLE', aiAction: 'SELL', card: 'HOLD' },
      { ticker: 'PLZL', pmStatus: 'REDUCE', aiAction: 'BUY', card: 'REDUCE' },
      { ticker: 'GAZP', pmStatus: 'STABLE', aiAction: 'HOLD', card: 'HOLD' },
      { ticker: 'GMKN', pmStatus: 'STABLE', aiAction: 'SELL', card: 'HOLD' },
      { ticker: 'LKOH', pmStatus: 'STABLE', aiAction: 'HOLD', card: 'HOLD' },
      { ticker: 'MOEX', pmStatus: 'STABLE', aiAction: 'HOLD', card: 'HOLD' },
      { ticker: 'ROSN', pmStatus: 'STABLE', aiAction: 'HOLD', card: 'HOLD' },
      { ticker: 'SNGF', pmStatus: 'STABLE', aiAction: 'HOLD', card: 'HOLD' },
      { ticker: 'VTB', pmStatus: 'STABLE', aiAction: 'HOLD', card: 'HOLD' },
      { ticker: 'AER', pmStatus: 'STABLE', aiAction: 'HOLD', card: 'HOLD' },
      { ticker: 'OFEZ26239', pmStatus: 'NEW', aiAction: 'BUY', card: 'BUY' },
    ];

    for (const c of cases) {
      const a = asset({
        ticker: c.ticker,
        status: c.pmStatus as AssetAnalysis['status'],
      });
      const d = c.aiAction !== c.card
        ? decision({
            ticker: c.ticker,
            suggestedAction: c.aiAction as StrategistDecision['suggestedAction'],
            finalAction: c.aiAction as StrategistDecision['finalAction'],
          })
        : undefined;

      const card = resolveCardAction(a, d);
      expect(card).toBe(c.card as 'BUY' | 'HOLD' | 'REDUCE' | 'SELL');
    }
  });
});
