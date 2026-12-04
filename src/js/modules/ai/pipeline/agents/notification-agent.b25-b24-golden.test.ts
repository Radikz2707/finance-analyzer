import { describe, it, expect } from 'vitest';
import { NotificationAgent } from './notification-agent.js';
import type { AssetAnalysis } from '../../../portfolio/portfolio-math/portfolio-math.js';
import type { DataAgentOutput } from './data-agent.js';
import type { AnalysisAgentOutput } from './analysis-agent.js';
import type { AiAgentOutput } from './ai-agent.js';

interface WithBuildHtml {
  buildHtmlReport(
    a: unknown,
    b: unknown,
    c: unknown,
    d: unknown,
    e: unknown,
    f: unknown,
  ): string;
}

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
          totalNet: 0, totalPurchases: 0, totalSales: 0,
          totalWithdrawals: 0, totalDeposits: 0,
          averageMonthlyDeposit: 0, anomalousDepositsTotal: 0,
          currentMonthDeposits: 0, lastMonthDeposits: 0,
          currentYearDeposits: 0, lastYearDeposits: 0,
        },
        historicalTrades: {
          tradesCount: 0, totalPurchasesSum: 0, totalSalesSum: 0,
          totalWithdrawalsSum: 0, totalDepositsSum: 0,
          profitC10: 0, profitC11: 0, totalHistoricalCommission: 0,
          averageMonthlyDeposit: 0, anomalousDepositsTotal: 0,
          currentMonthDeposits: 0, lastMonthDeposits: 0,
          currentYearDeposits: 0, lastYearDeposits: 0,
        },
        macroGoals: {
          stocksTargetPct: 0, bondsTargetPct: 0,
          freeCash: 0, monthlyContributionRub: 0,
        },
        macroCtx: {
          isFresh: false, rate: 0, rateDate: '',
        },
      } as unknown as DataAgentOutput,
      analysis: {
        recommendations: [],
        portfolioAnalysis: { assetsAnalysis: [] },
        priceAlerts: [],
        income: {
          totalNetProfit: 0, totalDivsNet: 0, totalCouponsNet: 0,
          totalNkd: 0, totalDivs: 0, totalDivsGross: 0,
          totalCouponsGross: 0, totalDivsCount: 0, totalCouponsCount: 0,
          dividendYields: [], bondYields: [], stocks: [],
          dividendDataStatus: 'OK',
        },
        liquidityAnalysis: {
          summary: {
            highLiquidityPct: 0, mediumLiquidityPct: 0,
            lowLiquidityPct: 0, criticalLiquidityPct: 0, unknownCount: 0,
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
        aiClientResult: { modelUsed: 'test-model' },
      } as unknown as AiAgentOutput,
    };
  }

  it('B25: ранг 1 из 3 → «Общий рейтинг: 1 из 3»', () => {
    const agent = new NotificationAgent();
    const output = makeEmptyOutput();
    output.quotes['TICKER1'] = makeQuote({
      ticker: 'TICKER1',
      ratingTotal: 1,
      totalIssuersCount: 3,
    });
    const html = (agent as unknown as WithBuildHtml).buildHtmlReport(
      [],
      output.assetsAnalysis,
      output.quotes,
      output.data,
      output.analysis,
      output.ai,
    );
    expect(html).toContain('Общий рейтинг: 1 из 3');
  });

  it('B25: нет totalIssuersCount → "н/д (база недоступна)"', () => {
    const agent = new NotificationAgent();
    const output = makeEmptyOutput();
    output.quotes['TICKER1'] = makeQuote({
      ticker: 'TICKER1',
      ratingTotal: 1,
    });
    const html = (agent as unknown as WithBuildHtml).buildHtmlReport(
      [],
      output.assetsAnalysis,
      output.quotes,
      output.data,
      output.analysis,
      output.ai,
    );
    expect(html).toContain('Рейтинг: н/д (база недоступна)');
  });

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
    const html = (agent as unknown as WithBuildHtml).buildHtmlReport(
      [],
      output.assetsAnalysis,
      output.quotes,
      output.data,
      output.analysis,
      output.ai,
    );
    expect(html).toContain('Позиция в диапазоне: <1% (у минимума)');
  });

  it('B24: min=max → "н/д (нет колебаний цены)"', () => {
    const agent = new NotificationAgent();
    const output = makeEmptyOutput();
    output.quotes['TICKER1'] = makeQuote({
      ticker: 'TICKER1',
      minPrice: 100,
      maxPrice: 100,
      currentPrice: 100,
      rangePosition: null,
    });
    const html = (agent as unknown as WithBuildHtml).buildHtmlReport(
      [],
      output.assetsAnalysis,
      output.quotes,
      output.data,
      output.analysis,
      output.ai,
    );
    expect(html).toContain('н/д (нет колебаний цены)');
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
    const html = (agent as unknown as WithBuildHtml).buildHtmlReport(
      [],
      output.assetsAnalysis,
      output.quotes,
      output.data,
      output.analysis,
      output.ai,
    );
    expect(html).toContain('Позиция в диапазоне: 50');
  });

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
    const html = (agent as unknown as WithBuildHtml).buildHtmlReport(
      [],
      output.assetsAnalysis,
      output.quotes,
      output.data,
      output.analysis,
      output.ai,
    );
    expect(html).toContain('Позиция в диапазоне:');
    expect(html).toContain('позиция <35% при сигнале');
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
    const html = (agent as unknown as WithBuildHtml).buildHtmlReport(
      [],
      output.assetsAnalysis,
      output.quotes,
      output.data,
      output.analysis,
      output.ai,
    );
    expect(html).toContain('Позиция в диапазоне:');
    expect(html).not.toContain('позиция <35% при сигнале');
    expect(html).not.toContain('возможно, данные из другой колонки');
  });

  // ─── B24-golden: синтетические фикстуры (не живые числа!) ───

  it('B24-golden: FIX_A 550/540/560 → 50% → «Нейтрально»', () => {
    const agent = new NotificationAgent();
    const output = makeEmptyOutput();
    output.quotes['FIX_A'] = makeQuote({
      ticker: 'FIX_A',
      minPrice: 540,
      maxPrice: 560,
      currentPrice: 550,
      rangePosition: null,
      entrySignal: 'Выгодная зона',
    });
    const html = (agent as unknown as WithBuildHtml).buildHtmlReport(
      [],
      output.assetsAnalysis,
      output.quotes,
      output.data,
      output.analysis,
      output.ai,
    );
    expect(html).toContain('Позиция в диапазоне: 50');
    expect(html).toContain('Сигнал входа: Нейтрально');
  });

  it('B24-golden: FIX_B 557/540/560 → 85% → «Перегрето (пик)»', () => {
    const agent = new NotificationAgent();
    const output = makeEmptyOutput();
    output.quotes['FIX_B'] = makeQuote({
      ticker: 'FIX_B',
      minPrice: 540,
      maxPrice: 560,
      currentPrice: 557,
      rangePosition: null,
      entrySignal: null,
    });
    const html = (agent as unknown as WithBuildHtml).buildHtmlReport(
      [],
      output.assetsAnalysis,
      output.quotes,
      output.data,
      output.analysis,
      output.ai,
    );
    expect(html).toContain('Позиция в диапазоне: 85');
    expect(html).toContain('Перегрето (пик)');
  });

  it('B24-golden: FIX_C 545/540/560 → 25% → «Выгодная зона»', () => {
    const agent = new NotificationAgent();
    const output = makeEmptyOutput();
    output.quotes['FIX_C'] = makeQuote({
      ticker: 'FIX_C',
      minPrice: 540,
      maxPrice: 560,
      currentPrice: 545,
      rangePosition: null,
      entrySignal: 'Нейтрально',
      ratingVolume: 10,
      dailyDynamicsPercent: 0,
    });
    const html = (agent as unknown as WithBuildHtml).buildHtmlReport(
      [],
      output.assetsAnalysis,
      output.quotes,
      output.data,
      output.analysis,
      output.ai,
    );
    expect(html).toContain('Позиция в диапазоне: 25');
    expect(html).toContain('Сигнал входа: Выгодная зона');
    expect(html).toContain('Excel-сигнал');
  });

  it('B24-golden: FIX_D 547/540/560 → 35% → «Выгодная зона» (граница)', () => {
    const agent = new NotificationAgent();
    const output = makeEmptyOutput();
    output.quotes['FIX_D'] = makeQuote({
      ticker: 'FIX_D',
      minPrice: 540,
      maxPrice: 560,
      currentPrice: 547,
      rangePosition: null,
      entrySignal: null,
      ratingVolume: 10, // ≤ 25 для «Выгодная зона»
      dailyDynamicsPercent: 0, // ≥ -3
    });
    const html = (agent as unknown as WithBuildHtml).buildHtmlReport(
      [],
      output.assetsAnalysis,
      output.quotes,
      output.data,
      output.analysis,
      output.ai,
    );
    expect(html).toContain('Позиция в диапазоне: 35');
    expect(html).toContain('Сигнал входа: Выгодная зона');
  });

  it('B24-golden: FIX_E цена 0 → н/д, НЕ Excel', () => {
    const agent = new NotificationAgent();
    const output = makeEmptyOutput();
    output.quotes['FIX_E'] = makeQuote({
      ticker: 'FIX_E',
      minPrice: 100,
      maxPrice: 200,
      currentPrice: 0,
      rangePosition: null,
      entrySignal: 'Выгодная зона',
    });
    const html = (agent as unknown as WithBuildHtml).buildHtmlReport(
      [],
      output.assetsAnalysis,
      output.quotes,
      output.data,
      output.analysis,
      output.ai,
    );
    expect(html).toContain('Позиция в диапазоне: <1% (у минимума)');
    expect(html).not.toContain('Сигнал входа: Выгодная зона');
  });

  it('B24-golden: FIX_E цена 0 → н/д, НЕ Excel', () => {
    const agent = new NotificationAgent();
    const output = makeEmptyOutput();
    output.quotes['FIX_E'] = makeQuote({
      ticker: 'FIX_E',
      minPrice: 100,
      maxPrice: 200,
      currentPrice: 0,
      rangePosition: null,
      entrySignal: 'Выгодная зона',
    });
    const html = (agent as unknown as WithBuildHtml).buildHtmlReport(
      [],
      output.assetsAnalysis,
      output.quotes,
      output.data,
      output.analysis,
      output.ai,
    );
    expect(html).toContain('Позиция в диапазоне: <1% (у минимума)');
    expect(html).not.toContain('Сигнал входа: Выгодная зона');
  });

  it('B24-golden: FIX_F ранг 34 > 25 → «Низкий объем»', () => {
    const agent = new NotificationAgent();
    const output = makeEmptyOutput();
    output.quotes['FIX_F'] = makeQuote({
      ticker: 'FIX_F',
      minPrice: 3000,
      maxPrice: 3500,
      currentPrice: 3200,
      rangePosition: null,
      entrySignal: null,
      ratingVolume: 34,
      ratingTotal: 15,
      totalIssuersCount: 50,
    });
    const html = (agent as unknown as WithBuildHtml).buildHtmlReport(
      [],
      output.assetsAnalysis,
      output.quotes,
      output.data,
      output.analysis,
      output.ai,
    );
    // Приоритет: «Низкий объем» ПЕРЕД «Перегрето» и «Нейтрально»
    expect(html).toContain('Сигнал входа: Низкий объем');
  });

  // FIX_G: ранг 30 + позиция 85% → «Низкий объем» (не Перегрето)
  it('B24-golden: FIX_G ранг 30 + 85% → «Низкий объем»', () => {
    const agent = new NotificationAgent();
    const output = makeEmptyOutput();
    output.quotes['FIX_G'] = makeQuote({
      ticker: 'FIX_G',
      minPrice: 540,
      maxPrice: 560,
      currentPrice: 557,
      rangePosition: null,
      entrySignal: null,
      ratingVolume: 30, // > 25 → «Низкий объем»
    });
    const html = (agent as unknown as WithBuildHtml).buildHtmlReport(
      [],
      output.assetsAnalysis,
      output.quotes,
      output.data,
      output.analysis,
      output.ai,
    );
    // Приоритет: «Низкий объем» ПЕРЕД «Перегрето»
    expect(html).toContain('Позиция в диапазоне: 85');
    expect(html).toContain('Сигнал входа: Низкий объем');
    expect(html).not.toContain('Перегрето');
  });

  // FIX_H: ранг 30 + позиция 37% → «Низкий объем» (не Нейтрально)
  it('B24-golden: FIX_H ранг 30 + 37% → «Низкий объем»', () => {
    const agent = new NotificationAgent();
    const output = makeEmptyOutput();
    output.quotes['FIX_H'] = makeQuote({
      ticker: 'FIX_H',
      minPrice: 540,
      maxPrice: 560,
      currentPrice: 547.4,
      rangePosition: null,
      entrySignal: null,
      ratingVolume: 30, // > 25 → «Низкий объем»
    });
    const html = (agent as unknown as WithBuildHtml).buildHtmlReport(
      [],
      output.assetsAnalysis,
      output.quotes,
      output.data,
      output.analysis,
      output.ai,
    );
    // Приоритет: «Низкий объем» ПЕРЕД «Нейтрально»
    expect(html).toContain('Сигнал входа: Низкий объем');
    expect(html).not.toContain('Нейтрально');
  });
});
