import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';

// ─── B1: Golden-тест — в prompt-шаблоне нет реальных сумм среза ───

describe('B1: Golden-тест — prompt-шаблон не содержит реальных сумм среза', () => {
  const promptTemplatePath = resolve(
    __dirname,
    'ai-client.ts',
  );
  const content = readFileSync(promptTemplatePath, 'utf-8');

  it('не содержит −220 530', () => {
    expect(content).not.toContain('−220 530');
    expect(content).not.toContain('-220 530');
  });

  it('не содержит −151 819', () => {
    expect(content).not.toContain('−151 819');
    expect(content).not.toContain('-151 819');
  });

  it('не содержит −68 714', () => {
    expect(content).not.toContain('−68 714');
    expect(content).not.toContain('-68 714');
  });

  it('не содержит 609 310', () => {
    expect(content).not.toContain('609 310');
  });

  it('не содержит 607 140', () => {
    expect(content).not.toContain('607 140');
  });

  it('не содержит 42 391,12', () => {
    expect(content).not.toContain('42 391,12');
  });

  it('шаблон использует синтетическую формулу вместо конкретных чисел', () => {
    // Шаблон должен описывать правило, а не конкретные значения
    expect(content).toContain('−X = реализованный (−A) − нереализованный (−B)');
  });
});
