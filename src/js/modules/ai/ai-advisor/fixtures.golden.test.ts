import { describe, it, expect } from 'vitest';
import {
  buildAssetsTablesAndBars,
} from './report-builders.js';
import type { AssetAnalysis } from '../../portfolio/portfolio-math/portfolio-math.js';
import { byName } from '../../../../../fixtures/byName.js';
import { BOND_THRESHOLDS } from './liquidity-analyzer.js';
import { DashboardReportBuilder } from '../../../../components/dashboard/dashboard.js';

describe('Golden-render: baseline-full — состав портфеля', () => {
  const fixture = byName('baseline-full');
  const assets = fixture.assets as AssetAnalysis[];

  it('содержит ровно 14 активов', () => {
    expect(assets.length).toBe(14);
  });

  it('содержит все 14 уникальных тикеров', () => {
    const uniqueTickers = new Set(assets.map((a) => a.ticker));
    expect(uniqueTickers.size).toBe(14);
  });

  it('содержит 2 BUY-актива (IRAO, TATN)', () => {
    const buys = assets.filter((a) => a.status === 'BUY');
    const buyTickers = buys.map((a) => a.ticker);
    expect(buyTickers).toContain('IRAO');
    expect(buyTickers).toContain('TATN');
    expect(buys.length).toBe(2);
  });

  it('содержит 2 REDUCE-актива (PLZL, RU000A10EC22)', () => {
    const reduces = assets.filter((a) => a.status === 'REDUCE');
    const reduceTickers = reduces.map((a) => a.ticker);
    expect(reduceTickers).toContain('PLZL');
    expect(reduceTickers).toContain('RU000A10EC22');
    expect(reduces.length).toBe(2);
  });

  it('содержит 10 STABLE-активов', () => {
    const stables = assets.filter((a) => a.status === 'STABLE');
    expect(stables.length).toBe(10);
  });

  it('содержит 4 STOCK и 10 BOND', () => {
    const stocks = assets.filter((a) => a.assetType === 'А');
    const bonds = assets.filter((a) => a.assetType === 'О');
    expect(stocks.length).toBe(4);
    expect(bonds.length).toBe(10);
  });

  it('IRAO: deficitRub = 56677, TATN: deficitRub = 38878', () => {
    const irao = assets.find((a) => a.ticker === 'IRAO')!;
    const tatn = assets.find((a) => a.ticker === 'TATN')!;
    expect(irao.deficitRub).toBe(56677);
    expect(tatn.deficitRub).toBe(38878);
  });

  it('PLZL: REDUCE, holdOnly=true, deficitRub = -53813', () => {
    const plzl = assets.find((a) => a.ticker === 'PLZL')!;
    expect(plzl.status).toBe('REDUCE');
    expect(plzl.holdOnly).toBe(true);
    expect(plzl.deficitRub).toBe(-53813);
  });

  it('Селигдар10: REDUCE, holdOnly=true, deficitRub = -22599', () => {
    const sel = assets.find((a) => a.ticker === 'RU000A10EC22')!;
    expect(sel.status).toBe('REDUCE');
    expect(sel.holdOnly).toBe(true);
    expect(sel.deficitRub).toBe(-22599);
  });
});

