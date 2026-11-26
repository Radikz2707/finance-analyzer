/** baseline-full � 14 assets from baseline 25.11.2026 */
import type { AssetAnalysis } from '../src/js/modules/portfolio/portfolio-math/portfolio-math.js';
export const baselineFull: AssetAnalysis[] = [
  { ticker: 'SBER', name: 'Сбербанк', assetType: 'А', currentPercent: 10.9, targetPercent: 11.5, deficitRub: 3332, status: 'STABLE', dynamicsPercent: 1.1, dailyDynamicsPercent: 0.42, nkdRub: 0, quantity: 234, balancePrice: 282.62, currentPrice: 285.61, unrealizedProfitRub: 702, priority: 0, isConcentrated: false, priceUnit: 'RUB', priceNormalized: true, priceSource: 'MOEX_ISS', nominal: 0 },
  { ticker: 'IRAO', name: 'ИнтерРАОао', assetType: 'А', currentPercent: 0.3, targetPercent: 9.6, deficitRub: 56677, status: 'BUY', dynamicsPercent: -2.1, dailyDynamicsPercent: 0.85, nkdRub: 0, quantity: 700, balancePrice: 2.70, currentPrice: 2.52, unrealizedProfitRub: -1260, priority: 1, isConcentrated: false, priceUnit: 'RUB', priceNormalized: true, priceSource: 'MOEX_ISS', nominal: 0 },
  { ticker: 'TATN', name: 'Татнфт ао', assetType: 'А', currentPercent: 3.2, targetPercent: 9.6, deficitRub: 38878, status: 'BUY', dynamicsPercent: -5.4, dailyDynamicsPercent: -1.2, nkdRub: 0, quantity: 36, balancePrice: 590.17, currentPrice: 543.40, unrealizedProfitRub: -1672, priority: 2, isConcentrated: false, priceUnit: 'RUB', priceNormalized: true, priceSource: 'MOEX_ISS', nominal: 0 },
  { ticker: 'PLZL', name: 'Полюс', assetType: 'А', currentPercent: 16.4, targetPercent: 7.6, deficitRub: -53813, status: 'REDUCE', dynamicsPercent: -58.5, dailyDynamicsPercent: -0.72, nkdRub: 0, quantity: 100, balancePrice: 2409.80, currentPrice: 1000.40, unrealizedProfitRub: -140940, priority: 0, isConcentrated: true, priceUnit: 'RUB', priceNormalized: true, priceSource: 'MOEX_ISS', nominal: 0, holdOnly: true },
  { ticker: 'SU29027RMFS8', name: 'ОФЗ 29027', assetType: 'О', currentPercent: 7.8, targetPercent: 8.9, deficitRub: 6916, status: 'STABLE', dynamicsPercent: 3.2, nkdRub: 7753.50, couponRub: 155.07, nominal: 1000, quantity: 50, balancePrice: 1001.14, currentPrice: 949.88, priceUnit: 'PERCENT_OF_NOMINAL', priceNormalized: true, priceSource: 'MOEX_ISS', unrealizedProfitRub: -2565, priority: 3, isConcentrated: false },
  { ticker: 'RU000A109L49', name: 'АЛРОСА1Р1', assetType: 'О', currentPercent: 5.4, targetPercent: 5.7, deficitRub: 1620, status: 'STABLE', dynamicsPercent: -3.2, nkdRub: 2748.90, couponRub: 83.30, nominal: 1000, quantity: 33, balancePrice: 1003.90, currentPrice: 998.30, priceUnit: 'PERCENT_OF_NOMINAL', priceNormalized: true, priceSource: 'MOEX_ISS', unrealizedProfitRub: -1848, priority: 0, isConcentrated: false },
  { ticker: 'RU000A10EVJ7', name: 'Газпнф5П6Р', assetType: 'О', currentPercent: 5.6, targetPercent: 5.7, deficitRub: 495, status: 'STABLE', dynamicsPercent: -1.8, nkdRub: 3081.76, couponRub: 90.64, nominal: 1000, quantity: 34, balancePrice: 1009.04, currentPrice: 1002.00, priceUnit: 'PERCENT_OF_NOMINAL', priceNormalized: true, priceSource: 'MOEX_ISS', unrealizedProfitRub: -2380, priority: 0, isConcentrated: false },
  { ticker: 'RU000A10GC20', name: 'ВИС Ф БП17', assetType: 'О', currentPercent: 4.8, targetPercent: 4.2, deficitRub: -3947, status: 'STABLE', dynamicsPercent: -4.1, nkdRub: 431.40, couponRub: 14.38, nominal: 1000, quantity: 30, balancePrice: 1009.22, currentPrice: 986.50, priceUnit: 'PERCENT_OF_NOMINAL', priceNormalized: true, priceSource: 'MOEX_ISS', unrealizedProfitRub: -681, priority: 0, isConcentrated: false },
  { ticker: 'RU000A10C8F3', name: 'Брус 2Р04', assetType: 'О', currentPercent: 3.5, targetPercent: 2.8, deficitRub: -3983, status: 'STABLE', dynamicsPercent: 2.5, nkdRub: 5301.00, couponRub: 212.04, nominal: 1000, quantity: 25, balancePrice: 1017.75, currentPrice: 850.60, priceUnit: 'PERCENT_OF_NOMINAL', priceNormalized: true, priceSource: 'MOEX_ISS', unrealizedProfitRub: -4172, priority: 0, isConcentrated: false },
  { ticker: 'RU000A10FZ16', name: 'ДелПорт1П5', assetType: 'О', currentPercent: 5.7, targetPercent: 4.2, deficitRub: -9059, status: 'STABLE', dynamicsPercent: 2.3, nkdRub: 980.70, couponRub: 28.02, nominal: 1000, quantity: 35, balancePrice: 1002.60, currentPrice: 998.60, priceUnit: 'PERCENT_OF_NOMINAL', priceNormalized: true, priceSource: 'MOEX_ISS', unrealizedProfitRub: -140, priority: 0, isConcentrated: false },
  { ticker: 'RU000A10ER66', name: 'ФосАгро2П6', assetType: 'О', currentPercent: 8.7, targetPercent: 7.1, deficitRub: -9554, status: 'STABLE', dynamicsPercent: 3.8, nkdRub: 4271.40, couponRub: 79.10, nominal: 1000, quantity: 54, balancePrice: 994.48, currentPrice: 982.10, priceUnit: 'PERCENT_OF_NOMINAL', priceNormalized: true, priceSource: 'MOEX_ISS', unrealizedProfitRub: -6642, priority: 0, isConcentrated: false },
  { ticker: 'RU000A10DCF7', name: 'Новотр 2Р1', assetType: 'О', currentPercent: 8.1, targetPercent: 5.7, deficitRub: -14937, status: 'STABLE', dynamicsPercent: -12.3, nkdRub: 7890.00, couponRub: 157.80, nominal: 1000, quantity: 50, balancePrice: 988.82, currentPrice: 990.00, priceUnit: 'PERCENT_OF_NOMINAL', priceNormalized: true, priceSource: 'MOEX_ISS', unrealizedProfitRub: 590, priority: 0, isConcentrated: false },
  { ticker: 'RU000A10FXF8', name: 'sГТЛК2П-14', assetType: 'О', currentPercent: 9.7, targetPercent: 7.1, deficitRub: -15450, status: 'STABLE', dynamicsPercent: 1.9, nkdRub: 2545.26, couponRub: 43.14, nominal: 1000, quantity: 59, balancePrice: 995.56, currentPrice: 998.80, priceUnit: 'PERCENT_OF_NOMINAL', priceNormalized: true, priceSource: 'MOEX_ISS', unrealizedProfitRub: 1918, priority: 0, isConcentrated: false },
  { ticker: 'RU000A10EC22', name: 'Селигдар10', assetType: 'О', currentPercent: 9.4, targetPercent: 5.7, deficitRub: -22599, status: 'REDUCE', dynamicsPercent: 1.5, nkdRub: 7387.20, couponRub: 123.12, nominal: 1000, quantity: 60, balancePrice: 1005.33, currentPrice: 952.70, priceUnit: 'PERCENT_OF_NOMINAL', priceNormalized: true, priceSource: 'MOEX_ISS', unrealizedProfitRub: -3157, priority: 0, isConcentrated: false, holdOnly: true },
];
export const baselineFullTurnovers: Array<{ ticker: string; dailyTurnover: number }> = [
  { ticker: 'SBER', dailyTurnover: 2800000000 },
  { ticker: 'IRAO', dailyTurnover: 562300000 },
  { ticker: 'TATN', dailyTurnover: 843000000 },
  { ticker: 'PLZL', dailyTurnover: 840000000 },
  { ticker: 'SU29027RMFS8', dailyTurnover: 4322000 },
  { ticker: 'RU000A109L49', dailyTurnover: 62771000 },
  { ticker: 'RU000A10EVJ7', dailyTurnover: 2412000 },
  { ticker: 'RU000A10GC20', dailyTurnover: 7900000 },
  { ticker: 'RU000A10C8F3', dailyTurnover: 7707000 },
  { ticker: 'RU000A10FZ16', dailyTurnover: 72180000 },
  { ticker: 'RU000A10ER66', dailyTurnover: 12032000 },
  { ticker: 'RU000A10DCF7', dailyTurnover: 8567000 },
  { ticker: 'RU000A10FXF8', dailyTurnover: 10428000 },
  { ticker: 'RU000A10EC22', dailyTurnover: 4166000 },
];
export function getBaselineFull(): AssetAnalysis[] {
  return baselineFull.map((a) => ({ ...a }));
}