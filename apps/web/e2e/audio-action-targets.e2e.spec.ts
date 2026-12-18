import { expect, test } from '@playwright/test';

for (const hasTouch of [false, true]) {
  test.describe(hasTouch ? 'coarse pointer' : 'fine pointer', () => {
    test.use({ hasTouch, viewport: { width: 320, height: 800 } });

    test('keeps Audio Library toolbar actions labelled and reachable', async ({ page }) => {
      await page.goto('/audio');
      await expect(page.getByRole('heading', { name: 'Audio Library' })).toBeVisible();
      const refresh = page.getByRole('button', { name: 'Refresh Library' });
      const submit = page.getByRole('link', { name: /^(Add|New)$/ });
      const target = hasTouch ? 48 : 40;

      for (const action of [refresh, submit]) {
        await expect(action).toHaveCSS('width', `${target}px`);
        await expect(action).toHaveCSS('height', `${target}px`);
        const bounds = await action.boundingBox();
        expect(bounds!.x).toBeGreaterThanOrEqual(0);
        expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(320);
      }
    });
  });
}
