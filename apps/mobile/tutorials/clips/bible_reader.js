(function () {
  const E = window.ChristianTutorialEngine;
  const I = E.M_ICONS;

  const VERSE_30_BSB = 'And do not grieve the Holy Spirit of God, in whom you were sealed for the day of redemption.';
  const VERSE_31_BSB = 'Get rid of all bitterness, rage and anger, outcry and slander, along with every form of malice.';
  const VERSE_32_BSB = 'Be kind and tenderhearted to one another, forgiving each other, just as in Christ God forgave you.';

  const VERSE_30_NIV = 'And do not grieve the Holy Spirit of God, with whom you were sealed for the day of redemption.';
  const VERSE_31_NIV = 'Get rid of all bitterness, rage and anger, brawling and slander, along with every form of malice.';
  const VERSE_32_NIV = 'Be kind and compassionate to one another, forgiving each other, just as in Christ God forgave you.';

  const NOTE_TEXT = 'Christ forgave first';
  const AI_VERSE_SUMMARY = 'Ephesians 4:32 calls believers to mirror God’s mercy:\n1. Kindness & compassion replace bitterness (v.31).\n2. Forgive freely—not by merit, just as Christ forgave you.';

  function bibleReaderHtml(pal, opts = {}) {
    const ver = opts.version || 'BSB';
    const v30 = ver === 'NIV' ? VERSE_30_NIV : VERSE_30_BSB;
    const v31 = ver === 'NIV' ? VERSE_31_NIV : VERSE_31_BSB;
    const v32 = ver === 'NIV' ? VERSE_32_NIV : VERSE_32_BSB;
    const selected = !!opts.selected;
    const withBar = !!opts.actionBar;
    const highlighted = !!opts.highlighted;
    const hasNote = !!opts.hasNote;
    const noteMode = !!opts.noteMode;

    const amberBg = 'rgba(251, 191, 36, 0.28)';
    const amberBorder = '#f59e0b';
    const v32Style = highlighted
      ? `background:${amberBg}; border-left:3px solid ${amberBorder};`
      : (selected ? `background:${pal.primaryContainer}; border-left:3px solid ${pal.accent};` : '');

    const swatches = [
      { id: 't-swatch-amber', color: '#fde68a', isAmber: true },
      { color: '#bbf7d0' }, { color: '#bfdbfe' }, { color: '#fbcfe8' }, { color: '#fed7aa' }, { color: '#ddd6fe' },
    ].map(s => {
      const active = s.isAmber && highlighted;
      return `<span ${s.id ? `id="${s.id}"` : ''} class="w-5 h-5 rounded-full shrink-0 border flex items-center justify-center text-[10px] font-bold transition-transform" style="background:${s.color}; border-color:${active ? pal.accent : 'rgba(0,0,0,0.22)'}; border-width:${active ? '2px' : '1px'}; color:#451a03;">${active ? '✓' : ''}</span>`;
    }).join('');

    const noteBody = `
      <div class="space-y-1.5">
        <div class="flex items-center justify-between text-[11px]">
          <span class="text-[10px] font-bold tracking-wider" style="color:${pal.muted};">YOUR NOTE</span>
          <div class="flex items-center gap-2 font-semibold">
            <span style="color:${pal.muted};">Cancel</span>
            <span id="t-save-note" class="px-2 py-0.5 rounded-lg transition-transform" style="color:${pal.accent};">Save Note</span>
          </div>
        </div>
        <div class="rounded-xl border px-2.5 py-2 text-[11.5px] min-h-[48px]" style="background:${pal.surfaceVar}; border-color:${pal.accent};">
          <span id="t-note-typed"></span><span id="t-note-cursor" class="cursor-blink">|</span><span id="t-note-ph" style="color:${pal.muted};">Write a note...</span>
        </div>
      </div>`;

    const actionsBody = `
      <div class="flex items-center gap-1.5">
        ${highlighted ? `<span class="w-8 h-9 rounded-2xl border flex items-center justify-center shrink-0" style="background:${pal.surfaceElevated}; border-color:${pal.border}; color:${pal.muted};">${I.close}</span>` : ''}
        <div class="flex-1 h-9 rounded-2xl border px-2.5 flex items-center gap-2" style="background:${pal.surfaceElevated}; border-color:${pal.border};">
          <span style="color:${pal.muted};">${I.palette}</span>
          <div class="h-4 w-px" style="background:${pal.border};"></div>
          <div id="t-swatch-row" class="flex items-center gap-1.5 overflow-hidden">${swatches}</div>
        </div>
      </div>
      <div class="flex items-center gap-1.5 text-[10px] font-semibold">
        <div id="t-verse-ask-ai" class="flex-1 py-2 px-1 rounded-xl border text-center transition-transform flex flex-col items-center gap-0.5" style="background:${pal.primaryContainer}; color:${pal.onPrimaryContainer}; border-color:${pal.accent};">
          <span>${I.sparkle}</span><span>Ask AI</span>
        </div>
        <div class="flex-1 py-2 px-1 rounded-xl border text-center flex flex-col items-center gap-0.5" style="background:${pal.surfaceElevated}; border-color:${pal.border};">
          <span style="color:${pal.muted};">${I.bookmark}</span><span>Save</span>
        </div>
        <div id="t-verse-note" class="flex-1 py-2 px-1 rounded-xl border text-center transition-transform flex flex-col items-center gap-0.5" style="background:${hasNote ? pal.primaryContainer : pal.surfaceElevated}; color:${hasNote ? pal.onPrimaryContainer : pal.fg}; border-color:${hasNote ? pal.accent : pal.border};">
          <span style="color:${hasNote ? pal.onPrimaryContainer : pal.muted};">${I.note}</span><span>Note</span>
        </div>
        <div class="flex-1 py-2 px-1 rounded-xl border text-center flex flex-col items-center gap-0.5" style="background:${pal.surfaceElevated}; border-color:${pal.border};">
          <span style="color:${pal.muted};">${I.copy}</span><span>Copy</span>
        </div>
        <div id="t-verse-study" class="flex-1 py-2 px-1 rounded-xl border text-center transition-transform flex flex-col items-center gap-0.5 ${opts.highlightStudy ? 'attn-pulse' : ''}" style="background:${opts.highlightStudy ? pal.primaryContainer : pal.surfaceElevated}; color:${opts.highlightStudy ? pal.onPrimaryContainer : pal.fg}; border-color:${opts.highlightStudy ? pal.accent : pal.border};">
          <span style="color:${opts.highlightStudy ? pal.onPrimaryContainer : pal.muted};">${I.study}</span><span>Study</span>
        </div>
      </div>`;

    return `
      <div class="h-full flex flex-col relative" style="background:${pal.bg}; color:${pal.fg};">
        <div class="px-3 py-2 flex items-center justify-between border-b shrink-0" style="border-color:${pal.border};">
          <span id="t-version-pill" class="px-3 py-1 rounded-full text-xs font-bold inline-flex items-center gap-1 transition-transform shadow-sm" style="background:${pal.accent}; color:${pal.onAccent};">
            <span>${ver}</span>${I.arrowDown}
          </span>
          <div class="flex items-center gap-1.5">
            <span class="w-7 h-7 rounded-full flex items-center justify-center opacity-80">${I.search}</span>
            <span class="w-7 h-7 rounded-full flex items-center justify-center text-xs font-serif font-bold opacity-80">Aa</span>
          </div>
        </div>
        <div class="flex-1 overflow-hidden px-3.5 py-2.5 space-y-2.5 text-[12.5px] leading-relaxed">
          <div class="text-lg font-serif font-bold tracking-tight">Ephesians 4</div>
          <p><span class="text-[10px] font-bold mr-1" style="color:${pal.accent};">30</span>${v30}</p>
          <p><span class="text-[10px] font-bold mr-1" style="color:${pal.accent};">31</span>${v31}</p>
          <div id="t-verse-32" class="rounded-lg px-1.5 py-1 -mx-1.5 transition-all" style="${v32Style}">
            <span class="text-[10px] font-bold mr-1" style="color:${pal.accent};">32</span><span class="${selected ? 'underline decoration-dotted underline-offset-4' : ''}">${v32}</span>${hasNote ? `<span id="t-verse-note-badge" class="inline-flex items-center gap-1 ml-1.5 px-1.5 py-0.5 rounded text-[9.5px] font-semibold align-middle" style="background:${pal.primaryContainer}; color:${pal.onPrimaryContainer};">${I.note}<span>Note</span></span>` : ''}
          </div>
        </div>
        ${withBar ? `
          <div class="mx-2 mb-2 rounded-2xl border shadow-2xl p-2.5 space-y-2 shrink-0" style="background:${pal.surface}; border-color:${pal.border};">
            <div class="w-8 h-1 rounded-full mx-auto opacity-35" style="background:${pal.muted};"></div>
            <div class="flex items-center gap-2">
              <span class="w-7 h-7 rounded-xl flex items-center justify-center" style="background:${pal.primaryContainer}; color:${pal.onPrimaryContainer};">${I.sparkle}</span>
              <div class="min-w-0">
                <div class="text-[11px] font-bold leading-tight">Selected verse</div>
                <div class="text-[10px]" style="color:${pal.muted};">Ephesians 4:32 (${ver})</div>
              </div>
            </div>
            ${noteMode ? noteBody : actionsBody}
          </div>
        ` : `
          <div class="shrink-0 border-t px-2 h-10 flex items-center justify-between text-xs font-semibold" style="background:${pal.surface}; border-color:${pal.border};">
            <span class="w-8 flex justify-center opacity-70">${I.chevronLeft}</span>
            <span class="font-semibold">Ephesians 4</span>
            <span class="w-8 flex justify-center opacity-70">${I.chevronRight}</span>
          </div>
        `}
      </div>`;
  }

  function studyScreenHtml(pal, activeTab) {
    const tabStyle = (idx) => idx === activeTab
      ? `color:${pal.accent}; border-bottom:2px solid ${pal.accent}; font-weight:700;`
      : `color:${pal.muted}; border-bottom:2px solid transparent; font-weight:600;`;
    const verseCard = `
      <div class="rounded-xl p-2.5 border-l-[3px]" style="background:${pal.surfaceVar}; border-left-color:${pal.accent};">
        <div class="flex items-center gap-1.5 mb-1">
          <span class="px-1.5 py-0.5 rounded text-[10px] font-bold" style="background:${pal.primaryContainer}; color:${pal.onPrimaryContainer};">Ephesians 4:32</span>
          <span class="text-[10px]" style="color:${pal.muted};">NIV</span>
        </div>
        <div class="text-[11px] leading-snug">${VERSE_32_NIV}</div>
      </div>`;

    let tabBody = '';
    if (activeTab === 0) {
      tabBody = `
        ${verseCard}
        <div class="rounded-xl border p-2.5 space-y-1.5" style="background:${pal.surface}; border-color:${pal.border};">
          <div class="flex items-center justify-between">
            <span class="text-xs font-bold">Forgiveness &amp; Grace</span>
            <span class="px-1.5 py-0.5 rounded text-[9px] font-bold" style="background:${pal.primaryContainer}; color:${pal.onPrimaryContainer};">Concept</span>
          </div>
          <p class="text-[11px] leading-relaxed" style="color:${pal.muted};">Greek <strong style="color:${pal.fg};">charizomai</strong> — to show favor or pardon freely out of grace, patterned after God’s forgiveness in Christ.</p>
        </div>
        <div class="rounded-xl border p-2.5 space-y-1" style="background:${pal.surface}; border-color:${pal.border};">
          <div class="text-[11px] font-bold">Key Glossary Terms</div>
          <div class="flex flex-wrap gap-1 text-[10px]">
            <span class="px-2 py-0.5 rounded-md border" style="background:${pal.surfaceVar}; border-color:${pal.border};">Compassionate</span>
            <span class="px-2 py-0.5 rounded-md border" style="background:${pal.surfaceVar}; border-color:${pal.border};">Forgiving</span>
          </div>
        </div>`;
    } else if (activeTab === 1) {
      tabBody = `
        ${verseCard}
        <div class="text-[11px] font-semibold" style="color:${pal.muted};">14 Cross References</div>
        <div class="rounded-xl border p-2.5 space-y-1" style="background:${pal.surface}; border-color:${pal.accent};">
          <div class="flex items-center justify-between text-[11px] font-bold" style="color:${pal.accent};">
            <span>Colossians 3:13</span><span class="inline-flex items-center gap-0.5">${I.openOut}<span>View</span></span>
          </div>
          <p class="text-[11px] leading-snug">“Bear with each other and forgive one another... Forgive as the Lord forgave you.”</p>
        </div>
        <div class="rounded-xl border p-2.5 space-y-1" style="background:${pal.surface}; border-color:${pal.border};">
          <div class="flex items-center justify-between text-[11px] font-bold" style="color:${pal.accent};">
            <span>Matthew 6:14</span><span class="inline-flex items-center gap-0.5">${I.openOut}<span>View</span></span>
          </div>
          <p class="text-[11px] leading-snug">“For if you forgive other people when they sin against you, your heavenly Father will also forgive you.”</p>
        </div>`;
    } else {
      tabBody = `
        ${verseCard}
        <div class="text-[11px] font-bold flex items-center gap-1.5" style="color:${pal.fg};">
          <span style="color:${pal.accent};">${I.book}</span><span>6 Zac Poonen Expositions</span>
        </div>
        <div class="rounded-xl border p-2.5 space-y-2" style="background:${pal.surface}; border-color:${pal.border};">
          <div class="text-[11px] font-bold">Living the New Covenant Way</div>
          <p class="text-[11px] leading-relaxed" style="color:${pal.muted};">We forgive completely only when we see how much Christ has forgiven our own debt before the Father.</p>
          <div class="flex items-center justify-end gap-3 pt-1 border-t text-[10px] font-semibold" style="border-color:${pal.border}; color:${pal.accent};">
            <span class="inline-flex items-center gap-1">${I.book}<span>View in Bible</span></span>
            <span class="inline-flex items-center gap-1">${I.library}<span>Read in Book</span></span>
          </div>
        </div>`;
    }

    return `
      <div class="h-full flex flex-col" style="background:${pal.bg}; color:${pal.fg};">
        <div class="px-3.5 py-2 flex items-center justify-between border-b shrink-0" style="border-color:${pal.border};">
          <span class="text-sm font-bold">Verse Study</span>
          <span class="w-7 h-7 rounded-full flex items-center justify-center text-xs font-serif font-bold opacity-80">Aa</span>
        </div>
        <div class="grid grid-cols-3 text-[10px] text-center border-b shrink-0" style="background:${pal.surface}; border-color:${pal.border};">
          <div id="t-tab-concepts" class="py-1.5 px-1 truncate flex flex-col items-center gap-0.5" style="${tabStyle(0)}">${I.sparkle}<span>Concepts</span></div>
          <div id="t-tab-refs" class="py-1.5 px-1 truncate transition-transform flex flex-col items-center gap-0.5" style="${tabStyle(1)}">${I.link}<span>References (14)</span></div>
          <div id="t-tab-comm" class="py-1.5 px-1 truncate transition-transform flex flex-col items-center gap-0.5" style="${tabStyle(2)}">${I.book}<span>Commentary (6)</span></div>
        </div>
        <div class="flex-1 overflow-hidden p-3 space-y-2.5">${tabBody}</div>
      </div>`;
  }

  window.CHRISTIAN_TUTORIAL_CLIPS.bible_reader = {
    id: 'bible_reader',
    navLabel: 'Bible Reader',
    navIcon: I.book,
    badge: 'Bible Reader',
    title: 'Bible Reader Tutorial',
    subtitle: 'Exact choreography on BibleScreen (BSB → NIV switch, Highlight & Note, Ask AI, and Verse Study).',
    liveBadge: 'Bible Screen',
    fabLabel: 'How Bible Switch, Note, AI & Study work',
    sheetTitle: 'How Bible Reader Works',
    liveBodyClass: 'px-4 py-3 space-y-3 text-[13.5px] leading-relaxed pb-14',
    fabBottom: '56px',
    totalMs: 41700,
    voiceover: 'In the Bible reader, tap the translation pill to switch versions like NIV, and the text updates in place. Tap Ephesians 4 verse 32, choose a color swatch to highlight it, then tap Note, type a thought, and tap Save Note. Next, tap Ask AI to open Google AI Mode, scroll the prompt to enable Yes continue, and stream a verse summary. Or go back and tap Study to browse concepts, cross references, and commentaries.',
    chapters: [
      { label: 'Version Switch', startBeat: 0, endBeat: 2 },
      { label: 'Highlight & Note', startBeat: 3, endBeat: 7 },
      { label: 'Ask AI', startBeat: 8, endBeat: 9 },
      { label: 'Verse Study', startBeat: 10, endBeat: 13 },
    ],
    beats: [
      { durMs: 2400, zoom: true, zoomWindow: [0.15, 0.90], phrase: 'In the Bible reader', title: 'Zoom & Tap Translation Pill', caption: 'In BibleScreen, zoom into the BSB version pill and tap it with a push animation.', targetId: 't-version-pill', pressRange: [0.42, 0.78] },
      { durMs: 3000, zoom: true, zoomWindow: [0.36, 0.92], phrase: 'to switch versions', title: 'Pick NIV Translation', caption: 'Bible Translation sheet slides up over the reader; zoom in and tap NIV with push animation.', targetId: 't-niv-row', pressRange: [0.54, 0.84], transition: 'fromBottom', hasCustomPush: true },
      { durMs: 1900, zoom: false, phrase: 'and the text updates', title: 'Translation Updates In Place', caption: 'After picking NIV, the reader updates immediately in place—no flying or sliding.', targetId: null, transition: 'none' },
      { durMs: 2400, zoom: true, zoomWindow: [0.16, 0.86], phrase: 'Tap Ephesians 4 verse 32', title: 'Zoom & Tap Ephesians 4:32', caption: 'Zoom into Ephesians 4:32 and tap the verse with push animation.', targetId: 't-verse-32', pressRange: [0.46, 0.80], transition: 'none' },
      { durMs: 3100, zoom: true, zoomWindow: [0.34, 0.92], phrase: 'choose a color swatch', title: 'Highlight Verse Color', caption: 'Verse action bar slides up; zoom into a color swatch and tap it to highlight the verse.', targetId: 't-swatch-amber', pressRange: [0.50, 0.82], transition: 'fromBottom', hasCustomPush: true },
      { durMs: 2600, zoom: true, zoomWindow: [0.28, 0.90], phrase: 'then tap Note', title: 'Tap Note on Action Bar', caption: 'With verse 32 highlighted, zoom into the Note tile and tap it with push animation.', targetId: 't-verse-note', pressRange: [0.46, 0.80], transition: 'none' },
      { durMs: 3600, zoom: true, zoomWindow: [0.58, 0.95], phrase: 'type a thought', title: 'Type & Save Inline Note', caption: 'Inline note editor opens; types your note, zooms into Save Note, and taps it.', targetId: 't-save-note', pressRange: [0.68, 0.90], transition: 'none', hasCustomPush: true },
      { durMs: 2900, zoom: true, zoomWindow: [0.28, 0.90], phrase: 'Next, tap Ask AI', title: 'Note Saved → Tap Ask AI', caption: 'Saved note indicator appears on verse 32; zooms into Ask AI and taps it.', targetId: 't-verse-ask-ai', pressRange: [0.46, 0.80], transition: 'none' },
      { durMs: 4100, zoom: false, phrase: 'to open Google AI Mode', title: 'Google AI Mode Consent', caption: 'Google AI Mode rises from bottom; confirmation scrolls to enable & tap Yes continue.', targetId: 't-ai-prompt', altTargetId: 't-ai-yes', switchAt: 0.56, pressRange: [0.68, 0.90], transition: 'fromBottom', hasCustomPush: ({ useAlt }) => useAlt },
      { durMs: 3800, zoom: false, phrase: 'and stream a verse summary', title: 'Generative AI Verse Guide', caption: 'Dialog closes in place and Google AI Mode streams the verse summary with links.', targetId: null, transition: 'none' },
      { durMs: 2900, zoom: true, zoomWindow: [0.24, 0.92], phrase: 'Or go back and tap Study', title: 'Return & Tap Study', caption: 'Slide returns to the highlighted verse & action bar, zooms into Study, and pushes it.', targetId: 't-verse-study', pressRange: [0.46, 0.80], transition: 'pop' },
      { durMs: 3100, zoom: true, zoomWindow: [0.36, 0.88], phrase: 'to browse concepts', title: 'Study: Concepts → References', caption: 'Pushes into VerseStudyScreen showing Concepts; zooms into and taps References (14).', targetId: 't-tab-refs', pressRange: [0.52, 0.84], transition: 'push' },
      { durMs: 3000, zoom: true, zoomWindow: [0.40, 0.88], phrase: 'cross references', title: 'Cross References → Commentary', caption: 'References appear cleanly in place; zooms into and taps Commentary (6).', targetId: 't-tab-comm', pressRange: [0.54, 0.84], transition: 'none' },
      { durMs: 2900, zoom: false, phrase: 'and commentaries', title: 'Exposition & Commentary Tab', caption: 'Commentary tab appears cleanly with Zac Poonen Expositions and Read in Book links.', targetId: null, transition: 'none' },
    ],

    renderLiveHeader(pal) {
      return `
        <div class="px-3.5 py-2 flex items-center justify-between border-b" style="background:${pal.bg}; border-color:${pal.border};">
          <button id="live-bible-pill" class="px-3 py-1 rounded-full text-xs font-bold inline-flex items-center gap-1 shadow-sm" style="background:${pal.accent}; color:${pal.onAccent};">
            <span>BSB</span>${I.arrowDown}
          </button>
          <div class="flex items-center gap-1">
            <button class="w-8 h-8 rounded-full flex items-center justify-center" title="Search Bible">${I.search}</button>
            <button class="w-8 h-8 rounded-full flex items-center justify-center text-sm font-serif font-bold" title="Reader Appearance">Aa</button>
          </div>
        </div>`;
    },

    renderLiveBody(pal) {
      return `
        <div class="text-xl font-serif font-bold tracking-tight pt-1">Ephesians 4</div>
        <p><span class="text-[11px] font-bold mr-1" style="color:${pal.accent};">30</span>${VERSE_30_BSB}</p>
        <p><span class="text-[11px] font-bold mr-1" style="color:${pal.accent};">31</span>${VERSE_31_BSB}</p>
        <p><span class="text-[11px] font-bold mr-1" style="color:${pal.accent};">32</span>${VERSE_32_BSB}</p>
        <p class="opacity-65 pt-2 text-xs italic">Tap any verse to highlight, Ask AI, or open deep Study tools.</p>`;
    },

    renderLiveFooter(pal) {
      return `
        <div class="border-t px-2 h-11 flex items-center justify-between text-xs font-semibold" style="background:${pal.surface}; border-color:${pal.border};">
          <span class="w-9 h-9 flex items-center justify-center opacity-70">${I.chevronLeft}</span>
          <span class="font-semibold">Ephesians 4</span>
          <span class="w-9 h-9 flex items-center justify-center opacity-70">${I.chevronRight}</span>
        </div>`;
    },

    wireLiveInteractions({ showToast }) {
      const pill = document.getElementById('live-bible-pill');
      if (pill) pill.addEventListener('click', () => showToast('Opening Bible Translation sheet'));
    },

    renderStage(beatIdx, pal) {
      if (beatIdx === 0) return bibleReaderHtml(pal, { version: 'BSB' });
      if (beatIdx === 1) {
        return E.modalOverReader(bibleReaderHtml(pal, { version: 'BSB' }), `
          <div class="rounded-t-2xl border-t p-3 space-y-2.5" style="background:${pal.surface}; border-color:${pal.border}; color:${pal.fg}; height: 84%;">
            <div class="w-8 h-1 rounded-full mx-auto opacity-35" style="background:${pal.muted};"></div>
            <div class="text-sm font-bold">Bible Translation</div>
            <div class="rounded-full px-3 py-1.5 text-[11px] border flex items-center gap-2" style="background:${pal.surfaceVar}; border-color:${pal.border}; color:${pal.muted};">
              ${I.search}<span>Search translation, code, or language...</span>
            </div>
            <div class="space-y-1">
              <div class="text-[11px] font-semibold">Frequently used</div>
              <div class="flex gap-1.5 text-[10px] font-bold">
                <span class="px-2.5 py-1 rounded-full border" style="background:${pal.primaryContainer}; color:${pal.onPrimaryContainer}; border-color:${pal.accent};">BSB</span>
                <span class="px-2.5 py-1 rounded-full border" style="background:${pal.surfaceVar}; border-color:${pal.border};">NIV</span>
                <span class="px-2.5 py-1 rounded-full border" style="background:${pal.surfaceVar}; border-color:${pal.border};">KJV</span>
                <span class="px-2.5 py-1 rounded-full border" style="background:${pal.surfaceVar}; border-color:${pal.border};">TAOBVSI</span>
              </div>
            </div>
            <div class="space-y-1.5 pt-1">
              <div class="flex items-center justify-between py-1.5 border-b" style="border-color:${pal.border};">
                <div>
                  <div class="text-xs font-bold">Berean Standard Bible</div>
                  <div class="flex items-center gap-1.5 mt-0.5"><span class="text-[10px]" style="color:${pal.muted};">English</span><span class="px-1.5 py-0.5 rounded-full text-[9px] font-bold" style="background:${pal.primaryContainer}; color:${pal.onPrimaryContainer};">BSB</span></div>
                </div>
                <span class="w-4 h-4 rounded-full border-2 flex items-center justify-center text-[9px]" style="border-color:${pal.accent}; background:${pal.accent}; color:${pal.onAccent};">✓</span>
              </div>
              <div id="t-niv-row" class="flex items-center justify-between py-1.5 px-1.5 -mx-1.5 rounded-xl border transition-all" style="border-color:transparent;">
                <div>
                  <div class="text-xs font-bold">New International Version (2011)</div>
                  <div class="flex items-center gap-1.5 mt-0.5"><span class="text-[10px]" style="color:${pal.muted};">English</span><span class="px-1.5 py-0.5 rounded-full text-[9px] font-bold" style="background:${pal.primaryContainer}; color:${pal.onPrimaryContainer};">NIV</span></div>
                </div>
                <span id="t-niv-radio" class="w-4 h-4 rounded-full border-2 flex items-center justify-center text-[9px]" style="border-color:${pal.muted};"></span>
              </div>
              <div class="flex items-center justify-between py-1.5 opacity-80">
                <div>
                  <div class="text-xs font-bold">Tamil O.V. Bible</div>
                  <div class="flex items-center gap-1.5 mt-0.5"><span class="text-[10px]" style="color:${pal.muted};">Tamil</span><span class="px-1.5 py-0.5 rounded-full text-[9px] font-bold" style="background:${pal.primaryContainer}; color:${pal.onPrimaryContainer};">TAOBVSI</span></div>
                </div>
                <span class="w-4 h-4 rounded-full border-2" style="border-color:${pal.muted};"></span>
              </div>
            </div>
          </div>`);
      }
      if (beatIdx === 2) return bibleReaderHtml(pal, { version: 'NIV' });
      if (beatIdx === 3) return bibleReaderHtml(pal, { version: 'NIV', selected: false });
      if (beatIdx === 4) return bibleReaderHtml(pal, { version: 'NIV', selected: true, actionBar: true });
      if (beatIdx === 5) return bibleReaderHtml(pal, { version: 'NIV', selected: true, actionBar: true, highlighted: true });
      if (beatIdx === 6) return bibleReaderHtml(pal, { version: 'NIV', selected: true, actionBar: true, highlighted: true, noteMode: true });
      if (beatIdx === 7) return bibleReaderHtml(pal, { version: 'NIV', selected: true, actionBar: true, highlighted: true, hasNote: true });
      if (beatIdx === 8) {
        return E.googleAiConsentHtml(pal, {
          url: '🔒 google.com/search?udm=50&amp;q=Ephesians...',
          promptLines: '“Respond in English.<br/>Explain Ephesians 4:32 clearly.<br/>Include meaning &amp; practice.”',
        });
      }
      if (beatIdx === 9) {
        return `
          <div class="h-full flex flex-col" style="background:${pal.bg};">
            <div class="px-3 py-1.5 flex items-center justify-between text-[10px]" style="background:${pal.surface}; border-bottom:1px solid ${pal.border};">
              <div class="flex items-center gap-2.5 font-semibold"><span class="pb-0.5" style="color:${pal.accent}; border-bottom:2px solid ${pal.accent};">AI Mode</span><span style="color:${pal.muted};">All</span><span style="color:${pal.muted};">Books</span></div>
              <span class="font-mono" style="color:${pal.muted};">google.com</span>
            </div>
            <div class="p-3 space-y-2.5">
              <div class="rounded-2xl px-3 py-1.5 text-[11px]" style="background:${pal.surfaceElevated};">“Explain Ephesians 4:32 with main meaning and practical takeaway…”</div>
              <div class="rounded-xl p-2.5 text-[11px] leading-relaxed border space-y-1.5" style="background:${pal.surface}; border-color:${pal.border};">
                <div class="font-bold flex items-center gap-1" style="color:${pal.accent};">${I.sparkle}<span>Google AI Mode Verse Study</span></div>
                <p class="whitespace-pre-line min-h-[54px]"><span id="t-ai-result-stream"></span><span id="t-ai-cursor" class="cursor-blink font-bold">|</span></p>
              </div>
              <div class="flex gap-1.5 text-[10px]">
                <span class="px-2 py-1 rounded-lg border font-semibold inline-flex items-center gap-1" style="background:${pal.surface}; border-color:${pal.border};">${I.book}<span>Ephesians 4:32 · NIV</span></span>
                <span class="px-2 py-1 rounded-lg border font-semibold inline-flex items-center gap-1" style="background:${pal.surface}; border-color:${pal.border};">${I.link}<span>Col 3:13</span></span>
              </div>
            </div>
          </div>`;
      }
      if (beatIdx === 10) return bibleReaderHtml(pal, { version: 'NIV', selected: true, actionBar: true, highlighted: true, hasNote: true, highlightStudy: true });
      if (beatIdx === 11) return studyScreenHtml(pal, 0);
      if (beatIdx === 12) return studyScreenHtml(pal, 1);
      return studyScreenHtml(pal, 2);
    },

    onBeatFrame({ beatIdx, beatFrac, pal }) {
      if (beatIdx === 1) {
        const row = document.getElementById('t-niv-row');
        const radio = document.getElementById('t-niv-radio');
        const push = beatFrac >= 0.54 && beatFrac <= 0.84;
        if (row) {
          row.style.transform = push ? 'translateY(1px) scale(0.97)' : 'translateY(0) scale(1)';
          row.style.background = beatFrac >= 0.54 ? pal.primaryContainer : 'transparent';
          row.style.borderColor = beatFrac >= 0.54 ? pal.accent : 'transparent';
        }
        if (radio) {
          radio.textContent = beatFrac >= 0.64 ? '✓' : '';
          radio.style.background = beatFrac >= 0.64 ? pal.accent : 'transparent';
          radio.style.borderColor = beatFrac >= 0.64 ? pal.accent : pal.muted;
          radio.style.color = pal.onAccent;
        }
      } else if (beatIdx === 3) {
        const v32 = document.getElementById('t-verse-32');
        const tapped = beatFrac >= 0.58;
        if (v32) {
          v32.style.background = tapped ? pal.primaryContainer : 'transparent';
          v32.style.borderLeft = tapped ? `3px solid ${pal.accent}` : '0 solid transparent';
        }
      } else if (beatIdx === 4) {
        const sw = document.getElementById('t-swatch-amber');
        const v32 = document.getElementById('t-verse-32');
        const picked = beatFrac >= 0.62;
        const press = beatFrac >= 0.50 && beatFrac <= 0.82;
        if (sw) {
          sw.textContent = picked ? '✓' : '';
          sw.style.borderColor = picked ? pal.accent : 'rgba(0,0,0,0.22)';
          sw.style.borderWidth = picked ? '2px' : '1px';
          sw.style.transform = press ? 'scale(0.84)' : 'scale(1)';
        }
        if (v32) {
          v32.style.background = picked ? 'rgba(251, 191, 36, 0.28)' : pal.primaryContainer;
          v32.style.borderLeft = `3px solid ${picked ? '#f59e0b' : pal.accent}`;
        }
      } else if (beatIdx === 6) {
        const nt = document.getElementById('t-note-typed');
        const nph = document.getElementById('t-note-ph');
        const nc = document.getElementById('t-note-cursor');
        const sb = document.getElementById('t-save-note');
        const typeF = Math.max(0, Math.min(1, (beatFrac - 0.14) / 0.40));
        const len = Math.floor(typeF * NOTE_TEXT.length);
        if (nt) nt.textContent = NOTE_TEXT.slice(0, len);
        if (nph) nph.style.display = len === 0 ? 'inline' : 'none';
        if (nc) nc.style.display = (beatFrac >= 0.10 && typeF < 1) ? 'inline' : 'none';
        if (sb) {
          const push = beatFrac >= 0.68 && beatFrac <= 0.90;
          sb.style.background = push ? pal.primaryContainer : 'transparent';
          sb.style.transform = push ? 'translateY(1.5px) scale(0.92)' : 'translateY(0) scale(1)';
        }
      } else if (beatIdx === 8) {
        E.googleAiConsentAnimate(beatFrac);
      } else if (beatIdx === 9) {
        const resEl = document.getElementById('t-ai-result-stream');
        const curEl = document.getElementById('t-ai-cursor');
        if (resEl) {
          const frac = Math.min(1, Math.max(0.05, beatFrac / 0.72));
          resEl.textContent = AI_VERSE_SUMMARY.slice(0, Math.floor(frac * AI_VERSE_SUMMARY.length));
          if (curEl) curEl.style.display = frac < 1 ? 'inline' : 'none';
        }
      }
    },
  };
})();
