import { describe, it, expect } from 'vitest';
import type { AssetAnalysis } from '../../../portfolio/portfolio-math/portfolio-math.js';
import { resolveCardAction } from './strategy-validator.js';
import { byName } from '../../../../../../fixtures/byName.js';

describe('B11 golden: Стратег из карточек — Покупать 2, Продавать 2', () => {
  const fixture = byName('baseline-full');
  const assets = fixture.assets as AssetAnalysis[];

  it('счётчики из resolveCardAction: BUY=2, REDUCE=2, HOLD=10', () => {
    const tickerToAsset = new Map(assets.map((a) => [a.ticker.toUpperCase(), a]));
    
    // Симуляция: strategist.decisions для 14 активов
    const decisions = assets.map((a) => ({
      ticker: a.ticker,
      name: a.name,
      finalAction: 'HOLD', // AI рекомендует HOLD для всех
      suggestedAction: 'HOLD',
    }));

    // Старый путь: счётчики из d.finalAction → 0/0/14
    const oldBuyCount = decisions.filter((d) => d.finalAction === 'BUY').length;
    const oldSellCount = decisions.filter((d) => d.finalAction === 'REDUCE' || d.finalAction === 'EXIT').length;
    expect(oldBuyCount).toBe(0); // баг: AI рекомендует HOLD
    expect(oldSellCount).toBe(0);

    // Новый путь: счётчики из resolveCardAction(asset) → 2/2/10
    const buyCount = decisions.filter((d) => {
      const asset = tickerToAsset.get(d.ticker.toUpperCase());
      return asset ? resolveCardAction(asset) === 'BUY' : false;
    }).length;
    const sellCount = decisions.filter((d) => {
      const asset = tickerToAsset.get(d.ticker.toUpperCase());
      if (!asset) return false;
      const card = resolveCardAction(asset);
      return card === 'REDUCE' || card === 'EXIT';
    }).length;
    const holdCount = decisions.filter((d) => {
      const asset = tickerToAsset.get(d.ticker.toUpperCase());
      if (!asset) return false;
      return resolveCardAction(asset) === 'HOLD';
    }).length;

    expect(buyCount).toBe(2);
    expect(sellCount).toBe(2);
    expect(holdCount).toBe(10);
    expect(buyCount + sellCount + holdCount).toBe(14);
  });

  it('IRAO и TATN → BUY, PLZL и Селигдар → REDUCE', () => {
    const irao = assets.find((a) => a.ticker === 'IRAO')!;
    const tatn = assets.find((a) => a.ticker === 'TATN')!;
    const plzl = assets.find((a) => a.ticker === 'PLZL')!;
    const sel = assets.find((a) => a.ticker === 'RU000A10EC22')!;

    expect(resolveCardAction(irao)).toBe('BUY');
    expect(resolveCardAction(tatn)).toBe('BUY');
    expect(resolveCardAction(plzl)).toBe('REDUCE');
    expect(resolveCardAction(sel)).toBe('REDUCE');
  });

  it('no-sell: PLZL и Селигдар имеют holdOnly=true', () => {
    const plzl = assets.find((a) => a.ticker === 'PLZL')!;
    const sel = assets.find((a) => a.ticker === 'RU000A10EC22')!;
    expect(plzl.holdOnly).toBe(true);
    expect(sel.holdOnly).toBe(true);
  });
});
