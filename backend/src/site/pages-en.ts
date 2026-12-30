import { table } from './layout';
import { OWNER, POLICY_DATE, ownerLine } from './owner';

/**
 * English text pages: translations of the Latvian pages in pages.ts, section by section.
 * The Latvian privacy policy and terms are the originals and prevail, so change the Latvian
 * text first and mirror it here in the same PR; never add or drop a commitment on one side only.
 * Names of screens and buttons are the app's English ones (app/me/*).
 */

const mail = `<a href="mailto:${OWNER.email}">${OWNER.email}</a>`;
const owner = () => ownerLine('en');

/** Shown at the top of the translated legal texts. */
const prevails = (lvPath: string) =>
  `<p class="muted">This is a translation. The <a href="${lvPath}" lang="lv" hreflang="lv">Latvian version</a> is the original and prevails if the two differ.</p>`;

export function privacyEn(): string {
  return `
<article>
<h1>Privacy policy</h1>
<p class="muted">In effect from ${POLICY_DATE.en}.</p>
${prevails('/privatums')}
<p>This policy explains what data the ZestWell app and the zestwell.app website process, why, for how long, and what your rights are. Some of the data (health data and personality test results) is special-category data under the General Data Protection Regulation (GDPR), so we process it only with your explicit consent and only as far as the app needs it to work.</p>

<h2>1. Controller</h2>
<p>${owner()}. E-mail for privacy questions: ${mail}.</p>

<h2>2. What data we process</h2>
${table(
  ['Data', 'Where from', 'What for'],
  [
    [`<b>Account:</b> e-mail address; Google or Apple account identifier; the first name you type in, or the name Google or Apple passes on; app language (English or Latvian).`, `You, when signing in`, `Signing in, account management; tips, reminders and e-mails in your language`],
    [`<b>Profile:</b> age, sex, height, weight, activity level, goals, desired weight, eating habits (for example, vegetarian, what you avoid, a short description of your habits).`, `You`, `Calculating daily targets, suitable recommendations`],
    [`<b>Food:</b> meals, foods, portions, nutritional values, water, weight, favourites, foods in your fridge. Meal photos.`, `You`, `Daily overview, photo analysis, the 7 and 30 day report in Pro (put together on our server, without AI)`],
    [`<b>Health data from Health Connect</b> (read only): steps, active, total and resting (basal) calories, heart rate, resting heart rate, heart rate variability (HRV), sleep and its stages, workouts (type, duration, average heart rate, heart rate zones), weight, device names.`, `Health Connect on your phone, with your permission`, `Movement and sleep overview`],
    [`<b>Activities you add yourself:</b> type or your own name for it, day and approximate time, duration, distance, effort, and the energy estimated from them and your weight. You can also add a “private activity” (intimacy); this is data concerning your sex life, so we store it only if you are 18 or over and agree to it separately. We store no other details about it, never use it in tips or notifications and never send it to the AI.`, `You`, `Movement overview`],
    [`<b>Steps from the phone's step sensor</b>, if you choose to count steps with the phone (no watch): the number of steps per day, the active calories worked out from it, the name of the phone model.`, `Your phone, with your permission (physical activity)`, `Movement overview`],
    [`<b>Personality test:</b> 10 answers, the levels of five traits and the communication tone chosen from them.`, `You, if you choose to take the test`, `Tone of tips and reminders`],
    [`<b>Recommendations and feedback:</b> tips, weekly questions and your answers, accepted, declined and reported tips, weekly summaries, recipes.`, `The app, you`, `Personalised recommendations that do not repeat`],
    [`<b>Settings:</b> reminders, tone, AI personalisation, time zone, city for leisure ideas.`, `You`, `Running the app`],
    [`<b>Technical data:</b> notification (push) token and platform, sign-in tokens (stored hashed), time of last activity, subscription plan and its end date.`, `Phone, app, store`, `Notifications, security, Pro features`],
  ],
)}
<p>The app contains no advertising, analytics or error-tracking tools. We do not sell data and do not use it for advertising. The zestwell.app website does not use cookies and does not load third-party resources. The Android test version file is stored on GitHub (USA); when you download it, GitHub processes your IP address in accordance with its own privacy policy.</p>