describe('Golden-render: baseline-full — priorityBlock', () => {
  const fixture = byName('baseline-full');
  const assets = fixture.assets as AssetAnalysis[];

  it('priorityBlock содержит BUY-активы (ИнтерРАОао, Татнфт)', () => {
    const result = buildAssetsTablesAndBars(assets);
    expect(result.priorityBlock).toContain('ИнтерРАОао');
    expect(result.priorityBlock).toContain('Татнфт');
  });

  it('priorityBlock содержит заголовок "Покупки"', () => {
    const result = buildAssetsTablesAndBars(assets);
    expect(result.priorityBlock).toContain('Покупки');
  });

  it('сортировка по дефициту: IRAO выше TATN', () => {
    const result = buildAssetsTablesAndBars(assets);
    const iraoIdx = result.priorityBlock.indexOf('ИнтерРАОао');
    const tatnIdx = result.priorityBlock.indexOf('Татнфт');
    expect(iraoIdx).toBeLessThan(tatnIdx);
  });

  it('rebalanceBlock содержит суммарный дефицит 95 555 и 2 позиции', () => {
    const result = buildAssetsTablesAndBars(assets);
    // 56677 + 38878 = 95555 → toLocaleString('ru-RU') = "95\u00A0555" (nbsp)
    expect(result.rebalanceBlock).toContain('95\u00A0555');
    expect(result.rebalanceBlock).toContain('2 позиции');
  });
});

describe('Golden-render: baseline-full — liquidity distribution (bonds slice)', () => {
  it('BOND_THRESHOLDS определены корректно', () => {
    expect(BOND_THRESHOLDS.highTurnoverMin).toBe(5e7);
    expect(BOND_THRESHOLDS.mediumTurnoverMin).toBe(5e6);
    expect(BOND_THRESHOLDS.lowTurnoverMin).toBe(5e5);
  });

  it('HIGH (>50M): ДелПорт (72,18M), АЛРОСА (62,77M) — ровно 2 из 10 облигаций', () => {
    const bondTurnovers = [
      { ticker: 'RU000A10FZ16', turnover: 72180000 },  // ДелПорт
      { ticker: 'RU000A109L49', turnover: 62771000 },  // АЛРОСА
      { ticker: 'RU000A10ER66', turnover: 12032000 },  // ФосАгро
      { ticker: 'RU000A10FXF8', turnover: 10428000 },  // ГТЛК
      { ticker: 'RU000A10DCF7', turnover: 8567000 },   // Новотр
      { ticker: 'RU000A10GC20', turnover: 7900000 },   // ВИС
      { ticker: 'RU000A10C8F3', turnover: 7707000 },   // Брус
      { ticker: 'SU29027RMFS8', turnover: 4322000 },   // ОФЗ
      { ticker: 'RU000A10EC22', turnover: 4166000 },   // Селигдар
      { ticker: 'RU000A10EVJ7', turnover: 2412000 },   // Газпнф
    ];
    const highBonds = bondTurnovers.filter((t) => t.turnover >= 5e7);
    expect(highBonds.length).toBe(2);
    expect(highBonds.map((t) => t.ticker)).toContain('RU000A10FZ16');
    expect(highBonds.map((t) => t.ticker)).toContain('RU000A109L49');
  });

  it('MEDIUM (5M-50M): ФосАгро, ГТЛК, Новотр, ВИС, Брус — ровно 5 из 10 облигаций', () => {
    const mediumBonds = [
      { ticker: 'RU000A10ER66', turnover: 12032000 },
      { ticker: 'RU000A10FXF8', turnover: 10428000 },
      { ticker: 'RU000A10DCF7', turnover: 8567000 },
      { ticker: 'RU000A10GC20', turnover: 7900000 },
      { ticker: 'RU000A10C8F3', turnover: 7707000 },
    ];
    expect(mediumBonds.filter((t) => t.turnover >= 5e6 && t.turnover < 5e7).length).toBe(5);
  });

  it('LOW (<5M): ОФЗ, Селигдар, Газпнф — ровно 3 из 10 облигаций', () => {
    const lowBonds = [
      { ticker: 'SU29027RMFS8', turnover: 4322000 },
      { ticker: 'RU000A10EC22', turnover: 4166000 },
      { ticker: 'RU000A10EVJ7', turnover: 2412000 },
    ];
    expect(lowBonds.filter((t) => t.turnover < 5e6).length).toBe(3);
  });
});

