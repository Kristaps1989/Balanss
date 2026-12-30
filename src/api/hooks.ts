import { QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { Me, ReportDays } from '@shared/api';

import { api } from './index';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 30_000, retry: 1 },
  },
});

export const keys = {
  me: ['me'] as const,
  day: (date: string) => ['day', date] as const,
  quota: ['quota'] as const,
  favourites: ['favourites'] as const,
  stats: (date: string) => ['stats', date] as const,
  movement: (date: string) => ['movement', date] as const,
  sleep: (date: string) => ['sleep', date] as const,
  tip: (date: string) => ['tip', date] as const,
  weekly: (date: string) => ['weekly', date] as const,
  summary: (date: string) => ['summary', date] as const,
  preview: (date: string) => ['preview', date] as const,
  report: (date: string, days: number) => ['report', date, days] as const,
  recipes: (date: string) => ['recipes', date] as const,
};

export const useMe = (enabled = true) => useQuery({ queryKey: keys.me, queryFn: api.me, enabled });
export const useDay = (date: string) => useQuery({ queryKey: keys.day(date), queryFn: () => api.day(date) });
export const useQuota = () => useQuery({ queryKey: keys.quota, queryFn: api.quota });
export const useFavourites = () => useQuery({ queryKey: keys.favourites, queryFn: api.favourites });
export const useNutritionStats = (date: string) =>
  useQuery({ queryKey: keys.stats(date), queryFn: () => api.nutritionStats(date, 7) });
export const useMovement = (date: string) => useQuery({ queryKey: keys.movement(date), queryFn: () => api.movement(date, 7) });
export const useSleep = (date: string) => useQuery({ queryKey: keys.sleep(date), queryFn: () => api.sleep(date) });
export const useTip = (date: string) => useQuery({ queryKey: keys.tip(date), queryFn: () => api.tipToday(date), staleTime: Infinity });
export const useWeeklyQuestion = (date: string) =>
  useQuery({ queryKey: keys.weekly(date), queryFn: () => api.weeklyQuestion(date), staleTime: Infinity });

export const useWeeklySummary = (date: string, enabled: boolean) =>
  useQuery({ queryKey: keys.summary(date), queryFn: () => api.weeklySummary(date), enabled, staleTime: 10 * 60_000 });
/** The free look at the week behind the Pro offer. */
export const useWeeklyPreview = (date: string, enabled: boolean) =>
  useQuery({ queryKey: keys.preview(date), queryFn: () => api.weeklyPreview(date), enabled, staleTime: 10 * 60_000 });
export const useReport = (date: string, days: ReportDays, enabled: boolean) =>
  useQuery({ queryKey: keys.report(date, days), queryFn: () => api.report(date, days), enabled, staleTime: 10 * 60_000 });
export const useRecipes = (date: string, enabled: boolean) =>
  useQuery({ queryKey: keys.recipes(date), queryFn: () => api.recipes(date), enabled, staleTime: 10 * 60_000 });

/** Mutation that returns the updated Me and writes it into the cache. */
export function useMeMutation<A>(fn: (arg: A) => Promise<Me>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (me) => {
      qc.setQueryData(keys.me, me);
      qc.invalidateQueries({ predicate: (q) => q.queryKey[0] !== 'me' });
    },
  });
}

/** Invalidate everything that depends on the day's logged data. */
/** An activity was added or removed: Move and that day's numbers. */
export function invalidateActivity(qc: ReturnType<typeof useQueryClient>, date: string) {
  qc.invalidateQueries({ queryKey: ['movement'] });
  qc.invalidateQueries({ queryKey: keys.day(date) });
}

export function invalidateDay(qc: ReturnType<typeof useQueryClient>, date: string) {
  qc.invalidateQueries({ queryKey: keys.day(date) });
  // The focus tip is written from the day's numbers; the server writes a new one after a meal.
  qc.invalidateQueries({ queryKey: keys.tip(date) });
  qc.invalidateQueries({ queryKey: ['stats'] });
  // A meal added to an earlier day changes the report.
  qc.invalidateQueries({ queryKey: ['report'] });
  qc.invalidateQueries({ queryKey: keys.quota });
}
