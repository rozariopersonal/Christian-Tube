import { expect, Page, test } from '@playwright/test';

test('in-progress feed loads saved videos in one batch without refetching the feed', async ({ page }) => {
  await mockBackendAndCdn(page);
  const saved = {
    id: 'older-video', title: 'Older video in progress', channelId: 'ch1',
    channelTitle: 'Grace Fellowship', type: 'VIDEO', duration: '10:00',
    publishedAt: '2025-01-01T00:00:00Z',
  };
  await page.addInitScript((video) => {
    localStorage.setItem('ct_web_watch_history_v1', JSON.stringify([
      { video, progressSeconds: 60, durationSeconds: 600, watchedAt: Date.now() },
    ]));
  }, saved);
  let feedRequests = 0;
  let lookupRequests = 0;
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (request.method() === 'GET' && url.pathname === '/api/videos' &&
        url.searchParams.get('type') === 'VIDEO') feedRequests++;
  });
  await page.route(/\/api\/videos\/lookup$/, async (route) => {
    lookupRequests++;
    expect(route.request().postDataJSON().videoIds).toEqual(['older-video']);
    await route.fulfill({ json: [saved] });
  });
  await page.goto('/feed');
  await expect(page.getByText('Walking in the Light')).toBeVisible();
  const filter = page.getByRole('button', { name: 'In Progress' });
  await filter.click();
  await expect(page.getByText('Older video in progress')).toBeVisible();
  await filter.click();
  await expect(page.getByText('Walking in the Light')).toBeVisible();
  await filter.click();
  await expect(page.getByText('Older video in progress')).toBeVisible();
  expect(feedRequests).toBe(1);
  expect(lookupRequests).toBe(1);
});

