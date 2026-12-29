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

export const DEFAULT_MODELS: AiModels = {
  /** Meal photo → foods. */
  photo: 'claude-opus-5-5',
  /** Typed foods → foods. */
  text: 'claude-opus-5-5',
  /** Fridge photo → ingredient names. */
  pantry: 'claude-opus-5-5',
  /** Tips, weekly question, trends comment. */
  copy: 'claude-opus-5-5',
  /** Push reminders. */
  push: 'claude-opus-5-5',
  /** Weekly summary (Pro). */
  summary: 'claude-opus-5-5',
  /** Recipes (Pro). */
  recipes: 'claude-opus-5-5',
  /** Free-time web search. */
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
