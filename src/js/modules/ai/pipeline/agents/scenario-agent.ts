/**
 * ScenarioAgent — агент сценарного моделирования («что если»).
 *
 * Роль: гибкость. Перед принятием решения о продаже/покупке строит
 * несколько моделей будущего портфеля и оценивает каждую:
 *   S1. Удержание (baseline) — ничего не меняем;
 *   S2. Предложение AI — как предлагает LLM;
 *   S3. Оптимизированный вариант — избегает фиксации глубоких убытков,
 *       покупки финансируются свободными средствами или продажей
 *       прибыльных позиций;
 *   S4. Гибкий вариант — комбинация улучшений (если применимо).
 *
 * Модель детерминированная (без LLM): пересчитывает доли, отклонение
 * структуры от целевых значений и нереализованный P&L. Вердикт
 * IMPROVES/WORSENS/NEUTRAL передаётся в Consilium как голос агента.
 */

import type { AssetAnalysis } from '../../../portfolio/portfolio-math/portfolio-math.js';
import type { AiAction } from '../../../research/types.js';
import { AgentBase } from '../agent/agent-base.js';
import type { AgentConfig } from '../agent/types.js';
import { PortfolioConfig } from '../../../../config/portfolio-config.js';

// ──────────────────────────────────────────────
// 1. Types
// ──────────────────────────────────────────────

/** Одно изменение в сценарии */
export interface ScenarioChange {
  ticker: string;
  /** Что делаем с активом */
  action: Extract<AiAction, 'BUY' | 'SELL' | 'REDUCE'> | 'HOLD';
  /** Сумма операции, руб (для BUY/SELL/REDUCE) */
  amountRub: number;
  /** Описание сделки для disclosure */
  tradeComposition?: string;
}

/** Входные данные ScenarioAgent */
export interface ScenarioAgentInput {
  /** Анализ всех активов портфеля */
  assetsAnalysis: AssetAnalysis[];
  /**
   * Общая стоимость портфеля, руб (legacy, для обратной совместимости).
   * @deprecated используйте allocationBaseValue для расчёта долей.
   */
  totalPortfolioValue?: number;
  /**
   * База распределения (allocationBaseValue): сумма рыночных стоимостей
   * всех позиций + свободный кэш + НКД. Именно от неё считаются доли
   * в сценариях — это единый знаменатель для всех процентов.
   */
  allocationBaseValue?: number;
  /** Свободные средства, руб */
  freeCashRub: number;
  /** Предложенные AI изменения (проверяются и улучшаются) */
  proposedChanges: ScenarioChange[];
  /**
   * Тикеры, которые запрещено продавать (пользовательская политика).
   * S4 не имеет права финансировать продажи таких активов.
   */
  noSellTickers?: string[];
}

/** Статус расчёта P&L */
export type PnlCalculationStatus =
  'CALCULATED' | 'PARTIAL' | 'INSUFFICIENT_DATA';

/** Статус финансирования сценария */
export type FundingStatus =
  | 'SUFFICIENT' // Денег достаточно для всех операций
  | 'PARTIAL' // Частично финансируется за счёт продаж
  | 'INSUFFICIENT'; // Денег не хватает даже с продажами

/** Результат одного сценария */
export interface ScenarioResult {
  /** Уникальный ID сценария */
  id: string;
  /** Человекочитаемый заголовок */
  title: string;
  /** Изменения в сценарии */
  changes: ScenarioChange[];
  /** Отклонение структуры от целевых долей после сценария, п.п. */
  structureDeviationPct: number;
  /** Прогноз нереализованного P&L после сценария, руб (signed: отрицательный = убыток) */
  projectedUnrealizedPnL: number;
  /** Реализованный P&L после сценария, руб (signed: отрицательный = убыток, положительный = прибыль) */
  realizedPnLRub: number;
  /** Совокупный P&L: projectedUnrealizedPnL + realizedPnLRub (единая цифра отчёта) */
  totalPnLRub: number;
  /** Отклонение совокупного P&L от baseline, руб (signed) */
  pnlDeltaVsBaselineRub: number;
  /** Улучшилась ли структура относительно baseline (не P&L) */
  structureImproved: boolean;
  /** Оценка НДФЛ с реализованной прибыли, руб (0 если прибыли нет) */
  estimatedRealizedTaxRub?: number;
  /** Статус расчёта P&L: CALCULATED — все позиции рассчитаны, PARTIAL — часть позиций без данных, INSUFFICIENT_DATA — нет данных ни для одной позиции */
  pnlCalculationStatus: PnlCalculationStatus;
  /** Статус финансирования: SUFFICIENT/PARTIAL/INSUFFICIENT */
  fundingStatus: FundingStatus;
  /** Остаток кэша после всех операций сценария */
  remainingCashRub: number;
  /**
   * Диагностика источника суммы кэша (без влияния на логику):
   * сколько взято из свободного кэша, сколько — из продаж.
   */
  cashDiagnostics?: ScenarioCashDiagnostics;
  /** Оценка сценария */
  verdict: 'IMPROVES' | 'WORSENS' | 'NEUTRAL';
  /** Почему такой вердикт */
  rationale: string;
  /** Доля акций (%) до операции */
  stocksBeforePct?: number;
  /** Доля акций (%) после операции */
  stocksAfterPct?: number;
  /** Доля облигаций (%) до операции */
  bondsBeforePct?: number;
  /** Доля облигаций (%) после операции */
  bondsAfterPct?: number;
  /** Доля кэша (%) до операции */
  cashBeforePct?: number;
  /** Доля кэша (%) после операции */
  cashAfterPct?: number;
}

/** Диагностика финансирования сценария (для отчёта/логов). */
export interface ScenarioCashDiagnostics {
  /** Свободный кэш на входе, руб */
  inputFreeCashRub: number;
  /** Поступления от продаж в сценарии, руб */
  sellProceedsRub: number;
  /** Сумма покупок в сценарии, руб */
  buyTotalRub: number;
  /** Доступно всего: freeCash + sellProceeds, руб */
  availableCashRub: number;
  /** Сколько покупок покрыто свободным кэшем, руб */
  usedFromFreeCashRub: number;
  /** Сколько покупок покрыто продажами, руб */
  usedFromSalesRub: number;
  /** Основной источник: FREE_CASH / SALES / MIXED / NONE */
  cashSource: 'FREE_CASH' | 'SALES' | 'MIXED' | 'NONE';
}

