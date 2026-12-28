import path from 'node:path';

import { expect, test } from '@playwright/test';

import { signIn } from './helpers';

const PHOTO = path.join(__dirname, 'fixtures', 'meal.jpg');

test.describe.configure({ mode: 'serial' });

test('home shows the seeded sample day', async ({ page }) => {
  await signIn(page, 'ilze@piemers.lv');
  const home = page.getByTestId('home');
  await expect(home).toBeVisible();
  // Three equal rings: food, water, sleep.
  await expect(page.getByTestId('kcal-value')).toHaveText('1 480');
  await expect(home.getByText('no 1 750 kcal')).toBeVisible();
  await expect(page.getByTestId('sleep-total')).toHaveText('6 h 40');
  await expect(page.getByTestId('kcal-left')).toHaveText('Vēl 270 kcal šodien');
  await expect(home.getByText('68 / 110 g')).toBeVisible();
  // The day view keeps three macros; fibre and calcium are on Uzturs.
  await expect(home.getByLabel(/^Olbaltumvielas: 68 \/ 110 g/)).toBeVisible();
  // Neutral fact, never a streak.
  await expect(page.getByTestId('week-logged')).toHaveText(/^Šonedēļ maltītes pierakstītas \d no 7 dienām$/);
  await expect(page.getByTestId('water-total')).toContainText('1,2 l');
  await expect(page.getByTestId('steps-row')).toContainText('6 430 no 8 000');
  await expect(home.getByText('Dati no Health Connect').first()).toBeVisible();

  // Water: one tap adds a glass, and it persists
  await page.getByTestId('water-add').click();
  await expect(page.getByTestId('water-total')).toContainText('1,45 l');
  await expect(page.getByTestId('toast')).toHaveText('Pierakstīts');
  await page.reload();
  await expect(page.getByTestId('water-total')).toContainText('1,45 l');

  // Tip actions
  await expect(page.getByTestId('tip-card')).toBeVisible();
  // Compare the tip's own text: the card also changes while the button says "Meklēju…", before the new tip is there.
  const before = await page.getByTestId('tip-body').innerText();
  await page.getByRole('button', { name: 'Cits ieteikums' }).click();
  await expect(page.getByTestId('tip-body')).not.toHaveText(before);
  // One action per tip ("+250 ml" on a water tip, else "Labi, pamēģināšu"), and the tone it is written in.
  await expect(page.getByTestId('tip-tone')).toHaveText(/^Tavā stilā: /);
  const card = page.getByTestId('tip-card');
  const glass = card.getByRole('button', { name: 'Pievienot 250 ml' });
  const tryIt = card.getByRole('button', { name: 'Labi, pamēģināšu' });
  const other = card.getByRole('button', { name: 'Cits ieteikums' });
  const body = page.getByTestId('tip-body');
  for (let i = 0; i < 8 && !(await glass.isVisible()); i++) {
    const now = await body.innerText();
    await other.click();
    await expect(body).not.toHaveText(now);
  }

  // The glass a water tip suggests is logged, and the focus moves on to something else by itself.
  const waterTip = await body.innerText();
  await glass.click();
  await expect(page.getByTestId('water-total')).toContainText('1,7 l');
  await expect(body).not.toHaveText(waterTip);
  await expect(glass).toBeHidden();

  // Any other tip is accepted, and stays until it is done.
  await tryIt.click();
  await expect(page.getByText('Pieņemts')).toBeVisible();

  // The macros open Food on today, even when an earlier day was left open there.
  await page.getByRole('tab', { name: 'Uzturs' }).click();
  await page.getByRole('button', { name: 'Iepriekšējā diena' }).click();
  await expect(page.getByTestId('day-label')).not.toHaveText('Šodien');
  await page.getByRole('tab', { name: 'Šodiena' }).click();
  await page.getByRole('link', { name: /^Olbaltumvielas: / }).click();
  await expect(page.getByTestId('day-label')).toHaveText('Šodien');
});