async function mockBackendAndCdn(page: Page): Promise<void> {
  if (process.env['E2E_LIVE'] === '1') {
    return;
  }
  await page.route(/^https?:\/\/(christianapp-zjdh\.onrender\.com|127\.0\.0\.1:3000|localhost:3000)\//, async (route) => {
    const url = route.request().url();
    if (url.includes('/api/videos/v1')) {
      return route.fulfill({
        json: {
          id: 'v1',
          title: 'Walking in the Light',
          description: 'Sermon on 1 John 1.',
          channelId: 'ch1',
          channelTitle: 'Grace Fellowship',
          viewCount: 12500,
          publishedAt: '2026-10-01T10:00:00Z',
          duration: '42:10',
          isLive: false,
        },
      });
    }
    if (url.includes('/api/videos') && url.includes('type=SHORT')) {
      return route.fulfill({
        json: {
          videos: [
            {
              id: 'sh1',
              title: '60-Second Encouragement #short',
              channelId: 'ch1',
              channelTitle: 'Grace Fellowship',
              viewCount: 3400,
              publishedAt: '2026-10-02T10:00:00Z',
              duration: '0:58',
              isLive: false,
              type: 'SHORT',
            },
          ],
        },
      });
    }
    if (url.includes('/api/videos')) {
      return route.fulfill({
        json: {
          videos: [
            {
              id: 'v1',
              title: 'Walking in the Light',
              channelId: 'ch1',
              channelTitle: 'Grace Fellowship',
              viewCount: 12500,
              publishedAt: '2026-10-01T10:00:00Z',
              duration: '42:10',
              isLive: false,
              type: 'VIDEO',
            },
          ],
        },
      });
    }
    if (url.includes('/api/channels/subscriptions')) {
      return route.fulfill({ json: [] });
    }
    if (url.includes('/api/channels/ch1/subscribe')) {
      return route.fulfill({ json: { ok: true } });
    }
    if (url.includes('/api/channels/requests')) {
      return route.fulfill({ json: [] });
    }
    if (url.includes('/api/channels')) {
      return route.fulfill({
        json: [
          {
            id: 'ch1',
            title: 'Grace Fellowship',
            description: 'Verse by verse teaching.',
            avatarUrl: '',
            videoCount: 48,
            language: 'en',
          },
        ],
      });
    }
    if (url.includes('/api/audio/catalog')) {
      return route.fulfill({
        json: {
          data: [
            {
              id: 's1',
              title: 'Foundations of Faith',
              description: 'Core Christian teachings.',
              speaker: 'Zac Poonen',
              trackCount: 2,
              category: 'YouTube',
              channelId: 'ch1',
              language: 'en',
              tracks: [],
            },
          ],
        },
      });
    }
    if (url.includes('/api/audio/series/s1')) {
      return route.fulfill({
        json: {
          data: {
            id: 's1',
            title: 'Foundations of Faith',
            description: 'Core Christian teachings.',
            speaker: 'Zac Poonen',
            trackCount: 1,
            category: 'YouTube',
            channelId: 'ch1',
            language: 'en',
            tracks: [
              {
                id: 't1',
                title: 'Part 1: Repentance',
                seriesId: 's1',
                seriesTitle: 'Foundations of Faith',
                speaker: 'Zac Poonen',
                durationSeconds: 1800,
                audioUrl: 'https://example.com/audio.mp3',
              },
            ],
          },
        },
      });
    }
    return route.fulfill({ json: {} });
  });

  await page.route(/^https:\/\/(cdn\.jsdelivr\.net|raw\.githubusercontent\.com)\//, async (route) => {
    const url = route.request().url();
    if (url.includes('manifest.json')) {
      return route.fulfill({ json: { revision: 'rv_e2e' } });
    }
    if (url.includes('book_names.json')) return route.fulfill({ json: {} });
    if (url.includes('books.json')) {
      return route.fulfill({
        json: [{ bookNumber: 1, name: 'Genesis', chapters: 50 }],
      });
    }
    if (url.includes('/1/1.json')) {
      return route.fulfill({
        json: [
          {
            verse: 1,
            text: 'In the beginning God created the heavens and the earth.',
          },
          { verse: 2, text: 'The earth was formless and void.' },
        ],
      });
    }
    if (url.includes('/1/2.json')) {
      return route.fulfill({
        json: [
          {
            verse: 1,
            text: 'Thus the heavens and the earth were completed.',
          },
        ],
      });
    }
    if (url.includes('cross_references/GEN/1.json')) {
      return route.fulfill({
        json: [{ v: 1, refs: [{ bt: 'JHN', c: 1, v: 1 }] }],
      });
    }
    if (url.includes('books/catalog.json')) {
      return route.fulfill({
        json: [
          {
            id: 'book1',
            title: 'A Godly Family Life',
            author: 'Zac Poonen',
            subject: 'Family',
            lang: 'en',
          },
        ],
      });
    }
    if (url.includes('book1/toc.json')) {
      return route.fulfill({
        json: {
          id: 'book1',
          title: 'A Godly Family Life',
          author: 'Zac Poonen',
          chapters: [{ chapterIndex: 1, title: 'Introduction' }],
        },
      });
    }
    if (url.includes('book1/chapters/1.json')) {
      return route.fulfill({
        json: [
          { line: 1, text: 'Chapter Introduction', isHeading: true },
          { line: 2, text: 'Building a godly home.', isHeading: false },
        ],
      });
    }
    if (url.includes('articles/articles_index.json')) {
      return route.fulfill({
        json: [
          {
            id: 'art1',
            title: 'Walking in Humility',
            date: '2026-10-15',
            year: 2026,
            lang: 'en',
          },
        ],
      });
    }
    if (url.includes('articles/wftw/art1.json')) {
      return route.fulfill({
        json: {
          id: 'art1',
          title: 'Walking in Humility',
          date: '2026-10-15',
          author: 'Zac Poonen',
          lines: [{ line: 1, text: 'God gives grace to the humble.', isHeading: false }],
        },
      });
    }
    if (url.includes('words_feed/manifest.json')) {
      return route.fulfill({
        json: {
          totalItems: 1,
          topTopics: [{ slug: 'faith', name: 'faith', count: 10 }],
        },
      });
    }
    if (url.includes('words_feed/daily.json')) {
      return route.fulfill({
        json: [
          {
            dayOfYear: 1,
            bookNumber: 1,
            bookName: 'Genesis',
            chapter: 1,
            startVerse: 1,
            endVerse: 1,
            referenceLabel: 'Genesis 1:1',
            theme: 'God Creates',
          },
        ],
      });
    }
    return route.fulfill({ status: 404, body: 'Not found' });
  });

  await page.route('https://img.youtube.com/**', route => route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="480" height="360"><rect width="480" height="360" fill="#bcbcbc"/><rect x="160" y="135" width="160" height="90" rx="20" fill="#888"/><path d="M230 155 L230 205 L270 180Z" fill="white"/></svg>' }));
  await page.route('https://api.scripture.api.bible/**', (route) => route.abort());
  await page.route('https://api.youversion.com/**', (route) => route.abort());
}