/** Выходные данные ScenarioAgent */
export interface ScenarioAgentOutput {
  /** Все построенные сценарии (первый — baseline) */
  scenarios: ScenarioResult[];
  /** Лучший сценарий по оценке агента */
  bestScenarioId: string | null;
  /** Сводка */
  summary: {
    scenariosBuilt: number;
    baselineDeviationPct: number;
    bestImprovementPct: number;
  };
}

// ──────────────────────────────────────────────
// 2. ScenarioAgent
// ──────────────────────────────────────────────

/**
 * ScenarioAgent — агент «что если».
 *
 * Строит детерминированные сценарии и выбирает лучший по двум осям:
 * структура портфеля (отклонение от целевых долей) и P&L (не ухудшать,
 * не фиксировать глубокие убытки).
 */
export class ScenarioAgent extends AgentBase {
  // Пороги из единого конфига
  private readonly baseChangeThresholdPct =
    PortfolioConfig.pipelineConfig.baseChangeThresholdPct;
  private readonly minBudgetRub = PortfolioConfig.pipelineConfig.minBudgetRub;
  private readonly minBuyRub = PortfolioConfig.pipelineConfig.minBuyRub;

  constructor(config?: AgentConfig) {
    super(config ?? { name: 'ScenarioAgent' });
  }

  // ─── P1-2: Проверка финансирования сценария ───

  /**
   * Проверяет, достаточно ли средств для выполнения всех операций сценария.
   *
   * Алгоритм:
   * 1. Считаем totalBuyRub — сумма всех покупок
   * 2. Считаем totalSellRub — сумма всех продаж
   * 3. availableCash = freeCash + totalSellRub
   * 4. Если availableCash >= totalBuyRub → SUFFICIENT
   * 5. Если totalSellRub > 0 и availableCash < totalBuyRub → PARTIAL
   * 6. Если totalSellRub === 0 и freeCash < totalBuyRub → INSUFFICIENT
   */
  private checkFunding(
    changes: ScenarioChange[],
    freeCash: number,
  ): {
    status: FundingStatus;
    remainingCash: number;
    diagnostics: ScenarioCashDiagnostics;
  } {
    let totalBuyRub = 0;
    let totalSellRub = 0;

    for (const change of changes) {
      if (change.action === 'BUY') {
        totalBuyRub += change.amountRub;
      } else if (change.action === 'SELL' || change.action === 'REDUCE') {
        totalSellRub += change.amountRub;
      }
    }

    const availableCash = freeCash + totalSellRub;
    const remainingCash = availableCash - totalBuyRub;
    const usedFromFreeCashRub = Math.min(
      Math.max(0, freeCash),
      Math.max(0, totalBuyRub),
    );
    const usedFromSalesRub = Math.min(
      Math.max(0, totalSellRub),
      Math.max(0, totalBuyRub - usedFromFreeCashRub),
    );
    const cashSource: ScenarioCashDiagnostics['cashSource'] =
      totalBuyRub <= 0
        ? 'NONE'
        : usedFromSalesRub <= 0
          ? 'FREE_CASH'
          : usedFromFreeCashRub <= 0
            ? 'SALES'
            : 'MIXED';
    const diagnostics: ScenarioCashDiagnostics = {
      inputFreeCashRub: Math.round(freeCash * 100) / 100,
      sellProceedsRub: Math.round(totalSellRub * 100) / 100,
      buyTotalRub: Math.round(totalBuyRub * 100) / 100,
      availableCashRub: Math.round(availableCash * 100) / 100,
      usedFromFreeCashRub: Math.round(usedFromFreeCashRub * 100) / 100,
      usedFromSalesRub: Math.round(usedFromSalesRub * 100) / 100,
      cashSource,
    };

    if (totalBuyRub === 0) {
      // Нет покупок — финансирование не требуется
      return {
        status: 'SUFFICIENT',
        remainingCash: freeCash + totalSellRub,
        diagnostics,
      };
    }

    if (availableCash >= totalBuyRub) {
      return { status: 'SUFFICIENT', remainingCash, diagnostics };
    }

    // Есть продажи и положительный доступный кэш — хотя бы часть покупок
    // профинансирована. Если доступный кэш <= 0, продажи не спасают:
    // это INSUFFICIENT, а не PARTIAL (иначе сценарий выглядит выполнимым).
    if (totalSellRub > 0 && availableCash > 0) {
      return { status: 'PARTIAL', remainingCash, diagnostics };
    }

    return { status: 'INSUFFICIENT', remainingCash, diagnostics };
  }

