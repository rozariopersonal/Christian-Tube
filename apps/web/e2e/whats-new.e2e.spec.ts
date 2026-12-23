import { expect, test } from '@playwright/test';

test('shows updates since the last seen version and can open release history', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('last_seen_whats_new_version', '2.4.8');
  });
  await page.route(/\/whats_new\.json(?:\?|$)/, (route) => route.fulfill({
    headers: { 'access-control-allow-origin': '*' },
    json: {
      releases: [
        { version: '2.5.0', showOnUpdate: true, items: [
          { id: 'reader', badge: 'new', title: 'Reading controls', summary: 'Choose your reading view.',
            detail: 'Choose how passages appear in the reader settings.' },
        ] },
        { version: '2.4.9', showOnUpdate: true, items: [
          { id: 'audio', badge: 'fix', title: 'Audio lookup', summary: 'Find saved audio.' },
        ] },
        { version: '2.4.8', showOnUpdate: true, items: [
          { id: 'old', badge: 'improved', title: 'Earlier update', summary: '' },
        ] },
      ],
    },
  }));
  await page.setViewportSize({ width: 840, height: 800 });
  await page.goto('/whats-new');
  await expect(page.getByText('Reading controls')).toBeVisible();
  await expect(page.getByText('Audio lookup')).toBeVisible();
  await expect(page.getByText('Earlier update')).toBeHidden();
  await expect(page).toHaveScreenshot('whats-new-840.png', { maxDiffPixelRatio: 0.02 });
  await page.getByRole('button', { name: 'Show release history' }).click();
  await expect(page.getByText('Earlier update')).toBeVisible();
  await page.getByRole('button', { name: 'Show recent updates' }).click();
  await expect(page.getByText('Earlier update')).toBeHidden();
});