test.describe('ChristianApp Web E2E', () => {
  for (const width of [320, 1024]) {
    test(`playlist sheets contain focus and dismiss at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 680 });
      await mockBackendAndCdn(page);
      await page.goto('/playlists');

      const trigger = page.getByRole('button', { name: /New Playlist/ }).first();
      await trigger.focus();
      await page.keyboard.press('Enter');

      const sheet = page.getByRole('dialog', { name: 'New Playlist' });
      await expect(sheet).toBeVisible();
      await expect(sheet.getByRole('button', { name: 'Close', exact: true })).toBeFocused();
      await expect(page.locator('html')).toHaveCSS('overflow', 'hidden');
      await page.keyboard.press('Shift+Tab');
      expect(await sheet.evaluate(dialog => dialog.contains(document.activeElement))).toBe(true);
      for (let i = 0; i < 8; i++) {
        await page.keyboard.press('Tab');
        expect(await sheet.evaluate(dialog =>
          dialog.contains(document.activeElement),
        )).toBe(true);
      }

      await page.keyboard.press('Escape');
      await expect(sheet).toHaveCount(0);
      await expect(trigger).toBeFocused();
      await expect(page.locator('html')).not.toHaveCSS('overflow', 'hidden');

      await page.keyboard.press('Enter');
      await expect(sheet).toBeVisible();
      const bounds = (await sheet.boundingBox())!;
      if (width < 600) {
        expect(Math.round(bounds.y + bounds.height)).toBe(680);
      } else {
        expect(bounds.width).toBeLessThanOrEqual(640);
        expect(Math.round(bounds.y + bounds.height / 2)).toBe(340);
      }
      // Use coordinates outside the panel to exercise the real native backdrop.
      await page.mouse.click(5, 5);
      await expect(sheet).toHaveCount(0);
      await expect(trigger).toBeFocused();
    });
  }

  test('video actions hand keyboard focus to the save sheet and back', async ({ page }) => {
    await mockBackendAndCdn(page);
    await page.goto('/feed');
    const actions = page.getByRole('button', { name: 'Video actions', exact: true }).first();
    await actions.focus();
    await page.keyboard.press('Enter');
    await expect(actions).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('Tab');
    await expect(page.getByRole('menuitem', { name: 'Play now' }).first()).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(actions).toBeFocused();
    await expect(actions).toHaveAttribute('aria-expanded', 'false');

    await page.keyboard.press('Enter');
    await page.getByRole('menuitem', { name: /Save to playlist/ }).click();
    const sheet = page.getByRole('dialog', { name: 'Save video to...' });
    await expect(sheet).toBeVisible();
    await sheet.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(sheet).toHaveCount(0);
    await expect(actions).toBeFocused();
  });

  test('navigates Videos, Watch, Channels, Bible, Books, Audio, Settings & Onboarding', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await mockBackendAndCdn(page);

    // 1. Video Feed & Watch
    await page.goto('/feed');
    await expect(page.getByText('Walking in the Light')).toBeVisible();
    await page.getByText('Walking in the Light').click();
    await expect(page).toHaveURL(/\/watch\/v1/);
    await expect(page.getByRole('heading', { name: 'Walking in the Light' })).toBeVisible();

    // 2. Channels
    await page.goto('/channels');
    await expect(page.getByText('Grace Fellowship')).toBeVisible();
    await page.getByRole('button', { name: 'Follow', exact: true }).click();
    await expect(
      page.locator('app-channel-card').getByRole('button', { name: 'Following', exact: true }),
    ).toBeVisible();

    // 3. Bible Reader
    await page.goto('/bible?version=kjv&book=GEN&chapter=1');
    await expect(
      page.getByText('In the beginning God created the heavens and the earth.'),
    ).toBeVisible();
    await page.getByText('In the beginning God created the heavens and the earth.').click();
    await expect(page.getByRole('button', { name: /Cross-References/ })).toBeVisible();
    await page.locator('app-text-selection-popover').getByRole('button', { name: 'Close' }).click();
    await page.goto('/bible?version=kjv&book=GEN&chapter=2');
    await expect(page.getByText('Thus the heavens and the earth were completed.')).toBeVisible();

    // 4. Books Library & Reader
    await page.goto('/books');
    const bookTitle = page.locator('.book-title', { hasText: 'A Godly Family Life' });
    await expect(bookTitle).toBeVisible();
    await bookTitle.click();
    await expect(page.getByText('Building a godly home.')).toBeVisible();

    // 5. Shorts & Word Feed
    await page.goto('/shorts');
    await expect(page.getByRole('heading', { name: 'Shorts', exact: true })).toBeVisible();

    await page.goto('/words');
    await expect(page.getByText('Genesis 1:1')).toBeVisible();

    // 6. Articles Browser & Reader
    await page.goto('/articles');
    await expect(page.getByText('Walking in Humility')).toBeVisible();
    await page.getByText('Walking in Humility').click();
    await expect(page.getByText('God gives grace to the humble.')).toBeVisible();

    // 6. Audio Library, Series & Mini-Player
    await page.goto('/audio');
    await expect(page.getByText('Foundations of Faith')).toBeVisible();
    await page.getByText('Foundations of Faith').click();
    await expect(page.getByText('Part 1: Repentance')).toBeVisible();
    await page.getByText('Part 1: Repentance').click();
    await expect(page.locator('app-mini-player')).toContainText('Part 1: Repentance');

    // 6. Settings: Dark + AMOLED + Royal Crimson (Google Sign-In only, no Guest Sign-In)
    await page.goto('/settings');
    await page.getByRole('button', { name: 'Dark', exact: true }).click();
    await page.getByRole('button', { name: 'AMOLED Black' }).click();
    await page.getByRole('button', { name: 'Royal Crimson' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(page.locator('html')).toHaveAttribute('data-amoled', 'true');
    await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Guest Sign-In' })).toHaveCount(0);

    // 7. Single-Screen Quick Start Onboarding
    await page.goto('/onboarding');
    await expect(page.getByRole('heading', { name: 'Welcome to ChristianApp' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Sync Across Devices (Optional)' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Continue as Guest' })).toHaveCount(0);
    await page.getByRole('button', { name: /Tamil/ }).click();
    await page.getByRole('button', { name: 'Start Exploring' }).click();
    await expect(page).toHaveURL(/\/feed/);
    await expect(page.getByText('Walking in the Light')).toBeVisible();

    expect(errors).toEqual([]);
  });

  test('opens exact Bible verse, Book chapter, and Video timestamp from deep links', async ({
    page,
  }) => {
    await mockBackendAndCdn(page);

    // Bible deep link (matching DeepLinkService.bible)
    await page.goto('/bible?version=kjv&book=GEN&chapter=1&verse=2');
    await expect(page.locator('#verse-1-1-2.selected')).toBeVisible();
    await expect(
      page.locator('app-text-selection-popover').getByRole('button', { name: /Share/i }),
    ).toBeVisible();

    // Book deep link (matching DeepLinkService.book / chapter)
    await page.goto('/books/book1?chapter=1');
    await expect(page.getByRole('button', { name: 'Ch. 1 / 1' })).toBeVisible();

    // Video deep link with start timestamp (matching DeepLinkService.video)
    await page.goto('/watch/v1?start=45');
    await expect(page.locator('.yt-host')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Walking in the Light' })).toBeVisible();
  });

  const viewportMatrix = [
    { name: '320x568', width: 320, height: 568, expectRail: false },
    { name: '375x812', width: 375, height: 812, expectRail: false },
    { name: '568x320-landscape', width: 568, height: 320, expectRail: true },
    { name: '600x900', width: 600, height: 900, expectRail: true },
    { name: '840x900', width: 840, height: 900, expectRail: true },
    { name: '1280x800', width: 1280, height: 800, expectRail: true },
  ];

  const matrixRoutes = [
    '/feed',
    '/shorts',
    '/words',
    '/bible',
    '/books',
    '/articles',
    '/audio',
    '/channels',
    '/settings',
    '/watch/v1',
  ];

  for (const vp of viewportMatrix) {
    test(`renders core routes without horizontal overflow at ${vp.name}`, async ({ page }) => {
      await mockBackendAndCdn(page);
      await page.setViewportSize({ width: vp.width, height: vp.height });

      for (const route of matrixRoutes) {
        await page.goto(route, { waitUntil: 'domcontentloaded' });
        await page.waitForTimeout(150);

        const isRootTab = ['/feed', '/shorts', '/words', '/bible', '/audio'].includes(route);
        if (vp.expectRail) {
          await expect(page.locator('.yt-topbar')).toBeVisible();
          await expect(page.locator('.bottom-nav')).toBeHidden();
        } else if (isRootTab) {
          await expect(page.locator('.bottom-nav')).toBeVisible();
          await expect(page.locator('.yt-topbar')).toBeHidden();
        } else {
          await expect(page.locator('.bottom-nav')).toBeHidden();
          await expect(page.locator('.yt-topbar')).toBeHidden();
        }

        const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
        expect(scrollWidth, `Overflow on ${route} at ${vp.name}`).toBeLessThanOrEqual(vp.width);
      }
    });
  }

  for (const width of [320, 600, 840, 1400]) {
    test(`matches feed visual baseline at ${width}px`, async ({ page }) => {
      await mockBackendAndCdn(page);
      await page.clock.setFixedTime(new Date('2026-11-01T10:00:00Z'));
      await page.setViewportSize({ width, height: 800 });
      await page.goto('/feed');
      await expect(page.getByText('Walking in the Light')).toBeVisible();
      await expect(page).toHaveScreenshot(`feed-${width}.png`, {
        maxDiffPixelRatio: 0.02,
      });
    });
  }
});

test('shares a bounded article and selection with a reopenable language link', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await mockBackendAndCdn(page);
  await page.route(/https:\/\/(cdn\.jsdelivr\.net|raw\.githubusercontent\.com)\/.*articles\/ta\/art1\.json/, route =>
    route.fulfill({
      headers: { 'access-control-allow-origin': '*' },
      json: {
        id: 'art1', title: 'Walking in Humility', author: 'Zac Poonen', date: '2026-10-15',
        lines: [{ line: 1, text: 'Grace ' + 'helps us grow in faith. '.repeat(60) }],
      },
    }));
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: async (data: ShareData) => {
        (window as unknown as { sharedArticle: ShareData }).sharedArticle = data;
      },
    });
  });
  await page.goto('/article/art1?lang=ta');
  await expect(page.getByText('Walking in Humility').first()).toBeVisible();
  await page.getByTitle('Share article link').click();
  const shared = () => page.evaluate(() => (window as unknown as { sharedArticle?: ShareData }).sharedArticle?.text);
  await expect.poll(shared).toContain('/article/art1?lang=ta');
  await expect.poll(shared).toMatch(/…$/);
  await page.locator('p.article-para').first().evaluate(element => {
    const range = document.createRange();
    const text = element.querySelector('span')!.firstChild!;
    range.setStart(text, 0);
    range.setEnd(text, 5);
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
    element.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
  });
  await page.locator('app-text-selection-popover').getByRole('button', { name: 'Share', exact: true }).click();
  await expect.poll(shared).toMatch(/\n\nGrace$/);
  await expect.poll(shared).toContain('/article/art1?lang=ta');
  await page.goto('/article/art1?lang=ta');
  await expect(page.getByText('Grace', { exact: false }).first()).toBeVisible();
});

test('article collections retain favourites and completed readings', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await mockBackendAndCdn(page);
  await page.goto('/articles');
  await expect(page.getByRole('link', { name: 'Walking in Humility' })).toBeVisible();
  const card = page.locator('article.article-card');
  const favourite = card.getByRole('button', { name: 'Favourite', exact: true });
  const later = card.getByRole('button', { name: 'Read later', exact: true });
  await favourite.click();
  await later.click();
  await page.getByRole('button', { name: 'Favourites', exact: true }).click();
  await page.getByRole('button', { name: 'Read later', exact: true }).first().click();
  await page.getByRole('link', { name: 'Walking in Humility' }).click();
  await expect(page.getByText('God gives grace to the humble.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Favourite', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(async () => {
    await page.evaluate(() => window.scrollTo(0, document.scrollingElement?.scrollHeight ?? 0));
    return page.evaluate(() => JSON.parse(localStorage.getItem('ct_article_collections_v1_guest') ?? '{}').states?.['en:art1']?.completed === true);
  }).toBe(true);
  await page.goto('/articles');
  await expect(page.getByRole('img', { name: 'Completed' })).toBeVisible();
  await page.getByRole('button', { name: 'Completed', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Walking in Humility' })).toBeVisible();
});

test.describe('Bible search AI action', () => {
  for (const width of [320, 840]) {
    test(`shows the action with search results at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await mockBackendAndCdn(page);
      await page.route(/https:\/\/(cdn\.jsdelivr\.net|raw\.githubusercontent\.com)\//, (route) => {
        const url = route.request().url();
        const json = url.includes('books.json') ? [{ bookNumber: 1, name: 'Genesis', chapters: 50 }] :
          url.includes('manifest.json') ? { revision: 'rv_e2e' } :
          /\/\d+\/\d+\.json/.test(url) ? [{ verse: 1, text: 'In the beginning.' }] : {};
        return route.fulfill({ json, headers: { 'access-control-allow-origin': '*' } });
      });
      await page.route(/\/api\/bible\/search\?/, (route) => route.fulfill({
        headers: { 'access-control-allow-origin': '*' },
        json: {
          query: 'What does God expect', count: 1,
          results: [{ bookNumber: 33, bookName: 'Micah', chapter: 6, verse: 8,
            reference: 'Micah 6:8', text: 'What does the Lord require of you?' }],
        },
      }));
      await page.goto('/bible/search?q=What%20does%20God%20expect');
      await expect(page.getByRole('button', { name: 'Ask AI about these verses' })).toBeVisible({ timeout: 20000 });
      await expect(page).toHaveScreenshot(`bible-search-ai-${width}.png`, { maxDiffPixelRatio: 0.02 });
    });
  }
});