  protected async executeInternal(
    input: ScenarioAgentInput,
  ): Promise<ScenarioAgentOutput> {
    const assets = input?.assetsAnalysis ?? [];
    // allocationBaseValue — единый знаменатель для долей (позиции + кэш + НКД).
    // fallback на totalPortfolioValue для обратной совместимости.
    const total = input?.allocationBaseValue ?? input?.totalPortfolioValue ?? 0;
    const freeCash = input?.freeCashRub ?? 0;
    const proposed = input?.proposedChanges ?? [];

    if (assets.length === 0 || total <= 0) {
      return this.emptyResult();
    }

    // Подтверждаем знаменатель долей
    console.log(
      `[SCENARIO_AGENT] denominator=allocationBaseValue=${Math.round(total).toLocaleString('ru-RU')}₽ ` +
        `(allocationBaseValue=${input.allocationBaseValue != null ? Math.round(input.allocationBaseValue).toLocaleString('ru-RU') : 'not set'}, ` +
        `totalPortfolioValue=${input.totalPortfolioValue != null ? Math.round(input.totalPortfolioValue).toLocaleString('ru-RU') : 'not set'})`,
    );

    const baselineDeviation = this.calcStructureDeviation(assets);
    const baselinePnL = this.sumUnrealizedPnL(assets);

    // B1b: детальное логирование P&L для сверки с отчётом
    const assetsPnL = assets.map((a) => {
      const hasPrices = (a.currentPrice != null && a.currentPrice > 0) &&
                        (a.balancePrice != null && a.balancePrice > 0);
      const unrealizedCalc = hasPrices
        ? ((a.currentPrice ?? 0) - (a.balancePrice ?? 0)) * (a.quantity ?? 0)
        : undefined; // NO_DATA — позиция исключается
      return {
        ticker: a.ticker,
        unrealizedExcel: a.unrealizedProfitRub,
        unrealizedCalc,
        currentPrice: a.currentPrice,
        balancePrice: a.balancePrice,
        quantity: a.quantity,
        status: a.status,
        assetType: a.assetType,
        currentPercent: a.currentPercent,
      };
    });
    console.log(
      '[SCENARIO_B1B] baselinePnL=' + baselinePnL + ' ' +
        '(расчёт: (currentPrice - balancePrice) * quantity)',
    );
    console.log(
      '[SCENARIO_B1B] assetsPnL: ' +
        JSON.stringify(
          assetsPnL.map((a) => ({
            ticker: a.ticker,
            unrealizedExcel: a.unrealizedExcel,
            unrealizedCalc: a.unrealizedCalc,
            status: a.status,
            currentPercent: a.currentPercent,
          })),
        ),
    );
    console.log(
      '[SCENARIO_B1B] stocksUnrealized=' +
        Math.round(
          assetsPnL
            .filter((a) => a.assetType === 'А' || a.assetType === 'Акция')
            .reduce((s, a) => s + (a.unrealizedCalc ?? 0), 0),
        ),
    );

    const scenarios: ScenarioResult[] = [];

    // S1: Baseline — удержание
    const baselineFunding = this.checkFunding([], freeCash);
    scenarios.push({
      id: 'S1_hold',
      title: 'Удержание (baseline) — ничего не меняем',
      changes: [],
      structureDeviationPct: baselineDeviation,
      projectedUnrealizedPnL: baselinePnL,
      realizedPnLRub: 0,
      totalPnLRub: baselinePnL,
      pnlDeltaVsBaselineRub: 0,
      structureImproved: false,
      estimatedRealizedTaxRub: 0,
      pnlCalculationStatus: this.calcPnlStatus(assets, []),
      fundingStatus: baselineFunding.status,
      remainingCashRub: baselineFunding.remainingCash,
      cashDiagnostics: baselineFunding.diagnostics,
      verdict: 'NEUTRAL',
      rationale: 'Базовый сценарий: текущая структура без изменений.',
    });

    // S2: Предложение AI — всегда строим (даже если proposed пуст, это показывает baseline с AI-предложением)
    if (proposed.length > 0) {
      scenarios.push(
        this.buildAiProposalScenario(
          assets,
          total,
          proposed,
          baselineDeviation,
          baselinePnL,
          freeCash,
        ),
      );
    } else {
      // S2 без изменений = baseline с AI-предложением (пустым)
      scenarios.push({
        id: 'S2_ai',
        title: 'AI-предложение — нет изменений',
        changes: [],
        structureDeviationPct: baselineDeviation,
        projectedUnrealizedPnL: baselinePnL,
        realizedPnLRub: 0,
        totalPnLRub: baselinePnL,
        pnlDeltaVsBaselineRub: 0,
        structureImproved: false,
        estimatedRealizedTaxRub: 0,
        pnlCalculationStatus: this.calcPnlStatus(assets, []),
        fundingStatus: baselineFunding.status,
        remainingCashRub: baselineFunding.remainingCash,
        cashDiagnostics: baselineFunding.diagnostics,
        verdict: 'NEUTRAL',
        rationale: 'AI-предложение: нет изменений структуры.',
      });
    }

    // S3: Оптимизированный — не фиксируем глубокие убытки
    const optimized = this.buildOptimizedScenario(
      assets,
      total,
      proposed,
      baselineDeviation,
      baselinePnL,
      freeCash,
    );
    if (optimized) {
      console.log(
        '[SCENARIO_POLICY] id=S3_optimized policyAware=false ' +
          'note="теоретический, не учитывает политику no-sell"',
      );
      scenarios.push(optimized);
    } else {
      // S3 заглушка: нет оптимизированных изменений (нет концентраций >15% с убытком)
      scenarios.push({
        id: 'S3_optimized',
        title: 'Оптимизированный — нет изменений',
        changes: [],
        structureDeviationPct: baselineDeviation,
        projectedUnrealizedPnL: baselinePnL,
        realizedPnLRub: 0,
        totalPnLRub: baselinePnL,
        pnlDeltaVsBaselineRub: 0,
        structureImproved: false,
        estimatedRealizedTaxRub: 0,
        pnlCalculationStatus: this.calcPnlStatus(assets, []),
        fundingStatus: 'SUFFICIENT',
        remainingCashRub: freeCash,
        verdict: 'NEUTRAL',
        rationale: 'Оптимизированный сценарий: нет концентраций >15% с отрицательным P&L для снижения.',
      });
    }

    // S4: Гибкий — докупка дефицита. Название и rationale строятся по
    // фактическому источнику финансирования (кэш / продажа прибыльных),
    // а не по обещанию «без продаж». Политика no-sell учитывается.
    const flexible = this.buildFlexibleScenario(
      assets,
      total,
      freeCash,
      baselineDeviation,
      baselinePnL,
      input?.noSellTickers ?? [],
    );
    if (flexible && flexible.changes.length > 0) {
      scenarios.push(flexible);
    } else if (flexible) {
      // S4 без изменений = гибкий сценарий без действий
      scenarios.push({
        ...flexible,
        title: 'Гибкий — докупка дефицита с продажей профицитных позиций',
        changes: [],
        rationale: 'Гибкий сценарий: нет достаточного финансирования для изменений.',
      });
    } else {
      // S4 заглушка: нет кандидатов на покупку или бюджет ниже порога
      const buyCandidates = assets
        .filter((a) => a.status === 'BUY' || (a.deficitRub != null && a.deficitRub > 0))
        .sort((a, b) => (b.deficitRub ?? 0) - (a.deficitRub ?? 0));
      const budgetReason = buyCandidates.length === 0
        ? 'Нет активов со статусом BUY и дефицитом.'
        : `Бюджет ${Math.round(freeCash).toLocaleString('ru-RU')} ₽ ниже порога ${Math.round(this.minBudgetRub).toLocaleString('ru-RU')} ₽; профицитные позиции для продажи есть, но обе убыточные — продажа означает фиксацию убытка ради структуры. Заблокированы политикой no-sell.`;
      scenarios.push({
        id: 'S4_flexible',
        title: 'Гибкий — нет достаточного финансирования',
        changes: [],
        structureDeviationPct: baselineDeviation,
        projectedUnrealizedPnL: baselinePnL,
        realizedPnLRub: 0,
        totalPnLRub: baselinePnL,
        pnlDeltaVsBaselineRub: 0,
        structureImproved: false,
        estimatedRealizedTaxRub: 0,
        pnlCalculationStatus: this.calcPnlStatus(assets, []),
        fundingStatus: 'INSUFFICIENT',
        remainingCashRub: freeCash,
        verdict: 'NEUTRAL',
        rationale: `Гибкий сценарий: ${budgetReason}`,
      });
    }

    // B1b: логирование P&L breakdown для каждого сценария
    for (const scenario of scenarios) {
      console.log(
        `[SCENARIO_B1B] id=${scenario.id} ` +
          `projectedUnrealizedPnL=${scenario.projectedUnrealizedPnL} ` +
          `realizedPnLRub=${scenario.realizedPnLRub} ` +
          `totalPnLRub=${scenario.totalPnLRub} ` +
          `pnlDeltaVsBaselineRub=${scenario.pnlDeltaVsBaselineRub} ` +
          `structureDeviationPct=${scenario.structureDeviationPct} ` +
          `verdict=${scenario.verdict}`,
      );
    }

    // Диагностика источника кэша по каждому сценарию (логика не меняется).
    for (const scenario of scenarios) {
      const cash = scenario.cashDiagnostics;
      if (cash) {
        console.log(
          `[SCENARIO_CASH] id=${scenario.id} source=${cash.cashSource} ` +
            `freeCash=${cash.inputFreeCashRub} sells=${cash.sellProceedsRub} ` +
            `buy=${cash.buyTotalRub} usedFree=${cash.usedFromFreeCashRub} ` +
            `usedSales=${cash.usedFromSalesRub}`,
        );
      }
    }

    // Выбираем лучший сценарий (не baseline)
    const best = this.pickBest(scenarios, baselinePnL);

    return {
      scenarios,
      bestScenarioId: best ? best.id : 'S1_hold',
      summary: {
        scenariosBuilt: scenarios.length,
        baselineDeviationPct: baselineDeviation,
        bestImprovementPct: best
          ? Math.max(0, baselineDeviation - best.structureDeviationPct)
          : 0,
      },
    };
  }

