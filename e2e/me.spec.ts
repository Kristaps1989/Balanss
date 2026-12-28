import { expect, test } from '@playwright/test';

import { saved, signIn, uniqueEmail } from './helpers';

test('settings persist: tone, reminders, goals', async ({ page }) => {
  await signIn(page, 'ilze@piemers.lv');
  await page.getByRole('button', { name: 'Mans profils' }).click();
  const me = page.getByTestId('me');
  await expect(me.getByText('Plānotāja ar maigu pieeju').first()).toBeVisible();

  // Neutral tone toggle
  await saved(page, () => page.getByTestId('neutral-toggle').click());
  await expect(page.getByTestId('neutral-toggle')).toHaveAttribute('aria-checked', 'true');
  await page.reload();
  await expect(page.getByTestId('neutral-toggle')).toHaveAttribute('aria-checked', 'true');
  await saved(page, () => page.getByTestId('neutral-toggle').click());

  // Reminders
  const move = page.getByTestId('reminder-move');
  const was = await move.getAttribute('aria-checked');
  await saved(page, () => move.click());
  await page.reload();
  await expect(page.getByTestId('reminder-move')).not.toHaveAttribute('aria-checked', was ?? '');
  await saved(page, () => page.getByTestId('reminder-move').click());

  // Tone picker
  await page.getByRole('button', { name: 'Tie paši dati, cits tonis' }).click();
  await saved(page, () => page.getByRole('radio', { name: /Dažādība un jaunais/ }).click());
  await expect(page.getByRole('radio', { name: /Dažādība un jaunais/ })).toHaveAttribute('aria-checked', 'true');
  await saved(page, () => page.getByRole('radio', { name: /Pēc mana profila/ }).click());
});

test('export my data and delete the account', async ({ page, request }) => {
  const email = uniqueEmail('gdpr');
  await signIn(page, email);
  await page.getByTestId('name-input').fill('Pēteris');
  await page.getByTestId('basics-next').click();
  await page.getByTestId('devices-later').click();
  await page.getByTestId('goals-next').click();
  await page.getByTestId('skip-test').click();
  await page.getByTestId('ai-consent-no').click();
  await page.getByRole('button', { name: 'Mans profils' }).click();

  // The export downloads a JSON file straight from the single-use link.
  const [res, download] = await Promise.all([
    page.waitForResponse((r) => r.url().endsWith('/v1/me/export') && r.request().method() === 'POST'),
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Eksportēt manus datus' }).click(),
  ]);
  const fs = await import('node:fs/promises');
  const content = await fs.readFile((await download.path())!, 'utf8');
  expect(content).toContain(email);
  // The link is single use
  const { downloadUrl } = await res.json();
  expect((await request.get(downloadUrl)).status()).toBe(410);

  await page.getByRole('button', { name: 'Dzēst visus datus un kontu' }).click();
  await page.getByRole('button', { name: 'Dzēst visu', exact: true }).click();
  await expect(page.getByTestId('welcome')).toBeVisible();

  // Signing in again with the same e-mail starts from scratch
  await signIn(page, email);
  await expect(page.getByText('Pastāsti par sevi')).toBeVisible();
});

test('logout returns to the welcome screen', async ({ page }) => {
  await signIn(page, 'ilze@piemers.lv');
  await page.getByRole('button', { name: 'Mans profils' }).click();
  await page.getByRole('button', { name: 'Iziet no konta' }).click();
  await expect(page.getByTestId('welcome')).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('welcome')).toBeVisible();
});

test('an account under 18 sees only export, delete and sign out', async ({ page }) => {
  // Such an account can no longer be made, so the server's answer is changed on the way.
  const age = 16;
  await page.route('**/v1/me', async (route) => {
    if (route.request().method() !== 'GET') return route.continue();
    const res = await route.fetch();
    const me = await res.json();
    await route.fulfill({ response: res, json: { ...me, profile: { ...me.profile, age } } });
  });
  await signIn(page, 'ilze@piemers.lv');
  await expect(page.getByTestId('adults-only')).toBeVisible();
  await expect(page.getByTestId('adults-export')).toBeVisible();
  await expect(page.getByTestId('adults-delete')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Mans profils' })).toHaveCount(0);
  await page.getByTestId('adults-logout').click();
  await expect(page.getByTestId('adults-only')).toHaveCount(0);
  await expect(page.getByTestId('welcome')).toBeVisible();
});