test.describe('Bible touch reading', () => {
  test.use({ hasTouch: true, viewport: { width: 820, height: 1180 } });
  test('selects paragraph verses by touch and keyboard across chapters', async ({ page }) => {
    await mockBackendAndCdn(page);
    await page.addInitScript(() => {
      localStorage.setItem('bible_reading_layout', 'paragraph');
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: {
          writeText: (text: string) => {
            document.body.dataset['copied'] = text;
            return Promise.resolve();
          },
        },
      });
    });
    await page.goto('/bible?version=kjv&book=GEN&chapter=1');
    const first = page.locator('.verse-inline#verse-1-1-1');
    const second = page.locator('.verse-inline#verse-1-1-2');
    const toolbar = page.getByRole('toolbar', { name: 'Reader actions' });
    const goToChapter = async (chapter: number) => {
      await page.getByRole('button', { name: /Book and chapter selector:/ }).click();
      await page.getByRole('tab', { name: 'CHAPTERS', exact: true }).click();
      await page.getByRole('button', { name: `Chapter ${chapter}`, exact: true }).click();
      await page.getByRole('button', { name: 'Read Chapter', exact: true }).click();
    };
    await first.tap();
    await second.tap();
    await expect(first).toHaveAttribute('aria-pressed', 'true');
    await expect(second).toHaveAttribute('aria-pressed', 'true');
    await expect(first.locator('span').first()).toHaveCSS('text-decoration-style', 'dotted');
    await expect(toolbar.getByRole('button', { name: 'Compare' })).toHaveCount(0);
    await second.press('Space');
    await expect(second).toHaveAttribute('aria-pressed', 'false');
    await goToChapter(2);
    const third = page.locator('.verse-inline#verse-1-2-1');
    await third.press('Enter');
    await expect(third).toHaveAttribute('aria-pressed', 'true');
    await third.press('F2');
    await expect(toolbar.getByRole('button', { name: 'Ask AI' })).toBeFocused();
    await toolbar.getByRole('button', { name: 'Copy', exact: true }).click();
    await expect(page.locator('body')).toHaveAttribute(
      'data-copied',
      /Genesis 1:1; Genesis 2:1 \(KJV\)/,
    );
    await toolbar
      .getByRole('button', { name: /^Highlight / })
      .first()
      .click();
    await expect(third).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await goToChapter(1);
    await expect(first).toHaveAttribute('aria-pressed', 'true');
    await expect(first).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expect(second).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  });
});

