import { describe, it, expect } from 'vitest';
import type { AssetAnalysis } from '../../../portfolio/portfolio-math/portfolio-math.js';
import { resolveCardAction } from './strategy-validator.js';
import { buildStep, type StrategyCandidate } from './strategist-agent.js';
import { byName } from '../../../../../../fixtures/byName.js';

describe('B11: Стратег — счётчики блока согласованы с карточками', () => {
  const fixture = byName('baseline-full');
  const assets = fixture.assets as AssetAnalysis[];

  it('счётчик BUY-активов = 2 (IRAO, TATN)', () => {
    const buyCount = assets.filter((a) => a.status === 'BUY').length;
    expect(buyCount).toBe(2);
    expect(assets.find((a) => a.ticker === 'IRAO')?.status).toBe('BUY');
    expect(assets.find((a) => a.ticker === 'TATN')?.status).toBe('BUY');
  });

  it('resolveCardAction для BUY-активов возвращает BUY', () => {
    const irao = assets.find((a) => a.ticker === 'IRAO')!;
    const tatn = assets.find((a) => a.ticker === 'TATN')!;
    expect(resolveCardAction(irao)).toBe('BUY');
    expect(resolveCardAction(tatn)).toBe('BUY');
  });

  it('resolveCardAction для STABLE-активов возвращает HOLD', () => {
    const stables = assets.filter((a) => a.status === 'STABLE');
    for (const asset of stables) {
      expect(resolveCardAction(asset)).toBe('HOLD');
    }
    expect(stables.length).toBe(10);
  });

  it('resolveCardAction для REDUCE-активов возвращает REDUCE', () => {
    const reduces = assets.filter((a) => a.status === 'REDUCE');
    for (const asset of reduces) {
      expect(resolveCardAction(asset)).toBe('REDUCE');
    }
    expect(reduces.map((a) => a.ticker)).toContain('PLZL');
    expect(reduces.map((a) => a.ticker)).toContain('RU000A10EC22');
    expect(reduces.length).toBe(2);
  });

  it('счётчик HOLD-активов = 10', () => {
    const holdCount = assets.filter((a) => resolveCardAction(a) === 'HOLD').length;
    expect(holdCount).toBe(10);
  });

  it('счётчик REDUCE-активов = 2', () => {
    const reduceCount = assets.filter((a) => resolveCardAction(a) === 'REDUCE').length;
    expect(reduceCount).toBe(2);
  });

  it('суммарно: BUY(2) + HOLD(10) + REDUCE(2) = 14', () => {
    let buy = 0, hold = 0, reduce = 0;
    for (const asset of assets) {
      const card = resolveCardAction(asset);
      if (card === 'BUY') buy++;
      else if (card === 'HOLD') hold++;
      else if (card === 'REDUCE') reduce++;
    }
    expect(buy).toBe(2);
    expect(hold).toBe(10);
    expect(reduce).toBe(2);
    expect(buy + hold + reduce).toBe(14);
  });

  it('Стратег показывает Покупать >= 2 для baseline-full', () => {
    const buyAssets = assets.filter((a) => a.status === 'BUY' && a.deficitRub > 0);
    expect(buyAssets.length).toBe(2);
    expect(buyAssets[0]?.ticker).toBe('IRAO');
    expect(buyAssets[1]?.ticker).toBe('TATN');
  });
});

describe('B11: buildStep — rationale для BUY-шагов', () => {
  const fixture = byName('baseline-full');
  const assets = fixture.assets as AssetAnalysis[];

  it('IRAO: rationale содержит PortfolioMath: BUY', () => {
    const irao = assets.find((a) => a.ticker === 'IRAO')!;
    const candidate: StrategyCandidate = {
      asset: irao,
      direction: 'BUY',
      amountRub: irao.deficitRub,
      deviationPp: irao.targetPercent! - irao.currentPercent,
      cardAction: 'BUY',
    };
    const step = buildStep(candidate, 1, irao.deficitRub);
    expect(step.rationale).toContain('PortfolioMath: BUY');
  });

  it('TATN: rationale содержит PortfolioMath: BUY', () => {
    const tatn = assets.find((a) => a.ticker === 'TATN')!;
    const candidate: StrategyCandidate = {
      asset: tatn,
      direction: 'BUY',
      amountRub: tatn.deficitRub,
      deviationPp: tatn.targetPercent! - tatn.currentPercent,
      cardAction: 'BUY',
    };
    const step = buildStep(candidate, 2, tatn.deficitRub);
    expect(step.rationale).toContain('PortfolioMath: BUY');
  });
});

describe('B11: baseline-sources-fail — счётчики те же', () => {
  it('идентичные счётчики', () => {
    const full = byName('baseline-full').assets as AssetAnalysis[];
    const fail = byName('baseline-sources-fail').assets as AssetAnalysis[];
    const fullBuy = full.filter((a) => resolveCardAction(a) === 'BUY').length;
    const failBuy = fail.filter((a) => resolveCardAction(a) === 'BUY').length;
    expect(failBuy).toBe(fullBuy);
    expect(failBuy).toBe(2);
  });
});