test('log a meal from a photo with portion changes', async ({ page }) => {
  await signIn(page, 'ilze@piemers.lv');
  await page.getByRole('tab', { name: 'Uzturs' }).click();
  await expect(page.getByTestId('log-kcal')).toContainText('1 480');
  // Calcium is estimated from the foods and marked as such.
  await expect(page.getByLabel(/^Kalcijs, aptuveni: \d[\d ]* no 950 miligramiem/)).toBeVisible();

  await page.getByRole('button', { name: 'Foto', exact: true }).click();
  await expect(page.getByTestId('quota-label')).toContainText('no 3 analīzēm');
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByTestId('gallery').click()]);
  await chooser.setFiles(PHOTO);
  await expect(page.getByTestId('analyzing')).toBeVisible();
  await page.getByTestId('see-result').click({ timeout: 30_000 });

  await expect(page.getByTestId('result')).toBeVisible();
  await expect(page.getByText(/Atpazinu \d+ produkt/)).toBeVisible();
  const totalBefore = await page.getByTestId('result-total').innerText();
  // Clarify the uncertain sauce
  await page.getByRole('button', { name: 'Bez mērces' }).click();
  await expect(page.getByTestId('result-total')).not.toHaveText(totalBefore);
  // Portion slider: the range is fixed from the estimate (150 g → 0–300 g). Dragging to the end
  // again and again must stay at 300 g (the range used to grow with every drag: 180 g → millions).
  const slider = page.getByTestId('portion-slider').first();
  const box = (await slider.boundingBox())!;
  const y = box.y + box.height / 2;
  for (let i = 0; i < 3; i++) {
    await page.mouse.move(box.x + box.width * 0.5, y);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width - 1, y, { steps: 8 });
    await page.mouse.up();
  }
  await expect(page.getByText(/^300 g · /)).toBeVisible();
  await expect(page.getByTestId('result-total')).not.toContainText(/\d{2} \d{3} \d{3}/);
  // Fine control: + stays at the end of the range, − takes 10 g off.
  await page.getByRole('button', { name: 'Vairāk: Vistas krūtiņa, +10 g' }).click();
  await expect(page.getByText(/^300 g · /)).toBeVisible();
  await page.getByRole('button', { name: 'Mazāk: Vistas krūtiņa, −10 g' }).click();
  await expect(page.getByText(/^290 g · /)).toBeVisible();
  // Remove one item
  await page.getByRole('button', { name: /Noņemt: Salāti/ }).click();
  await page.getByTestId('save-meal').click();

  await expect(page.getByTestId('food-log')).toBeVisible();
  await expect(page.getByTestId('log-kcal')).not.toContainText('1 480 /');
});

test('type a whole list, take one food out, change amounts and save', async ({ page }) => {
  await signIn(page, 'ilze@piemers.lv');
  await page.getByRole('tab', { name: 'Uzturs' }).click();
  const kcalBefore = await page.getByTestId('log-kcal').innerText();
  await page.getByRole('button', { name: 'Citādi' }).click();
  // Commas, a new line, English words and a typo in one go.
  await page.getByTestId('food-text').fill('2 eggs, 2 bacons, cucamber\ncacao');
  await expect(page.getByText(/Bekons, cepts/)).toBeVisible();
  await expect(page.getByText(/4 produkti/)).toBeVisible();
  await page.getByRole('button', { name: 'Noņemt: Gurķis' }).click();
  await expect(page.getByText(/3 produkti/)).toBeVisible();

  // Same list on the result screen, with a slider per food
  await page.getByTestId('adjust-parsed').click();
  await expect(page.getByTestId('result')).toBeVisible();
  await expect(page.getByText('Kakao ar pienu')).toBeVisible();
  await expect(page.getByText('Gurķis')).toHaveCount(0);

  // Back returns to the sheet with the text, and the food taken out stays out
  await page.getByRole('button', { name: 'Atpakaļ', exact: true }).click();
  await expect(page.getByTestId('food-text')).toHaveValue(/2 bacons/);
  await expect(page.getByText(/3 produkti/)).toBeVisible();
  await page.getByTestId('adjust-parsed').click();
  await expect(page.getByTestId('result')).toBeVisible();
  await page.getByTestId('save-meal').click();
  await expect(page.getByTestId('food-log')).toBeVisible();
  await expect(page.getByTestId('log-kcal')).not.toHaveText(kcalBefore);

  const card = page.getByRole('button', { name: /kcal$/ }).filter({ hasText: /bekons, cepts/i }).first();
  await card.click();
  const block = page.getByTestId('meal-block').filter({ hasText: 'Bekons, cepts' });
  await block.getByRole('button', { name: 'Dzēst maltīti' }).click();
  await page.getByRole('button', { name: 'Dzēst', exact: true }).click();
  await expect(page.getByTestId('log-kcal')).toHaveText(kcalBefore);
});

