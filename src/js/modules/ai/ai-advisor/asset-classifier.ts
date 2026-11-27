/**
 * Универсальная классификация активов: акции / облигации / ETF.
 *
 * Используется в двух местах:
 *  - data-agent.ts: isBondAsset() — разделение для liquidity-analyzer
 *  - ai-client.ts: fallback-путь assetType (строки 608-639)
 *
 * Правила (в порядке приоритета):
 *  1. assetType из Excel: 'О', 'облигация', 'bond', 'облиг'
 *  2. Ticker: ОФЗ начинается с SU
 *  3. priceUnit: PERCENT_OF_NOMINAL — облигации
 *  4. nkdRub > 0 — есть НКД (акции не имеют НКД)
 *  5. name/ticker: includes('ОФЗ','ОБЛ','КУПОН') и т.д. (fallback)
 */

export interface AssetLike {
  ticker?: string;
  assetType?: string | null;
  priceUnit?: string | null;
  nkdRub?: number | null;
  name?: string;
}

/**
 * Проверяет, является ли актив облигацией.
 *
 * @param asset — объект с полями ticker/assetType/priceUnit/nkdRub/name
 * @returns true если актив — облигация (включая ОФЗ)
 */
export function isBondAsset(asset: AssetLike): boolean {
  const ticker = (asset.ticker || '').toUpperCase();
  const assetType = (asset.assetType || '').trim().toLowerCase();
  const name = (asset.name || '').toUpperCase();

  // 1. assetType из Excel (может быть пустым)
  if (
    assetType === 'о' ||
    assetType === 'облигация' ||
    assetType === 'bond' ||
    assetType.includes('облиг')
  ) {
    return true;
  }

  // 2. Ticker: ОФЗ начинается с SU (SU29027RMFS8)
  if (ticker.startsWith('SU')) {
    return true;
  }

  // 3. priceUnit: PERCENT_OF_NOMINAL — облигации
  if (asset.priceUnit === 'PERCENT_OF_NOMINAL') {
    return true;
  }

  // 4. nkdRub > 0 — есть НКД (акции не имеют НКД)
  if ((asset.nkdRub ?? 0) > 0) {
    return true;
  }

  // 5. Fallback по name/ticker (когда assetType пуст, priceUnit не установлен)
  if (
    name.includes('ОФЗ') ||
    name.includes('ОБЛ') ||
    name.includes('КУПОН') ||
    name.includes('ФОНАРЕК') ||
    name.includes('БРУС') ||
    name.includes('ФОС') ||
    name.includes('СЕЛИГДАР') ||
    name.includes('ГТЛК') ||
    name.includes('ФосАгро')
  ) {
    return true;
  }

  return false;
}

/**
 * Проверяет, является ли актив ETF/фондом.
 */
export function isEtFAsset(asset: AssetLike): boolean {
  const assetType = (asset.assetType || '').trim().toLowerCase();
  const name = (asset.name || ' ' + (asset.ticker || '')).toUpperCase();

  // 1. assetType из Excel
  if (
    assetType === 'ф' ||
    assetType === 'etf' ||
    assetType === 'fund' ||
    assetType === 'фонд'
  ) {
    return true;
  }

  // 2. Fallback по name/ticker
  if (
    name.includes('ETF') ||
    name.includes('ФОНД') ||
    name.includes('GPD') ||
    name.includes('SPDR') ||
    name.includes('TMX') ||
    name.includes('ISHARES') ||
    name.includes('VANGUARD')
  ) {
    return true;
  }

  return false;
}

/**
 * Проверяет, является ли актив акцией.
 * (Не облигация и не ETF)
 */
export function isStockAsset(asset: AssetLike): boolean {
  const assetType = (asset.assetType || '').trim().toLowerCase();

  // Явная метка
  if (
    assetType === 'а' ||
    assetType === 'акция' ||
    assetType === 'stock'
  ) {
    return true;
  }

  // Если не облигация и не ETF — считаем акцией (fallback-логика ai-client.ts)
  if (!isBondAsset(asset) && !isEtFAsset(asset)) {
    return true;
  }

  return false;
}
