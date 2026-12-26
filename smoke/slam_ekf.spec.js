import { test, expect } from '@playwright/test';

test('SLAM Studio: verify EKF sensor fusion, 2-sigma covariance ellipse, replay, and HUD stats', async ({ page }) => {
  test.setTimeout(60000);
  const errors = [];
  page.on('console', msg => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', err => errors.push(err.message));

  await page.addInitScript(() => {
    window.sessionStorage.setItem('vectrasim_session', JSON.stringify({
      id: 'e2e-slam-test-user',
      email: 'test@vectrasim.edu',
      name: 'Guest',
      isGuest: true,
      ts: Date.now()
    }));
  });

  await page.goto('http://localhost:5173/slam.html');
  await page.waitForFunction(() => Boolean(window._slamStudio), { timeout: 20000 });

  // Switch left inspector to SENSOR tab to expose EKF & 2σ ellipse toggles
  await page.click('.tab-btn[data-tab="left-sensor"]');
  const chkEKF = page.locator('#chk-ekf');
  const chkEllipse = page.locator('#chk-ellipse');
  await expect(chkEKF).toBeAttached();
  await expect(chkEllipse).toBeAttached();
  await expect(chkEKF).toBeChecked();
  await expect(chkEllipse).toBeChecked();

  // Verify live HUD status and telemetry card
  await expect(page.locator('#status-pill-text')).toHaveText('LIVE');
  const ekfHud = page.locator('.ekf-hud');
  await expect(ekfHud).toBeVisible();

  // Focus viewport and drive robot forward with W
  const initialPose = await page.locator('#pose-true').textContent();
  await page.locator('#canvas-area canvas').click();
  await page.keyboard.down('w');
  await page.waitForTimeout(1600);
  await page.keyboard.up('w');
  await page.waitForTimeout(400);

  const movedPose = await page.locator('#pose-true').textContent();
  const ekfHudText = await ekfHud.textContent();
  console.log(`[SLAM Studio EKF Test] Pose: ${initialPose} -> ${movedPose} | HUD: ${ekfHudText?.replace(/\s+/g, ' ').trim()}`);
  expect(movedPose).not.toBe(initialPose);
  expect(ekfHudText).toContain('±');

  // Toggle 2σ ellipse and EKF checkboxes and verify UI state updates
  await chkEllipse.uncheck();
  await expect(chkEllipse).not.toBeChecked();
  await chkEllipse.check();
  await expect(chkEllipse).toBeChecked();

  await chkEKF.uncheck();
  await expect(chkEKF).not.toBeChecked();
  await expect(ekfHud).toContainText('BYPASSED');
  await chkEKF.check();
  await expect(chkEKF).toBeChecked();

  // Switch back to RUN tab and verify deterministic 3.0 m replay benchmark
  await page.click('.tab-btn[data-tab="left-run"]');
  await page.click('#replay');
  await expect(page.locator('#replay-result')).toContainText('0.0870 m');
  await expect(page.locator('#replay-result')).toContainText('0.0113 m');

  // Verify Pause / Resume transport button
  await page.click('#btnStartStop');
  await expect(page.locator('#status-pill-text')).toHaveText('PAUSED');
  await page.click('#btnStartStop');
  await expect(page.locator('#status-pill-text')).toHaveText('LIVE');

  // Ensure zero runtime exceptions occurred
  const criticalErrors = errors.filter(e => !e.includes('ERR_NAME_NOT_RESOLVED') && !e.includes('Failed to fetch'));
  expect(criticalErrors).toHaveLength(0);
});
