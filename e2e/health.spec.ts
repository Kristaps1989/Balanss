import { expect, test } from '@playwright/test';

import { API, apiToken, signIn, today, uniqueEmail, saved } from './helpers';

test('movement and sleep screens show seeded device data', async ({ page }) => {
  await signIn(page, 'ilze@piemers.lv');
  await page.getByRole('tab', { name: 'Kustība' }).click();
  const mv = page.getByTestId('movement');
  await expect(mv.getByText('6 430')).toBeVisible();
  await expect(mv.getByText('Nūjošana', { exact: true })).toBeVisible();
  await expect(mv.getByText('Pulsa zonas')).toBeVisible();
  await expect(mv.getByText('61', { exact: true })).toBeVisible();

  await page.getByRole('tab', { name: 'Miegs' }).click();
  const sl = page.getByTestId('sleep');
  await expect(sl.getByText('6 h 40 min')).toBeVisible();
  await expect(page.getByTestId('sleep-window')).toHaveText('23:00–23:30');
  await expect(sl.getByText('Hei, miega logs tuvojas')).toBeVisible();
  await expect(sl.getByText('Tēja bez kofeīna')).toBeVisible();
  // Lead time changes the wind-down timeline and persists
  await saved(page, () => page.getByRole('radio', { name: '30 min pirms' }).click());
  // With a 30 min lead the tea step (22:30) falls before the nudge and is dropped
  await expect(sl.getByText('Tēja bez kofeīna')).toHaveCount(0);
  await expect(sl.getByText('Nomierināšanās')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('radio', { name: '30 min pirms' })).toHaveAttribute('aria-checked', 'true');
  await page.getByRole('radio', { name: '45 min pirms' }).click();
});

test('synced Health Connect data appears for a new user', async ({ page, request }) => {
  const email = uniqueEmail('sync');
  const token = await apiToken(request, email);
  const auth = { Authorization: `Bearer ${token}` };
  await request.put(`${API}/v1/me/profile`, { headers: auth, data: { firstName: 'Līga' } });
  await request.post(`${API}/v1/me/onboarding/complete`, { headers: auth });
  await request.put(`${API}/v1/me/ai`, { headers: auth, data: { enabled: false } });
  const d = today();
  const sync = await request.post(`${API}/v1/health/sync`, {
    headers: auth,
    data: {
      source: 'health_connect',
      devices: ['Garmin'],
      days: [{ date: d, steps: 9120, activeKcal: 420, restingHr: 58, hrvMs: 51 }],
      nights: [{ date: d, bedtime: '23:10', wakeTime: '06:55', totalMin: 450, deepMin: 80, remMin: 95, lightMin: 275, awakeMin: 15 }],
      workouts: [],
    },
  });
  expect(sync.ok()).toBeTruthy();

  await signIn(page, email);
  const home = page.getByTestId('home');
  await expect(home.getByText('9 120')).toBeVisible();
  await expect(page.getByTestId('sleep-total')).toHaveText('7 h 30');
});

test('manual activity and weight are saved', async ({ page }) => {
  await signIn(page, 'ilze@piemers.lv');
  await page.getByTestId('tab-add').click();
  await page.getByRole('button', { name: /Aktivitāte/ }).click();
  // 1 800 m in 40 minutes: the kcal follow from the pace and the weight (71 kg), nothing to work out.
  await page.getByRole('radio', { name: 'Peldēšana' }).click();
  await page.getByRole('button', { name: 'Ilgums: vairāk' }).click();
  await page.getByRole('button', { name: 'Ilgums: vairāk' }).click();
  await page.getByTestId('activity-distance').fill('1800');
  await expect(page.getByTestId('activity-kcal')).toContainText(/Ap 3[1-3]\d kcal/);
  await expect(page.getByTestId('activity-kcal')).toContainText('2:13 / 100 m');
  await page.getByTestId('activity-save').click();
  await expect(page.getByTestId('activity-added')).toContainText('Peldēšana');

  // A dance yesterday, added and undone; private activity needs its own consent and stays unnamed.
  const yesterday = page.getByTestId('activity-days').getByRole('radio').nth(1);
  await yesterday.click();
  await page.getByTestId('activity-dance').click();
  await expect(page.getByTestId('activity-save')).toContainText('Vakar');
  await page.getByTestId('activity-save').click();
  await page.getByRole('button', { name: 'Atsaukt: Dejošana' }).click();
  await expect(page.getByTestId('activity-added')).not.toContainText('Dejošana');
  await page.getByTestId('activity-more').click();
  await page.getByTestId('activity-intimate').click();
  await expect(page.getByTestId('activity-save')).toBeDisabled();
  await page.getByRole('checkbox', { name: /Piekrītu/ }).click();
  await page.getByTestId('activity-save').click();
  await expect(page.getByTestId('activity-added')).toContainText('Privāta aktivitāte');
  await page.getByTestId('activity-done').click();

  // Move: the swim counts towards today's active energy (310 from the watch) and can be deleted.
  await page.getByRole('tab', { name: 'Kustība' }).click();
  const move = page.getByTestId('movement');
  await expect(move.getByText(/1\s800 m · ap\s3\d\d\skcal/)).toBeVisible();
  await expect(page.getByTestId('active-energy')).toContainText(/6[2-4]\d/);
  await move.getByRole('button', { name: 'Noņemt: Peldēšana' }).click();
  await move.getByRole('button', { name: 'Dzēst: Peldēšana' }).click();
  await expect(page.getByTestId('active-energy')).toContainText('310');
  await move.getByRole('button', { name: 'Noņemt: Privāta aktivitāte' }).click();
  await move.getByRole('button', { name: 'Dzēst: Privāta aktivitāte' }).click();
  await expect(move.getByText('Privāta aktivitāte')).toHaveCount(0);

  await page.getByTestId('tab-add').click();
  await page.getByRole('button', { name: /Svars/ }).click();
  await page.getByRole('button', { name: 'Svars: mazāk' }).click();
  await page.getByRole('button', { name: 'Saglabāt' }).click();
  await page.getByTestId('tab-add').click();
  await expect(page.getByText('Pēdējais: 70,9 kg')).toBeVisible();
});
