import type {
  LeisureRequest,
  LeisureResponse,
  Pantry,
  PantryScanResponse,
  AddWaterResponse,
  AiReportKind,
  AnalyzeMealRequest,
  AnalyzeMealResponse,
  AuthTokens,
  BarcodeResponse,
  CreateActivityRequest,
  CreateFavouriteRequest,
  CreateMealRequest,
  Day,
  Devices,
  ExportResponse,
  FoodPreferences,
  Favourite,
  HealthSyncRequest,
  HealthSyncResponse,
  Me,
  Meal,
  MovementOverview,
  NutritionStats,
  ParseTextResponse,
  PersonalityRequest,
  Profile,
  PushTokenRequest,
  Quota,
  RecipesResponse,
  Report,
  ReportDays,
  Reminders,
  SleepOverview,
  Targets,
  Tip,
  TipReportReason,
  TonePreference,
  UpdateMealRequest,
  WeeklyQuestion,
  WeeklyPreview,
  WeeklySummary,
  Workout,
} from '@shared/api';

/** Everything the app can ask the backend. Implemented by HttpApi and MockApi. */
export interface Api {
  // auth
  requestMagicLink(email: string): Promise<{ devToken?: string; codeLogin?: boolean }>;
  signInWithCode(email: string, code: string): Promise<AuthTokens>;
  verifyMagicLink(token: string): Promise<AuthTokens>;
  signInWithGoogle(idToken: string): Promise<AuthTokens>;
  signInWithApple(identityToken: string, firstName?: string): Promise<AuthTokens>;
  logout(): Promise<void>;

  // profile
  me(): Promise<Me>;
  updateProfile(p: Partial<Profile>): Promise<Me>;
  updateTargets(t: Partial<Targets>): Promise<Me>;
  setTone(preference: TonePreference): Promise<Me>;
  updateReminders(r: Partial<Reminders>): Promise<Me>;
  updateDevices(d: Partial<Devices>): Promise<Me>;
  completeOnboarding(): Promise<Me>;
  submitPersonality(req: PersonalityRequest): Promise<Me>;
  deletePersonality(): Promise<Me>;
  exportData(): Promise<ExportResponse>;
  deleteAccount(): Promise<void>;
  quota(): Promise<Quota>;
  updatePreferences(p: Partial<FoodPreferences>): Promise<Me>;
  setAiPersonalization(enabled: boolean): Promise<Me>;
  /** Pro without paying, to try it; only while the server offers it (me.proTest.available). */
  setProTest(enabled: boolean): Promise<Me>;

  // day
  day(date: string): Promise<Day>;
  addWater(date: string, ml: number): Promise<AddWaterResponse>;
  addWeight(date: string, kg: number): Promise<{ date: string; kg: number }>;

  // nutrition
  analyzeMeal(req: AnalyzeMealRequest): Promise<AnalyzeMealResponse>;
  parseText(text: string): Promise<ParseTextResponse>;
  barcode(ean: string): Promise<BarcodeResponse>;
  createMeal(req: CreateMealRequest): Promise<Meal>;
  updateMeal(id: string, req: UpdateMealRequest): Promise<Meal>;
  deleteMeal(id: string): Promise<void>;
  favourites(): Promise<Favourite[]>;
  createFavourite(req: CreateFavouriteRequest): Promise<Favourite>;
  deleteFavourite(id: string): Promise<void>;
  nutritionStats(date: string, days?: number): Promise<NutritionStats>;

  // health
  healthSync(req: HealthSyncRequest): Promise<HealthSyncResponse>;
  movement(date: string, days?: number): Promise<MovementOverview>;
  sleep(date: string): Promise<SleepOverview>;
  createActivity(req: CreateActivityRequest): Promise<Workout>;
  deleteActivity(id: string): Promise<void>;

  // AI copy
  tipToday(date: string): Promise<Tip>;
  tipNext(date: string): Promise<Tip>;
  acceptTip(id: string): Promise<Tip>;
  reportTip(id: string, reason: TipReportReason): Promise<void>;
  reportAi(kind: AiReportKind, reason: TipReportReason): Promise<void>;
  /** After a pantry change: a new tip from what is at home (not counted as "Cits ieteikums"). */
  refreshTip(date: string): Promise<Tip>;

  // pantry + free time
  pantry(): Promise<Pantry>;
  savePantry(items: string[]): Promise<Pantry>;
  scanPantry(imageBase64: string): Promise<PantryScanResponse>;
  setCity(city: string): Promise<Me>;
  suggestLeisure(req: LeisureRequest): Promise<LeisureResponse>;
  weeklySummary(date: string): Promise<WeeklySummary>;
  weeklyPreview(date: string): Promise<WeeklyPreview>;
  report(date: string, days: ReportDays): Promise<Report>;
  recipes(date: string): Promise<RecipesResponse>;
  logRecipe(id: string, date: string): Promise<Meal>;
  weeklyQuestion(date: string): Promise<WeeklyQuestion | null>;
  answerWeeklyQuestion(id: string, optionIndex: number): Promise<WeeklyQuestion>;

  // push
  registerPushToken(req: PushTokenRequest): Promise<void>;
}

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}
