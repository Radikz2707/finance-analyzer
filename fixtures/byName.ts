/**
 * fixtures.byName — единый API доступа к фикстурам.
 *
 * Фикстуры — часть продукта. Любое изменение фикстур требует объяснения
 * каждого изменённого поля.
 *
 * Наборы фикстур:
 *
 * 1. baseline-full
 *    ──────────────
 *    Все 14 активов из baseline-отчёта с реальными значениями:
 *    - цены, доли, дефициты, обороты
 *    - NO_DATA-поля там, где в отчёте 25.11.2026 не было данных:
 *      • dailyDynamicsPercent для облигаций (обороты не собирались)
 *      • revenue без ISS-моков (SMARTLAB работал, ISS был UNAVAILABLE)
 *      • floating YTM для флоатеров — реальные значения из MOEX
 *    - Базовые обороты для тестирования ликвидности:
 *      • Акции: HIGH (SBER 15 млрд, IRAO 2.5 млрд, TATN 1.8 млрд, PLZL 1.2 млрд)
 *      • Облигации: MEDIUM (85 млн, 42 млн, 35 млн — по BOND_THRESHOLDS)
 *
 * 2. baseline-sources-fail
 *    ─────────────────────
 *    Тот же портфель с инжекцией сбоя moex-iss-reports:
 *    - revenue → NO_DATA для всех активов
 *    - couponRub → null для облигаций (ISS coupons недоступен)
 *    - dividendYield → null для акций (ISS dividends недоступен)
 *    - floating YTM → NO_DATA для флоатеров
 *    - source для revenue полей — 'NO_DATA'
 *    - Структура портфеля (доли, статусы, дефициты) — идентична baseline-full
 *    - Обороты — те же (не зависят от ISS)
 *    Используется для прогонов гейтов на production-конфиге 85/0.5/0.7/0.5.
 */

import type { AssetAnalysis } from '../src/js/modules/portfolio/portfolio-math/portfolio-math.js';
import { getBaselineFull } from './baseline-full.js';
import { getBaselineSourcesFail } from './baseline-sources-fail.js';

export type FixtureName = 'baseline-full' | 'baseline-sources-fail';

export interface Fixture {
  name: FixtureName;
  assets: AssetAnalysis[];
  description: string;
}

const fixturesMap: Record<FixtureName, () => Fixture> = {
  'baseline-full': () => ({
    name: 'baseline-full',
    assets: getBaselineFull(),
    description:
      'Полный портфель 14 активов с реальными значениями из baseline-отчёта 25.11.2026.',
  }),
  'baseline-sources-fail': () => ({
    name: 'baseline-sources-fail',
    assets: getBaselineSourcesFail(),
    description:
      'Портфель с инжекцией сбоя moex-iss-reports (revenue → NO_DATA). ' +
      'Для прогонов гейтов на production-конфиге 85/0.5/0.7/0.5.',
  }),
};

/**
 * Получить фикстуру по имени.
 * @throws Error если фикстура не найдена
 */
export function byName(name: FixtureName): Fixture {
  const factory = fixturesMap[name];
  if (!factory) {
    throw new Error(
      `Fixture '${name}' not found. Available: ${Object.keys(fixturesMap).join(', ')}`,
    );
  }
  return factory();
}

/**
 * Получить список доступных фикстур.
 */
export function listNames(): FixtureName[] {
  return Object.keys(fixturesMap) as FixtureName[];
}
