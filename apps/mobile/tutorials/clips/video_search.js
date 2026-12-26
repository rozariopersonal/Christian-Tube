(function () {
  const E = window.ChristianTutorialEngine;
  const I = E.M_ICONS;
  const FULL_QUERY = 'how to forgive when hurt';
  const AI_SUMMARY_TEXT = '1. Remember Christ’s mercy toward you (Eph 4:32).\n2. Release the debt into God’s hands rather than holding bitterness (Col 3:13).';

  window.CHRISTIAN_TUTORIAL_CLIPS.video_search = {
    id: 'video_search',
    navLabel: 'Video Search',
    navIcon: I.aiSearch,
    badge: 'Video Search & Moments',
    title: 'Video Search & Moments Tutorial',
    subtitle: 'Focused 8-beat choreography starting on VideoFeedScreen (ChristianApp) with the Pop-Up Help FAB.',
    liveBadge: 'Videos Screen',
    fabLabel: 'How Search & Moments work',
    sheetTitle: 'How Video Search Works',
    liveBodyClass: 'pb-16 divide-y',
    fabBottom: '64px',
    totalMs: 29000,
    voiceover: 'On the Videos screen, tap the sparkle search icon. Tap Moments, type your question, and hit search. As moments load, results appear — tap any moment card to expand straight into the video player at that second. Or go back and tap Ask AI to open Google AI Mode, scroll the prompt to enable Yes continue, and tap it for a generative AI summary with links back to each sermon.',
    chapters: [
      { label: 'Videos Feed', startBeat: 0, endBeat: 0 },
      { label: 'Moments Query', startBeat: 1, endBeat: 2 },
      { label: 'Play Moment', startBeat: 3, endBeat: 4 },
      { label: 'Ask AI', startBeat: 5, endBeat: 7 },
    ],
    beats: [
      { durMs: 2800, zoom: true, zoomWindow: [0.15, 0.90], phrase: 'On the Videos screen', title: 'Zoom & Tap Search Icon', caption: 'On Videos, camera zooms to the sparkle search icon and taps it with a push animation.', targetId: 't-feed-search', pressRange: [0.44, 0.78], hasCustomPush: true },
      { durMs: 4800, zoom: true, zoomWindow: [0.62, 0.96], phrase: 'Tap Moments', title: 'Zoom In Search, Type & Push Search', caption: 'Search zooms in from top-right, toggles Moments, types your query, then zooms into & pushes the search icon.', targetId: 't-moments-chip', altTargetId: 't-search-btn', switchAt: 0.42, pressRange: [0.14, 0.26], altPressRange: [0.72, 0.90], transition: 'zoomTopRight', hasCustomPush: ({ useAlt }) => useAlt },
      { durMs: 1900, zoom: false, phrase: 'As moments load', title: 'Zoom Out to Loaders', caption: 'Camera zooms back out to show the sermon-moment search loaders.', targetId: null, transition: 'none' },
      { durMs: 3600, zoom: false, phrase: 'results appear', title: 'Results Appear & Tap Card', caption: 'After loading, moment results appear cleanly in place; tap any Moment card with push animation.', targetId: 't-moment-card', pressRange: [0.46, 0.80], transition: 'none', hasCustomPush: true },
      { durMs: 3500, zoom: false, phrase: 'to expand straight', title: 'Expands into Video Player', caption: 'The tapped card expands smoothly into VideoPlayerScreen playing straight at 18:42.', targetId: null, transition: 'expandCard' },
      { durMs: 3400, zoom: true, zoomWindow: [0.22, 0.92], phrase: 'Or go back', title: 'Slide Back & Zoom to Ask AI', caption: 'Slide returns to search results, zooms in to “Ask AI about these moments”, and pushes it.', targetId: 't-ask-ai', pressRange: [0.42, 0.78], transition: 'pop' },
      { durMs: 4600, zoom: false, phrase: 'to open Google AI Mode', title: 'Google AI Mode from Bottom', caption: 'Google AI Mode slides up from bottom, popup appears, prompt scrolls to enable & tap Yes continue.', targetId: 't-ai-prompt', altTargetId: 't-ai-yes', switchAt: 0.56, pressRange: [0.68, 0.90], transition: 'fromBottom', hasCustomPush: ({ useAlt }) => useAlt },
      { durMs: 4400, zoom: false, phrase: 'for a generative AI summary', title: 'Generative AI Typing Result', caption: 'Generative AI streams a Bible-grounded summary with typing animation and sermon links.', targetId: null, transition: 'none' },
    ],

    renderLiveHeader(pal) {
      return `
        <div style="background:${pal.bg};">
          <div class="px-3 py-2 flex items-center justify-between gap-2">
            <div class="flex items-center gap-2 min-w-0">
              ${I.logo}
              <span class="text-[20px] font-bold tracking-[-0.5px] truncate">ChristianApp</span>
            </div>
            <div class="flex items-center gap-0.5 shrink-0">
              <button class="w-8 h-8 rounded-full flex items-center justify-center relative" title="Notifications">
                ${I.notif}
                <span class="absolute top-1.5 right-1.5 w-2 h-2 rounded-full" style="background:${pal.accent};"></span>
              </button>
              <button class="w-8 h-8 rounded-full flex items-center justify-center" title="Channels">${I.subs}</button>
              <button id="live-vid-search-btn" class="w-8 h-8 rounded-full flex items-center justify-center" title="Search videos & moments">${I.aiSearch}</button>
              <span class="w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-bold ml-0.5" style="background:${pal.primaryContainer}; color:${pal.onPrimaryContainer};">AR</span>
            </div>
          </div>
          <div class="px-3 pb-2 flex items-center gap-1.5 overflow-x-auto no-scrollbar text-[11px]">
            <span class="px-2.5 py-1 rounded-full border font-semibold shrink-0 inline-flex items-center gap-1" style="background:${pal.surfaceVar}; border-color:${pal.border};">${I.filter}<span>Filters</span></span>
            <span class="px-3 py-1 rounded-full font-semibold shrink-0" style="background:${pal.primaryContainer}; color:${pal.onPrimaryContainer};">All</span>
            <span class="px-2.5 py-1 rounded-full border shrink-0 inline-flex items-center gap-1" style="background:${pal.surfaceVar}; border-color:${pal.border};">${I.heartOutline}<span>Favourites</span></span>
            <span class="px-2.5 py-1 rounded-full border shrink-0 inline-flex items-center gap-1" style="background:${pal.surfaceVar}; border-color:${pal.border};">${I.clock}<span>Watch Later</span></span>
          </div>
        </div>`;
    },

    renderLiveBody(pal) {
      return [
        { variant: 0, title: 'Healing a Wounded Heart', channel: 'CFC Sermons', meta: '1.4K views · 2 weeks ago', dur: '44:10', pct: 42 },
        { variant: 1, title: 'Walking Free from Bitterness', channel: 'Daily Grace Fellowship', meta: '3.2K views · 1 month ago', dur: '38:25', pct: 0 },
      ].map(v => `
        <div class="pb-1" style="background:${pal.bg}; border-color:${pal.border};">
          <div class="aspect-video relative">
            ${E.sermonThumbSvg(v.variant)}
            <span class="absolute right-2 bottom-2 px-1.5 py-0.5 rounded text-[10px] font-semibold tabular-nums" style="background:${pal.scrim}; color:${pal.onScrim};">${v.dur}</span>
            ${v.pct ? `<div class="absolute left-0 right-0 bottom-0 h-[3px]" style="background:${pal.pillBg};"><div class="h-full" style="width:${v.pct}%; background:${pal.accent};"></div></div>` : ''}
          </div>
          <div class="p-3">
            <div class="text-[13px] font-semibold leading-[1.25] line-clamp-2">${v.title}</div>
            <div class="mt-2 flex items-center gap-2.5">
              <span class="w-9 h-9 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0" style="background:${pal.primaryContainer}; color:${pal.onPrimaryContainer};">${v.channel.slice(0,2).toUpperCase()}</span>
              <div class="min-w-0 flex-1">
                <div class="text-[12px] font-medium truncate" style="color:${pal.muted};">${v.channel}</div>
                <div class="text-[11px] truncate" style="color:${pal.muted};">${v.meta}</div>
              </div>
              <div class="flex items-center shrink-0 -mr-1.5" style="color:${pal.muted};">
                <span class="w-7 h-7 rounded-full flex items-center justify-center">${I.heartOutline}</span>
                <span class="w-7 h-7 rounded-full flex items-center justify-center">${I.clock}</span>
                <span class="w-7 h-7 rounded-full flex items-center justify-center">${I.moreVert}</span>
              </div>
            </div>
          </div>
        </div>`).join('');
    },

    renderLiveFooter(pal) {
      return `
        <nav class="border-t px-1 py-1 grid grid-cols-6 text-[10px] font-medium text-center" style="background:${pal.surface}; border-color:${pal.border};">
          <div class="flex flex-col items-center gap-0.5 font-semibold" style="color:${pal.accent};"><span class="px-3 py-0.5 rounded-full flex items-center justify-center" style="background:${pal.primaryContainer}; color:${pal.onPrimaryContainer};">${I.home}</span><span>Videos</span></div>
          <div class="flex flex-col items-center gap-0.5 opacity-60"><span class="px-2 py-0.5 flex items-center justify-center">${I.bolt}</span><span>Shorts</span></div>
          <div class="flex flex-col items-center gap-0.5 opacity-60"><span class="px-2 py-0.5 flex items-center justify-center">${I.book}</span><span>Bible</span></div>
          <div class="flex flex-col items-center gap-0.5 opacity-60"><span class="px-2 py-0.5 flex items-center justify-center">${I.library}</span><span>Library</span></div>
          <div class="flex flex-col items-center gap-0.5 opacity-60"><span class="px-2 py-0.5 flex items-center justify-center">${I.sparkle}</span><span>Words</span></div>
          <div class="flex flex-col items-center gap-0.5 opacity-60"><span class="px-2 py-0.5 flex items-center justify-center">${I.headphones}</span><span>Audio</span></div>
        </nav>`;
    },

    wireLiveInteractions({ openTutorialSheet }) {
      const btn = document.getElementById('live-vid-search-btn');
      if (btn) btn.addEventListener('click', () => openTutorialSheet(0));
    },

    renderStage(beatIdx, pal) {
      if (beatIdx === 0) {
        return `
          <div class="px-3 py-2 flex items-center justify-between gap-2 stagger-item" style="--d:0ms;">
            <div class="flex items-center gap-1.5">${I.logo}<span class="text-[18px] font-bold tracking-[-0.5px]">ChristianApp</span></div>
            <div class="flex items-center gap-0.5">
              <span class="w-7 h-7 rounded-full flex items-center justify-center opacity-80 relative">${I.notif}<span class="w-1.5 h-1.5 rounded-full absolute top-1.5 right-1.5" style="background:${pal.accent};"></span></span>
              <span class="w-7 h-7 rounded-full flex items-center justify-center opacity-80">${I.subs}</span>
              <span id="t-feed-search" class="w-7 h-7 rounded-full flex items-center justify-center transition-transform">${I.aiSearch}</span>
              <span class="w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold ml-0.5" style="background:${pal.primaryContainer}; color:${pal.onPrimaryContainer};">AR</span>
            </div>
          </div>
          <div class="px-3 pb-2 flex items-center gap-1.5 text-[11px] border-b" style="border-color:${pal.border};">
            <span class="px-2 py-0.5 rounded-full border font-semibold inline-flex items-center gap-1" style="background:${pal.surfaceVar}; border-color:${pal.border};">${I.filter}<span>Filters</span></span>
            <span class="px-2.5 py-0.5 rounded-full font-semibold" style="background:${pal.primaryContainer}; color:${pal.onPrimaryContainer};">All</span>
            <span class="px-2 py-0.5 rounded-full border inline-flex items-center gap-1" style="background:${pal.surfaceVar}; border-color:${pal.border};">${I.heartOutline}<span>Favourites</span></span>
          </div>
          <div class="flex-1 overflow-hidden divide-y" style="border-color:${pal.border};">
            <div class="stagger-item" style="--d:80ms; background:${pal.bg};">
              <div class="aspect-video relative">${E.sermonThumbSvg(0)}<span class="absolute right-2 bottom-1.5 px-1.5 py-0.5 rounded text-[9px] font-semibold" style="background:${pal.scrim}; color:${pal.onScrim};">44:10</span></div>
              <div class="p-2.5">
                <div class="text-xs font-semibold leading-[1.25] truncate">Healing a Wounded Heart</div>
                <div class="mt-1.5 flex items-center gap-2"><span class="w-7 h-7 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0" style="background:${pal.primaryContainer}; color:${pal.onPrimaryContainer};">CF</span><div class="min-w-0 flex-1"><div class="text-[10px] truncate" style="color:${pal.muted};">CFC Sermons · 1.4K views</div></div><div class="flex items-center gap-1" style="color:${pal.muted};">${I.heartOutline}${I.clock}</div></div>
              </div>
            </div>
            <div class="stagger-item" style="--d:140ms; background:${pal.bg};">
              <div class="aspect-video relative">${E.sermonThumbSvg(1)}<span class="absolute right-2 bottom-1.5 px-1.5 py-0.5 rounded text-[9px] font-semibold" style="background:${pal.scrim}; color:${pal.onScrim};">38:25</span></div>
              <div class="p-2.5">
                <div class="text-xs font-semibold leading-[1.25] truncate">Walking Free from Bitterness</div>
                <div class="mt-1.5 flex items-center gap-2"><span class="w-7 h-7 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0" style="background:${pal.primaryContainer}; color:${pal.onPrimaryContainer};">DG</span><div class="min-w-0 flex-1"><div class="text-[10px] truncate" style="color:${pal.muted};">Daily Grace Fellowship · 3.2K views</div></div><div class="flex items-center gap-1" style="color:${pal.muted};">${I.heartOutline}${I.clock}</div></div>
              </div>
            </div>
          </div>
          <div class="shrink-0 border-t px-1 py-1 grid grid-cols-6 text-[9px] font-medium text-center" style="background:${pal.surface}; border-color:${pal.border};">
            <div style="color:${pal.accent};"><div class="mx-auto px-2 py-0.5 rounded-full inline-flex items-center justify-center" style="background:${pal.primaryContainer}; color:${pal.onPrimaryContainer};">${I.home}</div><div>Videos</div></div>
            <div class="opacity-60"><div class="py-0.5 flex justify-center">${I.bolt}</div><div>Shorts</div></div>
            <div class="opacity-60"><div class="py-0.5 flex justify-center">${I.book}</div><div>Bible</div></div>
            <div class="opacity-60"><div class="py-0.5 flex justify-center">${I.library}</div><div>Library</div></div>
            <div class="opacity-60"><div class="py-0.5 flex justify-center">${I.sparkle}</div><div>Words</div></div>
            <div class="opacity-60"><div class="py-0.5 flex justify-center">${I.headphones}</div><div>Audio</div></div>
          </div>`;
      }
      if (beatIdx === 1) {
        return `
          <div class="px-3.5 pt-2.5 pb-2 space-y-2">
            <div class="flex items-center justify-between">
              <span class="text-[16px] font-semibold">Search Videos</span>
              <span id="t-moments-chip" class="px-3 py-1 rounded-full text-xs font-semibold border transition-transform inline-flex items-center gap-1">Moments</span>
            </div>
            <div class="h-11 rounded-[24px] pl-4 pr-1.5 flex items-center gap-2 text-xs border" style="background:${pal.surfaceVar}; border-color:${pal.accent};">
              <div class="flex-1 truncate font-medium"><span id="t-typed"></span><span id="t-cursor" class="cursor-blink">|</span><span id="t-placeholder" class="opacity-55" style="color:${pal.muted};">Search videos or moments</span></div>
              <span id="t-search-btn" class="w-8 h-8 rounded-full flex items-center justify-center shrink-0" style="background:${pal.accent}; color:${pal.onAccent}; transition: transform 0.11s ease, box-shadow 0.11s ease;">${I.search}</span>
            </div>
          </div>
          <div id="t-recents-box" class="px-3.5 space-y-1.5 text-xs">
            <div class="text-[11px] font-semibold" style="color:${pal.muted};">Recent searches</div>
            <div class="px-2.5 py-2 rounded-xl border flex items-center justify-between" style="background:${pal.surface}; border-color:${pal.border};">
              <span class="inline-flex items-center gap-2" style="color:${pal.fg};"><span style="color:${pal.muted};">${I.history}</span><span>peace in anxiety</span></span>
              <span style="color:${pal.muted};">${I.northWest}</span>
            </div>
          </div>
          <div id="t-moments-banner" class="hidden px-3.5 pt-1">
            <div class="rounded-xl p-2.5 text-[11px] anim-enter flex items-center gap-2" style="background:${pal.primaryContainer}; color:${pal.onPrimaryContainer}; border:1px solid ${pal.accent};">
              <span class="shrink-0">${I.bolt}</span><span><strong>Moments Mode Active:</strong> Searching spoken words inside sermons.</span>
            </div>
          </div>`;
      }
      const searchHeaderHtml = `
        <div class="px-3.5 pt-2.5 pb-2 space-y-2">
          <div class="flex items-center justify-between">
            <span class="text-[16px] font-semibold">Search Videos</span>
            <span class="px-3 py-1 rounded-full text-xs font-semibold inline-flex items-center gap-1" style="background:${pal.accent}; color:${pal.onAccent};">${I.check}<span>Moments</span></span>
          </div>
          <div class="h-11 rounded-[24px] pl-4 pr-1.5 flex items-center gap-2 text-xs border" style="background:${pal.surfaceVar}; border-color:${pal.border};">
            <div class="flex-1 truncate font-medium">${FULL_QUERY}</div>
            <span class="w-8 h-8 rounded-full flex items-center justify-center shrink-0" style="background:${pal.accent}; color:${pal.onAccent};">${I.search}</span>
          </div>
        </div>`;

      if (beatIdx === 2) {
        return `
          ${searchHeaderHtml}
          <div class="px-3.5 pt-1.5 space-y-2.5">
            <div class="flex items-center gap-2 text-xs font-semibold" style="color:${pal.accent};">
              <span class="w-4 h-4 rounded-full border-2 border-t-transparent spin-loader inline-block" style="border-color:${pal.accent}; border-top-color:transparent;"></span>
              <span>Searching spoken sermon transcripts…</span>
            </div>
            <div class="rounded-xl p-2.5 border space-y-2" style="background:${pal.surface}; border-color:${pal.border};">
              <div class="flex gap-2.5 items-center">
                <div class="w-[58px] h-[44px] rounded-lg shimmer-box shrink-0" style="background:${pal.surfaceElevated};"></div>
                <div class="flex-1 space-y-1.5"><div class="h-3 w-4/5 rounded shimmer-box" style="background:${pal.surfaceElevated};"></div><div class="h-2.5 w-1/2 rounded shimmer-box" style="background:${pal.surfaceElevated};"></div></div>
              </div>
              <div class="h-9 rounded-lg shimmer-box" style="background:${pal.surfaceElevated};"></div>
            </div>
            <div class="rounded-xl p-2.5 border space-y-2 opacity-80" style="background:${pal.surface}; border-color:${pal.border};">
              <div class="flex gap-2.5 items-center">
                <div class="w-[58px] h-[44px] rounded-lg shimmer-box shrink-0" style="background:${pal.surfaceElevated};"></div>
                <div class="flex-1 space-y-1.5"><div class="h-3 w-3/4 rounded shimmer-box" style="background:${pal.surfaceElevated};"></div><div class="h-2.5 w-2/5 rounded shimmer-box" style="background:${pal.surfaceElevated};"></div></div>
              </div>
            </div>
          </div>`;
      }
      if (beatIdx === 3 || beatIdx === 5) {
        const isAi = beatIdx === 5;
        return `
          ${searchHeaderHtml}
          <div class="px-3.5 pt-1 space-y-2">
            <div class="text-xs font-medium" style="color:${pal.muted};">4 moments for “how to forgive when hurt”</div>
            <div id="t-ask-ai" class="w-full py-2 px-3 rounded-full text-xs font-semibold flex items-center justify-center gap-1.5 border transition-transform ${isAi ? 'attn-pulse' : ''}" style="background:${isAi ? pal.primaryContainer : pal.surface}; color:${isAi ? pal.onPrimaryContainer : pal.fg}; border-color:${isAi ? pal.accent : pal.border};">
              <span style="color:${pal.accent};">${I.sparkle}</span><span>Ask AI about these moments</span>
            </div>
            <div id="t-moment-card" class="rounded-xl p-2.5 space-y-2 border transition-transform" style="background:${pal.surface}; border-color:${!isAi ? pal.accent : pal.border};">
              <div class="flex items-start gap-2.5">
                <div class="w-[58px] h-[44px] rounded-lg overflow-hidden shrink-0 relative">${E.sermonThumbSvg(0)}</div>
                <div class="min-w-0 flex-1">
                  <div class="text-xs font-semibold leading-tight truncate">Healing a Wounded Heart</div>
                  <div class="text-[11px] mt-0.5 truncate" style="color:${pal.muted};">CFC Sermons · 18:42</div>
                </div>
                <span class="w-6 h-6 rounded-full flex items-center justify-center shrink-0" style="color:${pal.muted};">${I.share}</span>
              </div>
              <div class="rounded-lg px-2.5 py-2 text-[11px] leading-snug" style="background:${pal.surfaceElevated};">“...learning <span class="px-1 rounded font-semibold" style="background:${pal.primaryContainer}; color:${pal.onPrimaryContainer};">how to forgive when hurt</span> begins when we look at Calvary...”</div>
            </div>
            <div class="rounded-xl p-2.5 space-y-2 border opacity-95" style="background:${pal.surface}; border-color:${pal.border};">
              <div class="flex items-start gap-2.5">
                <div class="w-[58px] h-[44px] rounded-lg overflow-hidden shrink-0 relative">${E.sermonThumbSvg(1)}</div>
                <div class="min-w-0 flex-1">
                  <div class="text-xs font-semibold leading-tight truncate">Walking Free from Bitterness</div>
                  <div class="text-[11px] mt-0.5 truncate" style="color:${pal.muted};">Daily Grace Fellowship · 31:05</div>
                </div>
                <span class="w-6 h-6 rounded-full flex items-center justify-center shrink-0" style="color:${pal.muted};">${I.share}</span>
              </div>
            </div>
          </div>`;
      }
      if (beatIdx === 4) {
        return `
          <div class="space-y-2">
            <div class="aspect-video relative flex flex-col justify-between p-2" style="background:#000;">
              <div class="absolute inset-0 pointer-events-none">${E.sermonThumbSvg(0)}</div>
              <div class="relative z-10 flex items-center justify-between text-[10px]">
                <span class="px-2 py-0.5 rounded-full font-bold tabular-nums" style="background:${pal.scrim}; color:${pal.onScrim};"><span id="t-live-ts">18:42</span> / 44:10</span>
                <div class="flex items-end gap-0.5 h-3.5"><span class="w-1 rounded-full eq-1" style="background:${pal.accent};"></span><span class="w-1 rounded-full eq-2" style="background:${pal.accent};"></span><span class="w-1 rounded-full eq-3" style="background:${pal.accent};"></span></div>
              </div>
              <div class="relative z-10">
                <div class="h-[3px] rounded-full relative" style="background:rgba(255,255,255,0.28);">
                  <div id="t-live-bar" class="h-full relative rounded-full" style="width:42%; background:${pal.accent};">
                    <span class="absolute right-0 top-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full shadow" style="background:${pal.accent};"></span>
                  </div>
                </div>
              </div>
            </div>
            <div class="px-3 space-y-2">
              <div class="text-[13px] font-semibold leading-tight">Healing a Wounded Heart</div>
              <div class="flex items-center justify-between text-[11px]">
                <div class="flex items-center gap-2">
                  <span class="w-9 h-9 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0" style="background:${pal.primaryContainer}; color:${pal.onPrimaryContainer};">CF</span>
                  <div><div class="text-xs font-semibold leading-tight">CFC Sermons</div><div class="text-[10px]" style="color:${pal.muted};">14.2K followers</div></div>
                </div>
                <span class="px-3 py-1 rounded-[20px] text-[10px] font-semibold" style="background:${pal.surfaceElevated}; color:${pal.fg};">Following</span>
              </div>
              <div class="flex items-center gap-1.5 text-[10px] overflow-hidden">
                <span class="px-2.5 py-1 rounded-full border inline-flex items-center gap-1 font-medium" style="background:${pal.surface}; border-color:${pal.border};">${I.heartOutline}<span>Favourite</span></span>
                <span class="px-2.5 py-1 rounded-full border inline-flex items-center gap-1 font-medium" style="background:${pal.surface}; border-color:${pal.border};">${I.clip}<span>Clip</span></span>
                <span class="px-2.5 py-1 rounded-full border inline-flex items-center gap-1 font-medium" style="background:${pal.surface}; border-color:${pal.border};">${I.share}<span>Share</span></span>
                <span class="px-2.5 py-1 rounded-full border inline-flex items-center gap-1 font-medium" style="background:${pal.surface}; border-color:${pal.border};">${I.playlistAdd}<span>Save</span></span>
              </div>
              <div class="rounded-xl overflow-hidden flex items-stretch border" style="background:${pal.surface}; border-color:${pal.border};">
                <div class="w-[3px] shrink-0" style="background:${pal.accent};"></div>
                <div class="flex-1 p-2.5 text-[11px] space-y-1.5">
                  <div class="flex items-center justify-between">
                    <span class="font-semibold text-[10px]" style="color:${pal.accent};">Moment 1 of 4 · 18:42</span>
                  </div>
                  <div class="leading-snug">“...learning how to forgive when hurt begins when we look at Calvary...”</div>
                  <div class="grid grid-cols-3 gap-1.5 pt-0.5 text-[10px] font-semibold">
                    <span class="py-1 rounded-lg border inline-flex items-center justify-center gap-0.5" style="background:${pal.surfaceElevated}; border-color:${pal.border}; color:${pal.muted};">${I.chevronLeft}<span>Prev</span></span>
                    <span class="py-1 rounded-lg inline-flex items-center justify-center gap-1" style="background:${pal.primaryContainer}; color:${pal.onPrimaryContainer};">${I.replay}<span>Replay</span></span>
                    <span class="py-1 rounded-lg border inline-flex items-center justify-center gap-0.5" style="background:${pal.surfaceElevated}; border-color:${pal.border}; color:${pal.fg};"><span>Next</span>${I.chevronRight}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>`;
      }
      if (beatIdx === 6) {
        return E.googleAiConsentHtml(pal, {
          url: '🔒 google.com/search?udm=50&amp;q=Respond...',
          promptLines: '“Respond in English.<br/>Use these 4 sermon moments.<br/>Summarize how to forgive when hurt.”',
        });
      }
      return `
        <div class="h-full flex flex-col" style="background:${pal.bg};">
          <div class="px-3 py-1.5 flex items-center justify-between text-[10px]" style="background:${pal.surface}; border-bottom:1px solid ${pal.border};">
            <div class="flex items-center gap-2.5 font-semibold"><span class="pb-0.5" style="color:${pal.accent}; border-bottom:2px solid ${pal.accent};">AI Mode</span><span style="color:${pal.muted};">All</span><span style="color:${pal.muted};">Videos</span></div>
            <span class="font-mono" style="color:${pal.muted};">google.com</span>
          </div>
          <div class="p-3 space-y-2">
            <div class="rounded-2xl px-3 py-1.5 text-[11px]" style="background:${pal.surfaceElevated};">“Summarize how to forgive when hurt from these 4 sermon moments…”</div>
            <div class="rounded-xl p-2.5 text-[11px] leading-relaxed border space-y-1" style="background:${pal.surface}; border-color:${pal.border};">
              <div class="font-bold flex items-center gap-1" style="color:${pal.accent};">${I.sparkle}<span>Google AI Mode Summary</span></div>
              <p class="whitespace-pre-line min-h-[44px]"><span id="t-ai-result-stream"></span><span id="t-ai-cursor" class="cursor-blink font-bold">|</span></p>
            </div>
            <div class="flex gap-1.5 text-[10px]">
              <span class="px-2 py-1 rounded-lg border font-semibold" style="background:${pal.surface}; border-color:${pal.border};">CFC · 18:42</span>
              <span class="px-2 py-1 rounded-lg border font-semibold" style="background:${pal.surface}; border-color:${pal.border};">Daily Grace · 31:05</span>
            </div>
          </div>
        </div>`;
    },

    onBeatFrame({ beatIdx, beatFrac, pal }) {
      if (beatIdx === 0) {
        const fs = document.getElementById('t-feed-search');
        if (fs) {
          const push = beatFrac >= 0.44 && beatFrac <= 0.78;
          fs.style.transform = push ? 'translateY(1.5px) scale(0.84)' : 'translateY(0) scale(1)';
          fs.style.background = push ? pal.primaryContainer : 'transparent';
        }
      } else if (beatIdx === 1) {
        const mc = document.getElementById('t-moments-chip');
        const sb = document.getElementById('t-search-btn');
        const tq = document.getElementById('t-typed');
        const tp = document.getElementById('t-placeholder');
        const tc = document.getElementById('t-cursor');
        const recBox = document.getElementById('t-recents-box');
        const momBan = document.getElementById('t-moments-banner');
        const on = beatFrac >= 0.20;
        if (mc) {
          mc.innerHTML = on ? `${I.check}<span>Moments</span>` : '<span>Moments</span>';
          mc.style.background = on ? pal.accent : pal.surface;
          mc.style.color = on ? pal.onAccent : pal.fg;
          mc.style.borderColor = on ? pal.accent : pal.border;
        }
        if (recBox) recBox.classList.toggle('hidden', on);
        if (momBan) momBan.classList.toggle('hidden', !on);
        const typeF = Math.max(0, Math.min(1, (beatFrac - 0.28) / 0.30));
        const len = Math.floor(typeF * FULL_QUERY.length);
        if (tq) tq.textContent = FULL_QUERY.slice(0, len);
        if (tp) tp.style.display = len === 0 ? 'inline' : 'none';
        if (tc) tc.style.display = (beatFrac >= 0.28 && typeF < 1) ? 'inline' : 'none';
        if (sb) {
          const push = beatFrac >= 0.72 && beatFrac <= 0.90;
          sb.style.transform = push ? 'translateY(2.5px) scale(0.88)' : 'translateY(0) scale(1)';
          sb.style.boxShadow = push ? '0 0 0 rgba(0,0,0,0.3), inset 0 2px 3px rgba(0,0,0,0.25)' : '0 3px 0 rgba(0,0,0,0.32)';
        }
      } else if (beatIdx === 3) {
        const mc0 = document.getElementById('t-moment-card');
        if (mc0) {
          const push = beatFrac >= 0.46 && beatFrac <= 0.80;
          mc0.style.transform = push ? 'translateY(1.5px) scale(0.96)' : 'translateY(0) scale(1)';
        }
      } else if (beatIdx === 4) {
        const tsEl = document.getElementById('t-live-ts');
        const barEl = document.getElementById('t-live-bar');
        if (tsEl) tsEl.textContent = `18:${String(42 + Math.floor(beatFrac * 3.4)).padStart(2, '0')}`;
        if (barEl) barEl.style.width = `${42 + beatFrac * 6}%`;
      } else if (beatIdx === 6) {
        E.googleAiConsentAnimate(beatFrac);
      } else if (beatIdx === 7) {
        const resEl = document.getElementById('t-ai-result-stream');
        const curEl = document.getElementById('t-ai-cursor');
        if (resEl) {
          const frac = Math.min(1, Math.max(0.05, beatFrac / 0.72));
          resEl.textContent = AI_SUMMARY_TEXT.slice(0, Math.floor(frac * AI_SUMMARY_TEXT.length));
          if (curEl) curEl.style.display = frac < 1 ? 'inline' : 'none';
        }
      }
    },
  };
})();
