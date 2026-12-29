import type { Config } from '../config';
import { createClaudeClient, type ClaudeClient } from './claude';
import { claudeFoodAi, fakeFoodAi, type FoodAi } from './food';
import { claudeLeisureEngine, fakeLeisureEngine, type LeisureEngine } from './leisure';
import { claudeSummaryEngine, fakeSummaryEngine, type SummaryEngine } from './insights';
import { allTasks, type AiModels } from './models';
import { claudeRecipeEngine, fakeRecipeEngine, type RecipeEngine } from './recipes';
import { claudeToneEngine, fakeToneEngine, type ToneEngine } from './tone';

export interface AiService {
  provider: 'anthropic' | 'fake';
  /** Photo analysis and text parsing: always allowed, the user explicitly asks for them. */
  food: FoodAi;
  /** Personalised copy: only used when the user keeps AI personalisation on (see copyAiFor). */
  tone: ToneEngine;
  summary: SummaryEngine;
  recipes: RecipeEngine;
  /** Free-time suggestions: user-initiated, only city + choices are sent (not personal data). */
  leisure: LeisureEngine;
}

/** Templates and curated data only; also what users with AI personalisation off get. */
export const templateAi: Pick<AiService, 'tone' | 'summary' | 'recipes'> = {
  tone: fakeToneEngine,
  summary: fakeSummaryEngine,
  recipes: fakeRecipeEngine,
};

export function fakeAi(): AiService {
  return { provider: 'fake', food: fakeFoodAi, leisure: fakeLeisureEngine, ...templateAi };
}

/** `models`: one per task, or a single model for everything. */
export function anthropicAi(client: ClaudeClient, models: AiModels | string): AiService {
  const m = typeof models === 'string' ? allTasks(models) : models;
  return {
    provider: 'anthropic',
    food: claudeFoodAi(client, m),
    tone: claudeToneEngine(client, m),
    summary: claudeSummaryEngine(client, m.summary),
    recipes: claudeRecipeEngine(client, m.recipes),
    leisure: claudeLeisureEngine(client, m.leisure),
  };
}

export function createAi(config: Config): AiService {
  if (config.aiProvider === 'anthropic') {
    if (!config.anthropicApiKey) throw new Error('AI_PROVIDER=anthropic requires ANTHROPIC_API_KEY');
    return anthropicAi(createClaudeClient(config.anthropicApiKey), config.aiModels);
  }
  return fakeAi();
}

/** The copy engines for one user: Claude only after they agreed to it and while they keep AI personalisation on. */
export function copyAiFor(ai: AiService, user: { aiPersonalization: boolean; aiConsentAt: Date | null }): Pick<AiService, 'tone' | 'summary' | 'recipes'> {
  return user.aiPersonalization && user.aiConsentAt ? ai : templateAi;
}
