import { describe, it, expect } from 'vitest';
import { postProcessAiText } from './ai-validation.js';
import type { AssetAnalysis } from '../../portfolio/portfolio-math/portfolio-math.js';

function makeAsset(overrides: Partial<AssetAnalysis> = {}): AssetAnalysis {
  return {
    ticker: 'SU29027RMFS8',
    name: 'ОФЗ 29027',
    assetType: 'О',
    currentPercent: 7.8,
    targetPercent: 8.9,
    deficitRub: 6916,
    status: 'STABLE',
    dynamicsPercent: 3.2,
    nkdRub: 7753.5,
    nominal: 1000,
    quantity: 50,
    balancePrice: 1001.14,
    currentPrice: 949.88,
    priceUnit: 'PERCENT_OF_NOMINAL',
    priceNormalized: true,
    priceSource: 'MOEX_ISS',
    unrealizedProfitRub: -2565,
    priority: 3,
    isConcentrated: false,
    ...overrides,
  };
}

// ─── B21: Golden-тест FACT_CHECK «число ↔ метрика» ───

describe('B21: Golden-тест FACT_CHECK — P&L числа должны иметь ярлык', () => {
  it('«−68 714 ₽» без ярлыка → FAIL (warning)', () => {
    const assets: AssetAnalysis[] = [makeAsset()];
    const result = postProcessAiText(
      'Итог периода: вложенный капитал 830 690 ₽, −68 714 ₽.',
      assets,
    );
    const factCheckWarning = result.warnings.find((w) =>
      w.includes('[FACT_CHECK]') && w.includes('B21'),
    );
    expect(factCheckWarning).toBeDefined();
    expect(factCheckWarning).toContain('−68 714');
    expect(factCheckWarning).toContain('без ярлыка');
  });

  it('«−68 714 ₽ реализованный убыток» — ярлык есть → PASS', () => {
    const assets: AssetAnalysis[] = [makeAsset()];
    const result = postProcessAiText(
      'Вложенный капитал составляет 830 690 ₽, формируя реализованный убыток в размере -68 714 ₽.',
      assets,
    );
    const factCheckWarning = result.warnings.find((w) =>
      w.includes('[FACT_CHECK]') && w.includes('B21'),
    );
    expect(factCheckWarning).toBeUndefined();
  });

  it('«−151 819 ₽ нереализованный убыток» — ярлык есть → PASS', () => {
    const assets: AssetAnalysis[] = [makeAsset()];
    const result = postProcessAiText(
      'Нереализованный убыток составляет -151 819 ₽.',
      assets,
    );
    const factCheckWarning = result.warnings.find((w) =>
      w.includes('[FACT_CHECK]') && w.includes('B21'),
    );
    expect(factCheckWarning).toBeUndefined();
  });

  it('«−500 ₽» — меньше порога B21_PL_THRESHOLD_RUB → PASS (не P&L)', () => {
    const assets: AssetAnalysis[] = [makeAsset()];
    const result = postProcessAiText(
      'Комиссия брокера составила -500 ₽.',
      assets,
    );
    const factCheckWarning = result.warnings.find((w) =>
      w.includes('[FACT_CHECK]') && w.includes('B21'),
    );
    expect(factCheckWarning).toBeUndefined();
  });

  it('«чистый итог −68 714» при заголовке «Чистый итог −219 278,54» → FAIL (несовпадение значений)', () => {
    const assets: AssetAnalysis[] = [makeAsset()];
    const result = postProcessAiText(
      'Чистый итог −219 278,54. Вложенный капитал 830 690 ₽, формируя чистый итог в минусе на −68 714 ₽.',
      assets,
    );
    const factCheckWarning = result.warnings.find((w) =>
      w.includes('[FACT_CHECK]') && w.includes('B21') && w.includes('не к тому числу'),
    );
    expect(factCheckWarning).toBeDefined();
    expect(factCheckWarning).toContain('−68 714');
    expect(factCheckWarning).toContain('чистый итог');
  });
});