<h2>3. Legal basis</h2>
<ul>
<li><b>Performance of a contract</b> (GDPR Article 6(1)(b)): account, profile, food data, settings, subscription.</li>
<li><b>Explicit consent</b> (GDPR Article 9(2)(a)): health data from Health Connect and the phone's step sensor, personality test results, sending your numbers to the AI (asked separately in the app), and private activities (asked separately; delete the entry to withdraw). Health Connect permissions are given and withdrawn in your phone's settings, and you can delete the personality profile in the app. Withdrawing consent does not affect the lawfulness of earlier processing.</li>
<li><b>Legitimate interests</b> (GDPR Article 6(1)(f)): security, prevention of misuse, technical logs.</li>
<li><b>Legal obligation</b>: if laws and regulations require certain information to be kept or disclosed.</li>
</ul>

<h2>4. Artificial intelligence</h2>
<p>We use Anthropic Claude models to recognise meal photos, to process text input and for personalised recommendations. Our server sends only what the specific task needs:</p>
<ul>
<li><b>Photo analysis</b>: a photo of the meal or the fridge, or the description you typed.</li>
<li><b>Tips, questions, summaries, recipes</b>: only if you agree in the app: the day's numbers against the targets (food, steps, sleep), your bedtime and sleep window, averages and patterns of the last 28 days, the foods you log most often and favourites, foods at home, sex, the chosen tone, eating habits, your answers to weekly questions and your ratings of earlier tips. Activities you add yourself are not sent.</li>
<li><b>Leisure ideas</b>: the city you chose and the type of search. Cinema films and events are first looked up by our own server in public schedules, and nothing about you is sent to those sites. When a web search is needed, it is carried out by Anthropic.</li>
</ul>
<p>We <b>never send</b> your name, e-mail or your personality test answers and results. Only the tone chosen from them is sent (for example, “gentle, no pressure”). Under Anthropic's commercial terms, API data is not used to train models.</p>
<p>In the app (Me → AI and privacy) you can switch <b>AI personalisation</b> on or off at any time. It is off until you agree. While it is off, tips, questions and reminders are built from ready-made templates on our server. Photo analysis and the leisure search still use AI, because these features do not work without it; you can simply not use them.</p>
<p>AI results are approximate (for example, calcium is always an estimate) and can be wrong. Check them and correct them if needed.</p>

<h2>5. Where we store data</h2>
<p>The database, the meal photos and the server are in the Railway cloud service in the European Union (Amsterdam, the Netherlands).</p>

<h2>6. Processors and recipients</h2>
${table(
  ['Service', 'What it receives', 'Location'],
  [
    [`Railway (hosting)`, `All app data (storage)`, `EU (the Netherlands)`],
    [`Anthropic (AI)`, `See section 4`, `USA`],
    [`Resend (e-mail)`, `The e-mail address and the sign-in link`, `USA`],
    [`Expo, Google Firebase Cloud Messaging, Apple Push Notification service`, `The notification token, title and text (it may contain the day's numbers, for example “Water: 1.2 of 2.3 l”)`, `USA`],
    [`RevenueCat; Google Play, Apple App Store`, `A user identifier (without the e-mail) and the subscription status. Payments are processed by the store`, `USA`],
    [`Google, Apple (sign-in)`, `The sign-in request, if you choose this method`, `USA`],
    [`Open Food Facts`, `Only the barcode number, with no data that identifies you`, `France`],
  ],
)}
<p>For transfers of data outside the European Economic Area we use the safeguards provided for in the GDPR, for example the European Commission's standard contractual clauses or the EU–US Data Privacy Framework, where the service provider has joined it.</p>

<h2>7. How long we keep data</h2>
<ul>
<li><b>Meal photos</b>: 30 days, after which they are deleted automatically. The meal's nutritional values remain.</li>
<li><b>Fridge photos</b>: not stored. We keep only the names of the foods that were recognised.</li>
<li><b>Account and other data</b>: for as long as you have an account. When you delete the account, they are deleted immediately.</li>
<li><b>Sign-in link</b>: valid for 15 minutes and usable once. <b>Data export link</b>: 24 hours.</li>
<li><b>Technical logs</b> do not contain the e-mail, tokens or health data, and the hosting service keeps them for a limited time.</li>
</ul>
<p>If you do not open the app for three days, reminders stop until you open it again.</p>

