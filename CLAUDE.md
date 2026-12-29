# ZestWell — project guide for Claude Code

## What we are building
A daily health companion app called **ZestWell**. The earlier working title (Balanss) must not appear anywhere a user can see it: app, website, e-mails, push, exports. Only technical IDs still carry it, on purpose: Android package `lv.balanss.app`, URL scheme `balanss`, the GitHub repository, the Railway service/project and the database role. Changing them would make a new app on devices and break magic links. It combines nutrition (photo-based food logging: kcal, protein, carbs, fat, fibre, water), movement, heart rate and sleep (read from Health Connect on Android and Apple Health on iOS) in one daily view.
**Differentiator:** a short Big Five personality test at onboarding. Every tip, reminder and weekly question is delivered in a tone that fits the user's personality. Same data, different delivery.
The app is **18+** (`MIN_AGE` in `shared/safety.ts`; stated at sign-in, in the profile and in the terms). An older account with a lower age sees only `AdultsOnly` (export, delete, sign out).
Target user: an ordinary adult who finds classic calorie apps too complex. Principle: simple, visual, every action in max 2 taps.

## Source of truth for UI
`prototype/` holds the clickable hi-fi prototype, one screen per `.dc.html` file (390×844, Latvian copy; the app itself is bilingual, see Languages).
Treat these files as **reference for flows and copy only**; the visual design (colours, fonts, dark mode) follows the Design section below. Do not port their HTML or runtime code. `prototype/canvas.json` lists every screen and its order.

| Prototype file | App route (expo-router) |
|---|---|
| Main | `(onboarding)/welcome` (one screen) |
| Onb-Login | `(onboarding)/login` |
| Onb-Basics | `(onboarding)/basics` |
| Onb-Device | `(onboarding)/devices` |
| Onb-Goals | `(onboarding)/goals` |
| Onb-TestIntro, Onb-Test, Onb-Result | `(onboarding)/personality/*` |
| Home | `(tabs)/index` (Šodiena) |
| Add-Sheet | global "+" bottom sheet |
| Food-Log, Food-Camera, Food-Analyzing, Food-Result, Food-Add, Food-Trends | `(tabs)/nutrition/*` |
| Move | `(tabs)/movement` |
| Sleep | `(tabs)/sleep` |
| Me, Pro | `me/*` (opened from the avatar, top right) |
| Tone-Compare, Notif-* | internal demo screens (pitch only; do not ship) |

Bottom tab bar: Today · Food · (+) · Move · Sleep (Latvian: Šodiena · Uzturs · (+) · Kustība · Miegs) — five equal slots, with the + centred. "Me" ("Es") is reached via the avatar.

