import { expect, test } from '@playwright/test';

import { uniqueEmail } from './helpers';

// The rest of the suite runs in Latvian (see playwright.config.ts). Here: a fresh install,
// which starts in English, and the language switch.
test.use({ storageState: { cookies: [], origins: [] } });

test('English is the default; the language is chosen on the welcome screen', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('Your whole day — in one view')).toBeVisible();

  await page.getByTestId('welcome-lang-lv').click();
  await expect(page.getByText('Visa tava diena — vienā skatā')).toBeVisible();
  // The choice survives a reload.
  await page.reload();
  await expect(page.getByText('Visa tava diena — vienā skatā')).toBeVisible();

  await page.getByTestId('welcome-lang-en').click();
  await expect(page.getByText('Your whole day — in one view')).toBeVisible();
});

test('onboarding in English with the 10-statement test, then a switch to Latvian under Me', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('welcome-start').click();
  await page.getByTestId('email-open').click();
  await page.getByTestId('email-input').fill(uniqueEmail('en'));
  await page.getByTestId('email-send').click();
  await page.getByTestId('dev-open-link').click();

  await expect(page.getByText('Tell us about yourself')).toBeVisible();
  await page.getByTestId('name-input').fill('Emma');
  await page.getByTestId('basics-next').click();
  await page.getByTestId('devices-later').click();
  // Targets, including the active energy the day should hold, with the disclaimer.
  await expect(page.getByText('Active calories')).toBeVisible();
  await page.getByTestId('goals-next').click();

  await page.getByRole('checkbox', { name: /I allow my result/ }).click();
  await page.getByTestId('start-test').click();
  for (let i = 0; i < 10; i++) {
    await expect(page.getByText(`${i + 1} of 10`)).toBeVisible();
    await page.getByRole('radio', { name: i % 2 ? 'Agree' : 'Strongly agree', exact: true }).click();
    if (i < 9) await page.getByTestId('test-next').click();
  }
  await page.getByTestId('test-finish').click();
  await expect(page.getByTestId('style-name')).not.toBeEmpty();
  await expect(page.getByText('This is not a clinical or diagnostic test.', { exact: false })).toBeVisible();
  await page.getByTestId('start-app').click();
  await page.getByTestId('ai-consent-yes').click();

  // Today, in English: tabs, and a tip written by the server in English.
  await expect(page.getByTestId('home')).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Food' })).toBeVisible();
  const tip = await page.getByTestId('tip-body').innerText();
  expect(tip).not.toMatch(/[āčēģīķļņšūž]/i);

  // Move shows the active energy target.
  await page.getByRole('tab', { name: 'Move' }).click();
  await expect(page.getByTestId('active-energy')).toContainText('kcal');
  await expect(page.getByTestId('active-energy')).toContainText('Active energy today');

  // Me → Language: switch to Latvian and stay on Me.
  await page.getByRole('button', { name: 'My profile' }).click();
  await expect(page.getByTestId('me')).toBeVisible();
  await page.getByTestId('lang-picker-lv').click();
  await expect(page.getByTestId('me')).toBeVisible();
  await expect(page.getByText('Valoda', { exact: true })).toBeVisible();
  await expect(page.getByText('Atgādinājumi', { exact: true })).toBeVisible();
});
