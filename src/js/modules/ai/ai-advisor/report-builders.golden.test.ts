import {
  buildQuotesBlock,
  type StockQuote,
} from './report-builders.js';

// ──────────────────────────────────────────────
// Golden-render tests: заменяют перегенерацию отчёта
//
// Поскольку полный пайплайн недоступен (нет Excel-файла и сети),
// эти тесты проверяют ключевые маркеры отчёта из фиксированных мок-данных.
// Это постоянная защита: при регрессии тест падает.
// ──────────────────────────────────────────────

function quote(overrides: Partial<StockQuote> = {}): StockQuote {
  return {
    ticker: 'SBER',
    name: 'Сбербанк',
    shortName: 'Сбербанк',
    currentPrice: 300,
    dailyDynamicsPercent: 1,
    volumeTodayRub: 100_000_000,
    source: 'MOEX ISS',
    asOf: '2026-11-26T15:00:00Z',
    ...overrides,
  };
}

describe('Golden-render: топ-5 роста без порога noticePct', () => {
  it('показывает 5 позиций включая +0.49%', () => {
    const result = buildQuotesBlock([
      quote({ ticker: 'A', shortName: 'Акция1', dailyDynamicsPercent: 3.2 }),
      quote({ ticker: 'B', shortName: 'Акция2', dailyDynamicsPercent: 2.1 }),
      quote({ ticker: 'C', shortName: 'Акция3', dailyDynamicsPercent: 1.5 }),
      quote({ ticker: 'D', shortName: 'Акция4', dailyDynamicsPercent: 0.85 }),
      quote({ ticker: 'E', shortName: 'Газпрнефть', dailyDynamicsPercent: 0.49 }),
      quote({ ticker: 'F', shortName: 'Акция6', dailyDynamicsPercent: 0.3 }),
    ]);

    // 5 позиций, включая Газпрнефть +0.49%
    expect(result.topGainers).toContain('Топ-5 роста');
    expect(result.topGainers).toContain('Акция1');
    expect(result.topGainers).toContain('+3.20%');
    expect(result.topGainers).toContain('Газпрнефть');
    expect(result.topGainers).toContain('+0.49%');
    // Акция6 (+0.3%) не входит в топ-5
    expect(result.topGainers).not.toContain('Акция6');
    // Нет сообщения о пороге
    expect(result.topGainers).not.toContain('порог заметности');
  });

  it('показывает топ-5 падения', () => {
    const result = buildQuotesBlock([
      quote({ ticker: 'A', shortName: 'Акция1', dailyDynamicsPercent: -5.0 }),
      quote({ ticker: 'B', shortName: 'Акция2', dailyDynamicsPercent: -3.5 }),
      quote({ ticker: 'C', shortName: 'Акция3', dailyDynamicsPercent: -2.0 }),
      quote({ ticker: 'D', shortName: 'Акция4', dailyDynamicsPercent: -1.0 }),
      quote({ ticker: 'E', shortName: 'Акция5', dailyDynamicsPercent: -0.5 }),
      quote({ ticker: 'F', shortName: 'Акция6', dailyDynamicsPercent: -0.1 }),
    ]);

    expect(result.topLosers).toContain('Топ-5 падения');
    expect(result.topLosers).toContain('Акция1');
    expect(result.topLosers).toContain('-5.00%');
    expect(result.topLosers).toContain('Акция5');
    expect(result.topLosers).toContain('-0.50%');
    expect(result.topLosers).not.toContain('Акция6');
  });
});

describe('Golden-render: таблица котировок', () => {
  it('включает все акции в таблицу независимо от динамики', () => {
    const result = buildQuotesBlock([
      quote({ ticker: 'A', shortName: 'Акция1', dailyDynamicsPercent: 3.2 }),
      quote({ ticker: 'B', shortName: 'Акция2', dailyDynamicsPercent: -1.5 }),
      quote({ ticker: 'C', shortName: 'Акция3', dailyDynamicsPercent: 0 }),
    ]);

    expect(result.quotesTableRows).toContain('Акция1');
    expect(result.quotesTableRows).toContain('Акция2');
    expect(result.quotesTableRows).toContain('Акция3');
    expect(result.quotesTableRows).toContain('3.20%');
    expect(result.quotesTableRows).toContain('-1.50%');
    expect(result.quotesTableRows).toContain('0.00%');
  });
});
