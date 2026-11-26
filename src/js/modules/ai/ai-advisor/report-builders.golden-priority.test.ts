import {
  buildAssetsTablesAndBars,
  type AssetAnalysis,
  type RebalanceStep,
} from './report-builders.js';

// ──────────────────────────────────────────────
// Golden-render: priorityBlock с новой формулировкой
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

describe('Golden-render: priorityBlock — новая формулировка', () => {
  it('заголовок "Покупки (BUY, сортировка по дефициту)"', () => {
    const assetsAnalysis: AssetAnalysis[] = [
      asset({
        ticker: 'IRAO',
        name: 'Интер РАО',
        status: 'BUY',
        deficitRub: 50000,
        currentPercent: 8,
        targetPercent: 12,
      }),
      asset({
        ticker: 'TATN',
        name: 'Татнефть',
        status: 'BUY',
        deficitRub: 45555,
        currentPercent: 10,
        targetPercent: 14,
      }),
      asset({
        ticker: 'SBER',
        name: 'Сбербанк',
        status: 'STABLE',
        deficitRub: 15000,
        currentPercent: 20,
        targetPercent: 20,
      }),
    ];

    const result = buildAssetsTablesAndBars(assetsAnalysis, []);

    // Новая формулировка
    expect(result.priorityBlock).toContain('Покупки (BUY, сортировка по дефициту)');
    // Не старая
    expect(result.priorityBlock).not.toContain('Приоритет покупок (только дефицит к цели)');

    // IRAO и TATN — BUY, включены
    expect(result.priorityBlock).toContain('Интер РАО');
    expect(result.priorityBlock).toContain('Татнефть');
    // SBER — STABLE, не BUY, исключён
    expect(result.priorityBlock).not.toContain('Сбербанк');
  });

  it('сортировка по дефициту: больший дефицит выше', () => {
    const assetsAnalysis: AssetAnalysis[] = [
      asset({
        ticker: 'TICKER_A',
        name: 'Акция Альфа',
        status: 'BUY',
        deficitRub: 20000,
        currentPercent: 5,
        targetPercent: 10,
      }),
      asset({
        ticker: 'TICKER_B',
        name: 'Акция Бета',
        status: 'BUY',
        deficitRub: 80000,
        currentPercent: 3,
        targetPercent: 15,
      }),
    ];

    const result = buildAssetsTablesAndBars(assetsAnalysis, []);

    // Сортировка по дефициту (убывание): B(80000) выше A(20000)
    // HTML содержит name — проверяем по name
    const bIdx = result.priorityBlock.indexOf('Акция Бета');
    const aIdx = result.priorityBlock.indexOf('Акция Альфа');
    expect(bIdx).toBeLessThan(aIdx);
    // Конкретные значения (toLocaleString использует неразрывный пробел)
    expect(result.priorityBlock).toContain('80');
    expect(result.priorityBlock).toContain('20');
    expect(result.priorityBlock).toContain('80\u00A0000');
    expect(result.priorityBlock).toContain('20\u00A0000');
  });
});

describe('Golden-render: priorityBlock — стратегия не добавляет профицит', () => {
  it('шаг стратегии для REDUCE-позиции исключается', () => {
    const assetsAnalysis: AssetAnalysis[] = [
      asset({
        ticker: 'PLZL',
        name: 'Полюс',
        status: 'REDUCE',
        deficitRub: -30000,
        currentPercent: 25,
        targetPercent: 10,
      }),
    ];

    const strategySteps: RebalanceStep[] = [
      {
        ticker: 'PLZL',
        name: 'Полюс',
        amountRub: 30000,
        action: 'Купить',
      },
    ];

    const result = buildAssetsTablesAndBars(assetsAnalysis, strategySteps);

    // PLZL — REDUCE, профицит, не должен попасть в покупки
    expect(result.priorityBlock).not.toContain('Полюс');
  });
});