<h2>8. Your rights</h2>
<p>You have the right to access your data, to correct it, to delete it, to restrict its processing, to object to it, to receive it in a portable format and to withdraw consent. You can do most of this yourself in the app (Me → Privacy and data):</p>
<ul>
<li><b>Export my data</b>: all your data in a JSON file.</li>
<li><b>Delete personality profile</b>: the tone becomes neutral.</li>
<li><b>Delete all data and account</b>: see <a href="/delete-account">Delete account</a>.</li>
</ul>
<p>You can also write to ${mail}. We will reply within one month. If your data has reached a processor (for example, the subscription record at RevenueCat), at your request we will ask for it to be deleted there as well.</p>
<p>You have the right to lodge a complaint with the Data State Inspectorate of Latvia (Datu valsts inspekcija, <a href="https://www.dvi.gov.lv">www.dvi.gov.lv</a>) or with the supervisory authority of your own country.</p>

<h2>9. Children</h2>
<p>ZestWell is only for people aged 18 and over. We do not knowingly keep data of anyone younger; if you know of such an account, write to ${mail} and we will delete it.</p>

<h2>10. Security</h2>
<p>Connections are encrypted (HTTPS). We store sign-in tokens in hashed form, photos are accessible only through a short-lived signed link, and access to the servers is restricted.</p>

<h2>11. Changes</h2>
<p>If this policy changes materially, we will give notice in the app before the changes take effect. The version in force is always on this page.</p>
</article>`;
}

export function termsEn(): string {
  return `
<article>
<h1>Terms of use</h1>
<p class="muted">In effect from ${POLICY_DATE.en}.</p>
${prevails('/noteikumi')}
<p>These terms are an agreement between you and ${owner()} (“we”) on the use of the ZestWell app. By using the app, you agree to these terms and to the <a href="/privacy">privacy policy</a>.</p>

<h2>1. What ZestWell is</h2>
<p>ZestWell is a companion for everyday habits: food logging, a movement and sleep overview, and tips in a tone that suits you.</p>
<p><b>ZestWell is not a medical device and does not provide medical advice, diagnoses or treatment.</b> The targets and recommendations are general and intended for healthy adults. Nutritional values and AI estimates are approximate and can be wrong. If you have a health condition, are pregnant, are breastfeeding or have had an eating disorder, consult a doctor before changing your targets. The personality test is not a clinical or diagnostic test.</p>

<h2>2. Account</h2>
<ul>
<li>The app may be used only by people aged 18 and over.</li>
<li>One account is intended for one person. Take care of access to your e-mail and your Google or Apple account.</li>
<li>You can delete the account at any time: see <a href="/delete-account">Delete account</a>.</li>
</ul>

<h2>3. The free version and ZestWell Pro</h2>
<ul>
<li>The free version includes up to 3 photo analyses a day, data sync from devices and tips in your style.</li>
<li>ZestWell Pro gives unlimited photo analysis, a report on the last 7 and 30 days with a weekly AI summary, and recipes. Pro is a monthly or annual subscription bought on Google Play or the App Store. The current price is shown in the app and in the store before the purchase.</li>
<li>The subscription renews automatically until it is cancelled. You can cancel at any time in the store's subscription settings. Pro stays active until the end of the paid period.</li>
<li>While payments are being prepared, Pro can be switched on in the app as a free test for 30 days. No payment details are asked for, the test ends by itself and does not turn into a subscription. It includes up to 30 photo analyses a day.</li>
<li>Payments and refunds are processed by Google Play or the App Store in accordance with their terms. This does not limit your consumer rights under laws and regulations.</li>
<li>Deleting the account does not by itself cancel the subscription in the store. Cancel it in the store as well.</li>
</ul>

<h2>4. Acceptable use</h2>
<p>The app must not be used for unlawful purposes, to try to access other users' data, to interfere with the operation of the service, to circumvent restrictions or to extract content automatically. In the event of a breach we may suspend or close the account.</p>

<h2>5. Content and intellectual property</h2>
<p>Your data remains yours. We use it only as described in the privacy policy. The app, its design, texts and brand belong to us. You have a personal, non-transferable right to use the app in accordance with these terms.</p>

<h2>6. Availability and changes</h2>
<p>We do our best to keep ZestWell running without interruption, but we do not guarantee that it will always be available or free of errors. Features may change. We will give notice of material changes to these terms in the app in advance. If you do not agree, you can stop using the app and delete the account.</p>