test('add a meal by text and delete it again', async ({ page }) => {
  await signIn(page, 'ilze@piemers.lv');
  await page.getByRole('tab', { name: 'Uzturs' }).click();
  const kcalBefore = await page.getByTestId('log-kcal').innerText();
  await page.getByRole('button', { name: 'Citādi' }).click();
  // Breakfast first, then straight on to lunch without leaving the sheet.
  await page.getByRole('radio', { name: 'Brokastis' }).click();
  await page.getByTestId('food-text').fill('2 olas un maize');
  await expect(page.getByText(/Olas/)).toBeVisible();
  await page.getByTestId('add-parsed').click();
  await expect(page.getByTestId('food-added')).toContainText('Brokastis');
  await expect(page.getByRole('radio', { name: 'Pusdienas' })).toBeChecked();
  await expect(page.getByTestId('food-text')).toHaveValue('');
  await page.getByTestId('food-text').fill('ābols');
  await expect(page.getByText(/Ābols/)).toBeVisible();
  await page.getByTestId('add-parsed').click();
  await expect(page.getByTestId('food-added')).toContainText('Pusdienas');
  // Lunch was a mistake: undo it.
  await page.getByRole('button', { name: 'Atsaukt: Pusdienas' }).click();
  await expect(page.getByTestId('food-added')).not.toContainText('Pusdienas');
  await page.getByTestId('food-done').click();
  await expect(page.getByTestId('log-kcal')).not.toHaveText(kcalBefore);

  // Open the newest meal and delete it
  const card = page.getByRole('button', { name: /kcal$/ }).filter({ hasText: /olas, vārītas/i }).first();
  await card.click();
  const block = page.getByTestId('meal-block').filter({ hasText: 'Olas, vārītas' });
  await block.getByRole('button', { name: 'Dzēst maltīti' }).click();
  await page.getByRole('button', { name: 'Dzēst', exact: true }).click();
  await expect(page.getByTestId('log-kcal')).toHaveText(kcalBefore);
});

test('trends show the last 7 days', async ({ page }) => {
  await signIn(page, 'ilze@piemers.lv');
  await page.getByRole('tab', { name: 'Uzturs' }).click();
  await page.getByRole('link', { name: 'Tendences' }).click();
  await expect(page.getByTestId('trends')).toBeVisible();
  await expect(page.getByText('Pēdējās 7 dienas')).toBeVisible();
  await expect(page.getByText(/mērķis 1\s750/)).toBeVisible();
  await expect(page.getByText(/vidēji/).first()).toBeVisible();
});

test('fill in a missed day with one box per meal', async ({ page }) => {
  await signIn(page, 'ilze@piemers.lv');
  await page.getByRole('tab', { name: 'Uzturs' }).click();
  await page.getByRole('button', { name: 'Iepriekšējā diena' }).click();
  await expect(page.getByTestId('day-label')).toHaveText('Vakar');
  const kcalBefore = await page.getByTestId('log-kcal').innerText();
  await page.getByTestId('add-past-day').click();
  // An earlier day opens as the whole day, on that day.
  await expect(page.getByRole('radio', { name: 'Visa diena' })).toBeChecked();
  await expect(page.getByRole('radio', { name: 'Vakar' })).toBeChecked();
  // No meal names to type: each box is its meal.
  await page.getByTestId('food-text-breakfast').fill('2 olas un maize');
  await page.getByTestId('food-text-dinner').fill('ābols');
  await expect(page.getByTestId('food-rows-breakfast')).toContainText('Olas');
  await expect(page.getByTestId('food-rows-dinner')).toContainText('Ābols');
  await expect(page.getByTestId('add-parsed')).toContainText('Pievienot 2 maltītes');
  await expect(page.getByTestId('add-parsed')).toContainText('Vakar');
  await page.getByTestId('add-parsed').click();
  await expect(page.getByTestId('food-added')).toContainText('Brokastis · Vakar');
  await expect(page.getByTestId('food-added')).toContainText('Vakariņas · Vakar');
  // Undone and written again in the same words: it is saved again.
  await page.getByRole('button', { name: 'Atsaukt: Vakariņas' }).click();
  await expect(page.getByTestId('food-added')).not.toContainText('Vakariņas');
  await page.getByRole('button', { name: 'Atsaukt: Brokastis' }).click();
  await expect(page.getByTestId('food-added')).toHaveCount(0);
  await page.getByTestId('food-text-breakfast').fill('2 olas un maize');
  await page.getByTestId('food-text-dinner').fill('ābols');
  await expect(page.getByTestId('add-parsed')).toContainText('Pievienot 2 maltītes');
  await page.getByTestId('add-parsed').click();
  await expect(page.getByTestId('food-added')).toContainText('Vakariņas · Vakar');
  await page.getByTestId('food-done').click();
  await expect(page.getByTestId('day-label')).toHaveText('Vakar');
  await expect(page.getByTestId('log-kcal')).not.toHaveText(kcalBefore);
});
