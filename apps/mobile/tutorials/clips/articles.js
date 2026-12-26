(function () {
  const E = window.ChristianTutorialEngine;
  const I = E.M_ICONS;
  const ART_QUERY = 'peace';
  const AI_ART_SUMMARY = '1. Anxiety fades when we seek God’s kingdom first (Matt 6:33).\n2. Rest comes from trusting the Father in every trial rather than fighting alone.';

  function yearHeaderHtml(year, count, pal) {
    return `
      <div class="flex items-center gap-2 pt-1">
        <span class="text-[14px] font-bold">${year}</span>
        <span class="px-2 py-0.5 rounded-full text-[10px] font-semibold" style="background:${pal.primaryContainer}; color:${pal.onPrimaryContainer};">${count}</span>
      </div>`;
  }

  function articleRowHtml(pal, { id, title, date, pct, match = false, fav = false }) {
    return `
      <div ${id ? `id="${id}"` : ''} class="rounded-2xl border p-2.5 flex items-center gap-2.5 transition-transform" style="background:${pal.surface}; border-color:${match ? pal.accent : pal.border};">
        ${E.progressRingSvg(pct, pal)}
        <div class="min-w-0 flex-1 space-y-0.5">
          <div class="text-xs font-semibold leading-snug truncate">${title}</div>
          <div class="flex items-center justify-between gap-2 text-[10px]" style="color:${pal.muted};">
            <span>${date}</span>
            <span class="flex items-center gap-1.5 shrink-0">${I.clock}<span style="color:${fav ? pal.fav : pal.muted};">${fav ? I.heart : I.heartOutline}</span></span>
          </div>
          ${match ? `<div class="text-[10px] font-semibold" style="color:${pal.accent};">Content match</div>` : ''}
        </div>
      </div>`;
  }

  function browserHeaderHtml(pal, opts = {}) {
    const favActive = !!opts.favFilter;
    return `
      <div class="px-3.5 pt-2.5 pb-1 flex items-center justify-between shrink-0">
        <div>
          <div class="text-base font-bold leading-tight">Articles</div>
          <div class="text-[10.5px]" style="color:${pal.muted};">324 articles</div>
        </div>
        <span class="w-7 h-7 rounded-full flex items-center justify-center" style="color:${pal.muted};">${I.refresh}</span>
      </div>
      <div class="px-3.5 pb-1.5 shrink-0">
        <div id="t-art-search" class="h-9 rounded-[24px] px-3 flex items-center gap-2 text-xs border transition-transform" style="background:${pal.surface}; border-color:${opts.focused ? pal.accent : pal.border};">
          ${I.search}
          <div class="flex-1 truncate font-medium">
            ${opts.typing ? `<span id="t-art-typed"></span><span id="t-art-cursor" class="cursor-blink" style="display:none;">|</span><span id="t-art-ph" style="color:${pal.muted};">Search articles &amp; offline content...</span>` : (opts.query || `<span style="color:${pal.muted};">Search articles &amp; offline content...</span>`)}
          </div>
        </div>
      </div>
      <div class="px-3.5 pb-1.5 flex items-center gap-1.5 overflow-x-auto no-scrollbar text-[10px] font-semibold shrink-0">
        <span id="t-chip-fav" class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border shrink-0 transition-transform" style="background:${favActive ? 'rgba(225,29,72,0.14)' : pal.surfaceVar}; border-color:${favActive ? pal.fav : pal.border}; color:${favActive ? pal.fav : pal.fg};">
          <span>${favActive ? I.heart : I.heartOutline}</span><span>Favourites</span>
        </span>
        <span class="px-2.5 py-0.5 rounded-full shrink-0" style="background:${pal.primaryContainer}; color:${pal.onPrimaryContainer};">All</span>
        <span class="px-2.5 py-0.5 rounded-full border shrink-0" style="background:${pal.surfaceVar}; border-color:${pal.border};">English</span>
        <span class="px-2.5 py-0.5 rounded-full border shrink-0" style="background:${pal.surfaceVar}; border-color:${pal.border};">Tamil</span>
      </div>
      <div class="px-3.5 pb-1.5 flex items-center justify-between gap-1 text-[10px] font-semibold shrink-0">
        <span class="px-2.5 py-0.5 rounded-full border" style="background:${pal.surfaceVar}; border-color:${pal.border};">Read later</span>
        <span class="px-2.5 py-0.5 rounded-full border" style="background:${pal.surfaceVar}; border-color:${pal.border};">In progress</span>
        <span class="px-2.5 py-0.5 rounded-full border" style="background:${pal.surfaceVar}; border-color:${pal.border};">Completed</span>
      </div>`;
  }

  function articleReaderHtml(pal, opts = {}) {
    const fav = !!opts.fav;
    const highlighted = !!opts.highlighted;
    const toolbar = !!opts.toolbar;
    const quoteStyle = highlighted ? 'background:rgba(251, 191, 36, 0.28);' : 'background:transparent;';

    const floatingBar = toolbar ? `
      <div id="t-art-toolbar" class="absolute left-2 right-2 top-0 flex justify-center z-10 pointer-events-none transition-all duration-200" style="opacity:0; transform:translateY(6px);">
        <div class="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full border shadow-xl text-[11px] pointer-events-auto" style="background:${pal.surface}; border-color:${pal.border};">
          <span id="t-art-swatch-amber" class="w-4 h-4 rounded-full border inline-flex items-center justify-center text-[9px] font-bold transition-transform" style="background:#fde68a; border-color:${highlighted ? pal.accent : 'rgba(0,0,0,0.22)'}; color:#451a03;">${highlighted ? '✓' : ''}</span>
          <span class="w-4 h-4 rounded-full border inline-block" style="background:#bbf7d0; border-color:rgba(0,0,0,0.22);"></span>
          <span class="w-4 h-4 rounded-full border inline-block" style="background:#bfdbfe; border-color:rgba(0,0,0,0.22);"></span>
          <span class="h-3.5 w-px mx-0.5" style="background:${pal.border};"></span>
          <span class="px-1 opacity-80 inline-flex items-center" title="Copy">${I.copy}</span>
          <span class="px-1 opacity-80 inline-flex items-center" title="Share">${I.share}</span>
        </div>
      </div>` : '';

    return `
      <div class="h-full flex flex-col relative" style="background:${pal.bg}; color:${pal.fg};">
        <div class="px-3.5 py-1.5 flex items-center justify-end gap-1.5 border-b shrink-0" style="background:${pal.surface}; border-color:${pal.border};">
          <span class="w-7 h-7 rounded-full inline-flex items-center justify-center text-xs font-serif font-bold opacity-85">Aa</span>
          <span class="w-7 h-7 rounded-full inline-flex items-center justify-center opacity-85" title="Share">${I.share}</span>
        </div>
        <div class="h-[2.5px] shrink-0" style="background:transparent;"><div class="h-full" style="width:${opts.progress || 35}%; background:${pal.accent};"></div></div>
        <div class="flex-1 overflow-hidden px-4 py-3 space-y-2.5 text-[12px] leading-relaxed">
          <div class="space-y-1.5 pb-2 border-b" style="border-color:${pal.border};">
            <div class="text-[17px] font-bold leading-tight">Living in God’s Peace</div>
            <div class="text-[10.5px]" style="color:${pal.muted};">Zac Poonen  ·  Mar 12, 2025</div>
            <div class="flex items-center gap-1.5 pt-1 text-[10.5px] font-semibold flex-wrap">
              <span id="t-reader-fav" class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border transition-transform" style="background:${fav ? 'rgba(225,29,72,0.14)' : pal.surfaceVar}; border-color:${fav ? pal.fav : pal.border}; color:${fav ? pal.fav : pal.fg};">
                <span>${fav ? I.heart : I.heartOutline}</span><span>Favourite</span>
              </span>
              <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border" style="background:${pal.surfaceVar}; border-color:${pal.border};">
                <span>${I.clock}</span><span>Read later</span>
              </span>
              <span id="t-reader-ask" class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-bold transition-transform" style="background:${pal.accent}; color:${pal.onAccent};">
                <span>${I.sparkle}</span><span>Ask AI</span>
              </span>
            </div>
          </div>
          <p class="pt-0.5">
            Worry drains our spirit, yet Jesus calls us to trust the Father first as promised in
            <span id="t-art-ref" class="inline-block font-semibold underline decoration-2 underline-offset-2 px-0.5 rounded transition-transform" style="color:${pal.accent};">Matthew 6:33</span>.
          </p>
          <div class="relative pt-10">
            ${floatingBar}
            <div id="t-art-quote" class="block px-2 py-1.5 -mx-2 rounded-lg transition-colors" style="${quoteStyle}">
              True peace is not the absence of trials, but resting securely in the Father’s faithful care every single day.
            </div>
          </div>
        </div>
      </div>`;
  }

  window.CHRISTIAN_TUTORIAL_CLIPS.articles = {
    id: 'articles',
    navLabel: 'Articles',
    navIcon: I.article,
    badge: 'Word for the Week Articles',
    title: 'Articles Browser & Reader Tutorial',
    subtitle: 'Offline FTS5 search, Favourite saving, inline Scripture Popup, Highlights & Google AI Mode synthesis.',
    liveBadge: 'Articles Screen',
    fabLabel: 'How Articles & Ask AI work',
    sheetTitle: 'How Articles Work',
    liveBodyClass: 'px-4 pb-16 space-y-2.5',
    fabBottom: '16px',
    totalMs: 38800,
    voiceover: 'In Articles, tap the search bar to search titles or offline text. Content matches appear below. Tap an article card to start reading. Inside the reader, tap Favourite to save this teaching to your list. Tap any underlined scripture link like Matthew 6 verse 33. The verse pops up right over the article. Tap Done to continue. Select any sentence to highlight, copy, or share it from the toolbar. Go back to see your progress saved, then tap Ask AI about these articles. In Google AI Mode, scroll the prompt down and tap Yes, continue. Google AI then streams a clear summary with links to each article.',
    chapters: [
      { label: 'Offline Search', startBeat: 0, endBeat: 1 },
      { label: 'Reader & Scripture', startBeat: 2, endBeat: 5 },
      { label: 'Ask AI', startBeat: 6, endBeat: 8 },
    ],
    beats: [
      { durMs: 4200, zoom: false, phrase: 'In Articles, tap the search bar', title: 'Browse & Search Offline', caption: 'Shows Favourites + language chips and filter strip; taps search and types “peace”.', targetId: 't-art-search', pressRange: [0.24, 0.34], cursorUntil: 0.38 },
      { durMs: 3800, zoom: false, phrase: 'Content matches appear below.', title: 'Content Match → Open Article', caption: 'Offline FTS5 results appear with Content match labels; tap Living in God’s Peace.', targetId: 't-art-row-1', pressRange: [0.46, 0.80], transition: 'none' },
      { durMs: 4000, zoom: false, phrase: 'Inside the reader, tap Favourite', title: 'Hero Header: Favourite', caption: 'Pushes into ArticleReaderScreen (Favourite, Read later & Ask AI pills); taps Favourite.', targetId: 't-reader-fav', pressRange: [0.46, 0.80], transition: 'push' },
      { durMs: 4200, zoom: true, zoomWindow: [0.32, 0.86], phrase: 'Tap any underlined scripture link', title: 'Tap Inline Matthew 6:33', caption: 'Zooms into underlined Matthew 6:33 inside the article and taps it.', targetId: 't-art-ref', pressRange: [0.48, 0.82], transition: 'none' },
      { durMs: 4200, zoom: false, phrase: 'The verse pops up right over', title: 'Scripture Verse Popup', caption: 'ScriptureVersePopup rises cleanly over the article with NIV text; tap Done to close.', targetId: 't-popup-close', pressRange: [0.68, 0.88], transition: 'none' },
      { durMs: 4600, zoom: false, phrase: 'Select any sentence to highlight', title: 'Highlight, Copy & Share Toolbar', caption: 'Taps quote to reveal Articles FloatingSelectionBar (colors, Copy & Share); highlights amber.', targetId: 't-art-quote', altTargetId: 't-art-swatch-amber', switchAt: 0.44, pressRange: [0.18, 0.34], altPressRange: [0.62, 0.86], transition: 'none', hasCustomPush: true },
      { durMs: 4600, zoom: true, zoomWindow: [0.36, 0.88], phrase: 'Go back to see your progress saved', title: 'Return (65% ♥) → Ask AI', caption: 'Slides back showing 65% progress & ♥ Favourite; zooms into Ask AI about these articles.', targetId: 't-art-ask-all', pressRange: [0.54, 0.84], transition: 'pop' },
      { durMs: 4400, zoom: false, phrase: 'In Google AI Mode, scroll the prompt', title: 'Google AI Mode Consent', caption: 'Google AI Mode rises from bottom; popup scrolls prompt down to enable & tap Yes continue.', targetId: 't-ai-prompt', altTargetId: 't-ai-yes', switchAt: 0.56, pressRange: [0.68, 0.90], transition: 'fromBottom', hasCustomPush: ({ useAlt }) => useAlt },
      { durMs: 4800, zoom: false, phrase: 'Google AI then streams a clear summary', title: 'Generative AI Article Summary', caption: 'Popup closes in place and streams a summary synthesizing matched Word for the Week articles.', targetId: null, transition: 'none' },
    ],

    renderLiveHeader(pal) {
      return `
        <div style="background:${pal.bg};">
          <div class="px-4 pt-2 pb-1 flex items-center justify-between">
            <div>
              <div class="text-[18px] font-bold leading-tight">Articles</div>
              <div class="text-[11px]" style="color:${pal.muted};">324 articles</div>
            </div>
            <span class="w-8 h-8 rounded-full flex items-center justify-center" style="color:${pal.muted};">${I.refresh}</span>
          </div>
          <div class="px-4 pb-2">
            <div id="live-art-search" class="h-10 rounded-[24px] px-3.5 flex items-center gap-2 text-xs border" style="background:${pal.surface}; border-color:${pal.border};">
              ${I.search}
              <span class="truncate" style="color:${pal.muted};">Search articles &amp; offline content...</span>
            </div>
          </div>
        </div>`;
    },

    renderLiveBody(pal) {
      return `
        <div class="flex items-center gap-1.5 overflow-x-auto no-scrollbar text-[10.5px] font-semibold">
          <span class="px-2.5 py-0.5 rounded-full border shrink-0 inline-flex items-center gap-1" style="background:${pal.surfaceVar}; border-color:${pal.border};">${I.heartOutline}<span>Favourites</span></span>
          <span class="px-2.5 py-0.5 rounded-full shrink-0" style="background:${pal.primaryContainer}; color:${pal.onPrimaryContainer};">All</span>
          <span class="px-2.5 py-0.5 rounded-full border shrink-0" style="background:${pal.surfaceVar}; border-color:${pal.border};">English</span>
          <span class="px-2.5 py-0.5 rounded-full border shrink-0" style="background:${pal.surfaceVar}; border-color:${pal.border};">Tamil</span>
        </div>
        <div class="flex items-center justify-between gap-1 text-[10.5px] font-semibold pb-0.5">
          <span class="px-2.5 py-0.5 rounded-full border" style="background:${pal.surfaceVar}; border-color:${pal.border};">Read later</span>
          <span class="px-2.5 py-0.5 rounded-full border" style="background:${pal.surfaceVar}; border-color:${pal.border};">In progress</span>
          <span class="px-2.5 py-0.5 rounded-full border" style="background:${pal.surfaceVar}; border-color:${pal.border};">Completed</span>
        </div>
        ${yearHeaderHtml(2025, 2, pal)}
        ${articleRowHtml(pal, { title: "Living in God's Peace", date: 'Mar 12, 2025', pct: 35 })}
        ${articleRowHtml(pal, { title: 'The Freedom of Forgiveness', date: 'Feb 18, 2025', pct: 100, fav: true })}
        ${yearHeaderHtml(2024, 1, pal)}
        ${articleRowHtml(pal, { title: 'Resting in the Father’s Love', date: 'Dec 04, 2024', pct: 0 })}`;
    },

    wireLiveInteractions({ showToast }) {
      const sb = document.getElementById('live-art-search');
      if (sb) sb.addEventListener('click', () => showToast('Focusing Articles search'));
    },

    renderStage(beatIdx, pal) {
      if (beatIdx === 0) {
        return `
          <div class="h-full flex flex-col" style="background:${pal.bg};">
            ${browserHeaderHtml(pal, { favFilter: false, typing: true })}
            <div id="t-search-bar-line" class="h-0.5 shrink-0 opacity-0 transition-opacity" style="background:${pal.accent};"></div>
            <div class="px-3.5 space-y-2">
              ${yearHeaderHtml(2025, 2, pal)}
              ${articleRowHtml(pal, { title: "Living in God's Peace", date: 'Mar 12, 2025', pct: 35 })}
              ${articleRowHtml(pal, { title: 'The Freedom of Forgiveness', date: 'Feb 18, 2025', pct: 100, fav: true })}
            </div>
          </div>`;
      }
      if (beatIdx === 1) {
        return `
          <div class="h-full flex flex-col" style="background:${pal.bg};">
            ${browserHeaderHtml(pal, { focused: true, query: ART_QUERY })}
            <div class="px-3.5 space-y-2">
              <div class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-[10.5px] font-bold" style="background:${pal.primaryContainer}; color:${pal.onPrimaryContainer}; border-color:${pal.accent};">
                <span>${I.sparkle}</span><span>Ask AI about these articles</span>
              </div>
              ${yearHeaderHtml(2025, 1, pal)}
              ${articleRowHtml(pal, { id: 't-art-row-1', title: "Living in God's Peace", date: 'Mar 12, 2025', pct: 35, match: true })}
              ${yearHeaderHtml(2024, 1, pal)}
              ${articleRowHtml(pal, { title: 'Resting in the Father’s Love', date: 'Dec 04, 2024', pct: 0, match: true })}
            </div>
          </div>`;
      }
      if (beatIdx === 2) return articleReaderHtml(pal, { fav: false });
      if (beatIdx === 3) return articleReaderHtml(pal, { fav: true });
      if (beatIdx === 4) {
        return E.scripturePopupModalHtml(pal, articleReaderHtml(pal, { fav: true }), {
          ref: 'Matthew 6:33',
          version: 'NIV',
          text: '“But seek first his kingdom and his righteousness, and all these things will be given to you as well.”',
        });
      }
      if (beatIdx === 5) return articleReaderHtml(pal, { fav: true, toolbar: true });
      if (beatIdx === 6) {
        return `
          <div class="h-full flex flex-col" style="background:${pal.bg};">
            ${browserHeaderHtml(pal, { focused: true, query: ART_QUERY })}
            <div class="px-3.5 space-y-2">
              <div id="t-art-ask-all" class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-[10.5px] font-bold transition-transform" style="background:${pal.primaryContainer}; color:${pal.onPrimaryContainer}; border-color:${pal.accent};">
                <span>${I.sparkle}</span><span>Ask AI about these articles</span>
              </div>
              ${yearHeaderHtml(2025, 1, pal)}
              ${articleRowHtml(pal, { title: "Living in God's Peace", date: 'Mar 12, 2025', pct: 65, match: true, fav: true })}
              ${yearHeaderHtml(2024, 1, pal)}
              ${articleRowHtml(pal, { title: 'Resting in the Father’s Love', date: 'Dec 04, 2024', pct: 0, match: true })}
            </div>
          </div>`;
      }
      if (beatIdx === 7) {
        return E.googleAiConsentHtml(pal, {
          url: '🔒 google.com/search?udm=50&amp;q=peace...',
          promptLines: '“Respond in English.<br/>Read these Word for the Week articles.<br/>Answer: peace in trials.”',
        });
      }
      return `
        <div class="h-full flex flex-col" style="background:${pal.bg};">
          <div class="px-3 py-1.5 flex items-center justify-between text-[10px]" style="background:${pal.surface}; border-bottom:1px solid ${pal.border};">
            <div class="flex items-center gap-2.5 font-semibold"><span class="pb-0.5" style="color:${pal.accent}; border-bottom:2px solid ${pal.accent};">AI Mode</span><span style="color:${pal.muted};">All</span><span style="color:${pal.muted};">Books</span></div>
            <span class="font-mono" style="color:${pal.muted};">google.com</span>
          </div>
          <div class="p-3 space-y-2.5">
            <div class="rounded-2xl px-3 py-1.5 text-[11px]" style="background:${pal.surfaceElevated};">“Summarize what these Word for the Week articles teach about peace…”</div>
            <div class="rounded-xl p-2.5 text-[11px] leading-relaxed border space-y-1.5" style="background:${pal.surface}; border-color:${pal.border};">
              <div class="font-bold flex items-center gap-1" style="color:${pal.accent};">${I.sparkle}<span>Google AI Mode Summary</span></div>
              <p class="whitespace-pre-line min-h-[54px]"><span id="t-ai-result-stream"></span><span id="t-ai-cursor" class="cursor-blink font-bold">|</span></p>
            </div>
            <div class="flex gap-1.5 text-[10px]">
              <span class="px-2 py-1 rounded-lg border font-semibold inline-flex items-center gap-1" style="background:${pal.surface}; border-color:${pal.border};">${I.article}<span>Peace · 2025</span></span>
              <span class="px-2 py-1 rounded-lg border font-semibold inline-flex items-center gap-1" style="background:${pal.surface}; border-color:${pal.border};">${I.article}<span>Rest · 2024</span></span>
            </div>
          </div>
        </div>`;
    },

    onBeatFrame({ beatIdx, beatFrac, pal }) {
      if (beatIdx === 0) {
        const sb = document.getElementById('t-art-search');
        const bt = document.getElementById('t-art-typed');
        const bph = document.getElementById('t-art-ph');
        const bc = document.getElementById('t-art-cursor');
        const bar = document.getElementById('t-search-bar-line');
        const isFocused = beatFrac >= 0.34;
        const typeF = Math.max(0, Math.min(1, (beatFrac - 0.40) / 0.38));
        const len = beatFrac < 0.40 ? 0 : Math.min(ART_QUERY.length, Math.floor(typeF * ART_QUERY.length) + 1);
        if (sb) sb.style.borderColor = isFocused ? pal.accent : pal.border;
        if (bt) bt.textContent = ART_QUERY.slice(0, len);
        if (bph) bph.style.display = isFocused ? 'none' : 'inline';
        if (bc) bc.style.display = isFocused ? 'inline' : 'none';
        if (bar) bar.style.opacity = beatFrac >= 0.80 ? '1' : '0';
      } else if (beatIdx === 2) {
        const favBtn = document.getElementById('t-reader-fav');
        const on = beatFrac >= 0.58;
        if (favBtn) {
          favBtn.style.background = on ? 'rgba(225,29,72,0.14)' : pal.surfaceVar;
          favBtn.style.borderColor = on ? pal.fav : pal.border;
          favBtn.style.color = on ? pal.fav : pal.fg;
          favBtn.firstElementChild.innerHTML = on ? I.heart : I.heartOutline;
        }
      } else if (beatIdx === 5) {
        const tb = document.getElementById('t-art-toolbar');
        const sw = document.getElementById('t-art-swatch-amber');
        const q = document.getElementById('t-art-quote');
        const selected = beatFrac >= 0.28;
        const toolbarShown = beatFrac >= 0.38;
        const picked = beatFrac >= 0.72;
        const press = beatFrac >= 0.62 && beatFrac <= 0.86;
        if (tb) {
          tb.style.opacity = toolbarShown ? '1' : '0';
          tb.style.transform = toolbarShown ? 'translateY(0)' : 'translateY(6px)';
        }
        if (sw) {
          sw.textContent = picked ? '✓' : '';
          sw.style.borderColor = picked ? pal.accent : 'rgba(0,0,0,0.22)';
          sw.style.transform = press ? 'scale(0.84)' : 'scale(1)';
        }
        if (q) q.style.background = picked ? 'rgba(251, 191, 36, 0.28)' : (selected ? pal.primaryContainer : 'transparent');
      } else if (beatIdx === 7) {
        E.googleAiConsentAnimate(beatFrac);
      } else if (beatIdx === 8) {
        const resEl = document.getElementById('t-ai-result-stream');
        const curEl = document.getElementById('t-ai-cursor');
        if (resEl) {
          const frac = Math.min(1, Math.max(0.05, beatFrac / 0.68));
          resEl.textContent = AI_ART_SUMMARY.slice(0, Math.floor(frac * AI_ART_SUMMARY.length));
          if (curEl) curEl.style.display = frac < 1 ? 'inline' : 'none';
        }
      }
    },
  };
})();