## Tech stack (decided)
- **App:** React Native + TypeScript on Expo SDK (`expo-router`), **built natively in Android Studio**. We do **not** use Expo Go and do not depend on EAS cloud builds. Android first, iOS later from the same code (`npx expo prebuild --platform ios` + Xcode).
- **Native project:** generate `android/` once with `npx expo prebuild --platform android` and **commit it**. From then on, treat `android/` as the source of truth: native changes (permissions, Gradle, Health Connect setup) go directly in `android/`. Never run `expo prebuild --clean`, because it would overwrite them.
- **Dev loop:** `npx expo start` (Metro) + Run ▶ in Android Studio, or `npx expo run:android`. For a USB phone, run `adb reverse tcp:8081 tcp:8081`.
- **Release/test builds:** Android Studio → Build → Generate Signed App Bundle/APK (or `cd android && ./gradlew assembleRelease`). Keep the upload keystore out of git. Release builds are shrunk by R8 (keep rules: `android/app/proguard-rules.pro`); its problems show only at run time, so after adding a native library try a release build in the emulator (`docs/NATIVE_SETUP.md`), not only a debug one.
- **Backend:** Node/TypeScript API on **Railway** + Railway Postgres. The app reads `EXPO_PUBLIC_API_URL` (use the Railway URL; `http://10.0.2.2:PORT` only for a local backend on the emulator).
- **Railway infra as code:** `.railway/railway.ts` (services, Postgres, variable references, volume, domain, region) is applied by `.github/workflows/railway.yml` on merge to main. Change infrastructure there, not only in the dashboard; secrets stay in Railway via `preserve()`. See `docs/RAILWAY.md`.
- **Health data:** `react-native-health-connect` (Android). `minSdkVersion` ≥ 26; declare Health Connect read permissions and the permissions-rationale activity in `AndroidManifest.xml`. Later `react-native-health` (iOS HealthKit).
- **Connecting a watch (`src/screens/DevicesScreen.tsx`)** must stay usable by someone who has never done it: three numbered steps with a tick each (1 Health Connect is on the phone, 2 ZestWell may read it, 3 data is really arriving), only the next step has a button, and the screen looks again by itself whenever the user comes back from Google Play or the permission screen. Step 3 (`health.check()`) says in plain words what was received and from which app; a connection with no data in it must never look finished.
- **No watch:** the phone's own step sensor (`android/.../steps/StepCounterModule.kt`, a small module inside the app, registered by hand in `MainApplication.kt`; permission `ACTIVITY_RECOGNITION`, asked only when the user chooses it). The sensor reports steps since the phone was switched on; the app reads it when opened and turns the difference into steps per day (`src/lib/health/phoneStepsLogic.ts`, unit-tested). Uploaded as health source `'phone'`: steps only, labelled approximate, no background service.
- **Auth:** Sign in with Google + Sign in with Apple, plus e-mail magic link.
- **AI:** food-photo recognition and tone-adapted tips are generated server-side. Never call AI providers or put API keys in the app.
- **Website:** `zestwell.app` (home, privacy, terms, account deletion, support) is server-rendered by the API service from `backend/src/site/`. When data handling changes (new provider, data type or retention), update the privacy policy in both languages (`/privacy` and `/privatums`) in the same PR.
- **Push:** expo-notifications (FCM/APNs), scheduled by the backend (e.g. the sleep window reminder).

## Design (2026-11 redesign: "premium wellness", not medical)
- Colours live only in `src/theme/palettes.ts` (dark + light, same keys); screens use `colors.*`, never hex (lint rule). Module-level styles use `themed(() => StyleSheet.create(...))` so a theme switch picks up the new palette. Contrast and "no red" are tested in `palettes.test.ts`.
- **Dark is the default** (warm near-black `#121513`, cards `#1C201D`); light is cream `#F6F2EA` with white cards. Es → Izskats: Tumšs / Gaišs / Kā tālrunī.
- Brand forest green (dark: mint `#6CCB94`, light `#2F6B4F`); lime `#CFE884` for the daily focus card; coral accent. One colour per nutrient: kcal green, protein coral, carbs amber, fat plum, fibre leaf green, calcium blue, water blue, steps teal.
- Logo: lime citrus slice with a leaf on forest green. Colours in `src/theme/brand.ts`; `python scripts/make_logo.py <out>` renders every icon/splash size (copy `out/assets/*` to `assets/` and `out/res/*` to `android/app/src/main/res/`).
- Fonts: **Manrope only** (`@expo-google-fonts/manrope`). Headings semibold and tight (letter-spacing about −3% of the size); the big numbers (40 px and up) are **Light** (`fonts.light`, `type.hero`, `type.big`). No serif.
- One main number per screen (Šodiena: three equal ones), few frames (cards have no border), lots of air. Charts thin and rounded: rings on Šodiena only (7 px, straight on the background, no card), 3–4 px bars, 10 px columns.
- Šodiena gives food, water and sleep the same weight: three equal rings, each with one action under it (add food, + 250 ml, bedtime). Then the lime focus card, what is left of the kcal with the three macros, a steps row and the meals. Nothing about food may be bigger than water and sleep. Fibre and calcium are on Uzturs. The food ring and the macros open Uzturs, "Why this target?" opens the explanation. The + in the tab bar is a flat lime disc.
- Website (`backend/src/site/`): same typeface, served from our own host (`fonts.ts`, regenerate with `python scripts/make_site_fonts.py`). The home page follows one day; its section colours are fixed, text pages follow light/dark.
- Never red or "bad" for over target; copy is progress first ("68 g so far, 42 g to go" / "68 g jau ir, vēl 42 g") — enforced for both languages by `src/lib/copy-rules.test.ts`. Touch targets ≥ 44 px. No emoji in UI.
- Calcium is estimated from the photo/food tables and always labelled "aptuveni".

