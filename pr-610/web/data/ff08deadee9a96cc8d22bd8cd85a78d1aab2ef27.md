# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: app.e2e.spec.ts >> ChristianApp Web E2E >> renders core routes without horizontal overflow at 568x320-landscape
- Location: e2e\app.e2e.spec.ts:449:5

# Error details

```
Test timeout of 30000ms exceeded.
```

```
Error: page.goto: Test timeout of 30000ms exceeded.
Call log:
  - navigating to "http://127.0.0.1:4311/watch/v1", waiting until "load"

```

# Page snapshot

```yaml
- generic [ref=f9e4]:
  - banner [ref=f9e5]:
    - generic [ref=f9e6]:
      - button "Toggle navigation sidebar" [ref=f9e7] [cursor=pointer]:
        - generic [ref=f9e8]: menu
      - link "Home" [ref=f9e9] [cursor=pointer]:
        - /url: /feed
        - img "ChristianApp" [ref=f9e10]
    - generic [ref=f9e12]:
      - generic [ref=f9e13]:
        - generic [ref=f9e14]: search
        - searchbox "Search" [ref=f9e15]
      - button "Search" [ref=f9e16] [cursor=pointer]:
        - generic [ref=f9e17]: search
    - generic [ref=f9e18]:
      - button "Switch to dark mode" [ref=f9e19] [cursor=pointer]:
        - generic [ref=f9e20]: dark_mode
      - button "Account & Settings" [ref=f9e23] [cursor=pointer]:
        - generic [aria-hidden] [ref=f9e24]: account_circle
  - generic [ref=f9e25]:
    - complementary "Sidebar navigation" [ref=f9e26]:
      - generic [ref=f9e27]:
        - link "home Home" [ref=f9e28] [cursor=pointer]:
          - /url: /feed
          - generic [ref=f9e29]: home
          - generic [ref=f9e30]: Home
        - link "smart_display Shorts" [ref=f9e31] [cursor=pointer]:
          - /url: /shorts
          - generic [ref=f9e32]: smart_display
          - generic [ref=f9e33]: Shorts
        - link "auto_awesome Words" [ref=f9e34] [cursor=pointer]:
          - /url: /words
          - generic [ref=f9e35]: auto_awesome
          - generic [ref=f9e36]: Words
        - link "menu_book Bible" [ref=f9e37] [cursor=pointer]:
          - /url: /bible
          - generic [ref=f9e38]: menu_book
          - generic [ref=f9e39]: Bible
        - link "auto_stories Books" [ref=f9e40] [cursor=pointer]:
          - /url: /books
          - generic [ref=f9e41]: auto_stories
          - generic [ref=f9e42]: Books
        - link "article Articles" [ref=f9e43] [cursor=pointer]:
          - /url: /articles
          - generic [ref=f9e44]: article
          - generic [ref=f9e45]: Articles
        - link "music_note Songs" [ref=f9e46] [cursor=pointer]:
          - /url: /songs
          - generic [ref=f9e47]: music_note
          - generic [ref=f9e48]: Songs
        - link "headphones Audio" [ref=f9e49] [cursor=pointer]:
          - /url: /audio
          - generic [ref=f9e50]: headphones
          - generic [ref=f9e51]: Audio
        - link "video_library Channels" [ref=f9e52] [cursor=pointer]:
          - /url: /channels
          - generic [ref=f9e53]: video_library
          - generic [ref=f9e54]: Channels
        - link "tune Settings" [ref=f9e55] [cursor=pointer]:
          - /url: /settings
          - generic [ref=f9e56]: tune
          - generic [ref=f9e57]: Settings
    - main [ref=f9e58]:
      - generic [ref=f9e61]:
        - generic [ref=f9e65]:
          - heading "Walking in the Light" [level=1] [ref=f9e66]
          - generic [ref=f9e67]:
            - link "G Grace Fellowship" [ref=f9e68] [cursor=pointer]:
              - /url: /channels/ch1
              - generic [ref=f9e69]: G
              - generic [ref=f9e70]: Grace Fellowship
            - button "Follow" [ref=f9e72] [cursor=pointer]
            - generic [ref=f9e73]:
              - button "auto_awesome Ask AI" [ref=f9e74] [cursor=pointer]:
                - generic [ref=f9e75]: auto_awesome
                - text: Ask AI
              - button "favorite Favourite" [ref=f9e76] [cursor=pointer]:
                - generic [ref=f9e77]: favorite
                - text: Favourite
              - button "watch_later Watch Later" [ref=f9e78] [cursor=pointer]:
                - generic [ref=f9e79]: watch_later
                - text: Watch Later
              - button "playlist_add Save" [ref=f9e80] [cursor=pointer]:
                - generic [ref=f9e81]: playlist_add
                - text: Save
              - button "queue_music Queue" [ref=f9e82] [cursor=pointer]:
                - generic [ref=f9e83]: queue_music
                - text: Queue
              - button "sticky_note_2 Note" [ref=f9e84] [cursor=pointer]:
                - generic [ref=f9e85]: sticky_note_2
                - text: Note
              - button "share Share" [ref=f9e86] [cursor=pointer]:
                - generic [ref=f9e87]: share
                - text: Share
              - button "picture_in_picture_alt Mini" [ref=f9e88] [cursor=pointer]:
                - generic [ref=f9e89]: picture_in_picture_alt
                - text: Mini
          - generic [ref=f9e90]:
            - generic [ref=f9e91]:
              - generic [ref=f9e92]: 12.5K views
              - generic [ref=f9e93]: 2mo ago
            - paragraph [ref=f9e94]: Sermon on 1 John 1.
            - button "...more" [ref=f9e95] [cursor=pointer]
        - complementary [ref=f9e96]:
          - generic [ref=f9e97]:
            - heading "Up Next" [level=2] [ref=f9e98]
            - generic [ref=f9e99] [cursor=pointer]:
              - generic [ref=f9e100]: Autoplay
              - switch "Autoplay" [checked] [ref=f9e101]
          - link "Walking in the Light Playing Walking in the Light Grace Fellowship 12.5K views · 2mo ago" [ref=f9e103] [cursor=pointer]:
            - /url: /watch/v1
            - generic [ref=f9e104]:
              - img "Walking in the Light" [ref=f9e105]
              - generic [ref=f9e106]: Playing
            - generic [ref=f9e107]:
              - generic [ref=f9e108]: Walking in the Light
              - generic [ref=f9e109]: Grace Fellowship
              - generic [ref=f9e110]: 12.5K views · 2mo ago
  - generic:
    - status
```

