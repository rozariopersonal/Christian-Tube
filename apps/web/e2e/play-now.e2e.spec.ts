import { expect, test } from '@playwright/test';

test('cancels autoplay and consumes Play Now only after loading the queued video', async ({ page }) => {
  const video = {
    id: 'current',
    title: 'Current sermon',
    channelId: 'sermons',
    channelTitle: 'Sermons',
    duration: '10:00',
    publishedAt: '2026-10-02T10:00:00Z',
    streamUrl: 'data:video/mp4;base64,',
    type: 'VIDEO',
  };
  const next = { ...video, id: 'next', title: 'Queued sermon' };
  let navigationToNext = 0;
  let releaseVideo!: () => void;
  const pendingVideo = new Promise<void>((resolve) => {
    releaseVideo = resolve;
  });
  await page.route('http://127.0.0.1:3000/api/**', async (route) => {
    const { pathname, searchParams } = new URL(route.request().url());
    if (pathname === '/api/videos/next') {
      if (++navigationToNext > 1) await pendingVideo;
      return route.fulfill({ json: next });
    }
    if (pathname === '/api/videos/current') return route.fulfill({ json: video });
    if (pathname === '/api/videos') {
      return route.fulfill({ json: { videos: searchParams.get('type') === 'SHORT' ? [] : [video] } });
    }
    if (pathname.endsWith('/channel-position')) {
      return route.fulfill({ json: { newer: 0, older: 0 } });
    }
    return route.fulfill({ json: [] });
  });

  await page.goto('/watch/next');
  await expect(page.getByRole('heading', { name: next.title, exact: true })).toBeVisible();
  await page.getByRole('button', { name: /Queue$/ }).click();
  await page.getByRole('banner').getByRole('link', { name: 'Home', exact: true }).click();
  await page.getByText(video.title, { exact: true }).click();
  await expect(page.getByRole('heading', { name: video.title, exact: true })).toBeVisible();

  const autoplay = page.getByRole('switch', { name: 'Autoplay' });
  const playNow = page.getByRole('button', { name: 'Play Now', exact: true });
  const queue = page.getByRole('heading', { name: 'Queue (1)', exact: true });
  const player = page.locator('video.native-video');
  await player.dispatchEvent('loadedmetadata');
  await autoplay.check();
  await player.dispatchEvent('ended');
  await expect(playNow).toBeVisible();
  await autoplay.uncheck();
  await expect(playNow).toBeHidden();
  await expect(queue).toBeVisible();

  await autoplay.check();
  await player.dispatchEvent('ended');
  try {
    await playNow.click();
    await expect(page).toHaveURL(/\/watch\/next$/);
    await expect(queue).toBeVisible();
  } finally {
    releaseVideo();
  }
  await expect(page.getByRole('heading', { name: next.title, exact: true })).toBeVisible();
  await expect(queue).toBeHidden();
});