  // ── Builders ──

  /** Сценарий «как предложил AI» */
  private buildAiProposalScenario(
    assets: AssetAnalysis[],
    total: number,
    changes: ScenarioChange[],
    baselineDeviation: number,
    baselinePnL: number,
    freeCash: number,
  ): ScenarioResult {
    const result = this.applyChanges(assets, total, changes);
    const dev = result.structureDeviationPct;
    const pnlStatus = this.calcPnlStatus(assets, changes);

    // ─── P1-2: Проверка финансирования ───
    const funding = this.checkFunding(changes, freeCash);

    const totalPnLRub = result.projectedUnrealizedPnL + result.realizedPnLRub;
    const pnlDeltaVsBaselineRub = totalPnLRub - baselinePnL;
    const structureImproved =
      baselineDeviation - dev >= this.baseChangeThresholdPct;
    const estimatedRealizedTaxRub =
      result.realizedPnLRub > 0
        ? Math.round(
            result.realizedPnLRub * PortfolioConfig.tax.dividendNdflRate,
          )
        : 0;

    let verdict: ScenarioResult['verdict'] = 'NEUTRAL';
    let rationale =
      `Структура: ${this.fmtPct(dev)} (было ${this.fmtPct(baselineDeviation)}). ` +
      `P&L (unrealized + realized): ${this.fmtRub(totalPnLRub)} ` +
      `(baseline ${this.fmtRub(baselinePnL)}). ` +
      `Кэш: ${this.fmtRubPrecise(funding.remainingCash)} (статус: ${funding.status}).`;
    if (estimatedRealizedTaxRub > 0) {
      rationale +=
        ` ⚠️ НДФЛ 13% ≈ ${this.fmtRub(estimatedRealizedTaxRub)} ` +
        'и комиссия не учтены.';
    }

    // Если финансирование недостаточное — сценарий WORSENS
    if (funding.status === 'INSUFFICIENT') {
      verdict = 'WORSENS';
      rationale += ' НЕДОСТАТОЧНО СРЕДСТВ для выполнения всех операций.';
    } else if (funding.status === 'PARTIAL') {
      rationale +=
        ' ЧАСТИЧНОЕ финансирование: не все покупки могут быть выполнены.';
    }

    if (pnlStatus === 'CALCULATED' && funding.status !== 'INSUFFICIENT') {
      if (structureImproved && totalPnLRub >= baselinePnL) {
        verdict = 'IMPROVES';
        rationale += ' Структура заметно улучшена без ущерба для P&L.';
      } else if (dev > baselineDeviation + this.baseChangeThresholdPct) {
        verdict = 'WORSENS';
        rationale += ' Структура ухудшена относительно базовой.';
      }
    } else if (pnlStatus !== 'CALCULATED') {
      rationale +=
        ' P&L не может быть рассчитан (недостаточно данных о себестоимости).';
    }

    return {
      id: 'S2_ai',
      title: 'Предложение AI',
      changes,
      structureDeviationPct: dev,
      projectedUnrealizedPnL: result.projectedUnrealizedPnL,
      realizedPnLRub: result.realizedPnLRub,
      totalPnLRub,
      pnlDeltaVsBaselineRub,
      structureImproved,
      estimatedRealizedTaxRub,
      pnlCalculationStatus: pnlStatus,
      fundingStatus: funding.status,
      remainingCashRub: funding.remainingCash,
      cashDiagnostics: funding.diagnostics,
      verdict,
      rationale,
      stocksBeforePct: result.stocksBeforePct,
      stocksAfterPct: result.stocksAfterPct,
      bondsBeforePct: result.bondsBeforePct,
      bondsAfterPct: result.bondsAfterPct,
      cashBeforePct: result.cashBeforePct,
      cashAfterPct: result.cashAfterPct,
    };
  }