## Languages
- The app is bilingual: **English is the default**, Latvian the second language. The user picks on the welcome screen and can switch any time under Me → Language. Full conventions: `docs/I18N.md`.
- No key files: text is written where it is shown, as a pair. App: `tr('Steps today', 'Soļi šodien')` from `@/lib/i18n` (never at module level; tables use `{ en, lv }` + `loc()`). Backend and `shared/`: `pick(lang, en, lv)` with the user's `lang` passed down (`users.lang`, kept in step with the app's `Accept-Language` header; requests without the header are pre-0.4 Latvian-only apps).
- Every new user-visible string needs both languages, in the app, in server-written copy (tips, questions, summaries, recipes, push, e-mail) and on the website (English at `/`, `/privacy`, `/terms`, `/delete-account`, `/support`; Latvian at `/lv` and the original Latvian paths).
- Numbers follow the language: English `1,480 kcal`, `1.2 l`; Latvian `1 480 kcal`, `1,2 l` (use `src/lib/format.ts` / `formatNumberFor`). Units are metric and time is 24 h in both.

## Product rules
- All user-facing copy in **English and Latvian** (see Languages).
- No medical claims or diagnoses. Recommendations stay at habit level. Show the disclaimer where targets are set.
- Device-data cards show attribution: "Data from Apple Health" / "Data from Health Connect" ("Dati no …").
- Personality test: **10 statements** (2 per trait, one reverse-keyed; was 20 until 0.4), 5-point scale; the result shows 5 traits (Openness, Conscientiousness, Extraversion, Agreeableness, Emotional stability / Atvērtība, Apzinīgums, Ekstraversija, Labvēlība, Emocionālā stabilitāte) as low/medium/high. Show "This is not a clinical or diagnostic test." / "Šis nav klīnisks vai diagnostisks tests." The user can switch to a neutral tone or delete the profile at any time.
- Tone engine: the same data produces a tip, reminders and a weekly question in one of the tone styles (plan & numbers / novelty / gentle, no pressure). See `prototype/Tone-Compare.dc.html` for reference copy.
- Text food entry (`app/food-add.tsx`) takes a whole list at once, and a whole day when the text names the meals ("Breakfast: … Lunch: …"): `POST /meals/parse-text` returns each food with the `meal` the user named, the sheet shows the foods under those meals and saves one meal per name, at that meal's usual hour (`groupByMeal`, `mealTimeFor` in `shared/nutrition.ts`). The meal is never guessed from the kind of food. Without meal names the meal is the one picked at the top of the sheet (`?meal=`, else the one that fits the clock). "Whole day" (One meal / Whole day switch) shows one box per meal instead, so a day needs no typed meal names; switching keeps what was written. Day chips at the top (today and the 6 days before, plus any older `?date=` from Uzturs, shown first) let a missed day be filled in; it opens in Whole day, meals are saved at that day's usual hours (`mealTimeOn`), every main button names the day, and Uzturs shows its add buttons on past days too. Photo and barcode stay today-only. The sheet is reached from the "+" sheet and from an empty meal on Uzturs, stays open after saving (what was added is listed with undo and a star for favourites, the picker moves to the next meal, "Done" closes it), and its main button is pinned above the keyboard (`Sheet` `footer`).
- Activities by hand (`app/activity.tsx`): for what a watch or phone did not record, today or any of the 6 days before. The kcal are always estimated by the app, never typed: MET by type and effort, or by pace when a distance is given, × weight × time, above resting (`shared/activity.ts`). They add to active energy unless a device already counted the same thing (`counted`), never change the food target, and stay hidden in care mode. Manual rows can be undone and deleted.
- Today's focus moves on by itself once it is done (`getOrCreateTip` in `backend/src/services/copy.ts`): a glass logged after a water tip (from the tip or anywhere else), the step target reached or about 1,000 steps after an accepted steps tip, or a meal after an accepted food tip. The done tip is kept as followed and the next one is about something else. Anything in the app that logs water, food or steps must refresh `keys.tip(date)`.
- Pro offers all use `ProCard` (`src/components/ProCard.tsx`: outlined green card, lime PRO mark) and lead with something true from the user's own day, never a made-up claim. The weekly summary is offered right under the greeting once there is a real pattern to show (`GET /insights/weekly/preview`, free, no AI), below the tiles before that; recipes above the meals on Uzturs; photos from the last free one on. "Not now" moves an offer out of the way for 7 days. Nothing is offered in care mode, and one screen shows at most one offer.
- Pro report (`app/summary.tsx`, `backend/src/services/report.ts`): the last 7 or 30 complete days from the user's own entries, arithmetic only, nothing stored or sent to the AI; the week also opens with the AI summary. It helps with protein, fibre and calcium only, using foods the user already eats in their usual portion, and never says to eat less. Foods are grouped by name (`food-groups.ts`, Latvian and English). In care mode energy, carbs and fat have no target.
- Pro test mode: with `PRO_TEST=on` a user can switch Pro on for 30 days under Me or on the Pro page, without paying (`users.pro_test_until`, separate from the paid plan). Test photos stop at 30 a day because each one costs money. Remove it when payments go live.
- Free time (`app/leisure.tsx`): films in cinemas and events come from real listings first (`backend/src/listings/`: cinema schedules and ticket pages, read by our server with no user data and cached), then the AI web search, then a neutral idea. Someone who chose the cinema is never sent to a streaming service. When the town has nothing that fits, the nearest place or date that does is shown and said to be so. Every city in `LEISURE_CITIES` needs a row in `places.ts`; a new country = its cities, a `COUNTRIES` row and its sources in `sources.ts`. Only read pages the site's robots.txt allows.
- "Private activity" is only ever called that (no sexual words in the app, listing, screenshots or notifications), sits behind "More…", needs age 18+ and its own consent (checked on the server), and is never sent to the AI.
- Before a permission or before data leaves for a third party, the screen says what is read, why and where it goes, with a way to decline that is just as easy: Health Connect, step sensor, camera, AI (`src/screens/AiConsent.tsx`). `PermissionsRationaleActivity.kt` lists the Health Connect data; keep it in step with the manifest and `/privacy`.
- Active energy target: the app works out how much active energy (kcal above resting, what a watch reports) the day should include — the larger of what the energy target counts on (BMR × (activity factor − 1,1)) and what the step target is worth (`activeKcalTarget` in `shared/targets.ts`). Shown on Move as progress and editable with the other targets. Never worded as burning off or earning food (those phrases are banned in AI copy too), and hidden in care mode.
- Health and personality data are GDPR special-category data: collect the minimum, keep EU hosting, and provide export and delete-all (see the Me screen).

## Sample user (for seed data and tests)
Ilze, 34, 168 cm, 71 kg, goal: desired weight 66 kg + routine. Devices: Apple Watch + Polar H10. Traits: C high, O medium, E low, A high, emotional stability low.
Targets also include active energy 390 kcal (lightly active). Personality sample answers: `SAMPLE_ANSWERS` in `shared/personality.ts`.
Sample day: 1 480 / 1 750 kcal, protein 68/110 g, carbs 160/190 g, fat 52/60 g, fibre 18/25 g, water 1,2/2,3 l, steps 6 430/8 000, resting HR 61, HRV 42 ms, sleep 6 h 40 min (deep 1h05, REM 1h20, light 4h15), bedtime 23:48, sleep window 23:00–23:30.

## Conventions
- TypeScript strict. Components in `src/components`, screens in `app/`, API client in `src/api`.
- Mock the API with the sample data first, so screens can be built before the backend exists.
- Always verify that `cd android && ./gradlew assembleDebug` still builds after adding a native dependency.
