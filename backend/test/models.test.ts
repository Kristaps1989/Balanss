import { describe, expect, it, vi } from 'vitest';

import { anthropicAi } from '../src/ai';
import type { ClaudeClient } from '../src/ai/claude';
import { allTasks, DEFAULT_MODELS, modelsFromEnv } from '../src/ai/models';

const log = { info: vi.fn(), warn: vi.fn() } as never;

describe('models per task', () => {
  it('task variable, then AI_MODEL, then the default', () => {
    expect(modelsFromEnv({})).toEqual(DEFAULT_MODELS);
    expect(modelsFromEnv({ AI_MODEL: 'claude-sonnet-5-6', AI_MODEL_TEXT: 'claude-haiku-5-5', AI_MODEL_PHOTO: '' })).toEqual({ ...allTasks('claude-sonnet-5-6'), text: 'claude-haiku-5-5' });
    expect(() => modelsFromEnv({ AI_MODEL_PUSH: 'haiku' })).toThrow('AI_MODEL_PUSH');
  });

  it('each task calls its own model; Haiku is sent without the refusal fallback it does not support', async () => {
    const create = vi.fn(async (_p: Record<string, unknown>) => ({ stop_reason: 'schema_enforcement_failed', content: [{ type: 'text', text: '{"items":[]}' }], usage: { input_tokens: 1, output_tokens: 1 } }));
    const ai = anthropicAi({ beta: { messages: { create } } } as unknown as ClaudeClient, { ...allTasks('claude-sonnet-5-6'), text: 'claude-haiku-5-5' });
    // A broken-schema answer is never used, even when it happens to parse.
    expect((await ai.food.parseText('2 olas', log, 'lv')).length).toBeGreaterThan(0);
    await ai.food.analyzeMeal('', 'image/jpeg', log, 'lv');
    expect(create.mock.calls[0]![0]).toMatchObject({ model: 'claude-haiku-5-5' });
    expect(create.mock.calls[0]![0]).not.toHaveProperty('fallbacks');
    expect(create.mock.calls[0]![0]).not.toHaveProperty('betas');
    expect(create.mock.calls[1]![0]).toMatchObject({ model: 'claude-sonnet-5-6', fallbacks: 'default' });
  });
});