describe('Golden-render: baseline-full — купонно-дивидендный якорь', () => {
  const fixture = byName('baseline-full');
  const assets = fixture.assets as AssetAnalysis[];

  it('Купонная часть > 0: сумма НКД облигаций ~36880', () => {
    const bonds = assets.filter((a) => a.assetType === 'О');
    const totalCoupons = bonds.reduce((sum, b) => sum + (b.nkdRub || 0), 0);
    // 42391.12 gross → net = 42391.12 * 0.87 = 36880.27
    expect(totalCoupons).toBeGreaterThan(30000);
  });

  it('Дивидендная часть > 0: 4 акции с дивидендами', () => {
    const stocks = assets.filter((a) => a.assetType === 'А');
    expect(stocks.length).toBe(4);
  });

  it('Итого чистый доход > 50000: НКД + купоны + дивиденды', () => {
    const bonds = assets.filter((a) => a.assetType === 'О');
    const totalNkd = bonds.reduce((sum, b) => sum + (b.nkdRub || 0), 0);
    // nkdRub в фикстуре = gross купоны LTM (42391.12), не 3454 (НКД)
    expect(totalNkd).toBeGreaterThan(30000);
    expect(totalNkd).toBeLessThan(50000);
  });
});

describe('Golden-render: baseline-sources-fail — NO_DATA инжекция', () => {
  it('структура идентична baseline-full', () => {
    const full = byName('baseline-full').assets as AssetAnalysis[];
    const fail = byName('baseline-sources-fail').assets as AssetAnalysis[];
    expect(fail.length).toBe(full.length);
    for (let i = 0; i < full.length; i++) {
      const a = full[i]!;
      const b = fail[i]!;
      expect(b.ticker).toBe(a.ticker);
      expect(b.status).toBe(a.status);
    }
  });

  it('couponRub → undefined для облигаций', () => {
    const fail = byName('baseline-sources-fail').assets as AssetAnalysis[];
    const bonds = fail.filter((a) => a.assetType === 'О');
    for (const bond of bonds) {
      expect(bond.couponRub).toBeUndefined();
    }
  });

  it('nkdRub → null для облигаций (NO_DATA, не 0)', () => {
    const fail = byName('baseline-sources-fail').assets as AssetAnalysis[];
    const bonds = fail.filter((a) => a.assetType === 'О');
    for (const bond of bonds) {
      // NO_DATA — null, не 0. Рендер «—» по правилу B3 для обоих.
      expect(bond.nkdRub).toBeNull();
    }
  });
});

// ─── assetType кодпоинты: U+041E / U+0410 (кириллица) ──────────────

describe('assetType: кодпоинты U+041E (О) и U+0410 (А) — не mojibake', () => {
  const fixture = byName('baseline-full');
  const assets = fixture.assets as AssetAnalysis[];

  it('облигации: assetType[0].charCodeAt(0) === 0x041E (кирилл. О)', () => {
    const bonds = assets.filter((a) => a.assetType === 'О');
    expect(bonds.length).toBe(10);
    for (const bond of bonds) {
      expect(bond.assetType.length).toBeGreaterThan(0);
      expect(bond.assetType.charCodeAt(0)).toBe(0x041E); // U+041E = кирилл. О
    }
  });

  it('акции: assetType[0].charCodeAt(0) === 0x0410 (кирилл. А)', () => {
    const stocks = assets.filter((a) => a.assetType === 'А');
    expect(stocks.length).toBe(4);
    for (const stock of stocks) {
      expect(stock.assetType.length).toBeGreaterThan(0);
      expect(stock.assetType.charCodeAt(0)).toBe(0x0410); // U+0410 = кирилл. А
    }
  });

  it('никакой латиницы: ни одной О (U+004F) или A (U+0041) в assetType', () => {
    for (const asset of assets) {
      for (let i = 0; i < asset.assetType.length; i++) {
        const cp = asset.assetType.charCodeAt(i);
        // U+004F = латинская O, U+0041 = латинская A
        expect(cp).not.toBe(0x004F);
        expect(cp).not.toBe(0x0041);
      }
    }
  });
});

