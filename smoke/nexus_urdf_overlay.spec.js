import { test, expect } from '@playwright/test';

const URL = 'http://127.0.0.1:5173/nexus.html';

test.describe('NEXUS URDF + manipulability overlay', () => {
  test('renders bridge controls, exports URDF modal, toggles overlay without errors', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

    // Seed a guest session (guest-mode contract: no login gate) so nexus.html auth guard passes
    await page.addInitScript(() => {
      sessionStorage.setItem('vectrasim_session', JSON.stringify({
        id: 'guest-e2e-' + Date.now(),
        isGuest: true,
        email: 'guest@vectrasim.local',
        name: 'Guest'
      }));
    });

    await page.goto(URL, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.scene && window.linkDefs && window.jointNodes, null, { timeout: 25000 });

    // The controls live in the "DH Edit" subtab (below the DH table); activate it first
    const subDhedit = page.locator('#subtab-btn-dhedit');
    if (await subDhedit.count()) { await subDhedit.click(); await page.waitForTimeout(200); }

    await expect(page.locator('#btn-export-urdf')).toBeVisible();
    await expect(page.locator('#chk-singularity-overlay')).toBeVisible();

    // Export URDF -> modal opens with valid XML
    await page.locator('#btn-export-urdf').click();
    await expect(page.locator('#nx-urdf-modal-root')).toBeVisible({ timeout: 5000 });
    const xmlText = await page.locator('#nx-urdf-modal-root .nx-urdf-pre').textContent();
    expect(xmlText).toContain('<robot');
    expect(xmlText).toContain('</robot>');
    expect(xmlText).toContain('prismatic');
    await page.locator('#nx-urdf-modal-root .nx-urdf-close').click();

    // Toggle overlay on -> Three.js object added and visible
    await page.locator('#chk-singularity-overlay').check();
    await page.waitForFunction(() => {
      const o = window.scene.getObjectByName('singularityOverlay');
      return o && o.visible;
    }, null, { timeout: 5000 });

    const stats = await page.evaluate(() => {
      const o = window.scene.getObjectByName('singularityOverlay');
      return { exists: !!o, visible: o ? o.visible : false, pos: o ? o.position.toArray() : null };
    });
    expect(stats.exists).toBe(true);
    expect(stats.visible).toBe(true);
    expect(stats.pos.every((n) => Number.isFinite(n))).toBe(true);

    // Uncheck -> overlay hidden
    await page.locator('#chk-singularity-overlay').uncheck();
    await page.waitForFunction(() => {
      const o = window.scene.getObjectByName('singularityOverlay');
      return o && !o.visible;
    }, null, { timeout: 5000 });

    expect(errors.filter((e) => !e.includes('favicon') && !e.includes('font'))).toEqual([]);
  });
});