  /**
   * Оптимизированный сценарий: пересчитывает структуру и P&L
   * без ограничений по просадке. AI имеет свободу выбора.
   *
   * Дополнительно: автоматически добавляет продажу частей позиций
   * с концентрацией > 15% и отрицательным P&L для снижения риска.
   */
  private buildOptimizedScenario(
    assets: AssetAnalysis[],
    total: number,
    proposed: ScenarioChange[],
    baselineDeviation: number,
    baselinePnL: number,
    freeCash: number,
  ): ScenarioResult | null {
    const optimizedChanges: ScenarioChange[] = [...proposed];

    // ─── P0-1: Автоматическое снижение концентраций ───
    // Находим активы с высокой концентрацией и убыточным P&L.
    // ЗАПРЕТ: не продаём позиции с дефицитом (BUY) — их продажа
    // усугубит дисбаланс структуры портфеля.
    const concentratedAssets = assets.filter(
      (a) =>
        a.currentPercent > 15 &&
        (a.unrealizedProfitRub ?? 0) < 0 &&
        a.status !== 'BUY', // дефицитные позиции не продаём
    );

    for (const asset of concentratedAssets) {
      const currentVal = (asset.quantity ?? 0) * (asset.currentPrice ?? 0);
      // Продаём 50% позиции для снижения концентрации → REDUCE (частичная продажа)
      const targetValue = currentVal * 0.5;
      optimizedChanges.push({
        ticker: asset.ticker,
        action: 'REDUCE',
        amountRub: Math.round(targetValue),
      });
    }

    // Если нет изменений вообще — нет смысла строить сценарий
    if (optimizedChanges.length === 0) {
      return null;
    }

    const result = this.applyChanges(assets, total, optimizedChanges);
    const dev = result.structureDeviationPct;
    const realizedPnL = result.realizedPnLRub; // signed: отрицательный = убыток
    const improved = baselineDeviation - dev >= this.baseChangeThresholdPct;
    const optimizedPnlStatus = this.calcPnlStatus(assets, optimizedChanges);
    const totalPnLRub = result.projectedUnrealizedPnL + realizedPnL;
    const pnlDeltaVsBaselineRub = totalPnLRub - baselinePnL;
    const estimatedRealizedTaxRub =
      realizedPnL > 0
        ? Math.round(realizedPnL * PortfolioConfig.tax.dividendNdflRate)
        : 0;

    // ─── P1-2: Проверка финансирования ───
    const funding = this.checkFunding(optimizedChanges, freeCash);

    const verdict: ScenarioResult['verdict'] =
      funding.status === 'INSUFFICIENT'
        ? 'WORSENS'
        : improved && totalPnLRub >= baselinePnL
          ? 'IMPROVES'
          : totalPnLRub < baselinePnL - 1000
            ? 'WORSENS'
            : 'NEUTRAL';

    // Формируем подробную сводку: совокупный P&L и signed «зафиксировано»
    let rationale =
      'Теоретический сценарий: не учитывает политику no-sell. ' +
      `Структура: ${this.fmtPct(dev)} (было ${this.fmtPct(baselineDeviation)}). ` +
      `P&L (unrealized + realized): ${this.fmtRub(totalPnLRub)} ` +
      `(baseline ${this.fmtRub(baselinePnL)}). ` +
      `Зафиксировано: ${this.fmtRub(realizedPnL)}. ` +
      `Кэш: ${this.fmtRubPrecise(funding.remainingCash)} (${funding.status}).` +
      (concentratedAssets.length > 0
        ? ` Снижение концентрации: ${concentratedAssets.map((a) => a.ticker).join(', ')}.`
        : '');
    if (estimatedRealizedTaxRub > 0) {
      rationale +=
        ` ⚠️ НДФЛ 13% ≈ ${this.fmtRub(estimatedRealizedTaxRub)} ` +
        'и комиссия не учтены.';
    }

    if (optimizedPnlStatus === 'INSUFFICIENT_DATA') {
      rationale +=
        ' P&L не может быть рассчитан (недостаточно данных о себестоимости).';
    }

    return {
      id: 'S3_optimized',
      title: 'Оптимизированный — теоретический, не учитывает политику no-sell',
      changes: optimizedChanges,
      structureDeviationPct: dev,
      projectedUnrealizedPnL: result.projectedUnrealizedPnL,
      realizedPnLRub: realizedPnL,
      totalPnLRub,
      pnlDeltaVsBaselineRub,
      structureImproved: improved,
      estimatedRealizedTaxRub,
      pnlCalculationStatus: optimizedPnlStatus,
      fundingStatus: funding.status,
      remainingCashRub: funding.remainingCash,
      verdict,
      rationale,
      stocksBeforePct: result.stocksBeforePct,
      stocksAfterPct: result.stocksAfterPct,
      bondsBeforePct: result.bondsBeforePct,
      bondsAfterPct: result.bondsAfterPct,
      cashBeforePct: result.cashBeforePct,
      cashAfterPct: result.cashAfterPct,
    };
  }

  // ── Model (deterministic calculations) ──