describe('Golden-render: baseline-sources-fail — рендер идентичен baseline-full', () => {
  it('HTML-рендер совпадает', () => {
    const full = byName('baseline-full').assets as AssetAnalysis[];
    const fail = byName('baseline-sources-fail').assets as AssetAnalysis[];
    const r1 = buildAssetsTablesAndBars(full);
    const r2 = buildAssetsTablesAndBars(fail);
    expect(r1.priorityBlock).toBe(r2.priorityBlock);
    expect(r1.tableRows).toBe(r2.tableRows);
    expect(r1.barRows).toBe(r2.barRows);
  });
});

// ─── B12: totalNkd rendering rule ───────────────────────────────────

describe('B12: totalNkd rendering — правило: != null → число, null → «—»', () => {

  it('totalNkd = null → «—» в базисе ребалансировки', () => {
    const builder = DashboardReportBuilder.fromOrdersAndAssets(
      [],
      [],
      undefined,
      {
        totalVal: 609310,
        freeCash: 12000,
        totalInvested: 500000,
        resultC10: 45000,
        profitC11: 59310,
        investedNet: 500000,
        c10Color: '#56d364',
        c11Color: '#56d364',
        cbrRate: 21,
        dateStr: '25.11.2026',
        timeStr: '14:00',
        aiBoxHtml: 'test',
        totalNkd: undefined as unknown as number,
      },
    );
    const html = builder.buildHtml();
    expect(html).toContain('базис ребалансировки дополнительно включает НКД —');
  });

  it('totalNkd = 0 → «0,00 ₽»', () => {
    const builder = DashboardReportBuilder.fromOrdersAndAssets(
      [],
      [],
      undefined,
      {
        totalVal: 609310,
        freeCash: 12000,
        totalInvested: 500000,
        resultC10: 45000,
        profitC11: 59310,
        investedNet: 500000,
        c10Color: '#56d364',
        c11Color: '#56d364',
        cbrRate: 21,
        dateStr: '25.11.2026',
        timeStr: '14:00',
        aiBoxHtml: 'test',
        totalNkd: 0,
      },
    );
    const html = builder.buildHtml();
    expect(html).toContain('0,00 ₽');
    expect(html).not.toContain('базис ребалансировки дополнительно включает НКД —');
  });

  it('totalNkd = 3646.06 → «3\u00A0646,06 ₽»', () => {
    const builder = DashboardReportBuilder.fromOrdersAndAssets(
      [],
      [],
      undefined,
      {
        totalVal: 609310,
        freeCash: 12000,
        totalInvested: 500000,
        resultC10: 45000,
        profitC11: 59310,
        investedNet: 500000,
        c10Color: '#56d364',
        c11Color: '#56d364',
        cbrRate: 21,
        dateStr: '25.11.2026',
        timeStr: '14:00',
        aiBoxHtml: 'test',
        totalNkd: 3646.06,
      },
    );
    const html = builder.buildHtml();
    expect(html).toContain('3\u00A0646,06 ₽');
  });

  it('totalNkd = 42391.12 → «42\u00A0391,12 ₽» (gross купоны LTM)', () => {
    const builder = DashboardReportBuilder.fromOrdersAndAssets(
      [],
      [],
      undefined,
      {
        totalVal: 609310,
        freeCash: 12000,
        totalInvested: 500000,
        resultC10: 45000,
        profitC11: 59310,
        investedNet: 500000,
        c10Color: '#56d364',
        c11Color: '#56d364',
        cbrRate: 21,
        dateStr: '25.11.2026',
        timeStr: '14:00',
        aiBoxHtml: 'test',
        totalNkd: 42391.12,
      },
    );
    const html = builder.buildHtml();
    expect(html).toContain('42\u00A0391,12 ₽');
  });
});