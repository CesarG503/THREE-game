import { test, expect } from '@playwright/test';

// The real DeathScreen on a phone-size viewport, without the game around it.
const page_html = `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"></head>
<body style="margin:0;background:#123">
<script type="module">
import { DeathScreen } from '/src/client/ui/DeathScreen.ts';
import { normalizeDeathScreenElements } from '/src/client/types/experienceMode.types.ts';
const elements = normalizeDeathScreenElements([
  { id: 'title', type: 'title', content: 'ELIMINADO', x: 50, y: 18, width: 80, height: 10,
    keyframes: [{ time: 0, opacity: 0, y: -6 }, { time: 400, opacity: 1, y: 0, easing: 'easeOutCubic' }] },
  { id: 'edge', type: 'badge', content: 'FUERA DEL BORDE', x: 99, y: 2, width: 60, height: 6, anchor: 'top-left' },
  { id: 'card', type: 'killer_card', x: 50, y: 38, width: 90, height: 10 },
  { id: 'feed', type: 'killfeed', x: 50, y: 52, width: 90, height: 8 },
  { id: 'ring', type: 'radial_timer', content: '{countdown}', x: 50, y: 68, width: 20, height: 10 },
  { id: 'bar', type: 'progress_bar', x: 50, y: 80, width: 80, height: 2 },
  { id: 'place', type: 'placement', content: 'PUESTO FINAL', x: 50, y: 90, width: 30, height: 8 },
]);
const deathScreen = { enabled: true, version: 2, title: 'ELIMINADO', message: '', accentColor: '#ff3b47',
  background: { type: 'color', color: 'rgba(0,0,0,0.4)' }, elements, buttons: [] };
const mode = { id: 'e2e', name: 'E2E', respawnDelay: 3, respawns: -1, deathScreen };
window.screen_ = new DeathScreen();
window.screen_.show({
  cause: 'damage', willRespawn: true, respawnDelay: 3, remainingRespawns: -1, activeMode: mode,
  context: { cause: 'damage', killerName: 'Sombra_<b>7</b>', killerWeapon: 'Rifle', killerClan: 'NOX', isHeadshot: true, distance: 42.4, placement: 4, verified: true },
});
window.ready = true;
</script></body></html>`;

test.use({ viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true });

test.beforeEach(async ({ page }) => {
  page.on('pageerror', (err) => console.log('PAGE ERROR:', err.message));
  await page.route('**/death-hud-e2e', (route) => route.fulfill({ contentType: 'text/html', body: page_html }));
  await page.goto('/death-hud-e2e');
  await page.waitForFunction(() => (window as any).ready === true);
});

test('every element stays inside a phone screen', async ({ page }) => {
  await page.waitForTimeout(600);
  const outside = await page.evaluate(() => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    return Array.from(document.querySelectorAll<HTMLElement>('#viper-death-visual-viewport .viper-death-element'))
      .map((el) => ({ id: el.dataset.elementId, r: el.getBoundingClientRect() }))
      .filter(({ r }) => r.left < -1 || r.top < -1 || r.right > vw + 1 || r.bottom > vh + 1)
      .map(({ id }) => id);
  });
  expect(outside).toEqual([]);
});

test('widgets show real data and follow the countdown', async ({ page }) => {
  await expect(page.locator('.viper-death-killer-name')).toHaveText('[NOX] Sombra_<b>7</b>'); // text, never HTML
  await expect(page.locator('.viper-death-killfeed-row').first()).toContainText('Rifle');
  await expect(page.locator('.viper-death-placement-number')).toHaveText('#4');
  const width = () => page.locator('.viper-death-progress-fill').evaluate((el) => parseFloat((el as HTMLElement).style.width));
  const first = await width();
  await page.waitForTimeout(1200);
  const later = await width();
  expect(later).toBeGreaterThan(first);
  await expect(page.locator('.viper-death-radial-text')).not.toHaveText('');
  await page.waitForTimeout(2200);
  expect(await width()).toBe(100);
  await expect(page.locator('.viper-death-radial-text')).toHaveText('✓');
});

test('hand-made keyframes play to the end', async ({ page }) => {
  await page.waitForTimeout(700);
  const opacity = await page.locator('[data-element-id="title"]').evaluate((el) => Number((el as HTMLElement).style.opacity));
  expect(opacity).toBeCloseTo(1, 2);
});