test('switching versions keeps the chapter visible in the continuous reader', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await mockBackendAndCdn(page);
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: (text: string) => {
        document.body.dataset['copied'] = text;
        return Promise.resolve();
      } },
    });
  });
  await page.route(/\/bibles\/(kjv|web)\/1\/(1|2)\.json/, async (route) => {
    const match = route.request().url().match(/bibles\/(kjv|web)\/1\/(\d+)\.json/)!;
    return route.fulfill({
      json: Array.from({ length: 30 }, (_, i) => ({
        verse: i + 1,
        text: `${match[1]} Genesis ${match[2]}:${i + 1}. ${'Reading passage. '.repeat(8)}`,
      })),
    });
  });
  await page.goto('/bible?version=kjv&book=GEN&chapter=1');
  await page.locator('.scroll-sentinel').scrollIntoViewIfNeeded();
  const verse = page.locator('#verse-1-2-8');
  await verse.scrollIntoViewIfNeeded();
  await expect(verse).toBeInViewport();
  await verse.click();
  await expect(verse).toHaveAttribute('aria-pressed', 'true');
  await page.locator('.version-trigger:visible').first().click();
  await page.getByRole('button', { name: 'WEB World English Bible' }).click();
  await expect(page).toHaveURL(/version=web.*chapter=2/);
  await expect(page.locator('#verse-1-2-8')).toBeInViewport();
  await expect(page.locator('#verse-1-2-8')).toContainText('web Genesis 2:8');
  await expect(page.locator('#verse-1-2-8 .verse-row-target')).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('toolbar', { name: 'Reader actions' })
    .getByRole('button', { name: 'Copy', exact: true }).click();
  await expect(page.locator('body')).toHaveAttribute('data-copied', /WEB[\s\S]*web Genesis 2:8/);
});