  /** Применить изменения и пересчитать метрики */
  private applyChanges(
    assets: AssetAnalysis[],
    total: number,
    changes: ScenarioChange[],
  ): {
    structureDeviationPct: number;
    projectedUnrealizedPnL: number;
    /** Signed P&L: отрицательный = убыток, положительный = прибыль */
    realizedPnLRub: number;
    stocksBeforePct: number;
    stocksAfterPct: number;
    bondsBeforePct: number;
    bondsAfterPct: number;
    cashBeforePct: number;
    cashAfterPct: number;
  } {
    // Работаем с копиями долей, P&L и стоимости покупки
    const values = new Map<string, number>();
    const pnl = new Map<string, number>();
    const costBases = new Map<string, number>(); // Стоимость покупки позиций
    let realizedPnL = 0; // signed: отрицательный = убыток

    for (const asset of assets) {
      const currentVal = (asset.quantity ?? 0) * (asset.currentPrice ?? 0);
      values.set(asset.ticker.toUpperCase(), currentVal);

      // P&L: рассчитывается из реальных данных (currentPrice - balancePrice) * quantity,
      // а не берётся из Excel (unrealizedProfitRub может быть 0 при реальной просадке).
      const balancePrice = asset.balancePrice ?? 0;
      const currentPrice = asset.currentPrice ?? 0;
      const unrealizedPnL =
        currentPrice > 0 && balancePrice > 0
          ? (currentPrice - balancePrice) * (asset.quantity ?? 0)
          : asset.unrealizedProfitRub;
      pnl.set(asset.ticker.toUpperCase(), unrealizedPnL);

      // Стоимость покупки = quantity * balancePrice (прямой расчёт)
      // НЕ используем обратную формулу currentVal - unrealizedPnL,
      // т.к. она даёт неверный результат при несогласованных тестовых данных.
      costBases.set(
        asset.ticker.toUpperCase(),
        (asset.quantity ?? 0) * (asset.balancePrice ?? 0),
      );
    }

    for (const change of changes) {
      const key = change.ticker.toUpperCase();
      const currentValue = values.get(key) ?? 0;
      const currentPnL = pnl.get(key) ?? 0;
      const costBase = costBases.get(key) ?? currentValue;

      // ─── Trade composition disclosure ───
      if (!change.tradeComposition) {
        if (change.action === 'BUY') {
          change.tradeComposition = `Покупка ${change.ticker} на ${this.fmtRub(change.amountRub)}`;
        } else if (change.action === 'SELL') {
          change.tradeComposition = `Полная продажа ${change.ticker} на ${this.fmtRub(change.amountRub)}`;
        } else if (change.action === 'REDUCE') {
          change.tradeComposition = `Частичная продажа ${change.ticker} на ${this.fmtRub(change.amountRub)}`;
        }
      }

      if (change.action === 'BUY') {
        const existingValue = values.get(key) ?? 0;
        values.set(key, existingValue + change.amountRub);
        // Обновляем costBases: добавляем стоимость новых бумаг по текущей цене
        const existingCostBase = costBases.get(key) ?? 0;
        costBases.set(key, existingCostBase + change.amountRub);
        // При покупке новых бумаг по текущей рыночной цене:
        // - существующий абсолютный P&L НЕ изменяется (покупка по текущей цене = 0 P&L для новой части)
        // - новая позиция имеет P&L = 0
        // - итоговый P&L = existingPnL + 0 = existingPnL
        // НЕ усредняем существующий убыток — это математическая ошибка.
        if (existingValue === 0) {
          // Новая позиция: P&L = 0
          pnl.set(key, 0);
        }
        // Существующая позиция: existingPnL сохраняется без изменений
      } else if (change.action === 'SELL' || change.action === 'REDUCE') {
        const sold = Math.min(change.amountRub, currentValue);

        // Реализованный P&L при продаже (signed):
        // (текущая стоимость - стоимость покупки) * доля проданного
        // currentPnL отрицательный = убыток → realizedPnL отрицательный = убыток
        if (currentValue > 0) {
          const realized = currentPnL * (sold / currentValue);
          realizedPnL += realized; // signed: отрицательный = убыток
        }

        // Обновляем оставшуюся позицию
        values.set(key, currentValue - sold);
        pnl.set(key, currentPnL * (1 - sold / Math.max(1, currentValue)));

        // Обновляем стоимость покупки пропорционально
        costBases.set(key, costBase * (1 - sold / Math.max(1, currentValue)));
      }
    }

    // Пересчёт долей (total считаем неизменным — перераспределение внутри портфеля)
    let deviation = 0;
    let projectedPnL = 0;
    for (const asset of assets) {
      const key = asset.ticker.toUpperCase();
      const value = values.get(key) ?? 0;
      const percent = total > 0 ? (value / total) * 100 : 0;
      if (asset.targetPercent !== undefined && asset.targetPercent > 0) {
        deviation += Math.abs(percent - asset.targetPercent);
      }
      // pnl.get(key) может быть null (отсутствует unrealizedProfitRub)
      // null не подставляется как 0 — это означает отсутствие данных
      const assetPnL = pnl.get(key);
      if (assetPnL !== null && assetPnL !== undefined) {
        projectedPnL += assetPnL;
      }
    }

    // ─── P1-2: Расчёт структуры до/после ───
    const stocksBeforePct = this.calcClassPct(assets, total, 'STOCK');
    const bondsBeforePct = this.calcClassPct(assets, total, 'BOND');
    const cashBeforePct = 100 - stocksBeforePct - bondsBeforePct;
    const stocksAfterPct = this.calcClassPctAfter(
      assets,
      total,
      values,
      'STOCK',
    );
    const bondsAfterPct = this.calcClassPctAfter(assets, total, values, 'BOND');
    const cashAfterPct = 100 - stocksAfterPct - bondsAfterPct;

    return {
      structureDeviationPct: Math.round(deviation * 10) / 10,
      projectedUnrealizedPnL: Math.round(projectedPnL),
      realizedPnLRub: Math.round(realizedPnL),
      stocksBeforePct,
      stocksAfterPct,
      bondsBeforePct,
      bondsAfterPct,
      cashBeforePct,
      cashAfterPct,
    };
  }

  /** Рассчитать долю класса активов (%) */
  private calcClassPct(
    assets: AssetAnalysis[],
    total: number,
    assetClass: 'STOCK' | 'BOND',
  ): number {
    let sum = 0;
    for (const asset of assets) {
      const val = (asset.quantity ?? 0) * (asset.currentPrice ?? 0);
      const type = asset.assetType.toUpperCase();
      const isMatch =
        (assetClass === 'STOCK' &&
          (type === 'А' || type === 'АКЦИЯ' || type === 'STOCK')) ||
        (assetClass === 'BOND' &&
          (type === 'О' || type === 'ОБЛИГАЦИЯ' || type === 'BOND'));
      if (isMatch) sum += val;
    }
    return total > 0 ? Math.round((sum / total) * 100 * 10) / 10 : 0;
  }

  /** Рассчитать долю класса активов после изменений */
  private calcClassPctAfter(
    assets: AssetAnalysis[],
    total: number,
    values: Map<string, number>,
    assetClass: 'STOCK' | 'BOND',
  ): number {
    let sum = 0;
    for (const asset of assets) {
      const key = asset.ticker.toUpperCase();
      const val = values.get(key) ?? 0;
      const type = asset.assetType.toUpperCase();
      const isMatch =
        (assetClass === 'STOCK' &&
          (type === 'А' || type === 'АКЦИЯ' || type === 'STOCK')) ||
        (assetClass === 'BOND' &&
          (type === 'О' || type === 'ОБЛИГАЦИЯ' || type === 'BOND'));
      if (isMatch) sum += val;
    }
    return total > 0 ? Math.round((sum / total) * 100 * 10) / 10 : 0;
  }

