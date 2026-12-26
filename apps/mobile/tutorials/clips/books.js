(function () {
  const E = window.ChristianTutorialEngine;
  const I = E.M_ICONS;
  const BOOK_QUERY = 'living';
  const BOOK_NOTE = "Grace breaks sin's power";

  function catalogHeaderHtml(pal, opts = {}) {
    const q = opts.query || '';
    return `
      <div class="px-3.5 pt-2.5 pb-1.5 flex items-center justify-between shrink-0">
        <div>
          <div class="text-base font-bold leading-tight">Books Library</div>
          <div class="text-[10.5px]" style="color:${pal.muted};">68 Books · Zac Poonen &amp; Annie Poonen</div>
        </div>
        <div class="flex items-center gap-0.5" style="color:${pal.muted};">
          <span class="w-7 h-7 rounded-full flex items-center justify-center">${I.downloadCircle}</span>
          <span class="w-7 h-7 rounded-full flex items-center justify-center">${I.gridView}</span>
        </div>
      </div>
      <div class="px-3.5 pb-2 shrink-0">
        <div id="t-books-search" class="h-9 rounded-[24px] px-3 flex items-center gap-2 text-xs border transition-transform" style="background:${pal.surface}; border-color:${opts.focused ? pal.accent : pal.border};">
          ${I.search}
          <div class="flex-1 truncate font-medium">
            ${opts.typing ? `<span id="t-book-typed"></span><span id="t-book-cursor" class="cursor-blink" style="display:none;">|</span><span id="t-book-ph" style="color:${pal.muted};">Search Zac &amp; Annie Poonen books...</span>` : (q || `<span style="color:${pal.muted};">Search Zac &amp; Annie Poonen books...</span>`)}
          </div>
        </div>
      </div>`;
  }

  function bookReaderHtml(pal, opts = {}) {
    const ch = opts.chapter4 ? 'Chapter 4: Walking in Liberty' : 'Chapter 3: Victory Over Sin';
    const pg = opts.chapter4 ? 'Page 36 of 142 · 25%' : 'Page 24 of 142 · 18%';
    const selected = !!opts.selected;
    const highlighted = !!opts.highlighted;
    const toolbar = !!opts.toolbar;
    const hasNote = !!opts.hasNote;

    const quoteStyle = highlighted
      ? 'background:rgba(251, 191, 36, 0.28);'
      : (selected ? `background:${pal.primaryContainer};` : 'background:transparent;');

    const floatingBar = toolbar ? `
      <div class="absolute left-2 right-2 top-0 flex justify-center z-10 pointer-events-none">
        <div class="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full border shadow-xl text-[11px] pointer-events-auto" style="background:${pal.surface}; border-color:${pal.border};">
          <span id="t-book-swatch-amber" class="w-4 h-4 rounded-full border inline-flex items-center justify-center text-[9px] font-bold transition-transform" style="background:#fde68a; border-color:${highlighted ? pal.accent : 'rgba(0,0,0,0.22)'}; color:#451a03;">${highlighted ? '✓' : ''}</span>
          <span class="w-4 h-4 rounded-full border inline-block" style="background:#bbf7d0; border-color:rgba(0,0,0,0.22);"></span>
          <span class="w-4 h-4 rounded-full border inline-block" style="background:#bfdbfe; border-color:rgba(0,0,0,0.22);"></span>
          <span class="opacity-60 inline-flex items-center">${I.arrowDown}</span>
          <span class="h-3.5 w-px mx-0.5" style="background:${pal.border};"></span>
          <span id="t-book-note-btn" class="inline-flex items-center justify-center px-1.5 py-0.5 rounded-lg font-semibold transition-transform" style="background:${hasNote ? pal.primaryContainer : 'transparent'}; color:${hasNote ? pal.onPrimaryContainer : pal.fg};">${I.note}</span>
          <span class="px-1 opacity-80 inline-flex items-center">${I.copy}</span>
          <span class="px-1 opacity-80 inline-flex items-center">${I.share}</span>
        </div>
      </div>` : '';

    return `
      <div class="h-full flex flex-col relative" style="background:${pal.bg}; color:${pal.fg};">
        <div class="px-3 py-2 flex items-center justify-between border-b shrink-0" style="background:${pal.frosted}; backdrop-filter:blur(10px); border-color:${pal.border};">
          <div class="min-w-0 flex-1 pr-2">
            <div class="text-xs font-bold truncate">Living As Jesus Lived</div>
            <div class="text-[10px] truncate" style="color:${pal.muted};">${ch}</div>
          </div>
          <div class="flex items-center gap-0.5 shrink-0">
            <span id="t-toc-btn" class="w-7 h-7 rounded-full inline-flex items-center justify-center transition-transform" title="Table of contents">${I.toc}</span>
            <span id="t-highlights-btn" class="w-7 h-7 rounded-full inline-flex items-center justify-center transition-transform" title="Highlights & Notes">${I.note}</span>
            <span class="w-7 h-7 rounded-full inline-flex items-center justify-center text-xs font-serif font-bold opacity-80">Aa</span>
          </div>
        </div>
        <div class="flex-1 overflow-hidden px-4 py-3 space-y-4 text-[12px] leading-relaxed">
          <div class="text-sm font-serif font-bold">${ch}</div>
          ${opts.chapter4 ? `
            <p>Walking in liberty means letting the Holy Spirit renew our mind every day rather than relying on willpower alone.</p>
            <p style="color:${pal.muted};">Where the Spirit of the Lord is, there is true freedom from condemnation and fear.</p>
          ` : `
            <p>
              God never leaves us trapped in defeat. As Scripture promises in
              <span id="t-scripture-ref" class="inline-block font-semibold underline decoration-2 underline-offset-2 px-0.5 rounded transition-transform" style="color:${pal.accent};">Romans 6:14</span>,
              sin’s dominion has been broken in Christ.
            </p>
            <div class="relative pt-10">
              ${floatingBar}
              <div id="t-book-quote" class="block px-2 py-1.5 -mx-2 rounded-lg transition-colors" style="${quoteStyle}">
                Christ overcame temptation as a man in the power of the Spirit, opening the new and living way for us to follow.${hasNote ? `<span class="inline-flex items-center gap-1 ml-1.5 px-1.5 py-0.5 rounded text-[9.5px] font-semibold align-middle" style="background:${pal.primaryContainer}; color:${pal.onPrimaryContainer};">${I.note}<span>Note</span></span>` : ''}
              </div>
            </div>
          `}
        </div>
        <div class="shrink-0 border-t px-3 py-1.5 flex items-center justify-between text-[11px]" style="background:${pal.frosted}; backdrop-filter:blur(10px); border-color:${pal.border};">
          <span class="w-7 h-7 flex items-center justify-center opacity-70">${I.chevronLeft}</span>
          <div class="text-center min-w-0">
            <div class="font-semibold truncate">${ch}</div>
            <div class="text-[10px]" style="color:${pal.muted};">${pg}</div>
          </div>
          <span class="w-7 h-7 flex items-center justify-center opacity-70">${I.chevronRight}</span>
        </div>
      </div>`;
  }

  window.CHRISTIAN_TUTORIAL_CLIPS.books = {
    id: 'books',
    navLabel: 'Books Library',
    navIcon: I.library,
    badge: 'Books Library',
    title: 'Books Library & Reader Tutorial',
    subtitle: 'Exact choreography from BooksCatalogScreen into BookReaderScreen (Scripture Popup, Highlights, Notes & TOC).',
    liveBadge: 'Books Screen',
    fabLabel: 'Zac & Annie Poonen Books Tour',
    sheetTitle: 'How Books Work',
    liveBodyClass: 'px-4 pb-16 space-y-3',
    fabBottom: '16px',
    totalMs: 49200,
    voiceover: 'All books written by Zac Poonen and Annie Poonen are right here in the library, with language filters, offline downloads, and reading progress. Search for a book title, then tap the matching card to start reading. Inside any book, tap an underlined scripture link like Romans 6 verse 14 to read the full verse without leaving your page. Select any sentence to open the floating toolbar, pick a color to highlight it, and tap Note to write and save your thoughts. You can review all saved highlights and notes anytime, or open Table of Contents to jump straight to any chapter.',
    chapters: [
      { label: 'Library', startBeat: 0, endBeat: 1 },
      { label: 'Scripture', startBeat: 2, endBeat: 3 },
      { label: 'Highlight & Note', startBeat: 4, endBeat: 9 },
      { label: 'TOC', startBeat: 10, endBeat: 12 },
    ],
    beats: [
      { durMs: 4800, zoom: false, phrase: 'All books written by Zac Poonen and Annie Poonen', title: 'Complete Zac & Annie Poonen Library', caption: 'All books by Zac Poonen & Annie Poonen live here with language filters, offline downloads, & search.', targetId: 't-books-search', pressRange: [0.34, 0.44], cursorUntil: 0.48 },
      { durMs: 3400, zoom: false, phrase: 'then tap the matching card', title: 'Results Appear → Tap Book', caption: 'Filtered result appears cleanly in place; tap Living As Jesus Lived to start reading.', targetId: 't-book-card', pressRange: [0.50, 0.80], transition: 'none' },
      { durMs: 3800, zoom: true, zoomWindow: [0.34, 0.86], phrase: 'tap an underlined scripture link', title: 'Open Book & Tap Romans 6:14', caption: 'Pushes into BookReaderScreen; zooms into inline Romans 6:14 link and taps it.', targetId: 't-scripture-ref', pressRange: [0.54, 0.82], transition: 'push' },
      { durMs: 4200, zoom: false, phrase: 'to read the full verse', title: 'Scripture Verse Popup', caption: 'ScriptureVersePopup rises cleanly over the reader with NIV verse text; tap Done to close.', targetId: 't-popup-close', pressRange: [0.68, 0.88], transition: 'none' },
      { durMs: 3300, zoom: false, phrase: 'Select any sentence', title: 'Select Passage for Toolbar', caption: 'Back on the reader in place; tap a key sentence to select it.', targetId: 't-book-quote', pressRange: [0.46, 0.78], transition: 'none' },
      { durMs: 3600, zoom: true, zoomWindow: [0.22, 0.86], phrase: 'pick a color to highlight it', title: 'Highlight Selected Quote', caption: 'FloatingSelectionBar opens above the quote; zoom into the warm amber swatch and highlight it.', targetId: 't-book-swatch-amber', pressRange: [0.50, 0.80], transition: 'none', hasCustomPush: true },
      { durMs: 3100, zoom: false, phrase: 'and tap Note', title: 'Tap Note on Toolbar', caption: 'Quote highlights in amber; tap the Note button on the toolbar.', targetId: 't-book-note-btn', pressRange: [0.48, 0.80], transition: 'none' },
      { durMs: 4400, zoom: false, phrase: 'to write and save your thoughts', title: 'Type & Save Book Note', caption: 'Note sheet slides smoothly over the reader, types your note, and taps Save Note.', targetId: 't-book-save-note', pressRange: [0.70, 0.90], transition: 'none', hasCustomPush: true },
      { durMs: 3500, zoom: true, zoomWindow: [0.24, 0.86], phrase: 'review all saved highlights', title: 'Open Highlights & Notes', caption: 'Saved Note badge appears; zooms into the appbar Highlights icon and taps it.', targetId: 't-highlights-btn', pressRange: [0.50, 0.82], transition: 'none' },
      { durMs: 4200, zoom: false, phrase: 'and notes anytime', title: 'Book Highlights & Notes Sheet', caption: 'BookHighlightsSheet rises over the reader listing your amber quote and note; tap close.', targetId: 't-hl-close', pressRange: [0.68, 0.90], transition: 'none' },
      { durMs: 3400, zoom: true, zoomWindow: [0.24, 0.86], phrase: 'or open Table of Contents', title: 'Open Table of Contents', caption: 'Zooms into the Table of Contents icon in BookReaderAppBar and taps it.', targetId: 't-toc-btn', pressRange: [0.50, 0.82], transition: 'none' },
      { durMs: 4000, zoom: false, phrase: 'to jump straight to any chapter', title: 'Jump to Chapter 4', caption: 'BookTocSheet rises smoothly over the reader; tap Chapter 4 (Page 36).', targetId: 't-toc-ch4', pressRange: [0.56, 0.86], transition: 'none' },
      { durMs: 3500, zoom: false, phrase: 'any chapter.', title: 'Reader Jumps to Chapter 4', caption: 'BookReaderScreen updates cleanly in place at Chapter 4 (Page 36 of 142).', targetId: null, transition: 'none' },
    ],

    renderLiveHeader(pal) {
      return `
        <div style="background:${pal.bg};">
          <div class="px-4 pt-2 pb-2 flex items-center justify-between">
            <div>
              <div class="text-[18px] font-bold leading-tight">Books Library</div>
              <div class="text-[11px]" style="color:${pal.muted};">68 Books · Zac Poonen &amp; Annie Poonen</div>
            </div>
            <div class="flex items-center gap-0.5" style="color:${pal.muted};">
              <span class="w-8 h-8 rounded-full flex items-center justify-center">${I.downloadCircle}</span>
              <span class="w-8 h-8 rounded-full flex items-center justify-center">${I.gridView}</span>
            </div>
          </div>
          <div class="px-4 pb-2">
            <div id="live-books-search" class="h-10 rounded-[24px] px-3.5 flex items-center gap-2 text-xs border" style="background:${pal.surface}; border-color:${pal.border};">
              ${I.search}
              <span class="truncate" style="color:${pal.muted};">Search Zac &amp; Annie Poonen books...</span>
            </div>
          </div>
        </div>`;
    },

    renderLiveBody(pal) {
      return `
        <div class="rounded-xl px-2.5 py-1.5 border text-[11px] font-semibold flex items-center gap-1.5" style="background:${pal.primaryContainer}; color:${pal.onPrimaryContainer}; border-color:${pal.accent};">
          <span>${I.library}</span><span class="truncate">All books by Zac Poonen &amp; Annie Poonen</span>
        </div>
        <div class="text-xs font-bold flex items-center gap-1.5">
          <span style="color:${pal.accent};">${I.clock}</span><span>Continue Reading</span>
        </div>
        <div class="rounded-xl p-2.5 border flex items-center gap-2.5 shadow-sm" style="background:${pal.surface}; border-color:${pal.border};">
          <div class="w-11 h-14 rounded-lg overflow-hidden shrink-0 shadow">${E.bookCoverSvg('LIVING AS', 'JESUS LIVED', '#1e3a8a', '#0b1120', 'ZAC POONEN')}</div>
          <div class="min-w-0 flex-1 space-y-1">
            <div class="text-xs font-bold truncate">Living As Jesus Lived</div>
            <div class="text-[10.5px]" style="color:${pal.muted};">Zac Poonen · Page 24 · 18%</div>
            <div class="h-1 rounded-full overflow-hidden" style="background:${pal.pillBg};"><div class="h-full" style="width:18%; background:${pal.accent};"></div></div>
          </div>
        </div>
        <div class="text-xs font-bold pt-1">Christian Living &amp; Home</div>
        <div class="grid grid-cols-2 gap-2.5">
          <div class="space-y-1.5">
            <div class="aspect-[3/4] rounded-xl overflow-hidden relative shadow-md border" style="border-color:${pal.border};">
              ${E.bookCoverSvg('LIVING AS', 'JESUS LIVED', '#1e3a8a', '#0b1120', 'ZAC POONEN')}
              <span class="absolute top-1.5 right-1.5 w-5 h-5 rounded-full flex items-center justify-center" style="background:${pal.scrim}; color:#34d399;">${I.checkCircle}</span>
              <div class="absolute left-0 right-0 bottom-0 h-[3px]" style="background:rgba(255,255,255,0.22);"><div class="h-full" style="width:18%; background:${pal.accent};"></div></div>
            </div>
            <div>
              <div class="text-[11px] font-semibold leading-tight truncate">Living As Jesus Lived</div>
              <div class="text-[9.5px] truncate" style="color:${pal.muted};">Zac Poonen</div>
            </div>
          </div>
          <div class="space-y-1.5">
            <div class="aspect-[3/4] rounded-xl overflow-hidden relative shadow-md border" style="border-color:${pal.border};">
              ${E.bookCoverSvg('A HEAVENLY', 'HOME', '#581c87', '#1e1b4b', 'ANNIE POONEN')}
              <span class="absolute top-1.5 right-1.5 w-5 h-5 rounded-full flex items-center justify-center" style="background:${pal.scrim}; color:#34d399;">${I.checkCircle}</span>
            </div>
            <div>
              <div class="text-[11px] font-semibold leading-tight truncate">A Heavenly Home</div>
              <div class="text-[9.5px] truncate" style="color:${pal.muted};">Annie Poonen</div>
            </div>
          </div>
        </div>`;
    },

    wireLiveInteractions({ showToast }) {
      const sb = document.getElementById('live-books-search');
      if (sb) sb.addEventListener('click', () => showToast('Focusing Books Library search'));
    },

    renderStage(beatIdx, pal) {
      if (beatIdx === 0) {
        return `
          <div class="h-full flex flex-col" style="background:${pal.bg};">
            ${catalogHeaderHtml(pal, { focused: false, typing: true })}
            <div class="px-3.5 space-y-2">
              <div class="rounded-xl px-2.5 py-1.5 border text-[10.5px] font-semibold flex items-center gap-1.5" style="background:${pal.primaryContainer}; color:${pal.onPrimaryContainer}; border-color:${pal.accent};">
                <span>${I.library}</span><span class="truncate">All books by Zac Poonen &amp; Annie Poonen · Offline-ready</span>
              </div>
              <div class="flex items-center gap-1.5 text-[10px] font-semibold">
                <span class="px-2.5 py-0.5 rounded-full" style="background:${pal.primaryContainer}; color:${pal.onPrimaryContainer};">All</span>
                <span class="px-2.5 py-0.5 rounded-full border" style="background:${pal.surfaceVar}; border-color:${pal.border};">English</span>
                <span class="px-2.5 py-0.5 rounded-full border" style="background:${pal.surfaceVar}; border-color:${pal.border};">Tamil</span>
                <span class="px-2.5 py-0.5 rounded-full border" style="background:${pal.surfaceVar}; border-color:${pal.border};">Hindi</span>
              </div>
              <div class="grid grid-cols-2 gap-2.5">
                <div class="space-y-1">
                  <div class="aspect-[3/4] rounded-xl overflow-hidden relative shadow-md border" style="border-color:${pal.border};">
                    ${E.bookCoverSvg('LIVING AS', 'JESUS LIVED', '#1e3a8a', '#0b1120', 'ZAC POONEN')}
                    <span class="absolute top-1.5 right-1.5 w-4 h-4 rounded-full flex items-center justify-center" style="background:${pal.scrim}; color:#34d399;">${I.checkCircle}</span>
                    <div class="absolute left-0 right-0 bottom-0 h-[3px]" style="background:rgba(255,255,255,0.22);"><div class="h-full" style="width:18%; background:${pal.accent};"></div></div>
                  </div>
                  <div class="text-[10.5px] font-semibold truncate">Living As Jesus Lived</div>
                  <div class="text-[9px]" style="color:${pal.muted};">Zac Poonen · 18%</div>
                </div>
                <div class="space-y-1">
                  <div class="aspect-[3/4] rounded-xl overflow-hidden relative shadow-md border" style="border-color:${pal.border};">
                    ${E.bookCoverSvg('A HEAVENLY', 'HOME', '#581c87', '#1e1b4b', 'ANNIE POONEN')}
                    <span class="absolute top-1.5 right-1.5 w-4 h-4 rounded-full flex items-center justify-center" style="background:${pal.scrim}; color:#34d399;">${I.checkCircle}</span>
                  </div>
                  <div class="text-[10.5px] font-semibold truncate">A Heavenly Home</div>
                  <div class="text-[9px]" style="color:${pal.muted};">Annie Poonen · Offline</div>
                </div>
              </div>
            </div>
          </div>`;
      }
      if (beatIdx === 1) {
        return `
          <div class="h-full flex flex-col" style="background:${pal.bg};">
            ${catalogHeaderHtml(pal, { focused: true, query: BOOK_QUERY })}
            <div class="px-3.5 space-y-2">
              <div class="text-[11px] font-semibold" style="color:${pal.muted};">1 matching book</div>
              <div id="t-book-card" class="rounded-xl border p-2.5 flex items-center gap-3 transition-transform" style="background:${pal.surface}; border-color:${pal.accent};">
                <div class="w-12 h-16 rounded-lg overflow-hidden shrink-0">${E.bookCoverSvg('LIVING AS', 'JESUS LIVED', '#1e3a8a', '#0b1120')}</div>
                <div class="min-w-0 flex-1 space-y-1">
                  <div class="text-xs font-bold">Living As Jesus Lived</div>
                  <div class="text-[10.5px]" style="color:${pal.muted};">Zac Poonen · Christian Living</div>
                  <span class="inline-block px-1.5 py-0.5 rounded text-[9.5px] font-bold" style="background:${pal.primaryContainer}; color:${pal.onPrimaryContainer};">Resume Page 24</span>
                </div>
              </div>
            </div>
          </div>`;
      }
      if (beatIdx === 2) return bookReaderHtml(pal);
      if (beatIdx === 3) {
        return E.scripturePopupModalHtml(pal, bookReaderHtml(pal), {
          ref: 'Romans 6:14',
          version: 'NIV',
          text: '“For sin shall no longer be your master, because you are not under the law, but under grace.”',
        });
      }
      if (beatIdx === 4) return bookReaderHtml(pal, { selected: false });
      if (beatIdx === 5) return bookReaderHtml(pal, { selected: true, toolbar: true });
      if (beatIdx === 6) return bookReaderHtml(pal, { selected: true, highlighted: true, toolbar: true });
      if (beatIdx === 7) {
        return E.modalOverReader(bookReaderHtml(pal, { selected: true, highlighted: true }), `
          <div class="rounded-t-2xl border-t p-3.5 space-y-2.5 sheet-enter" style="background:${pal.surface}; border-color:${pal.border}; color:${pal.fg};">
            <div class="w-8 h-1 rounded-full mx-auto opacity-35" style="background:${pal.muted};"></div>
            <div class="flex items-center justify-between text-xs">
              <span class="font-bold">Page 24 Note</span>
              <div class="flex items-center gap-2 font-semibold">
                <span style="color:${pal.muted};">Cancel</span>
                <span id="t-book-save-note" class="inline-block px-2.5 py-1 rounded-lg transition-transform" style="color:${pal.accent};">Save Note</span>
              </div>
            </div>
            <div class="rounded-lg p-2 text-[10.5px] border-l-[3px]" style="background:${pal.surfaceVar}; border-left-color:#f59e0b; color:${pal.muted};">
              “Christ overcame temptation as a man in the power of the Spirit...”
            </div>
            <div class="rounded-xl border px-3 py-2 text-xs min-h-[54px]" style="background:${pal.surfaceVar}; border-color:${pal.accent};">
              <span id="t-bnote-typed"></span><span id="t-bnote-cursor" class="cursor-blink" style="display:none;">|</span><span id="t-bnote-ph" style="color:${pal.muted};">Write a note...</span>
            </div>
          </div>`);
      }
      if (beatIdx === 8) return bookReaderHtml(pal, { selected: true, highlighted: true, hasNote: true });
      if (beatIdx === 9) {
        return E.modalOverReader(bookReaderHtml(pal, { highlighted: true, hasNote: true }), `
          <div class="rounded-t-2xl border-t p-3.5 space-y-2.5 sheet-enter" style="background:${pal.surface}; border-color:${pal.border}; color:${pal.fg}; height: 76%;">
            <div class="w-8 h-1 rounded-full mx-auto opacity-35" style="background:${pal.muted};"></div>
            <div class="flex items-center justify-between">
              <div><div class="text-sm font-bold">Highlights &amp; Notes</div><div class="text-[10px]" style="color:${pal.muted};">Living As Jesus Lived</div></div>
              <span id="t-hl-close" class="w-7 h-7 rounded-full border inline-flex items-center justify-center transition-transform" style="background:${pal.surfaceElevated}; border-color:${pal.border};">${I.close}</span>
            </div>
            <div class="rounded-xl border p-2.5 space-y-1.5" style="background:${pal.bg}; border-color:${pal.border}; border-left:3px solid #f59e0b;">
              <div class="flex items-center justify-between text-[10px] font-bold" style="color:${pal.accent};">
                <span>Page 24</span><span class="inline-flex items-center gap-0.5"><span>Jump</span>${I.openOut}</span>
              </div>
              <p class="text-[11px] leading-snug">“Christ overcame temptation as a man in the power of the Spirit...”</p>
              <div class="rounded-lg px-2 py-1 text-[10.5px] flex items-center gap-1.5" style="background:${pal.surfaceElevated};"><span style="color:${pal.accent};">${I.note}</span><span>${BOOK_NOTE}</span></div>
            </div>
          </div>`);
      }
      if (beatIdx === 10) return bookReaderHtml(pal, { highlighted: true, hasNote: true });
      if (beatIdx === 11) {
        return E.modalOverReader(bookReaderHtml(pal, { highlighted: true, hasNote: true }), `
          <div class="rounded-t-2xl border-t p-3.5 space-y-2 sheet-enter" style="background:${pal.surface}; border-color:${pal.border}; color:${pal.fg}; height: 76%;">
            <div class="w-8 h-1 rounded-full mx-auto opacity-35" style="background:${pal.muted};"></div>
            <div class="text-sm font-bold">Table of Contents</div>
            <div class="space-y-1.5 text-xs">
              <div class="flex justify-between py-1.5 px-2 rounded-lg" style="color:${pal.muted};"><span>Chapter 2: The New Way</span><span>p. 14</span></div>
              <div class="flex justify-between py-1.5 px-2 rounded-lg border" style="background:${pal.surfaceVar}; border-color:${pal.border};"><span class="font-semibold">Chapter 3: Victory Over Sin</span><span>p. 24</span></div>
              <div id="t-toc-ch4" class="flex justify-between py-2 px-2.5 rounded-xl border font-bold transition-transform" style="background:${pal.primaryContainer}; color:${pal.onPrimaryContainer}; border-color:${pal.accent};"><span>Chapter 4: Walking in Liberty</span><span>p. 36</span></div>
              <div class="flex justify-between py-1.5 px-2 rounded-lg" style="color:${pal.muted};"><span>Chapter 5: Rest in God</span><span>p. 49</span></div>
            </div>
          </div>`);
      }
      return bookReaderHtml(pal, { chapter4: true });
    },

    onBeatFrame({ beatIdx, beatFrac, pal }) {
      if (beatIdx === 0) {
        const sb = document.getElementById('t-books-search');
        const bt = document.getElementById('t-book-typed');
        const bph = document.getElementById('t-book-ph');
        const bc = document.getElementById('t-book-cursor');
        const isFocused = beatFrac >= 0.42;
        const typeF = Math.max(0, Math.min(1, (beatFrac - 0.50) / 0.38));
        const len = beatFrac < 0.50 ? 0 : Math.min(BOOK_QUERY.length, Math.floor(typeF * BOOK_QUERY.length) + 1);
        if (sb) sb.style.borderColor = isFocused ? pal.accent : pal.border;
        if (bt) bt.textContent = BOOK_QUERY.slice(0, len);
        if (bph) bph.style.display = isFocused ? 'none' : 'inline';
        if (bc) bc.style.display = isFocused ? 'inline' : 'none';
      } else if (beatIdx === 4) {
        const q = document.getElementById('t-book-quote');
        if (q) q.style.background = beatFrac >= 0.54 ? pal.primaryContainer : 'transparent';
      } else if (beatIdx === 5) {
        const sw = document.getElementById('t-book-swatch-amber');
        const q = document.getElementById('t-book-quote');
        const picked = beatFrac >= 0.60;
        const press = beatFrac >= 0.48 && beatFrac <= 0.80;
        if (sw) {
          sw.textContent = picked ? '✓' : '';
          sw.style.borderColor = picked ? pal.accent : 'rgba(0,0,0,0.22)';
          sw.style.transform = press ? 'scale(0.84)' : 'scale(1)';
        }
        if (q) q.style.background = picked ? 'rgba(251, 191, 36, 0.28)' : pal.primaryContainer;
      } else if (beatIdx === 7) {
        const nt = document.getElementById('t-bnote-typed');
        const nph = document.getElementById('t-bnote-ph');
        const nc = document.getElementById('t-bnote-cursor');
        const sb = document.getElementById('t-book-save-note');
        const typeF = Math.max(0, Math.min(1, (beatFrac - 0.16) / 0.44));
        const len = beatFrac < 0.16 ? 0 : Math.min(BOOK_NOTE.length, Math.floor(typeF * BOOK_NOTE.length) + 1);
        if (nt) nt.textContent = BOOK_NOTE.slice(0, len);
        if (nph) nph.style.display = beatFrac >= 0.14 ? 'none' : 'inline';
        if (nc) nc.style.display = (beatFrac >= 0.14 && beatFrac < 0.68) ? 'inline' : 'none';
        if (sb) {
          const push = beatFrac >= 0.68 && beatFrac <= 0.90;
          sb.style.background = push ? pal.primaryContainer : 'transparent';
          sb.style.transform = push ? 'translateY(1.5px) scale(0.92)' : 'translateY(0) scale(1)';
        }
      }
    },
  };
})();