# Test source

```ts
  354 |     await page.goto('/books');
  355 |     const bookTitle = page.locator('.book-title', { hasText: 'A Godly Family Life' });
  356 |     await expect(bookTitle).toBeVisible();
  357 |     await bookTitle.click();
  358 |     await expect(page.getByText('Building a godly home.')).toBeVisible();
  359 | 
  360 |     // 5. Shorts & Word Feed
  361 |     await page.goto('/shorts');
  362 |     await expect(page.getByRole('heading', { name: 'Shorts', exact: true })).toBeVisible();
  363 | 
  364 |     await page.goto('/words');
  365 |     await expect(page.getByText('Genesis 1:1')).toBeVisible();
  366 | 
  367 |     // 6. Articles Browser & Reader
  368 |     await page.goto('/articles');
  369 |     await expect(page.getByText('Walking in Humility')).toBeVisible();
  370 |     await page.getByText('Walking in Humility').click();
  371 |     await expect(page.getByText('God gives grace to the humble.')).toBeVisible();
  372 | 
  373 |     // 6. Audio Library, Series & Mini-Player
  374 |     await page.goto('/audio');
  375 |     await expect(page.getByText('Foundations of Faith')).toBeVisible();
  376 |     await page.getByText('Foundations of Faith').click();
  377 |     await expect(page.getByText('Part 1: Repentance')).toBeVisible();
  378 |     await page.getByText('Part 1: Repentance').click();
  379 |     await expect(page.locator('app-mini-player')).toContainText('Part 1: Repentance');
  380 | 
  381 |     // 6. Settings: Dark + AMOLED + Royal Crimson (Google Sign-In only, no Guest Sign-In)
  382 |     await page.goto('/settings');
  383 |     await page.getByRole('button', { name: 'Dark', exact: true }).click();
  384 |     await page.getByRole('button', { name: 'AMOLED Black' }).click();
  385 |     await page.getByRole('button', { name: 'Royal Crimson' }).click();
  386 |     await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  387 |     await expect(page.locator('html')).toHaveAttribute('data-amoled', 'true');
  388 |     await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeVisible();
  389 |     await expect(page.getByRole('button', { name: 'Guest Sign-In' })).toHaveCount(0);
  390 | 
  391 |     // 7. Single-Screen Quick Start Onboarding
  392 |     await page.goto('/onboarding');
  393 |     await expect(page.getByRole('heading', { name: 'Welcome to ChristianApp' })).toBeVisible();
  394 |     await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeVisible();
  395 |     await expect(page.getByRole('button', { name: 'Continue as Guest' })).toHaveCount(0);
  396 |     await page.getByRole('button', { name: /Tamil/ }).click();
  397 |     await page.getByRole('button', { name: 'Start Exploring' }).click();
  398 |     await expect(page).toHaveURL(/\/feed/);
  399 |     await expect(page.getByText('Walking in the Light')).toBeVisible();
  400 | 
  401 |     expect(errors).toEqual([]);
  402 |   });
  403 | 
  404 |   test('opens exact Bible verse, Book chapter, and Video timestamp from deep links', async ({
  405 |     page,
  406 |   }) => {
  407 |     await mockBackendAndCdn(page);
  408 | 
  409 |     // Bible deep link (matching DeepLinkService.bible)
  410 |     await page.goto('/bible?version=kjv&book=GEN&chapter=1&verse=2');
  411 |     await expect(page.locator('#verse-1-1-2.selected')).toBeVisible();
  412 |     await expect(
  413 |       page.locator('app-text-selection-popover').getByRole('button', { name: /Share/i }),
  414 |     ).toBeVisible();
  415 | 
  416 |     // Book deep link (matching DeepLinkService.book / chapter)
  417 |     await page.goto('/books/book1?chapter=1');
  418 |     await expect(page.getByRole('button', { name: 'Ch. 1 / 1' })).toBeVisible();
  419 | 
  420 |     // Video deep link with start timestamp (matching DeepLinkService.video)
  421 |     await page.goto('/watch/v1?start=45');
  422 |     await expect(page.locator('iframe.yt-host')).toBeVisible();
  423 |     await expect(page.getByRole('heading', { name: 'Walking in the Light' })).toBeVisible();
  424 |   });
  425 | 
  426 |   const viewportMatrix = [
  427 |     { name: '320x568', width: 320, height: 568, expectRail: false },
  428 |     { name: '375x812', width: 375, height: 812, expectRail: false },
  429 |     { name: '568x320-landscape', width: 568, height: 320, expectRail: true },
  430 |     { name: '600x900', width: 600, height: 900, expectRail: true },
  431 |     { name: '840x900', width: 840, height: 900, expectRail: true },
  432 |     { name: '1280x800', width: 1280, height: 800, expectRail: true },
  433 |   ];
  434 | 
  435 |   const matrixRoutes = [
  436 |     '/feed',
  437 |     '/shorts',
  438 |     '/words',
  439 |     '/bible',
  440 |     '/books',
  441 |     '/articles',
  442 |     '/audio',
  443 |     '/channels',
  444 |     '/settings',
  445 |     '/watch/v1',
  446 |   ];
  447 | 
  448 |   for (const vp of viewportMatrix) {
  449 |     test(`renders core routes without horizontal overflow at ${vp.name}`, async ({ page }) => {
  450 |       await mockBackendAndCdn(page);
  451 |       await page.setViewportSize({ width: vp.width, height: vp.height });
  452 | 
  453 |       for (const route of matrixRoutes) {
> 454 |         await page.goto(route);
      |                    ^ Error: page.goto: Test timeout of 30000ms exceeded.
  455 |         await page.waitForTimeout(150);
  456 | 
  457 |         const isSubpage = route.startsWith('/watch/');
  458 |         if (vp.expectRail) {
  459 |           await expect(page.locator('.yt-topbar')).toBeVisible();
  460 |           await expect(page.locator('.bottom-nav')).toBeHidden();
  461 |         } else if (isSubpage) {
  462 |           await expect(page.locator('.bottom-nav')).toBeHidden();
  463 |         } else {
  464 |           await expect(page.locator('.bottom-nav')).toBeVisible();
  465 |           await expect(page.locator('.yt-topbar')).toBeHidden();
  466 |         }
  467 | 
  468 |         const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
  469 |         expect(scrollWidth, `Overflow on ${route} at ${vp.name}`).toBeLessThanOrEqual(vp.width);
  470 |       }
  471 |     });
  472 |   }
  473 | 
  474 |   for (const width of [320, 600, 840, 1400]) {
  475 |     test(`matches feed visual baseline at ${width}px`, async ({ page }) => {
  476 |       await mockBackendAndCdn(page);
  477 |       await page.setViewportSize({ width, height: 800 });
  478 |       await page.goto('/feed');
  479 |       await expect(page.getByText('Walking in the Light')).toBeVisible();
  480 |       await expect(page).toHaveScreenshot(`feed-${width}.png`, {
  481 |         maxDiffPixelRatio: 0.02,
  482 |       });
  483 |     });
  484 |   }
  485 | });
  486 | 
  487 | test.describe('Bible touch reading', () => {
  488 |   test.use({ hasTouch: true, viewport: { width: 820, height: 1180 } });
  489 |   test('selects paragraph verses by touch and keyboard across chapters', async ({ page }) => {
  490 |     await mockBackendAndCdn(page);
  491 |     await page.addInitScript(() => {
  492 |       localStorage.setItem('bible_reading_layout', 'paragraph');
  493 |       Object.defineProperty(navigator, 'clipboard', {
  494 |         configurable: true,
  495 |         value: {
  496 |           writeText: (text: string) => {
  497 |             document.body.dataset['copied'] = text;
  498 |             return Promise.resolve();
  499 |           },
  500 |         },
  501 |       });
  502 |     });
  503 |     await page.goto('/bible?version=kjv&book=GEN&chapter=1');
  504 |     const first = page.locator('.verse-inline#verse-1-1-1');
  505 |     const second = page.locator('.verse-inline#verse-1-1-2');
  506 |     const toolbar = page.getByRole('toolbar', { name: 'Reader actions' });
  507 |     const goToChapter = async (chapter: number) => {
  508 |       await page.getByRole('button', { name: /Book and chapter selector:/ }).click();
  509 |       await page.getByRole('button', { name: 'CHAPTERS', exact: true }).click();
  510 |       await page.getByRole('button', { name: String(chapter), exact: true }).click();
  511 |       await page.getByRole('button', { name: 'Read Chapter', exact: true }).click();
  512 |     };
  513 |     await first.tap();
  514 |     await second.tap();
  515 |     await expect(first).toHaveAttribute('aria-pressed', 'true');
  516 |     await expect(second).toHaveAttribute('aria-pressed', 'true');
  517 |     await expect(first.locator('span').first()).toHaveCSS('text-decoration-style', 'dotted');
  518 |     await expect(toolbar.getByRole('button', { name: 'Compare' })).toHaveCount(0);
  519 |     await second.press('Space');
  520 |     await expect(second).toHaveAttribute('aria-pressed', 'false');
  521 |     await goToChapter(2);
  522 |     const third = page.locator('.verse-inline#verse-1-2-1');
  523 |     await third.press('Enter');
  524 |     await expect(third).toHaveAttribute('aria-pressed', 'true');
  525 |     await third.press('F2');
  526 |     await expect(toolbar.getByRole('button', { name: 'Ask AI' })).toBeFocused();
  527 |     await toolbar.getByRole('button', { name: 'Copy', exact: true }).click();
  528 |     await expect(page.locator('body')).toHaveAttribute(
  529 |       'data-copied',
  530 |       /Genesis 1:1; Genesis 2:1 \(KJV\)/,
  531 |     );
  532 |     await toolbar
  533 |       .getByRole('button', { name: /^Highlight / })
  534 |       .first()
  535 |       .click();
  536 |     await expect(third).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  537 |     await goToChapter(1);
  538 |     await expect(first).toHaveAttribute('aria-pressed', 'true');
  539 |     await expect(first).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  540 |     await expect(second).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  541 |   });
  542 | });
  543 | 
```