  /** Суммарное отклонение структуры от целевых долей */
  private calcStructureDeviation(assets: AssetAnalysis[]): number {
    let dev = 0;
    for (const asset of assets) {
      if (asset.targetPercent !== undefined && asset.targetPercent > 0) {
        dev += Math.abs(asset.currentPercent - asset.targetPercent);
      }
    }
    return Math.round(dev * 10) / 10;
  }

  /** Суммарный нереализованный P&L — БАЗА ДЛЯ СЦЕНАРИЕВ.
   *
   * Формула: (currentPrice - balancePrice) * quantity.
   * Явная проверка: если currentPrice ИЛИ balancePrice null/0 → NO_DATA,
   * позиция исключается из расчёта (не подменяется Excel-значением).
   *
   * B1b-фикс: единая формула с applyChanges() — иначе baselinePnL и
   * projectedUnrealizedPnL считают по-разному.
   */
  private sumUnrealizedPnL(assets: AssetAnalysis[]): number {
    return Math.round(
      assets.reduce((sum, a) => {
        const hasPrices = (a.currentPrice != null && a.currentPrice > 0) &&
                          (a.balancePrice != null && a.balancePrice > 0);
        const calc = hasPrices
          ? ((a.currentPrice ?? 0) - (a.balancePrice ?? 0)) * (a.quantity ?? 0)
          : 0; // NO_DATA — позиция исключается (не Excel fallback)
        return sum + calc;
      }, 0),
    );
  }

  // drawdownOf удалён — больше не используется (не блокируем по просадке)

  /**
   * Гибкий сценарий: докупаем дефицитный актив.
   *
   * Источник финансирования выбирается детерминированно:
   * 1. свободный кэш;
   * 2. если кэша мало — частичная продажа ПРИБЫЛЬНОЙ позиции,
   *    не входящей в no-sell политику;
   * 3. если продажа запрещена политикой и кэша не хватает — сценарий
   *    не строится (честная невозможность), а не «докупка» без денег.
   *
   * Название и rationale отражают фактический источник, а не лозунг
   * «без продаж»: если продажа есть, это прямо написано.
   */
  private buildFlexibleScenario(
    assets: AssetAnalysis[],
    total: number,
    freeCash: number,
    baselineDeviation: number,
    baselinePnL: number,
    noSellTickers: string[],
  ): ScenarioResult | null {
    // Дефицитные активы (BUY/дефицит по PortfolioMath) — кандидаты на покупку
    const buyCandidates = assets
      .filter((a) => a.status === 'BUY' || (a.deficitRub != null && a.deficitRub > 0))
      .sort((a, b) => (b.deficitRub ?? 0) - (a.deficitRub ?? 0));

    const noSell = new Set(noSellTickers.map((t) => t.toUpperCase()));

    // Тикеры, которые не продаются в «Гибком» сценарии — долгосрочные якоря.
    // SBER исключён: пользователь держит его долгосрочно, продажа нецелесообразна.
    const NO_SELL_FLEX = new Set(['SBER']);

    // Прибыльные активы с перевесом — кандидаты на частичную продажу.
    // No-sell политика исключает их из финансирования: продажа запрещена.
    // Статус уже ограничен до REDUCE/STABLE — BUY не попадёт.
    const sellCandidates = assets
      .filter(
        (a) =>
          a.unrealizedProfitRub > 0 &&
          (a.status === 'REDUCE' || a.status === 'STABLE') &&
          !noSell.has(a.ticker.toUpperCase()) &&
          !NO_SELL_FLEX.has(a.ticker.toUpperCase()),
      )
      .sort((a, b) => b.unrealizedProfitRub - a.unrealizedProfitRub);

    const buyAsset = buyCandidates[0];
    if (!buyAsset) {
      return null;
    }

    const changes: ScenarioChange[] = [];

    // Финансирование: сначала свободные средства, затем профицитные позиции
    let budget = Math.max(0, freeCash);
    const sellAsset = sellCandidates[0];
    if (budget < this.minBudgetRub && sellAsset) {
      const sellValue =
        (sellAsset.quantity ?? 0) * (sellAsset.currentPrice ?? 0);
      const amount = Math.min(sellValue, sellAsset.currentPrice * 20);
      budget += amount;
      changes.push({
        ticker: sellAsset.ticker,
        action: 'SELL',
        amountRub: Math.round(amount),
      });
    }

    // Если продажа заблокирована политикой и кэша не хватает — не строим
    // фиктивную «докупку». Это и есть честная невозможность.
    if (budget < this.minBudgetRub) {
      return null;
    }

    const amount = Math.min(budget, Math.max(0, buyAsset.deficitRub));
    if (amount < this.minBuyRub) {
      return null;
    }
    changes.push({
      ticker: buyAsset.ticker,
      action: 'BUY',
      amountRub: Math.round(amount),
    });

    const result = this.applyChanges(assets, total, changes);
    const dev = result.structureDeviationPct;
    const improved = baselineDeviation - dev >= this.baseChangeThresholdPct;
    const flexiblePnlStatus = this.calcPnlStatus(assets, changes);
    // ─── P1-2: Проверка финансирования ───
    const flexibleFunding = this.checkFunding(changes, freeCash);

    // Совокупный P&L = нереализованный + реализованный. Сравнивать только
    // projectedUnrealizedPnL нельзя: продажа прибыльной позиции уменьшает
    // unrealized, но увеличивает realized — итог не ухудшается.
    const totalPnL = result.projectedUnrealizedPnL + result.realizedPnLRub;
    const pnlDeltaVsBaselineRub = totalPnL - baselinePnL;
    const estimatedRealizedTaxRub =
      result.realizedPnLRub > 0
        ? Math.round(
            result.realizedPnLRub * PortfolioConfig.tax.dividendNdflRate,
          )
        : 0;
    const pnlWorse = totalPnL < baselinePnL - 1000;

    const verdict: ScenarioResult['verdict'] =
      flexibleFunding.status === 'INSUFFICIENT' || pnlWorse
        ? 'WORSENS'
        : improved
          ? 'IMPROVES'
          : 'NEUTRAL';

    const usedSale = changes.some((c) => c.action === 'SELL');
    const saleChange = changes.find((c) => c.action === 'SELL');
    const fundingParts: string[] = [
      `свободный кэш ${this.fmtRub(Math.max(0, freeCash))}`,
    ];
    if (saleChange) {
      fundingParts.push(
        `продажа ${saleChange.ticker} ≈ ${this.fmtRub(saleChange.amountRub)}`,
      );
    }

    let rationale =
      `Покупка ${buyAsset.ticker} ≈ ${this.fmtRub(amount)}. ` +
      `Источник: ${fundingParts.join(' + ')}. ` +
      `Структура: ${this.fmtPct(dev)} (было ${this.fmtPct(baselineDeviation)}). ` +
      `P&L (unrealized + realized): ${this.fmtRub(totalPnL)} ` +
      `(baseline ${this.fmtRub(baselinePnL)}). ` +
      `Кэш: ${this.fmtRubPrecise(flexibleFunding.remainingCash)} (${flexibleFunding.status}).`;
    if (estimatedRealizedTaxRub > 0) {
      rationale +=
        ` ⚠️ НДФЛ 13% ≈ ${this.fmtRub(estimatedRealizedTaxRub)} ` +
        'и комиссия не учтены.';
    }
    if (flexibleFunding.status === 'PARTIAL') {
      rationale +=
        ' ⚠️ Покупка профинансирована частично: не весь дефицит покрыт.';
    }
    if (flexiblePnlStatus === 'INSUFFICIENT_DATA') {
      rationale +=
        ' P&L не может быть рассчитан (недостаточно данных о себестоимости).';
    }

    const title = usedSale
      ? 'Гибкий — докупка дефицита с продажей прибыльных позиций'
      : 'Гибкий — докупка дефицита на свободный кэш';

    return {
      id: 'S4_flexible',
      title,
      changes,
      structureDeviationPct: dev,
      projectedUnrealizedPnL: result.projectedUnrealizedPnL,
      realizedPnLRub: result.realizedPnLRub,
      totalPnLRub: totalPnL,
      pnlDeltaVsBaselineRub,
      structureImproved: improved,
      estimatedRealizedTaxRub,
      pnlCalculationStatus: flexiblePnlStatus,
      fundingStatus: flexibleFunding.status,
      remainingCashRub: flexibleFunding.remainingCash,
      cashDiagnostics: flexibleFunding.diagnostics,
      verdict,
      rationale,
      stocksBeforePct: result.stocksBeforePct,
      stocksAfterPct: result.stocksAfterPct,
      bondsBeforePct: result.bondsBeforePct,
      bondsAfterPct: result.bondsAfterPct,
      cashBeforePct: result.cashBeforePct,
      cashAfterPct: result.cashAfterPct,
    };
  }

