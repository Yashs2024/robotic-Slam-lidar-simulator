import { test, expect } from '@playwright/test';

const homepage = process.env.DEMO_URL || 'http://localhost:5173/';

for (const engine of ['nexus', 'slam', 'hive']) {
  test(`Homepage opens ${engine} as a guest`, async ({ page }) => {
    await page.goto(homepage);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('VectraSim');
    await page.getByRole('link', { name: 'Launch ' + engine.toUpperCase() }).click();
    await expect(page).toHaveURL(new RegExp('/' + engine + '\\.html$'));
    const session = await page.evaluate(() =>
      JSON.parse(sessionStorage.getItem('vectrasim_session'))
    );
    expect(session.isGuest).toBe(true);
    await page.goto(homepage);
    await expect(page.getByRole('link', { name: 'Try the arm demo' })).toBeVisible();
    await expect(page.locator('#hub-overlay')).not.toHaveClass(/open/);
  });
}

test('Optional account and hub entry points remain accessible', async ({ page }) => {
  await page.goto(homepage);
  await page.getByRole('button', {name:'Sign in', exact:true}).click();
  await expect(page.locator('#login-overlay')).toHaveClass(/open/);
  await page.locator('#tab-signup').click();
  await expect(page.locator('#su-name')).toBeVisible();
  await page.locator('#login-close-btn').click();
  await page.goto(new URL('#hub', homepage).href);
  await page.reload();
  await expect(page.locator('#hub-overlay')).toHaveClass(/open/);
});
