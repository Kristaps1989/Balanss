import { expect, test } from '@playwright/test';

import { API, apiToken, saved, signIn, uniqueEmail } from './helpers';

test.describe.configure({ mode: 'serial' });

test('Pro test mode: switched on in the profile, opens the report, switched off again', async ({ page, request }) => {
  const token = await apiToken(request, 'ilze@piemers.lv');
  try {
    await signIn(page, 'ilze@piemers.lv');
    await page.getByRole('button', { name: 'Mans profils' }).click();
    const toggle = page.getByTestId('pro-test-toggle');
    await expect(toggle).toHaveAttribute('aria-checked', 'false');
    await saved(page, () => toggle.click());
    await expect(toggle).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByTestId('pro-banner')).toHaveCount(0);

    // The profile leads to the tools, and the tools to the report.
    await page.getByRole('button', { name: /Tavi Pro rīki/ }).click();
    await expect(page.getByTestId('pro')).toContainText('bezmaksas izmēģinājumā līdz');
    await page.getByRole('button', { name: 'Tavs pārskats' }).click();
    const s = page.getByTestId('summary');
    await expect(s.getByTestId('report-averages')).toContainText('Kalcijs, aptuveni');
    await expect(s.getByTestId('report-helpers')).toContainText('Viegli pievienot no tā, ko jau ēd');
    await expect(s.getByTestId('report-foods')).toContainText('Piena produkti');
    await expect(s.getByTestId('report-foods')).toContainText('no 7 dienām');
    // Back from the recipes returns to the report.
    await s.getByRole('link', { name: /Receptes, kas der šodienai/ }).click();
    await expect(page.getByText('Receptes tavam mērķim')).toBeVisible();
    await page.goBack();
    await s.getByRole('radio', { name: '30 dienas' }).click();
    await expect(s.getByText('Tavas pēdējās 30 dienas')).toBeVisible();
    await expect(s.getByTestId('report-foods')).toContainText('no 28 dienām');

    await page.goto('/me');
    await saved(page, () => page.getByTestId('pro-test-toggle').click());
    await expect(page.getByTestId('pro-banner')).toBeVisible();
  } finally {
    await request.put(`${API}/v1/me/pro-test`, { headers: { Authorization: `Bearer ${token}` }, data: { enabled: false } });
  }
});

test('Pro page: the free test starts there too, and a new user is told what the report needs', async ({ page, request }) => {
  const email = uniqueEmail('protest');
  const auth = { Authorization: `Bearer ${await apiToken(request, email)}` };
  await request.put(`${API}/v1/me/profile`, { headers: auth, data: { firstName: 'Anna' } });
  await request.post(`${API}/v1/me/onboarding/complete`, { headers: auth });
  await request.put(`${API}/v1/me/ai`, { headers: auth, data: { enabled: false } });
  await signIn(page, email);
  await expect(page.getByTestId('home')).toBeVisible();
  await page.goto('/me/pro');
  await saved(page, () => page.getByTestId('pro-try').click());
  await expect(page.getByTestId('pro')).toContainText('bezmaksas izmēģinājumā līdz');
  await page.goto('/summary');
  await expect(page.getByTestId('report-wait')).toContainText('pēc 3 dienām');
  await expect(page.getByTestId('report-share')).toHaveCount(0);
  await expect(page.getByText('Viens mazs solis nākamnedēļ')).toHaveCount(0);
});