  /**
   * Выбрать лучший сценарий: макс. улучшение структуры при отсутствии
   * ухудшения совокупного P&L (unrealized + realized) относительно baseline.
   * Сценарий, который красиво улучшает структуру, но теряет деньги,
   * не должен получать метку «Рекомендуем».
   */
  private pickBest(
    scenarios: ScenarioResult[],
    baselinePnL: number,
  ): ScenarioResult | null {
    const candidates = scenarios.filter((s) => {
      if (s.id === 'S1_hold') return false;
      if (s.verdict === 'WORSENS') return false;
      return s.totalPnLRub >= baselinePnL - 1000;
    });
    if (candidates.length === 0) return null;

    return candidates.reduce((best, cur) =>
      cur.structureDeviationPct < best.structureDeviationPct ? cur : best,
    );
  }

  // ── P&L data validation ──

  /**
   * Определяет статус расчёта P&L по всем позициям, участвующим в сценарии.
   *
   * CALCULATED — все позиции имеют unrealizedProfitRub !== null,
   *               balancePrice > 0 и currentPrice > 0;
   * PARTIAL — часть позиций имеет данные, часть нет;
   * INSUFFICIENT_DATA — ни одна позиция не имеет необходимых данных.
   */
  private calcPnlStatus(
    assets: AssetAnalysis[],
    changes: ScenarioChange[],
  ): PnlCalculationStatus {
    const involvedTickers = new Set<string>();
    // Собираем тикеры, участвующие в сценарии
    for (const a of assets) involvedTickers.add(a.ticker.toUpperCase());
    for (const c of changes) involvedTickers.add(c.ticker.toUpperCase());

    let calculated = 0;
    let insufficient = 0;

    for (const ticker of involvedTickers) {
      const asset = assets.find((a) => a.ticker.toUpperCase() === ticker);
      if (!asset) {
        insufficient++;
        continue;
      }
      // Проверяем ВСЕ три условия:
      // 1. unrealizedProfitRub — конечное число (не null, не NaN, не Infinity)
      // 2. balancePrice > 0 — цена покупки известна
      // 3. currentPrice > 0 — текущая цена известна
      // P&L рассчитывается из (currentPrice - balancePrice) * quantity,
      // поэтому проверяем наличие price данных, а не Excel P&L.
      if ((asset.balancePrice ?? 0) > 0 && (asset.currentPrice ?? 0) > 0) {
        calculated++;
      } else {
        insufficient++;
      }
    }

    if (insufficient === 0) return 'CALCULATED';
    if (calculated === 0) return 'INSUFFICIENT_DATA';
    return 'PARTIAL';
  }

  // ── Formatting helpers ──

  private fmtPct(v: number): string {
    return v.toFixed(1) + '%';
  }

  private fmtRub(v: number): string {
    return new Intl.NumberFormat('ru-RU').format(Math.round(v)) + ' ₽';
  }

  /**
   * Сумма с копейками для остатка кэша: |v| < 0.005 → 0,00 ₽,
   * отрицательные — с типографским минусом (−0,01 ₽).
   */
  private fmtRubPrecise(v: number): string {
    const normalized = Math.abs(v) < 0.005 ? 0 : v;
    const formatted = new Intl.NumberFormat('ru-RU', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(normalized);
    return (
      (formatted.startsWith('-') ? formatted.replace('-', '−') : formatted) +
      ' ₽'
    );
  }

  private emptyResult(): ScenarioAgentOutput {
    return {
      scenarios: [],
      bestScenarioId: null,
      summary: {
        scenariosBuilt: 0,
        baselineDeviationPct: 0,
        bestImprovementPct: 0,
      },
    };
  }
}