<h2>7. Liability</h2>
<p>To the extent permitted by laws and regulations, we are not liable for decisions made in reliance on the app's approximate data or recommendations, nor for indirect losses. This limitation does not apply to liability that the law does not allow to be limited, including for intent or gross negligence and for consumer rights.</p>

<h2>8. Applicable law</h2>
<p>These terms are governed by the laws of the Republic of Latvia. If you are a consumer in another EU country, you keep the mandatory consumer protection of your own country. We will first try to resolve disputes by negotiation (${mail}). Consumers may also turn to the Consumer Rights Protection Centre of Latvia (Patērētāju tiesību aizsardzības centrs, <a href="https://www.ptac.gov.lv">www.ptac.gov.lv</a>).</p>

<h2>9. Contact</h2>
<p>${owner()}. E-mail: ${mail}.</p>
</article>`;
}

export function deleteAccountEn(): string {
  return `
<article>
<h1>Deleting your account and data</h1>
<p class="lead">You can delete your ZestWell account and all your data at any time. It happens straight away and cannot be undone.</p>

<h2>In the app</h2>
<ol>
<li>Open ZestWell and tap your profile picture in the top right corner (Me).</li>
<li>In the <b>Privacy and data</b> section, choose <b>Delete all data and account</b>.</li>
<li>Confirm.</li>
</ol>
<p>If you would like to keep your data first, choose <b>Export my data</b> in the same section.</p>

<h2>Without the app</h2>
<p>If you no longer have access to the app, write to ${mail} from the e-mail address you sign in with, and put “Delete account” in the subject line. We will delete the account and confirm it within 30 days, usually sooner.</p>

<h2>What is deleted</h2>
<ul>
<li>The account, profile, goals and settings.</li>
<li>All meals, photos, water, weight, favourites and foods in your fridge.</li>
<li>All data received from Health Connect or the phone's step sensor: steps, heart rate, sleep, workouts.</li>
<li>Personality test results, tips, questions, summaries and recipes.</li>
<li>Notification and sign-in tokens.</li>
</ul>

<h2>What remains</h2>
<ul>
<li>We never change Health Connect data. It stays on your phone and is managed by Health Connect.</li>
<li>Subscription purchase records are kept by Google Play or the App Store and by RevenueCat. <b>Deleting the account does not cancel the subscription</b>, so cancel it in the store's settings. On request to ${mail} we will ask for the subscription record to be deleted at RevenueCat as well.</li>
<li>Technical logs, which contain no e-mail or health data, are deleted automatically after a limited time.</li>
</ul>

<p class="muted">You can also delete only the personality profile (Me → Privacy and data → Delete personality profile) or withdraw the Health Connect permissions in your phone's settings, without deleting the account.</p>
</article>`;
}

export function supportEn(): string {
  return `
<article>
<h1>Support</h1>
<p class="lead">Write to us: ${mail}. We usually reply within a few working days.</p>

<h2>Frequently asked questions</h2>

<h3>The sign-in e-mail does not arrive</h3>
<p>Check your spam folder. The link is valid for 15 minutes and can be used once. Open it on the same phone that has the app. If needed, request a new link.</p>

<h3>Steps, heart rate or sleep do not show up</h3>
<p>Make sure your watch's app syncs its data with Health Connect and that ZestWell has been given permission to read it: phone settings → Health Connect → App permissions → ZestWell. Then open ZestWell so that the data syncs.</p>

<h3>The photo estimate is not accurate</h3>
<p>Photo analysis is approximate. After the analysis you can correct the foods and portions before you save the meal.</p>

<h3>How do I change the tone of the tips?</h3>
<p>Me → Personality profile → “Same data, different tone”. There you can choose another tone. “Go back to a neutral tone” is in the same place, and in the Privacy and data section you can delete the personality profile.</p>

<h3>How do I cancel ZestWell Pro?</h3>
<p>Android: Google Play → profile → Payments and subscriptions → Subscriptions → ZestWell → Cancel. iPhone: Settings → your name → Subscriptions. Pro stays active until the end of the paid period.</p>

<h3>How do I get or delete my data?</h3>
<p>Me → Privacy and data → <b>Export my data</b> or <b>Delete all data and account</b>. More: <a href="/delete-account">Delete account</a>, <a href="/privacy">Privacy policy</a>.</p>
</article>`;
}
