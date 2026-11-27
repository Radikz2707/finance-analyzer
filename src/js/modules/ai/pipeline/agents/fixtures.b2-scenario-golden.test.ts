import { describe, it, expect } from 'vitest';
import { ScenarioAgent } from './scenario-agent.js';
import type { AssetAnalysis } from '../../../portfolio/portfolio-math/portfolio-math.js';
import { byName } from '../../../../../../fixtures/byName.js';
import type { ScenarioAgentOutput } from './scenario-agent.js';

describe('B2: ScenarioAgent golden — baseline-full', () => {
  const fixture = byName('baseline-full');
  const assets = fixture.assets as AssetAnalysis[];

  function runAgent() {
    const agent = new ScenarioAgent();
    return agent.execute({
      assetsAnalysis: assets,
      allocationBaseValue: 609310,
      freeCashRub: 12000,
      proposedChanges: [
        { ticker: 'IRAO', action: 'BUY', amountRub: 56677 },
        { ticker: 'TATN', action: 'BUY', amountRub: 38878 },
      ],
    });
  }

  it('построено ровно 4 сценария', async () => {
    const result = await runAgent();
    const data = result.data as ScenarioAgentOutput;
    expect(data.scenarios).toHaveLength(4);
    expect(data.summary.scenariosBuilt).toBe(4);
  });

  it('S3_optimized не имеет вердикт WORSENS', async () => {
    const result = await runAgent();
    const data = result.data as ScenarioAgentOutput;
    const s3 = data.scenarios.find((s) => s.id === 'S3_optimized');
    expect(s3).toBeDefined();
    expect(s3!.verdict).not.toBe('WORSENS');
  });

  it('bestScenarioId = S3_optimized', async () => {
    const result = await runAgent();
    const data = result.data as ScenarioAgentOutput;
    expect(data.bestScenarioId).toBe('S3_optimized');
  });

  it('S1_hold — NEUTRAL, S3_optimized — IMPROVES (не WORSENS)', async () => {
    const result = await runAgent();
    const data = result.data as ScenarioAgentOutput;
    const s1 = data.scenarios.find((s) => s.id === 'S1_hold');
    const s3 = data.scenarios.find((s) => s.id === 'S3_optimized');

    expect(s1!.verdict).toBe('NEUTRAL');
    expect(s3!.verdict).toBe('IMPROVES');
  });

  it('S3_optimized: totalPnLRub >= baselinePnL (не фиксируем глубокие убытки)', async () => {
    const result = await runAgent();
    const data = result.data as ScenarioAgentOutput;
    const s1 = data.scenarios.find((s) => s.id === 'S1_hold')!;
    const s3 = data.scenarios.find((s) => s.id === 'S3_optimized')!;
    expect(s3.totalPnLRub).toBeGreaterThanOrEqual(s1.totalPnLRub);
  });

  it('S3_optimized: структура улучшена относительно baseline', async () => {
    const result = await runAgent();
    const data = result.data as ScenarioAgentOutput;
    const s1 = data.scenarios.find((s) => s.id === 'S1_hold')!;
    const s3 = data.scenarios.find((s) => s.id === 'S3_optimized')!;
    expect(s3.structureDeviationPct).toBeLessThan(s1.structureDeviationPct);
  });

  it('S4_flexible: покупка дефицитного актива с финансированием', async () => {
    const result = await runAgent();
    const data = result.data as ScenarioAgentOutput;
    const s4 = data.scenarios.find((s) => s.id === 'S4_flexible');
    expect(s4).toBeDefined();
    expect(s4!.changes.length).toBeGreaterThan(0);
    const buyChange = s4!.changes.find((c) => c.action === 'BUY');
    expect(buyChange).toBeDefined();
    expect(['IRAO', 'TATN']).toContain(buyChange!.ticker);
  });

  it('идентификаторы сценариев: S1_hold, S2_ai, S3_optimized, S4_flexible', async () => {
    const result = await runAgent();
    const data = result.data as ScenarioAgentOutput;
    const ids = data.scenarios.map((s) => s.id);
    expect(ids).toContain('S1_hold');
    expect(ids).toContain('S2_ai');
    expect(ids).toContain('S3_optimized');
    expect(ids).toContain('S4_flexible');
  });
});
