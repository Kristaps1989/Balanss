/**
 * Which Claude model does which job. Each task has its own variable, so a cheap model can do the
 * simple, frequent work and a stronger one the rest:
 *
 *   AI_MODEL_PHOTO=…  →  else AI_MODEL  →  else the default below
 *
 * Compare models on the same inputs with `npm run eval:models` before changing a default.
 */
export const AI_TASKS = ['photo', 'text', 'pantry', 'copy', 'push', 'summary', 'recipes', 'leisure'] as const;
export type AiTask = (typeof AI_TASKS)[number];
export type AiModels = Record<AiTask, string>;

/** Chosen from the comparison of 2026-12-30; results in docs/AI_AND_ETHICS.md. */
export const DEFAULT_MODELS: AiModels = {
  /** Meal photo → foods. The cheaper models find the same foods but guess portions much too large. */
  photo: 'claude-opus-5-5',
  /** Typed foods → foods. */
  text: 'claude-haiku-5-5',
  /** Fridge photo → ingredient names. Not compared itself; in meal photos Sonnet named every food. */
  pantry: 'claude-sonnet-5-6',
  /** Tips, weekly question, trends comment. Haiku's Latvian has mistakes, so not Haiku. */
  copy: 'claude-sonnet-5-6',
  /** Push reminders. */
  push: 'claude-sonnet-5-6',
  /** Weekly summary (Pro): once a week, and the first thing a subscriber reads. */
  summary: 'claude-opus-5-5',
  /** Recipes (Pro). */
  recipes: 'claude-sonnet-5-6',
  /** Free-time web search. Not compared. */
  leisure: 'claude-opus-5-5',
};

/** One model for every task. */
export const allTasks = (model: string): AiModels => Object.fromEntries(AI_TASKS.map((t) => [t, model])) as AiModels;

export function modelsFromEnv(env: NodeJS.ProcessEnv): AiModels {
  return Object.fromEntries(
    AI_TASKS.map((task) => {
      const name = `AI_MODEL_${task.toUpperCase()}`;
      const model = env[name]?.trim() || env.AI_MODEL?.trim() || DEFAULT_MODELS[task];
      // A typo here would silently turn every answer into template copy.
      if (!/^claude-[a-z0-9-]+$/.test(model)) throw new Error(`${env[name]?.trim() ? name : 'AI_MODEL'} must be a Claude model ID, e.g. claude-haiku-5-5`);
      return [task, model];
    }),
  ) as AiModels;
}
