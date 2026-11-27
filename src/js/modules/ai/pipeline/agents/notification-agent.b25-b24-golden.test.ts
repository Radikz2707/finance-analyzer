import { describe, it, expect } from 'vitest';
import { NotificationAgent } from './notification-agent.js';
import type { AssetAnalysis } from '../../../portfolio/portfolio-math/portfolio-math.js';
import type { DataAgentOutput } from './data-agent.js';
import type { AnalysisAgentOutput } from './analysis-agent.js';
import type { AiAgentOutput } from './ai-agent.js';

/**
 * B25: Golden-тест — знаменатель рейтингов динамический из Excel.
 * B24: Golden-тест — позиция в диапазоне (<1%, н/д, ~50%).
 */
describe('B25+B24: NotificationAgent — знаменатель рейтингов и диапазон', () => {
  function makeQuote(overrides: Partial<DataAgentOutput['quotes'][string]> = {}) {
    return {
      ticker: 'TEST',
      name: 'Тест',
      shortName: 'Тестовая акция',
      currentPrice: 100,
      dailyDynamicsPercent: 0,
      minPrice: null,
      maxPrice: null,
      ratingDynamic: null,
      ratingVolume: null,
      ratingTotal: null,
      rangePosition: null,
      entrySignal: null,
      totalIssuersCount: null,
      source: 'EXCEL',
      asOf: null,
      ...overrides,
    };
  }

  function makeEmptyOutput(): {
    assetsAnalysis: AssetAnalysis[];
    quotes: Record<string, DataAgentOutput['quotes'][string]>;
    data: DataAgentOutput;
    analysis: AnalysisAgentOutput;
    ai: AiAgentOutput;
  } {
    return {
      assetsAnalysis: [] as AssetAnalysis[],
      quotes: {},
      data: {
        assets: [],
        aggregated: [],
        quotes: {},
        investedFunds: {
          totalNet: 0,
          totalPurchases: 0,
          totalSales: 0,
          totalWithdrawals: 0,
          totalDeposits: 0,
          averageMonthlyDeposit: 0,
          anomalousDepositsTotal: 0,
          currentMonthDeposits: 0,
          lastMonthDeposits: 0,
          currentYearDeposits: 0,
          lastYearDeposits: 0,
        },
        historicalTrades: {
          tradesCount: 0,
          totalPurchasesSum: 0,
          totalSalesSum: 0,
          totalWithdrawalsSum: 0,
          totalDepositsSum: 0,
          profitC10: 0,
          profitC11: 0,
          totalHistoricalCommission: 0,
          averageMonthlyDeposit: 0,
          anomalousDepositsTotal: 0,
          currentMonthDeposits: 0,
          lastMonthDeposits: 0,
          currentYearDeposits: 0,
          lastYearDeposits: 0,
        },
        macroGoals: {
          stocksTargetPct: 0,
          bondsTargetPct: 0,
          freeCash: 0,
          monthlyContributionRub: 0,
        },
        macroCtx: {
          isFresh: false,
          rate: 0,
          rateDate: '',
        },
      } as unknown as DataAgentOutput,
      analysis: {
        recommendations: [],
        portfolioAnalysis: {
          assetsAnalysis: [],
        },
        priceAlerts: [],
        income: {
          totalNetProfit: 0,
          totalDivsNet: 0,
          totalCouponsNet: 0,
          totalNkd: 0,
          totalDivs: 0,
          totalDivsGross: 0,
          totalCouponsGross: 0,
          totalDivsCount: 0,
          totalCouponsCount: 0,
          dividendYields: [],
          bondYields: [],
          stocks: [],
          dividendDataStatus: 'OK',
        },
        liquidityAnalysis: {
          summary: {
            highLiquidityPct: 0,
            mediumLiquidityPct: 0,
            lowLiquidityPct: 0,
            criticalLiquidityPct: 0,
            unknownCount: 0,
          },
          cards: [],
        },
        deepLossContext: null,
        fundamentalMetrics: null,
        behavioralFactors: null,
      } as unknown as AnalysisAgentOutput,
      ai: {
        portfolioSummary: 'Тестовый портфель.',
        recommendations: [],
        validationWarnings: [],
        aiNarrative: 'Тестовый нарратив.',
        aiClientResult: {
          modelUsed: 'test-model',
        },
      } as unknown as AiAgentOutput,
    };
  }

  // ─── B25: Знаменатель рейтингов ───

  it('B25: скоры 0-100 → "85/100 · база: 3 эмитента"', () => {
    const agent = new NotificationAgent();
    const output = makeEmptyOutput();
    output.quotes['TICKER1'] = makeQuote({
      ticker: 'TICKER1',
      totalIssuersCount: 3,
      ratingTotal: 85,
      ratingDynamic: 70,
      ratingVolume: 60,
    });
    output.quotes['TICKER2'] = makeQuote({
      ticker: 'TICKER2',
      totalIssuersCount: 3,
    });
    output.quotes['TICKER3'] = makeQuote({
      ticker: 'TICKER3',
      totalIssuersCount: 3,
    });
    // B25: рекомендации с extendedData (ratings)
    (output.ai as any).recommendations = [
      {
        ticker: 'TICKER1',
        recommendedAction: 'HOLD',
        confidence: 0.8,
        rationale: 'test',
        ratingTotal: 85,
        ratingDynamic: 70,
        ratingVolume: 60,
      },
    ];

    const html = (agent as any).buildHtmlReport(
      [],
      output.assetsAnalysis,
      output.quotes,
      output.data,
      output.analysis,
      output.ai,
    );

    // Рейтинги — скоры 0-100, знаменатель = 100, метка базы
    expect(html).toContain('Общий рейтинг: 85/100 · база: 3 эмитентов');
    expect(html).toContain('Рейтинг динамики: 70/100 · база: 3 эмитентов');
    expect(html).toContain('Рейтинг объёма: 60/100 · база: 3 эмитентов');
    // Знаменатель НЕ должен быть числом эмитентов (85/3 — ошибка)
    expect(html).not.toMatch(/рейтинг.*\/3[^0-9]/i);
  });

  it('B25: нет totalIssuersCount → "н/д (база недоступна)"', () => {
    const agent = new NotificationAgent();
    const output = makeEmptyOutput();
    output.quotes['TICKER1'] = makeQuote({
      ticker: 'TICKER1',
      ratingTotal: 85,
    });
    (output.ai as any).recommendations = [
      {
        ticker: 'TICKER1',
        recommendedAction: 'HOLD',
        confidence: 0.8,
        rationale: 'test',
        ratingTotal: 85,
      },
    ];

    const html = (agent as any).buildHtmlReport(
      [],
      output.assetsAnalysis,
      output.quotes,
      output.data,
      output.analysis,
      output.ai,
    );

    // Когда база недоступна — рейтинг "н/д", не "85/100"
    expect(html).toContain('Рейтинг: н/д (база недоступна)');
    expect(html).not.toContain('Общий рейтинг: 85');
  });

  // ─── B24: Позиция в диапазоне ───

  it('B24: rangePosition=0, min≠max → "<1% (у минимума)"', () => {
    const agent = new NotificationAgent();
    const output = makeEmptyOutput();
    output.quotes['TICKER1'] = makeQuote({
      ticker: 'TICKER1',
      minPrice: 90,
      maxPrice: 120,
      currentPrice: 90,
      rangePosition: 0,
    });

    const html = (agent as any).buildHtmlReport(
      [],
      output.assetsAnalysis,
      output.quotes,
      output.data,
      output.analysis,
      output.ai,
    );

    expect(html).toContain('Позиция в диапазоне: <1% (у минимума)');
    expect(html).not.toContain('Позиция в диапазоне: 0%');
  });

  it('B24: min=max → "н/д (нет колебаний цены)"', () => {
    const agent = new NotificationAgent();
    const output = makeEmptyOutput();
    output.quotes['TICKER1'] = makeQuote({
      ticker: 'TICKER1',
      minPrice: 100,
      maxPrice: 100,
      currentPrice: 100,
      rangePosition: 0,
    });

    const html = (agent as any).buildHtmlReport(
      [],
      output.assetsAnalysis,
      output.quotes,
      output.data,
      output.analysis,
      output.ai,
    );

    expect(html).toContain('Позиция в диапазоне: н/д (нет колебаний цены)');
  });

  it('B24: rangePosition=50, min≠max → "~50%"', () => {
    const agent = new NotificationAgent();
    const output = makeEmptyOutput();
    output.quotes['TICKER1'] = makeQuote({
      ticker: 'TICKER1',
      minPrice: 80,
      maxPrice: 120,
      currentPrice: 100,
      rangePosition: 50,
    });

    const html = (agent as any).buildHtmlReport(
      [],
      output.assetsAnalysis,
      output.quotes,
      output.data,
      output.analysis,
      output.ai,
    );

    expect(html).toContain('Позиция в диапазоне: 50%');
  });

  // ─── B24: Согласованность rangePosition + entrySignal ───

  it('B24: rangePosition=2%, сигнал "Нейтрально" → предупреждение', () => {
    const agent = new NotificationAgent();
    const output = makeEmptyOutput();
    output.quotes['TICKER1'] = makeQuote({
      ticker: 'TICKER1',
      minPrice: 90,
      maxPrice: 120,
      currentPrice: 91,
      rangePosition: 2,
      entrySignal: 'Нейтрально',
    });

    const html = (agent as any).buildHtmlReport(
      [],
      output.assetsAnalysis,
      output.quotes,
      output.data,
      output.analysis,
      output.ai,
    );

    // Предупреждение о несоответствии
    expect(html).toContain('Позиция в диапазоне: 2%');
    expect(html).toContain('⚠️ позиция <5% при сигнале «Нейтрально»');
    expect(html).toContain('возможно, данные из другой колонки');
  });

  it('B24: rangePosition=2%, сигнал "Выгодная зона" → без предупреждения', () => {
    const agent = new NotificationAgent();
    const output = makeEmptyOutput();
    output.quotes['TICKER1'] = makeQuote({
      ticker: 'TICKER1',
      minPrice: 90,
      maxPrice: 120,
      currentPrice: 91,
      rangePosition: 2,
      entrySignal: 'Выгодная зона',
    });

    const html = (agent as any).buildHtmlReport(
      [],
      output.assetsAnalysis,
      output.quotes,
      output.data,
      output.analysis,
      output.ai,
    );

    expect(html).toContain('Позиция в диапазоне: 2%');
    // Предупреждение о несоответствии НЕ должно содержаться
    expect(html).not.toContain('позиция <5% при сигнале');
    expect(html).not.toContain('возможно, данные из другой колонки');
  });
});
