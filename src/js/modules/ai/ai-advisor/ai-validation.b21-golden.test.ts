import { describe, it, expect } from 'vitest';
import { postProcessAiText, validateNarrativeNumbersAgainstHeaders } from './ai-validation.js';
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

  // ─── B21 (доп.): unlabeled-vs-labeled cross-check ───

  it('«−68 714 ₽» без ярлыка при шапке «Чистый итог −219 341,86» → FAIL (unlabeled mismatch)', () => {
    const assets: AssetAnalysis[] = [makeAsset()];
    const result = postProcessAiText(
      'Чистый итог −219 341,86. Вложенный капитал 830 690 ₽, −68 714 ₽.',
      assets,
    );
    const factCheckWarning = result.warnings.find((w) =>
      w.includes('[FACT_CHECK]') && w.includes('B21') && w.includes('не к тому числу'),
    );
    expect(factCheckWarning).toBeDefined();
    expect(factCheckWarning).toContain('−68 714');
    expect(factCheckWarning).toContain('чистый итог');
  });

  it('«−68 714 ₽» без ярлыка при шапке «Результат рынка −219 341,86» → FAIL (unlabeled mismatch)', () => {
    const assets: AssetAnalysis[] = [makeAsset()];
    const result = postProcessAiText(
      'Результат рынка −219 341,86. Вложенный капитал 830 690 ₽, −68 714 ₽.',
      assets,
    );
    const factCheckWarning = result.warnings.find((w) =>
      w.includes('[FACT_CHECK]') && w.includes('B21') && w.includes('не к тому числу'),
    );
    expect(factCheckWarning).toBeDefined();
    expect(factCheckWarning).toContain('−68 714');
    expect(factCheckWarning).toContain('результат рынка');
  });

  it('«−68 714 ₽» без ярлыка, но header совпадает → PASS (нет mismatch)', () => {
    const assets: AssetAnalysis[] = [makeAsset()];
    const result = postProcessAiText(
      'Чистый итог −68 714. Вложенный капитал 830 690 ₽, −68 714 ₽.',
      assets,
    );
    const mismatchWarning = result.warnings.find((w) =>
      w.includes('[FACT_CHECK]') && w.includes('B21') && w.includes('не к тому числу'),
    );
    expect(mismatchWarning).toBeUndefined();
  });

  it('«Профицит по двум позициям (PLZL −41 901 ₽, Селигдар10 −20 878 ₽)» → PASS (ярлык Профицит в контексте)', () => {
    const assets: AssetAnalysis[] = [makeAsset()];
    const result = postProcessAiText(
      'Профицит по двум позициям (PLZL −41 901 ₽, Селигдар10 −20 878 ₽) в сумме 62 779 ₽.',
      assets,
    );
    const b21Warnings = result.warnings.filter((w) =>
      w.includes('[FACT_CHECK]') && w.includes('B21'),
    );
    expect(b21Warnings).toHaveLength(0);
  });

  it('«Чистый итог — −234 970 ₽» → PASS (case-insensitive ярлык)', () => {
    const assets: AssetAnalysis[] = [makeAsset()];
    const result = postProcessAiText(
      'Чистый итог — −234 970 ₽, или −27,6% от вложений.',
      assets,
    );
    const b21Warnings = result.warnings.filter((w) =>
      w.includes('[FACT_CHECK]') && w.includes('B21'),
    );
    expect(b21Warnings).toHaveLength(0);
  });
});

// ─── B29: Golden-тест FACT_CHECK — mismatch только при совпадении ярлыка ───

describe('B29: Golden-тест FACT_CHECK — mismatch при совпадении ярлыка', () => {
  it('полный нарратив IRAO: обороты, доли без шапочных двойников → 0 B29 warning', () => {
    const text =
      'Оборот IRAO за день: 56 592 ₽. Доля IRAO в портфеле: 13,0%. ' +
      'Чистый итог −219 341,86. Вложенный капитал 830 690 ₽.';
    const mismatches = validateNarrativeNumbersAgainstHeaders(text);
    const b29Warnings = mismatches.filter((m) => m.type === 'rub');
    // 56 592 — нет header «оборот» → OK
    // 13,0% — нет header «доля» → OK
    // −219 341,86 — это header, не нарративное число → OK
    expect(b29Warnings).toHaveLength(0);
  });

  it('«чистый итог −68 714» при шапке «Чистый итог −219 341,86» → 1 B29 warning', () => {
    const text =
      'Чистый итог −219 341,86. Вложенный капитал 830 690 ₽, ' +
      'формируя чистый итог в минусе на −68 714 ₽.';
    const mismatches = validateNarrativeNumbersAgainstHeaders(text);
    const b29Warnings = mismatches.filter((m) => m.type === 'rub');
    expect(b29Warnings).toHaveLength(1);
    expect(b29Warnings[0]!.number).toContain('68 714');
    expect(b29Warnings[0]!.reason).toContain('чистый итог');
  });

  it('B29: число без ярлыка → не warning (нет совпадения ярлыков)', () => {
    const text = 'Чистый итог −219 341,86. Вложенный капитал 830 690 ₽, −68 714 ₽.';
    const mismatches = validateNarrativeNumbersAgainstHeaders(text);
    // −68 714 не имеет ярлыка → пропускаем
    expect(mismatches).toHaveLength(0);
  });
});
