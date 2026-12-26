(function () {
  window.CHRISTIAN_TUTORIAL_CLIPS = window.CHRISTIAN_TUTORIAL_CLIPS || {};

  const M_ICONS = {
    logo: `<svg width="24" height="24" viewBox="0 0 28 28" class="shrink-0" aria-hidden="true"><rect width="28" height="28" rx="7" fill="#1e3a8a" /><rect x="12.3" y="5" width="3.4" height="18" rx="1.2" fill="#fbbf24" /><rect x="7" y="9.5" width="14" height="3.2" rx="1.2" fill="#fbbf24" /></svg>`,
    search: `<svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="currentColor"><path d="M15.5 14h-.79l-.28-.27A6.471 6.471 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z"/></svg>`,
    aiSearch: `<svg class="w-5 h-5" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M17.1 11.8 A6.6 6.6 0 1 1 11.8 4.1" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><line x1="15.3" y1="15.3" x2="20.3" y2="20.3" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/><path class="ai-sparkle" d="M17.6 3.5 L18.55 6.1 L21.15 7.05 L18.55 8 L17.6 10.6 L16.65 8 L14.05 7.05 L16.65 6.1 Z" /><path class="ai-sparkle" d="M21 1.3 L21.45 2.55 L22.7 3 L21.45 3.45 L21 4.7 L20.55 3.45 L19.3 3 L20.55 2.55 Z" /></svg>`,
    notif: `<svg class="w-[18px] h-[18px]" viewBox="0 0 24 24" fill="currentColor"><path d="M12 22c1.1 0 2-.9 2-2h-4c0 1.1.9 2 2 2zm6-6v-5c0-3.07-1.63-5.64-4.5-6.32V4c0-.83-.67-1.5-1.5-1.5s-1.5.67-1.5 1.5v.68C7.64 5.36 6 7.92 6 11v5l-2 2v1h16v-1l-2-2zm-2 1H8v-6c0-2.48 1.51-4.5 4-4.5s4 2.02 4 4.5v6z"/></svg>`,
    subs: `<svg class="w-[18px] h-[18px]" viewBox="0 0 24 24" fill="currentColor"><path d="M4 6h16v2H4zm2-4h12v2H6zm14 8H4c-1.1 0-2 .9-2 2v8c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2v-8c0-1.1-.9-2-2-2zm0 10H4v-8h16v8zm-10-7.27v6.53L16 16z"/></svg>`,
    filter: `<svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor"><path d="M3 17v2h6v-2H3zM3 5v2h10V5H3zm10 16v-2h8v-2h-8v-2h-2v6h2zM7 9v2H3v2h4v2h2V9H7zm14 4v-2H11v2h10zm-6-4h2V7h4V5h-4V3h-2v6z"/></svg>`,
    heart: `<svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg>`,
    heartOutline: `<svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor"><path d="M16.5 3c-1.74 0-3.41.81-4.5 2.09C10.91 3.81 9.24 3 7.5 3 4.42 3 2 5.42 2 8.5c0 3.78 3.4 6.86 8.55 11.54L12 21.35l1.45-1.32C18.6 15.36 22 12.28 22 8.5 22 5.42 19.58 3 16.5 3zm-4.4 15.55l-.1.1-.1-.1C7.14 14.24 4 11.39 4 8.5 4 6.5 5.5 5 7.5 5c1.54 0 3.04.99 3.57 2.36h1.87C13.46 5.99 14.96 5 16.5 5c2 0 3.5 1.5 3.5 3.5 0 2.89-3.14 5.74-7.9 10.05z"/></svg>`,
    clock: `<svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor"><path d="M11.99 2C6.47 2 2 6.48 2 12s4.47 10 9.99 10C17.52 22 22 17.52 22 12S17.52 2 11.99 2zM12 20c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8zm.5-13H11v6l5.25 3.15.75-1.23-4.5-2.67z"/></svg>`,
    moreVert: `<svg class="w-4 h-4" viewBox="0 0 24 24" fill="currentColor"><path d="M12 8c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zm0 2c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm0 6c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2z"/></svg>`,
    history: `<svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor"><path d="M13 3c-4.97 0-9 4.03-9 9H1l3.89 3.89.07.14L9 12H6c0-3.87 3.13-7 7-7s7 3.13 7 7-3.13 7-7 7c-1.93 0-3.68-.79-4.94-2.06l-1.42 1.42C8.27 19.99 10.51 21 13 21c4.97 0 9-4.03 9-9s-4.03-9-9-9zm-1 5v5l4.28 2.54.72-1.21-3.5-2.08V8H12z"/></svg>`,
    northWest: `<svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor"><path d="M5 15h2V8.41L18.59 20 20 18.59 8.41 7H15V5H5v10z"/></svg>`,
    sparkle: `<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="currentColor"><path d="M19 9l1.25-2.75L23 5l-2.75-1.25L19 1l-1.25 2.75L15 5l2.75 1.25L19 9zm-7.5.5L9 4 6.5 9.5 1 12l5.5 2.5L9 20l2.5-5.5L17 12l-5.5-2.5z"/></svg>`,
    share: `<svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor"><path d="M18 16.08c-.76 0-1.44.3-1.96.77L8.91 12.7c.05-.23.09-.46.09-.7s-.04-.47-.09-.7l7.05-4.11c.54.5 1.25.81 2.04.81 1.66 0 3-1.34 3-3s-1.34-3-3-3-3 1.34-3 3c0 .24.04.47.09.7L8.04 9.81C7.5 9.31 6.79 9 6 9c-1.66 0-3 1.34-3 3s1.34 3 3 3c.79 0 1.5-.31 2.04-.81l7.12 4.16c-.05.21-.08.43-.08.65 0 1.61 1.31 2.92 2.92 2.92 1.61 0 2.92-1.31 2.92-2.92s-1.31-2.92-2.92-2.92z"/></svg>`,
    clip: `<svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor"><path d="M9.64 7.64c.23-.5.36-1.05.36-1.64 0-2.21-1.79-4-4-4S2 3.79 2 6s1.79 4 4 4c.59 0 1.14-.13 1.64-.36L10 12l-2.36 2.36C7.14 14.13 6.59 14 6 14c-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4c0-.59-.13-1.14-.36-1.64L12 14l7 7h3v-1L9.64 7.64zM6 8c-1.1 0-2-.89-2-2s.9-2 2-2 2 .89 2 2-.9 2-2 2zm0 12c-1.1 0-2-.89-2-2s.9-2 2-2 2 .89 2 2-.9 2-2 2zm6-7.5c-.28 0-.5-.22-.5-.5s.22-.5.5-.5.5.22.5.5-.22.5-.5.5zM19 3l-6 6 2 2 7-7V3z"/></svg>`,
    playlistAdd: `<svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor"><path d="M14 10H3v2h11v-2zm0-4H3v2h11V6zm4 8v-4h-2v4h-4v2h4v4h2v-4h4v-2h-4zM3 16h7v-2H3v2z"/></svg>`,
    check: `<svg class="w-3 h-3" viewBox="0 0 24 24" fill="currentColor"><path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z"/></svg>`,
    checkCircle: `<svg class="w-3 h-3" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z"/></svg>`,
    chevronLeft: `<svg class="w-4 h-4" viewBox="0 0 24 24" fill="currentColor"><path d="M15.41 7.41L14 6l-6 6 6 6 1.41-1.41L10.83 12z"/></svg>`,
    chevronRight: `<svg class="w-4 h-4" viewBox="0 0 24 24" fill="currentColor"><path d="M10 6L8.59 7.41 13.17 12l-4.58 4.59L10 18l6-6z"/></svg>`,
    arrowDown: `<svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor"><path d="M7.41 8.59L12 13.17l4.59-4.58L18 10l-6 6-6-6 1.41-1.41z"/></svg>`,
    replay: `<svg class="w-3 h-3" viewBox="0 0 24 24" fill="currentColor"><path d="M12 5V1L7 6l5 5V7c3.31 0 6 2.69 6 6s-2.69 6-6 6-6-2.69-6-6H4c0 4.42 3.58 8 8 8s8-3.58 8-8-3.58-8-8-8z"/></svg>`,
    home: `<svg class="w-4 h-4" viewBox="0 0 24 24" fill="currentColor"><path d="M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z"/></svg>`,
    bolt: `<svg class="w-4 h-4" viewBox="0 0 24 24" fill="currentColor"><path d="M11 21h-1l1-7H7.5c-.58 0-.57-.32-.38-.66.19-.34.05-.08.07-.12C8.48 10.94 10.42 7.54 13 3h1l-1 7h3.5c.49 0 .56.33.47.51l-.07.15C12.96 17.55 11 21 11 21z"/></svg>`,
    book: `<svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor"><path d="M21 5c-1.11-.35-2.33-.5-3.5-.5-1.95 0-4.05.4-5.5 1.5-1.45-1.1-3.55-1.5-5.5-1.5S2.45 4.9 1 6v14.65c0 .25.25.5.5.5.1 0 .15-.05.25-.05C3.1 20.45 5.05 20 6.5 20c1.95 0 4.05.4 5.5 1.5 1.35-.85 3.8-1.5 5.5-1.5 1.65 0 3.35.3 4.75 1.05.1.05.15.05.25.05.25 0 .5-.25.5-.5V6c-.6-.45-1.25-.75-2-1zm0 13.5c-1.1-.35-2.3-.5-3.5-.5-1.7 0-4.15.65-5.5 1.5V8c1.35-.85 3.8-1.5 5.5-1.5 1.2 0 2.4.15 3.5.5v11.5z"/></svg>`,
    library: `<svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor"><path d="M12 11.55C9.64 9.35 6.48 8 3 8v11c3.48 0 6.64 1.35 9 3.55 2.36-2.19 5.52-3.55 9-3.55V8c-3.48 0-6.64 1.35-9 3.55zM12 8c1.66 0 3-1.34 3-3s-1.34-3-3-3-3 1.34-3 3 1.34 3 3 3z"/></svg>`,
    headphones: `<svg class="w-4 h-4" viewBox="0 0 24 24" fill="currentColor"><path d="M12 1c-4.97 0-9 4.03-9 9v7c0 1.66 1.34 3 3 3h3v-8H5v-2c0-3.87 3.13-7 7-7s7 3.13 7 7v2h-4v8h3c1.66 0 3-1.34 3-3v-7c0-4.97-4.03-9-9-9z"/></svg>`,
    palette: `<svg class="w-4 h-4" viewBox="0 0 24 24" fill="currentColor"><path d="M12 3a9 9 0 0 0 0 18c.83 0 1.5-.67 1.5-1.5 0-.39-.15-.74-.39-1.01-.23-.26-.38-.61-.38-.99 0-.83.67-1.5 1.5-1.5H16c2.76 0 5-2.24 5-5 0-4.42-4.03-8-9-8zm-5.5 9c-.83 0-1.5-.67-1.5-1.5S5.67 9 6.5 9 8 9.67 8 10.5 7.33 12 6.5 12zm3-4C8.67 8 8 7.33 8 6.5S8.67 5 9.5 5s1.5.67 1.5 1.5S10.33 8 9.5 8zm5 0c-.83 0-1.5-.67-1.5-1.5S13.67 5 14.5 5s1.5.67 1.5 1.5S15.33 8 14.5 8zm3 4c-.83 0-1.5-.67-1.5-1.5S16.67 9 17.5 9s1.5.67 1.5 1.5-.67 1.5-1.5 1.5z"/></svg>`,
    bookmark: `<svg class="w-4 h-4" viewBox="0 0 24 24" fill="currentColor"><path d="M17 3H7c-1.1 0-1.99.9-1.99 2L5 21l7-3 7 3V5c0-1.1-.9-2-2-2zm0 15l-5-2.18L7 18V5h10v13z"/></svg>`,
    note: `<svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor"><path d="M3 10h11v2H3v-2zm0-4h11v2H3V6zm0 8h7v2H3v-2zm15.01-1.13l.71-.71c.39-.39 1.02-.39 1.41 0l.71.71c.39.39.39 1.02 0 1.41l-.71.71-2.12-2.12zm-.71.71l-5.3 5.3V21h2.12l5.3-5.3-2.12-2.12z"/></svg>`,
    copy: `<svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor"><path d="M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z"/></svg>`,
    study: `<svg class="w-4 h-4" viewBox="0 0 24 24" fill="currentColor"><path d="M5 13.18v4L12 21l7-3.82v-4L12 17l-7-3.82zM12 3L1 9l11 6 9-4.91V17h2V9L12 3z"/></svg>`,
    link: `<svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor"><path d="M3.9 12c0-1.71 1.39-3.1 3.1-3.1h4V7H7c-2.76 0-5 2.24-5 5s2.24 5 5 5h4v-1.9H7c-1.71 0-3.1-1.39-3.1-3.1zM8 13h8v-2H8v2zm9-6h-4v1.9h4c1.71 0 3.1 1.39 3.1 3.1s-1.39 3.1-3.1 3.1h-4V17h4c2.76 0 5-2.24 5-5s-2.24-5-5-5z"/></svg>`,
    openOut: `<svg class="w-3 h-3" viewBox="0 0 24 24" fill="currentColor"><path d="M6 6v2h8.59L5 17.59 6.41 19 16 9.41V18h2V6z"/></svg>`,
    close: `<svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor"><path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg>`,
    downloadCircle: `<svg class="w-[18px] h-[18px]" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-1 10V8h2v4h3l-4 4-4-4h3zm-3 5v-1.5h8V17H8z"/></svg>`,
    gridView: `<svg class="w-[18px] h-[18px]" viewBox="0 0 24 24" fill="currentColor"><path d="M4 11h5V5H4v6zm0 7h5v-6H4v6zm6 0h5v-6h-5v6zm6 0h5v-6h-5v6zm-6-7h5V5h-5v6zm6-6v6h5V5h-5z"/></svg>`,
    toc: `<svg class="w-4 h-4" viewBox="0 0 24 24" fill="currentColor"><path d="M3 9h14V7H3v2zm0 4h14v-2H3v2zm0 4h14v-2H3v2zm16 0h2v-2h-2v2zm0-10v2h2V7h-2zm0 6h2v-2h-2v2z"/></svg>`,
    refresh: `<svg class="w-4 h-4" viewBox="0 0 24 24" fill="currentColor"><path d="M17.65 6.35A7.958 7.958 0 0 0 12 4c-4.42 0-7.99 3.58-7.99 8s3.57 8 7.99 8c3.73 0 6.84-2.55 7.73-6h-2.08A5.99 5.99 0 0 1 12 18c-3.31 0-6-2.69-6-6s2.69-6 6-6c1.66 0 3.14.69 4.22 1.78L13 11h7V4l-2.35 2.35z"/></svg>`,
    article: `<svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor"><path d="M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm-5 14H7v-2h7v2zm3-4H7v-2h10v2zm0-4H7V7h10v2z"/></svg>`,
  };

  function getPalette(theme) {
    if (theme === 'light') {
      return {
        bg: '#F8FAFC', surface: '#FFFFFF', surfaceVar: '#F1F5F9', surfaceElevated: '#E2E8F0',
        frosted: 'rgba(255,255,255,0.88)', border: 'rgba(0,0,0,0.12)',
        fg: 'rgba(0,0,0,0.87)', muted: 'rgba(0,0,0,0.54)',
        accent: '#3B82F6', onAccent: '#FFFFFF',
        primaryContainer: '#DBEAFE', onPrimaryContainer: '#1E3A8A',
        fav: '#E11D48', scrim: 'rgba(0,0,0,0.82)', onScrim: '#FFFFFF',
        pillBg: 'rgba(0,0,0,0.06)',
      };
    }
    if (theme === 'amoled') {
      return {
        bg: '#000000', surface: '#1E293B', surfaceVar: '#1E293B', surfaceElevated: '#283548',
        frosted: 'rgba(15,15,18,0.86)', border: 'rgba(255,255,255,0.12)',
        fg: '#FFFFFF', muted: 'rgba(255,255,255,0.60)',
        accent: '#3B82F6', onAccent: '#FFFFFF',
        primaryContainer: '#1E3A8A', onPrimaryContainer: '#DBEAFE',
        fav: '#F43F5E', scrim: 'rgba(0,0,0,0.88)', onScrim: '#FFFFFF',
        pillBg: 'rgba(255,255,255,0.10)',
      };
    }
    return {
      bg: '#0F172A', surface: '#1E293B', surfaceVar: '#1E293B', surfaceElevated: '#283548',
      frosted: 'rgba(30,41,59,0.88)', border: 'rgba(255,255,255,0.12)',
      fg: '#FFFFFF', muted: 'rgba(255,255,255,0.60)',
      accent: '#3B82F6', onAccent: '#FFFFFF',
      primaryContainer: '#1E3A8A', onPrimaryContainer: '#DBEAFE',
      fav: '#F43F5E', scrim: 'rgba(0,0,0,0.82)', onScrim: '#FFFFFF',
      pillBg: 'rgba(255,255,255,0.10)',
    };
  }

  function injectStyles() {
    if (document.getElementById('ct-standard-styles')) return;
    const style = document.createElement('style');
    style.id = 'ct-standard-styles';
    style.textContent = `
      :root, body[data-theme="dark"] {
        --background: #0B1120;
        --foreground: #F8FAFC;
        --card: #131C31;
        --card-border: #26334D;
        --muted-foreground: #94A3B8;
        --primary: #3B82F6;
        --primary-foreground: #FFFFFF;
      }
      body[data-theme="amoled"] {
        --background: #000000;
        --foreground: #FFFFFF;
        --card: #0E1420;
        --card-border: #222938;
        --muted-foreground: #94A3B8;
        --primary: #3B82F6;
        --primary-foreground: #FFFFFF;
      }
      body[data-theme="light"] {
        --background: #F1F5F9;
        --foreground: #0F172A;
        --card: #FFFFFF;
        --card-border: #CBD5E1;
        --muted-foreground: #475569;
        --primary: #3B82F6;
        --primary-foreground: #FFFFFF;
      }
      body, button, input { font-family: 'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; }
      @keyframes blink { 0%, 49% { opacity: 1; } 50%, 100% { opacity: 0; } }
      @keyframes slideUp { from { opacity: 0; transform: translateY(14px); } to { opacity: 1; transform: translateY(0); } }
      @keyframes sheetIn { from { transform: translateY(100%); } to { transform: translateY(0); } }
      @keyframes pushIn { from { transform: translateX(100%); } to { transform: translateX(0); } }
      @keyframes pushOut { from { transform: translateX(0); filter: brightness(1); } to { transform: translateX(-22%); filter: brightness(0.82); } }
      @keyframes popIn { from { transform: translateX(-22%); filter: brightness(0.82); } to { transform: translateX(0); filter: brightness(1); } }
      @keyframes popOut { from { transform: translateX(0); } to { transform: translateX(100%); } }
      @keyframes fromBottomIn { from { transform: translateY(100%); } to { transform: translateY(0); } }
      @keyframes fromBottomOut { from { filter: brightness(1); } to { filter: brightness(0.72); } }
      @keyframes zoomTopRightIn {
        from { opacity: 0.35; transform-origin: 86% 8%; transform: scale(0.18); border-radius: 26px; }
        to { opacity: 1; transform-origin: 86% 8%; transform: scale(1); border-radius: 0; }
      }
      @keyframes zoomTopRightOut { from { filter: brightness(1); } to { filter: brightness(0.78); } }
      @keyframes expandCardIn {
        from { opacity: 0.7; transform-origin: 50% 48%; transform: scale(0.80) translateY(26px); border-radius: 14px; }
        to { opacity: 1; transform-origin: 50% 48%; transform: scale(1) translateY(0); border-radius: 0; }
      }
      @keyframes expandCardOut { from { opacity: 1; } to { opacity: 0.35; filter: brightness(0.8); } }
      @keyframes shimmerSweep { 0% { transform: translateX(-100%); } 100% { transform: translateX(100%); } }
      @keyframes spinSlow { to { transform: rotate(360deg); } }
      @keyframes fabPop {
        0% { opacity: 0; transform: translateY(22px) scale(0.82); }
        65% { opacity: 1; transform: translateY(-3px) scale(1.03); }
        100% { opacity: 1; transform: translateY(0) scale(1); }
      }
      @keyframes attentionPulse {
        0%, 100% { box-shadow: 0 0 0 0 rgba(59, 130, 246, 0.45); }
        50% { box-shadow: 0 0 0 6px rgba(59, 130, 246, 0); }
      }
      @keyframes chipSweep {
        0%, 100% { box-shadow: 0 0 0 1.5px rgba(59,130,246,0.38); }
        50% { box-shadow: 0 0 0 3px rgba(59,130,246,0.20); }
      }
      @keyframes eqBar { 0%, 100% { height: 4px; } 50% { height: 14px; } }
      @keyframes itemPop { 0% { opacity: 0; transform: translateY(10px) scale(0.95); } 100% { opacity: 1; transform: translateY(0) scale(1); } }
      .stagger-item { opacity: 0; animation: itemPop 0.32s cubic-bezier(0.2, 0, 0, 1) calc(var(--d, 0ms) + 120ms) forwards; }
      .focus-ring-glow { animation: chipSweep 1.25s ease-in-out infinite; }
      .tap-confirm { box-shadow: 0 0 0 2.5px rgba(59, 130, 246, 0.80), 0 0 12px rgba(59, 130, 246, 0.36) !important; }
      .cursor-blink { animation: blink 0.7s steps(1) infinite; }
      .anim-enter { animation: slideUp 0.24s ease-out forwards; }
      .sheet-enter { animation: sheetIn 0.34s cubic-bezier(0.2, 0, 0, 1) forwards; }
      .page-push-in { animation: pushIn 0.30s cubic-bezier(0.2, 0, 0, 1) forwards; box-shadow: -10px 0 24px rgba(0,0,0,0.28); }
      .page-push-out { animation: pushOut 0.30s cubic-bezier(0.2, 0, 0, 1) forwards; }
      .page-pop-in { animation: popIn 0.30s cubic-bezier(0.2, 0, 0, 1) forwards; }
      .page-pop-out { animation: popOut 0.30s cubic-bezier(0.2, 0, 0, 1) forwards; box-shadow: -10px 0 24px rgba(0,0,0,0.28); }
      .page-fromBottom-in { animation: fromBottomIn 0.34s cubic-bezier(0.2, 0, 0, 1) forwards; box-shadow: 0 -10px 28px rgba(0,0,0,0.32); }
      .page-fromBottom-out { animation: fromBottomOut 0.34s cubic-bezier(0.2, 0, 0, 1) forwards; }
      .page-zoomTopRight-in { animation: zoomTopRightIn 0.36s cubic-bezier(0.2, 0, 0, 1) forwards; box-shadow: 0 12px 32px rgba(0,0,0,0.35); }
      .page-zoomTopRight-out { animation: zoomTopRightOut 0.36s cubic-bezier(0.2, 0, 0, 1) forwards; }
      .page-expandCard-in { animation: expandCardIn 0.38s cubic-bezier(0.2, 0, 0, 1) forwards; box-shadow: 0 14px 36px rgba(0,0,0,0.38); }
      .page-expandCard-out { animation: expandCardOut 0.38s cubic-bezier(0.2, 0, 0, 1) forwards; }
      .shimmer-box { position: relative; overflow: hidden; }
      .shimmer-box::after { content: ""; position: absolute; inset: 0; background: linear-gradient(90deg, transparent, rgba(255,255,255,0.16), transparent); animation: shimmerSweep 1.1s infinite; }
      .spin-loader { animation: spinSlow 0.85s linear infinite; }
      .fab-pop { animation: fabPop 0.46s cubic-bezier(0.22, 1, 0.36, 1) forwards; }
      .attn-pulse { animation: attentionPulse 1.5s ease-in-out infinite; }
      .eq-1 { animation: eqBar 0.7s ease-in-out infinite; }
      .eq-2 { animation: eqBar 0.7s ease-in-out 0.2s infinite; }
      .eq-3 { animation: eqBar 0.7s ease-in-out 0.4s infinite; }
      .no-scrollbar::-webkit-scrollbar { display: none; }
      .no-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
    `;
    document.head.appendChild(style);
  }

  function sermonThumbSvg(variant = 0) {
    if (variant === 1) {
      return `<svg viewBox="0 0 160 90" class="w-full h-full object-cover" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="tg-1" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#0f292e"/><stop offset="60%" stop-color="#134e4a"/><stop offset="100%" stop-color="#09191f"/></linearGradient><radialGradient id="gl-1" cx="28%" cy="48%" r="48%"><stop offset="0%" stop-color="#2dd4bf" stop-opacity="0.45"/><stop offset="100%" stop-color="#2dd4bf" stop-opacity="0"/></radialGradient></defs><rect width="160" height="90" fill="url(#tg-1)"/><rect width="160" height="90" fill="url(#gl-1)"/><circle cx="42" cy="37" r="13" fill="#041014" stroke="#5eead4" stroke-opacity="0.45" stroke-width="1.2"/><path d="M16 90 C16 61 68 61 68 90 Z" fill="#041014" stroke="#5eead4" stroke-opacity="0.35" stroke-width="1.2"/><rect x="76" y="18" width="40" height="11" rx="3" fill="#14b8a6"/><text x="96" y="26" text-anchor="middle" font-size="6.5" font-weight="800" fill="#042f2e" font-family="Inter,sans-serif">COL 3:13</text><text x="76" y="46" font-size="13" font-weight="900" fill="#fff" font-family="Inter,sans-serif">WALKING</text><text x="76" y="61" font-size="13" font-weight="900" fill="#5eead4" font-family="Inter,sans-serif">FREE</text></svg>`;
    }
    return `<svg viewBox="0 0 160 90" class="w-full h-full object-cover" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="tg-0" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#172554"/><stop offset="60%" stop-color="#1e3a8a"/><stop offset="100%" stop-color="#0b1120"/></linearGradient><radialGradient id="gl-0" cx="76%" cy="45%" r="50%"><stop offset="0%" stop-color="#fbbf24" stop-opacity="0.48"/><stop offset="100%" stop-color="#fbbf24" stop-opacity="0"/></radialGradient></defs><rect width="160" height="90" fill="url(#tg-0)"/><rect width="160" height="90" fill="url(#gl-0)"/><circle cx="122" cy="36" r="13.5" fill="#090d1a" stroke="#fbbf24" stroke-opacity="0.55" stroke-width="1.3"/><path d="M92 90 C92 59 152 59 152 90 Z" fill="#090d1a" stroke="#fbbf24" stroke-opacity="0.45" stroke-width="1.3"/><rect x="11" y="16" width="42" height="11" rx="3" fill="#fbbf24"/><text x="32" y="24" text-anchor="middle" font-size="6.5" font-weight="800" fill="#1e1b4b" font-family="Inter,sans-serif">EPH 4:32</text><text x="11" y="43" font-size="12" font-weight="900" fill="#fff" font-family="Inter,sans-serif">HEALING A</text><text x="11" y="57" font-size="11.5" font-weight="900" fill="#fde68a" font-family="Inter,sans-serif">WOUNDED</text><text x="11" y="71" font-size="11.5" font-weight="900" fill="#fde68a" font-family="Inter,sans-serif">HEART</text></svg>`;
  }

  function bookCoverSvg(title, sub, c1, c2, author = 'ZAC POONEN') {
    const uid = `${title}-${author}`.replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
    return `<svg viewBox="0 0 90 124" class="w-full h-full object-cover"><defs><linearGradient id="bk-${uid}" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${c1}"/><stop offset="100%" stop-color="${c2}"/></linearGradient></defs><rect width="90" height="124" rx="6" fill="url(#bk-${uid})"/><rect x="6" y="0" width="2.5" height="124" fill="rgba(255,255,255,0.16)"/><text x="14" y="25" font-size="7.2" font-weight="800" fill="#fde68a" font-family="Inter,sans-serif">${author}</text><text x="14" y="51" font-size="11" font-weight="900" fill="#ffffff" font-family="Inter,sans-serif">${title}</text><text x="14" y="66" font-size="10.2" font-weight="800" fill="#e2e8f0" font-family="Inter,sans-serif">${sub}</text></svg>`;
  }

  function progressRingSvg(pct, pal) {
    const r = 14, c = 2 * Math.PI * r, off = c * (1 - pct / 100);
    return `<svg width="38" height="38" viewBox="0 0 38 38" class="shrink-0"><circle cx="19" cy="19" r="${r}" fill="none" stroke="${pal.pillBg}" stroke-width="3"/><circle cx="19" cy="19" r="${r}" fill="none" stroke="${pal.accent}" stroke-width="3" stroke-linecap="round" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${off.toFixed(1)}" transform="rotate(-90 19 19)"/><text x="19" y="22" text-anchor="middle" font-size="8.5" font-weight="700" fill="${pal.fg}" font-family="Inter,sans-serif">${pct}%</text></svg>`;
  }

  function modalOverReader(readerHtml, sheetHtml) {
    return `<div class="h-full relative overflow-hidden">${readerHtml}<div class="absolute inset-0 z-10 flex flex-col justify-end" style="background:rgba(0,0,0,0.48);">${sheetHtml}</div></div>`;
  }

  function scripturePopupModalHtml(pal, readerHtml, { ref, version = 'NIV', text, closeId = 't-popup-close' }) {
    return modalOverReader(readerHtml, `
      <div class="rounded-t-2xl border-t p-3.5 space-y-2.5 sheet-enter" style="background:${pal.surface}; border-color:${pal.border}; color:${pal.fg};">
        <div class="w-8 h-1 rounded-full mx-auto opacity-35" style="background:${pal.muted};"></div>
        <div class="flex items-center justify-between">
          <span class="text-xs font-bold" style="color:${pal.accent};">${ref}</span>
          <span class="px-2.5 py-0.5 rounded-full text-[10px] font-bold inline-flex items-center gap-0.5" style="background:${pal.accent}; color:${pal.onAccent};"><span>${version}</span>${M_ICONS.arrowDown}</span>
        </div>
        <p class="text-xs leading-relaxed">${text}</p>
        <div class="flex items-center justify-end gap-2 pt-1">
          <span class="px-2.5 py-1 rounded-full text-[10.5px] font-semibold border inline-flex items-center gap-1" style="border-color:${pal.border};">${M_ICONS.book}<span>Read in Bible</span></span>
          <span id="${closeId}" class="inline-block px-2.5 py-1 rounded-full text-[10.5px] font-bold transition-transform" style="background:${pal.primaryContainer}; color:${pal.onPrimaryContainer};">Done</span>
        </div>
      </div>`);
  }

  function googleAiConsentHtml(pal, { url, promptLines }) {
    return `
      <div class="h-full flex flex-col relative" style="background:#5f6065;">
        <div class="px-2.5 py-1 flex items-center justify-between text-[10px]" style="background:${pal.surface}; color:${pal.muted};">
          <span class="truncate font-mono">${url}</span>
          <span class="font-semibold">AI Mode</span>
        </div>
        <div class="px-3 py-1.5 flex items-center gap-3 text-[10px] font-semibold opacity-55" style="color:#e2e8f0;">
          <span class="w-4 h-4 rounded-full bg-white text-[#1f1f1f] inline-flex items-center justify-center text-[9px] font-bold">G</span>
          <span class="border-b border-white pb-0.5 text-white">AI Mode</span>
          <span>All</span>
          <span>Images</span>
          <span>Videos</span>
        </div>
        <div class="flex-1 flex items-center justify-center p-3">
          <div id="t-ai-popup" class="w-full max-w-[250px] rounded-2xl p-3 text-center shadow-xl space-y-1.5 transition-all duration-200" style="background:#f8f9fa; color:#1f1f1f; opacity:0; transform:scale(0.92);">
            <div class="text-xs font-bold">Continue with this search?</div>
            <div id="t-ai-prompt" class="relative rounded-lg px-2 py-1.5 text-[10px] italic bg-white border border-slate-200 h-14 overflow-hidden">
              <div id="t-ai-scroll" class="transition-transform duration-150 leading-snug">${promptLines}</div>
            </div>
            <div id="t-ai-ack" class="text-[10px] font-semibold" style="color:#475569;">Scroll to the bottom to acknowledge</div>
            <div class="py-1 rounded-full text-[10px] font-semibold" style="background:#e8eaed;">No, thank you</div>
            <div id="t-ai-yes" class="py-1 rounded-full text-[11px] font-bold transition-all" style="background:#d3c8f8; color:#fff; opacity:0.55; transition: transform 0.11s ease, box-shadow 0.11s ease;">Yes, continue</div>
          </div>
        </div>
      </div>`;
  }

  function googleAiConsentAnimate(beatFrac) {
    const popup = document.getElementById('t-ai-popup');
    const sf = Math.min(1, Math.max(0, (beatFrac - 0.24) / 0.34));
    const sc = document.getElementById('t-ai-scroll');
    const ack = document.getElementById('t-ai-ack');
    const yes = document.getElementById('t-ai-yes');
    if (popup) {
      const popShown = beatFrac >= 0.14;
      popup.style.opacity = popShown ? '1' : '0';
      popup.style.transform = popShown ? 'scale(1)' : 'scale(0.92)';
    }
    if (sc) sc.style.transform = `translateY(${-sf * 16}px)`;
    const ready = sf >= 0.95;
    if (ack) {
      ack.textContent = ready ? '✓ Scrolled — Yes, continue enabled' : 'Scroll to the bottom to acknowledge';
      ack.style.color = ready ? '#7c3aed' : '#475569';
    }
    if (yes) {
      const press = ready && beatFrac >= 0.68 && beatFrac <= 0.90;
      yes.style.opacity = ready ? '1' : '0.55';
      yes.style.background = press ? '#7c3aed' : (ready ? '#8b5cf6' : '#d3c8f8');
      yes.style.transform = press ? 'translateY(2px) scale(0.94)' : 'translateY(0) scale(1)';
      yes.style.boxShadow = press ? '0 0 0 rgba(0,0,0,0.2)' : (ready ? '0 3px 0 rgba(91,33,182,0.4)' : 'none');
    }
  }

  function mount(options = {}) {
    injectStyles();
    const embedCfg = window.__TUTORIAL_CONFIG__ || {};
    const params = new URLSearchParams(window.location.search);
    const isEmbed = options.embed === true || embedCfg.embed === true || params.get('embed') === '1';
    const initialTheme = options.theme || embedCfg.theme || params.get('theme') || 'dark';

    const clipIds = options.clipIds || Object.keys(window.CHRISTIAN_TUTORIAL_CLIPS);
    const clips = clipIds.map(id => window.CHRISTIAN_TUTORIAL_CLIPS[id]).filter(Boolean);
    if (!clips.length) return;

    const requestedClip = params.get('clip') || embedCfg.clipId || options.defaultClipId;
    let initialClipIdx = Math.max(0, clips.findIndex(c => c.id === requestedClip));

    const state = {
      theme: initialTheme,
      clipIdx: initialClipIdx,
      fabMode: 'hidden',
      sheetOpen: isEmbed,
      elapsedMs: 0,
      paused: false,
      voiceEnabled: false,
      zoomEnabled: true,
      narrationActiveForLoop: false,
      voiceDrivingTimeline: false,
      handX: null,
      handY: null,
      lastFocusedId: '',
      activePageEl: null,
      outTimer: null,
      frameDt: 16,
    };

    const isHub = !isEmbed && clips.length > 1;
    const root = document.getElementById('app-root') || document.body;
    root.innerHTML = isEmbed ? `
      <div id="tutorial-overlay" class="w-full flex flex-col overflow-hidden" style="height:100vh;">
        <div id="tutorial-sheet" class="w-full flex-1 flex flex-col overflow-hidden">
          <div class="px-4 pt-2 pb-2 space-y-1.5 shrink-0">
            <div id="scrub-area" class="py-1 cursor-pointer select-none" title="Click or drag to seek">
              <div id="single-track" class="h-1.5 rounded-full overflow-hidden relative">
                <div id="single-fill" class="h-full" style="width:0%"></div>
                <div id="chapter-ticks" class="absolute inset-0 pointer-events-none"></div>
              </div>
            </div>
            <div id="chapter-pills" class="flex items-center gap-1 overflow-x-auto no-scrollbar text-[10px] font-semibold pb-0.5"></div>
            <div class="flex items-center justify-between text-xs gap-1.5">
              <div class="flex items-center gap-1.5 min-w-0">
                <span id="sheet-title" class="text-xs font-bold truncate"></span>
              </div>
              <div class="flex items-center gap-1 shrink-0">
                <button id="btn-voice" class="px-2 py-1 rounded-full text-[11px] font-semibold border transition">🔇 Voice</button>
                <button id="btn-play" class="px-2 py-1 rounded-full text-[11px] font-semibold border transition">Pause</button>
                <button id="btn-replay" class="px-2 py-1 rounded-full text-[11px] font-semibold border transition inline-flex items-center justify-center" title="Restart">${M_ICONS.replay}</button>
                <button id="btn-close-sheet" class="px-2 py-1 rounded-full text-[11px] font-semibold border transition inline-flex items-center justify-center" title="Close">${M_ICONS.close}</button>
              </div>
            </div>
          </div>
          <div id="app-viewport" class="mx-3 mb-3 rounded-2xl border overflow-hidden flex-1 flex flex-col relative">
            <div id="stage-camera" class="flex-1 flex flex-col overflow-hidden relative" style="transform-origin: 0 0; transition: transform 0.30s cubic-bezier(0.2, 0, 0, 1);">
              <div id="stage-root" class="flex-1 flex flex-col overflow-hidden relative"></div>
              <div id="focus-spotlight" class="absolute inset-0 z-20 pointer-events-none transition-opacity duration-300" style="opacity:0;"></div>
              <div id="tap-hotspot" class="absolute z-30 pointer-events-none" style="opacity:0; left:240px; top:48px; transition: opacity 0.2s ease;">
                <svg id="tap-hand" width="28" height="28" viewBox="0 0 24 24" style="position:absolute; left:-4px; top:-3px; transform-origin: 4px 3px; filter: drop-shadow(0 3px 5px rgba(0,0,0,0.45)); transition: transform 0.1s cubic-bezier(0.3, 0, 0.2, 1);">
                  <path d="M4 3 L4 19 L8.5 14.8 L11.5 21 L14 19.8 L11 13.6 L17.5 13.6 Z" fill="#ffffff" stroke="#0f172a" stroke-width="1.6" stroke-linejoin="round"/>
                </svg>
              </div>
            </div>
          </div>
        </div>
        <div id="toast" class="hidden absolute bottom-4 left-5 right-5 px-3 py-2 rounded-xl text-xs font-semibold text-center shadow-lg z-40"></div>
      </div>` : `
      <div class="max-w-6xl mx-auto p-4 sm:p-6 space-y-5">
        <header class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-[var(--card-border)]">
          <div>
            <div class="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--primary)]">
              <span id="hdr-badge"></span>
              <span>•</span>
              <span>Standard Tutorial Template • develop (v2.4.13)</span>
            </div>
            <h1 id="hdr-title" class="text-xl sm:text-2xl font-bold mt-1"></h1>
            <p id="hdr-sub" class="text-xs sm:text-sm text-[var(--muted-foreground)] mt-0.5"></p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <button id="reset-fab-btn" class="px-3 py-1.5 rounded-lg border border-[var(--card-border)] bg-[var(--card)] text-xs font-semibold hover:border-[var(--primary)] transition inline-flex items-center gap-1.5">
              ${M_ICONS.replay}<span>Replay Pop-Up FAB</span>
            </button>
            <div class="flex items-center rounded-lg border border-[var(--card-border)] bg-[var(--card)] p-1 text-xs" role="group" aria-label="Theme">
              <button data-theme="dark" class="theme-btn px-2.5 py-1.5 rounded-md font-medium transition">Dark</button>
              <button data-theme="amoled" class="theme-btn px-2.5 py-1.5 rounded-md font-medium transition">AMOLED</button>
              <button data-theme="light" class="theme-btn px-2.5 py-1.5 rounded-md font-medium transition">Light</button>
            </div>
          </div>
        </header>

        ${isHub ? `<div id="hub-tabs" class="flex flex-wrap items-center gap-2"></div>` : ''}

        <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div class="lg:col-span-6 flex flex-col items-center">
            <div id="phone" class="w-full max-w-[372px] rounded-[34px] border-4 border-[var(--card-border)] shadow-2xl overflow-hidden relative transition-colors flex flex-col" style="height: 695px;">
              <div id="phone-status" class="px-5 pt-2.5 pb-1 flex items-center justify-between text-[11px] font-semibold shrink-0">
                <span>9:41</span>
                <span id="fab-state-badge" class="px-2 py-0.5 rounded-full text-[10px] font-semibold"></span>
                <span>5G • 100%</span>
              </div>

              <div id="live-screen" class="flex-1 flex flex-col overflow-hidden relative">
                <div id="live-header" class="shrink-0"></div>
                <div id="live-body" class="flex-1 overflow-y-auto no-scrollbar"></div>

                <div id="help-fab-wrap" class="absolute right-3 bottom-14 z-20 flex items-center">
                  <div id="help-fab-pill" class="hidden fab-pop rounded-full shadow-xl border pl-3 pr-1.5 py-1.5 flex items-center gap-2 text-xs font-bold cursor-pointer">
                    <button id="fab-open-btn" class="flex items-center gap-1.5">
                      ${M_ICONS.sparkle}<span id="fab-label-text"></span>
                    </button>
                    <button id="fab-dismiss-btn" class="w-6 h-6 rounded-full flex items-center justify-center opacity-75 hover:opacity-100" title="Dismiss">${M_ICONS.close}</button>
                  </div>
                  <button id="help-fab-mini" class="hidden fab-pop w-10 h-10 rounded-full shadow-lg border flex items-center justify-center text-sm font-bold" title="Show Tutorial">?</button>
                </div>

                <div id="live-footer" class="shrink-0"></div>
              </div>

              <div id="tutorial-overlay" class="hidden absolute inset-0 z-30 flex flex-col justify-end" style="background:rgba(0,0,0,0.62);">
                <div id="tutorial-sheet" class="w-full rounded-t-[26px] border-t overflow-hidden flex flex-col sheet-enter" style="height: 94%;">
                  <div class="px-4 pt-2 pb-2 space-y-1.5 shrink-0">
                    <div class="w-9 h-1 rounded-full mx-auto opacity-35" style="background:currentColor;"></div>
                    <div id="scrub-area" class="py-1 cursor-pointer select-none" title="Click or drag to seek">
                      <div id="single-track" class="h-1.5 rounded-full overflow-hidden relative">
                        <div id="single-fill" class="h-full" style="width:0%"></div>
                        <div id="chapter-ticks" class="absolute inset-0 pointer-events-none"></div>
                      </div>
                    </div>
                    <div id="chapter-pills" class="flex items-center gap-1 overflow-x-auto no-scrollbar text-[10px] font-semibold pb-0.5"></div>
                    <div class="flex items-center justify-between text-xs gap-1.5">
                      <div class="flex items-center gap-1.5 min-w-0">
                        <span id="sheet-title" class="text-xs font-bold truncate"></span>
                      </div>
                      <div class="flex items-center gap-1 shrink-0">
                        <button id="btn-voice" class="px-2 py-1 rounded-full text-[11px] font-semibold border transition">🔇 Voice</button>
                        <button id="btn-play" class="px-2 py-1 rounded-full text-[11px] font-semibold border transition">Pause</button>
                        <button id="btn-replay" class="px-2 py-1 rounded-full text-[11px] font-semibold border transition inline-flex items-center justify-center" title="Restart">${M_ICONS.replay}</button>
                        <button id="btn-close-sheet" class="px-2 py-1 rounded-full text-[11px] font-semibold border transition inline-flex items-center justify-center" title="Close">${M_ICONS.close}</button>
                      </div>
                    </div>
                  </div>

                  <div id="app-viewport" class="mx-3 mb-3 rounded-2xl overflow-hidden flex-1 flex flex-col relative">
                    <div id="stage-camera" class="flex-1 flex flex-col overflow-hidden relative" style="transform-origin: 0 0; transition: transform 0.30s cubic-bezier(0.2, 0, 0, 1);">
                      <div id="stage-root" class="flex-1 flex flex-col overflow-hidden relative"></div>
                      <div id="focus-spotlight" class="absolute inset-0 z-20 pointer-events-none transition-opacity duration-300" style="opacity:0;"></div>
                      <div id="tap-hotspot" class="absolute z-30 pointer-events-none" style="opacity:0; left:240px; top:48px; transition: opacity 0.2s ease;">
                        <svg id="tap-hand" width="28" height="28" viewBox="0 0 24 24" style="position:absolute; left:-4px; top:-3px; transform-origin: 4px 3px; filter: drop-shadow(0 3px 5px rgba(0,0,0,0.45)); transition: transform 0.1s cubic-bezier(0.3, 0, 0.2, 1);">
                          <path d="M4 3 L4 19 L8.5 14.8 L11.5 21 L14 19.8 L11 13.6 L17.5 13.6 Z" fill="#ffffff" stroke="#0f172a" stroke-width="1.6" stroke-linejoin="round"/>
                        </svg>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div id="toast" class="hidden absolute bottom-14 left-5 right-5 px-3 py-2 rounded-xl text-xs font-semibold text-center shadow-lg z-40"></div>
            </div>
          </div>

          <aside class="lg:col-span-6 space-y-4">
            <div class="rounded-xl border border-[var(--card-border)] bg-[var(--card)] p-4 space-y-3">
              <div class="flex items-center justify-between gap-2">
                <h2 id="aside-title" class="text-sm font-bold"></h2>
                <button id="open-tut-direct" class="px-2.5 py-1 rounded-lg text-xs font-bold bg-[var(--primary)] text-[var(--primary-foreground)] shrink-0">
                  ▶ Play Tutorial
                </button>
              </div>
              <div id="timeline-cards" class="space-y-1.5"></div>
            </div>
          </aside>
        </div>
      </div>`;

    const phone = document.getElementById('phone');
    const phoneStatus = document.getElementById('phone-status');
    const fabStateBadge = document.getElementById('fab-state-badge');
    const liveHeader = document.getElementById('live-header');
    const liveBody = document.getElementById('live-body');
    const liveFooter = document.getElementById('live-footer');
    const helpFabWrap = document.getElementById('help-fab-wrap');
    const helpFabPill = document.getElementById('help-fab-pill');
    const helpFabMini = document.getElementById('help-fab-mini');
    const fabLabelText = document.getElementById('fab-label-text');
    const tutorialOverlay = document.getElementById('tutorial-overlay');
    const tutorialSheet = document.getElementById('tutorial-sheet');
    const singleTrack = document.getElementById('single-track');
    const singleFill = document.getElementById('single-fill');
    const sheetTitle = document.getElementById('sheet-title');
    const btnVoice = document.getElementById('btn-voice');
    const btnPlay = document.getElementById('btn-play');
    const btnReplay = document.getElementById('btn-replay');
    const btnCloseSheet = document.getElementById('btn-close-sheet');
    const appViewport = document.getElementById('app-viewport');
    const stageCamera = document.getElementById('stage-camera');
    const stageRoot = document.getElementById('stage-root');
    const focusSpotlight = document.getElementById('focus-spotlight');
    const tapHotspot = document.getElementById('tap-hotspot');
    const timelineCards = document.getElementById('timeline-cards');
    const toast = document.getElementById('toast');

    function currentClip() {
      return clips[state.clipIdx];
    }

    function getBeatTiming(clip, elapsedMs) {
      let acc = 0;
      for (let i = 0; i < clip.beats.length; i++) {
        const d = clip.beats[i].durMs;
        if (elapsedMs < acc + d || i === clip.beats.length - 1) {
          return { beatIdx: i, beatStart: acc, beatMs: d, beatFrac: Math.min(1, Math.max(0, (elapsedMs - acc) / d)) };
        }
        acc += d;
      }
      return { beatIdx: 0, beatStart: 0, beatMs: clip.beats[0].durMs, beatFrac: 0 };
    }

    function getBeatStartMs(clip, idx) {
      let acc = 0;
      for (let i = 0; i < idx; i++) acc += clip.beats[i].durMs;
      return acc;
    }

    function showToast(msg) {
      const pal = getPalette(state.theme);
      toast.textContent = msg;
      toast.style.background = pal.fg;
      toast.style.color = pal.bg;
      toast.classList.remove('hidden');
      clearTimeout(showToast._t);
      showToast._t = setTimeout(() => toast.classList.add('hidden'), 2400);
    }

    function stopVoice() {
      if ('speechSynthesis' in window) { try { window.speechSynthesis.cancel(); } catch (_) {} }
    }

    let speakTimer = null;
    let ttsWarned = false;
    function speakFullNarration() {
      const clip = currentClip();
      state.narrationActiveForLoop = true;
      state.voiceDrivingTimeline = false;
      if (!('speechSynthesis' in window)) return;
      clearTimeout(speakTimer);
      try { if (window.speechSynthesis.speaking || window.speechSynthesis.pending) window.speechSynthesis.cancel(); } catch (_) {}

      const cuts = clip.beats.map(b => Math.max(0, clip.voiceover.indexOf(b.phrase)));
      cuts.push(clip.voiceover.length);
      const { beatIdx: startBeatIdx } = getBeatTiming(clip, state.elapsedMs);
      const startOffset = cuts[startBeatIdx] || 0;
      const textToSpeak = clip.voiceover.slice(startOffset);

      speakTimer = setTimeout(() => {
        if (!state.voiceEnabled || state.paused || !state.sheetOpen) return;
        const utter = new SpeechSynthesisUtterance(textToSpeak);
        utter.rate = 0.96;
        const voices = window.speechSynthesis.getVoices();
        const pref = voices.find(v => /en[-_](US|GB)/i.test(v.lang) && /natural|google|samantha|aria/i.test(v.name)) || voices.find(v => /^en/i.test(v.lang));
        if (pref) utter.voice = pref;
        let started = false;
        utter.onstart = () => { started = true; };
        utter.onboundary = (e) => {
          if (!state.voiceEnabled || state.paused || !state.sheetOpen || typeof e.charIndex !== 'number') return;
          if (currentClip().id !== clip.id) return;
          state.voiceDrivingTimeline = true;
          const ci = startOffset + e.charIndex;
          let targetBeat = startBeatIdx;
          for (let i = startBeatIdx; i < clip.beats.length; i++) if (ci >= cuts[i]) targetBeat = i;
          const s = cuts[targetBeat], end = cuts[targetBeat + 1];
          const beatStart = getBeatStartMs(clip, targetBeat);
          const beatMs = clip.beats[targetBeat].durMs;
          const frac = Math.max(0, Math.min(0.98, (ci - s) / Math.max(1, end - s)));
          const nextMs = beatStart + frac * beatMs;
          if (nextMs > state.elapsedMs) state.elapsedMs = nextMs;
          renderAll();
        };
        utter.onend = () => {
          state.voiceDrivingTimeline = false;
          if (state.voiceEnabled && !state.paused && state.sheetOpen && currentClip().id === clip.id) {
            state.elapsedMs = 0;
            state.narrationActiveForLoop = false;
            stageRoot.dataset.key = '';
            stageRoot.dataset.beat = '';
            renderAll();
          }
        };
        try { window.speechSynthesis.resume(); window.speechSynthesis.speak(utter); } catch (_) {}
        setTimeout(() => {
          if (!started && state.voiceEnabled && !ttsWarned && window.speechSynthesis.getVoices().length === 0) {
            ttsWarned = true;
            showToast('OS voiceover blocked in preview — open in Chrome/Edge for voice');
          }
        }, 700);
      }, 60);
    }

    function renderHubTabs() {
      const container = document.getElementById('hub-tabs');
      if (!container) return;
      container.innerHTML = clips.map((c, idx) => {
        const active = idx === state.clipIdx;
        return `
          <button data-clip-idx="${idx}" class="hub-tab-btn px-3.5 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-2 transition ${
            active
              ? 'bg-[var(--primary)] text-[var(--primary-foreground)] border-[var(--primary)] shadow-md'
              : 'bg-[var(--card)] text-[var(--foreground)] border-[var(--card-border)] hover:border-[var(--primary)]'
          }">
            ${c.navIcon || M_ICONS.sparkle}
            <span>${c.navLabel || c.title}</span>
          </button>`;
      }).join('');
      container.querySelectorAll('.hub-tab-btn').forEach(btn => {
        btn.addEventListener('click', () => switchClip(Number(btn.dataset.clipIdx)));
      });
    }

    let lastLiveKey = '';
    function renderLiveScreen(clip, pal) {
      if (!phone || !liveHeader || !liveBody) return;
      phone.style.background = pal.bg;
      phone.style.color = pal.fg;
      phoneStatus.style.color = pal.fg;
      fabStateBadge.textContent = {
        hidden: clip.liveBadge || 'Screen',
        expanded: 'FAB Popped Up',
        mini: 'FAB Auto-Collapsed',
        dismissed: 'FAB Dismissed',
      }[state.fabMode];
      fabStateBadge.style.background = pal.pillBg;

      const liveKey = `${clip.id}-${state.theme}`;
      if (lastLiveKey !== liveKey) {
        liveHeader.innerHTML = clip.renderLiveHeader(pal);
        liveBody.className = `flex-1 overflow-y-auto no-scrollbar ${clip.liveBodyClass || 'px-4 pb-16 space-y-2.5'}`;
        liveBody.innerHTML = clip.renderLiveBody(pal);
        liveFooter.innerHTML = clip.renderLiveFooter ? clip.renderLiveFooter(pal) : '';
        lastLiveKey = liveKey;
        if (clip.wireLiveInteractions) clip.wireLiveInteractions({ pal, showToast, openTutorialSheet });
      }
      liveHeader.querySelectorAll('.ai-sparkle').forEach(s => s.setAttribute('fill', pal.accent));

      helpFabWrap.style.bottom = clip.fabBottom || (clip.renderLiveFooter ? '56px' : '16px');
      fabLabelText.textContent = clip.fabLabel;
      helpFabPill.classList.toggle('hidden', state.fabMode !== 'expanded' || state.sheetOpen);
      helpFabMini.classList.toggle('hidden', state.fabMode !== 'mini' || state.sheetOpen);
      helpFabPill.style.background = pal.primaryContainer;
      helpFabPill.style.color = pal.onPrimaryContainer;
      helpFabPill.style.borderColor = pal.accent;
      helpFabMini.style.background = pal.primaryContainer;
      helpFabMini.style.color = pal.onPrimaryContainer;
      helpFabMini.style.borderColor = pal.accent;
    }

    function renderTimeline(clip, activeBeat) {
      if (!timelineCards) return;
      let acc = 0;
      timelineCards.innerHTML = clip.beats.map((b, idx) => {
        const d = b.durMs;
        const rangeLbl = `${(acc / 1000).toFixed(1)}s – ${((acc + d) / 1000).toFixed(1)}s`;
        acc += d;
        const active = state.sheetOpen && idx === activeBeat;
        return `
          <button data-beat="${idx}" class="beat-btn w-full text-left p-2 rounded-xl border transition flex items-start justify-between gap-2 ${
            active
              ? 'border-[var(--primary)] bg-[var(--background)] ring-1 ring-[var(--primary)]'
              : 'border-[var(--card-border)] bg-[var(--background)] hover:border-[var(--primary)]'
          }">
            <div class="min-w-0">
              <div class="text-xs font-bold">${idx + 1}. ${b.title}</div>
              <div class="text-[11px] text-[var(--muted-foreground)] leading-snug">${b.caption}</div>
            </div>
            <span class="text-[10px] font-mono tabular-nums px-1.5 py-0.5 rounded bg-[var(--card)] border border-[var(--card-border)] shrink-0">${rangeLbl}</span>
          </button>`;
      }).join('');

      timelineCards.querySelectorAll('.beat-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          const targetMs = getBeatStartMs(clip, Number(btn.dataset.beat)) + 40;
          openTutorialSheet(targetMs);
        });
      });

      if (state.sheetOpen && activeBeat >= 0) {
        const activeBtn = timelineCards.querySelector(`[data-beat="${activeBeat}"]`);
        if (activeBtn && typeof activeBtn.scrollIntoView === 'function') {
          activeBtn.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        }
      }
    }

    function renderTutorial(clip, pal) {
      tutorialOverlay.classList.toggle('hidden', !state.sheetOpen);
      if (!state.sheetOpen) return;

      const { beatIdx, beatFrac } = getBeatTiming(clip, state.elapsedMs);
      const beat = clip.beats[beatIdx];

      tutorialSheet.style.background = pal.bg;
      tutorialSheet.style.borderColor = pal.border;
      tutorialSheet.style.color = pal.fg;
      appViewport.style.background = pal.bg;
      appViewport.style.borderColor = pal.border;
      sheetTitle.textContent = clip.sheetTitle;

      singleTrack.style.background = pal.pillBg;
      singleFill.style.background = pal.accent;
      singleFill.style.width = `${Math.min(100, (state.elapsedMs / clip.totalMs) * 100)}%`;

      const chapters = clip.chapters || [];
      const ticksEl = document.getElementById('chapter-ticks');
      const tickKey = `${clip.id}-${state.theme}`;
      if (ticksEl && ticksEl.dataset.key !== tickKey) {
        ticksEl.innerHTML = chapters.slice(1).map(ch => {
          const pct = (getBeatStartMs(clip, ch.startBeat) / clip.totalMs) * 100;
          return `<span class="absolute top-0 bottom-0 w-px" style="left:${pct.toFixed(2)}%; background:${pal.bg}; opacity:0.85;"></span>`;
        }).join('');
        ticksEl.dataset.key = tickKey;
      }

      const pillsEl = document.getElementById('chapter-pills');
      if (pillsEl) {
        const activeCh = chapters.findIndex(ch => beatIdx >= ch.startBeat && beatIdx <= ch.endBeat);
        const key = `${clip.id}-${activeCh}-${state.theme}`;
        if (pillsEl.dataset.key !== key) {
          pillsEl.innerHTML = chapters.map((ch, idx) => {
            const on = idx === activeCh;
            return `<button data-ch-beat="${ch.startBeat}" class="ch-pill px-2 py-0.5 rounded-full border shrink-0 transition" style="background:${on ? pal.primaryContainer : pal.pillBg}; color:${on ? pal.onPrimaryContainer : pal.muted}; border-color:${on ? pal.accent : 'transparent'};">${ch.label}</button>`;
          }).join('');
          pillsEl.querySelectorAll('.ch-pill').forEach(btn => {
            btn.addEventListener('click', () => {
              state.elapsedMs = getBeatStartMs(clip, Number(btn.dataset.chBeat)) + 40;
              state.narrationActiveForLoop = false;
              stageRoot.dataset.key = '';
              stageRoot.dataset.beat = '';
              if (state.voiceEnabled && !state.paused) stopVoice();
              renderAll();
            });
          });
          pillsEl.dataset.key = key;
        }
      }

      btnPlay.textContent = state.paused ? 'Play' : 'Pause';
      btnVoice.textContent = state.voiceEnabled ? '🔊 Voice' : '🔇 Voice';
      [btnPlay, btnReplay, btnVoice, btnCloseSheet].forEach(b => {
        b.style.background = pal.pillBg;
        b.style.borderColor = pal.border;
        b.style.color = pal.fg;
      });
      if (state.voiceEnabled) {
        btnVoice.style.background = pal.primaryContainer;
        btnVoice.style.borderColor = pal.accent;
        btnVoice.style.color = pal.onPrimaryContainer;
      }

      const stageKey = `${clip.id}-${beatIdx}-${state.theme}`;
      if (stageRoot.dataset.key !== stageKey) {
        const prevClip = stageRoot.dataset.clip || '';
        const prevBeat = stageRoot.dataset.beat || '';
        const newBeat = `${beatIdx}`;
        const kind = beat.transition || 'push';
        const shouldAnimate = prevClip === clip.id && prevBeat !== '' && prevBeat !== newBeat && kind !== 'none';

        if (state.outTimer) {
          clearTimeout(state.outTimer);
          state.outTimer = null;
        }

        let outEl = null;
        const outOnTop = kind === 'pop';
        const sourcePage = state.activePageEl && state.activePageEl.parentElement === stageRoot
          ? state.activePageEl
          : stageRoot.lastElementChild;
        if (shouldAnimate && sourcePage) {
          outEl = sourcePage.cloneNode(true);
          outEl.removeAttribute('id');
          outEl.querySelectorAll('[id]').forEach(el => el.removeAttribute('id'));
          outEl.querySelectorAll('.stagger-item').forEach(el => {
            el.classList.remove('stagger-item');
            el.style.opacity = '1';
          });
          const cleaned = outEl.className.replace(/\bpage-[^\s]+-(?:in|out)\b/g, '').trim();
          outEl.className = `${cleaned} page-${kind}-out`;
          outEl.style.position = 'absolute';
          outEl.style.inset = '0';
          outEl.style.zIndex = outOnTop ? '3' : '1';
          outEl.style.pointerEvents = 'none';
          outEl.style.background = pal.bg;
        }

        const inEl = document.createElement('div');
        inEl.className = `flex-1 flex flex-col overflow-hidden relative${shouldAnimate ? ` page-${kind}-in` : ''}`;
        inEl.style.zIndex = outOnTop ? '1' : '2';
        inEl.style.background = pal.bg;
        inEl.innerHTML = clip.renderStage(beatIdx, pal);
        inEl.querySelectorAll('.ai-sparkle').forEach(s => s.setAttribute('fill', pal.accent));

        stageRoot.innerHTML = '';
        if (outEl) {
          stageRoot.appendChild(outEl);
          outEl.addEventListener('animationend', () => outEl.remove(), { once: true });
          state.outTimer = setTimeout(() => {
            if (outEl.parentNode) outEl.remove();
            state.outTimer = null;
          }, 420);
        }
        stageRoot.appendChild(inEl);
        state.activePageEl = inEl;

        stageRoot.dataset.key = stageKey;
        stageRoot.dataset.clip = clip.id;
        if (stageRoot.dataset.beat !== newBeat) {
          state.handX = null;
          state.handY = null;
        }
        stageRoot.dataset.beat = newBeat;
        renderTimeline(clip, beatIdx);
      }

      if (state.voiceEnabled && !state.paused && !state.narrationActiveForLoop) {
        speakFullNarration();
      }

      if (clip.onBeatFrame) clip.onBeatFrame({ beatIdx, beatFrac, pal });

      const useAlt = beat.altTargetId && beatFrac >= (beat.switchAt || 0.5);
      const activeTargetId = useAlt ? beat.altTargetId : beat.targetId;
      const targetEl = activeTargetId ? document.getElementById(activeTargetId) : null;
      const pr = useAlt ? (beat.altPressRange || beat.pressRange) : beat.pressRange;
      const isPressing = pr ? (beatFrac >= pr[0] && beatFrac <= pr[1]) : false;

      if (state.lastFocusedId && state.lastFocusedId !== activeTargetId) {
        const oldEl = document.getElementById(state.lastFocusedId);
        if (oldEl) { oldEl.classList.remove('focus-ring-glow'); oldEl.classList.remove('tap-confirm'); }
      }
      state.lastFocusedId = activeTargetId || '';

      const hasPageEnterAnim = beat.transition && beat.transition !== 'none';
      const cursorSettled = (!hasPageEnterAnim || beatFrac >= 0.12) && (beat.cursorUntil == null || beatFrac <= beat.cursorUntil);
      const customPush = typeof beat.hasCustomPush === 'function' ? beat.hasCustomPush({ useAlt }) : !!beat.hasCustomPush;

      if (targetEl && cursorSettled) {
        targetEl.classList.toggle('tap-confirm', isPressing);
        if (!customPush) {
          const isWide = targetEl.offsetWidth > 180;
          targetEl.style.transform = isPressing
            ? (isWide ? 'translateY(1px) scale(0.975)' : 'translateY(1.5px) scale(0.94)')
            : 'translateY(0) scale(1)';
        }

        const camRect = stageCamera.getBoundingClientRect();
        const elRect = targetEl.getBoundingClientRect();
        const camW = stageCamera.clientWidth;
        const camH = stageCamera.clientHeight;
        let curScale = 1;
        const matStr = getComputedStyle(stageCamera).transform;
        if (matStr && matStr !== 'none') {
          const m = new DOMMatrix(matStr);
          if (m.a > 0.1) curScale = m.a;
        }

        if (camRect.width > 0 && elRect.width > 0 && camW > 0 && camH > 0) {
          const tx = (elRect.left - camRect.left + elRect.width * 0.5) / curScale;
          const ty = (elRect.top - camRect.top + elRect.height * 0.55) / curScale;
          const alpha = 1 - Math.exp(-(state.frameDt || 16) * 0.011);
          if (state.handX == null) { state.handX = tx + 18; state.handY = ty + 20; }
          else { state.handX += (tx - state.handX) * alpha; state.handY += (ty - state.handY) * alpha; }
          tapHotspot.style.left = `${state.handX}px`;
          tapHotspot.style.top = `${state.handY}px`;

          const zw = beat.zoomWindow || [0.16, 0.78];
          const shouldZoom = state.zoomEnabled && beat.zoom === true && beatFrac >= zw[0] && beatFrac <= zw[1];
          if (shouldZoom) {
            const zoomScale = elRect.width < 110 * curScale ? 1.18 : 1.10;
            let panX = camW * 0.5 - tx * zoomScale;
            let panY = camH * 0.48 - ty * zoomScale;
            panX = Math.min(0, Math.max(camW * (1 - zoomScale), panX));
            panY = Math.min(0, Math.max(camH * (1 - zoomScale), panY));
            stageCamera.style.transform = `translate3d(${panX.toFixed(1)}px, ${panY.toFixed(1)}px, 0) scale(${zoomScale})`;

            const spotR = Math.max(64, Math.min(120, (elRect.width / curScale) * 0.85));
            const dimAlpha = state.theme === 'light' ? 0.10 : 0.16;
            focusSpotlight.style.background = `radial-gradient(circle at ${tx.toFixed(1)}px ${ty.toFixed(1)}px, transparent ${spotR}px, rgba(0,0,0,${dimAlpha}) ${spotR + 96}px)`;
            focusSpotlight.style.opacity = '1';
            targetEl.classList.add('focus-ring-glow');
          } else {
            stageCamera.style.transform = 'translate3d(0px, 0px, 0) scale(1)';
            focusSpotlight.style.opacity = '0';
            targetEl.classList.remove('focus-ring-glow');
          }
        }
        tapHotspot.style.opacity = '1';
        document.getElementById('tap-hand').style.transform = isPressing ? 'scale(0.84)' : 'scale(1)';
      } else {
        stageCamera.style.transform = 'translate3d(0px, 0px, 0) scale(1)';
        focusSpotlight.style.opacity = '0';
        tapHotspot.style.opacity = '0';
      }
    }

    function renderAll() {
      document.body.setAttribute('data-theme', state.theme);
      const clip = currentClip();
      const pal = getPalette(state.theme);
      if (!isEmbed) {
        document.getElementById('hdr-badge').textContent = clip.badge;
        document.getElementById('hdr-title').textContent = clip.title;
        document.getElementById('hdr-sub').textContent = clip.subtitle;
        document.getElementById('aside-title').textContent = `${clip.navLabel || clip.title} Walkthrough (Click any beat)`;
        renderHubTabs();
        renderLiveScreen(clip, pal);
        document.querySelectorAll('.theme-btn').forEach(b => {
          const on = b.dataset.theme === state.theme;
          b.style.background = on ? 'var(--primary)' : 'transparent';
          b.style.color = on ? 'var(--primary-foreground)' : 'var(--muted-foreground)';
        });
      }
      renderTutorial(clip, pal);
      if (!isEmbed && !state.sheetOpen) renderTimeline(clip, -1);
    }

    window.ChristianTutorialEngine.setTheme = (theme) => {
      state.theme = theme;
      stageRoot.dataset.key = '';
      renderAll();
    };

    let fabTimers = [];
    function startFabSequence() {
      fabTimers.forEach(clearTimeout);
      fabTimers = [];
      state.fabMode = 'hidden';
      renderAll();
      fabTimers.push(setTimeout(() => { if (!state.sheetOpen) { state.fabMode = 'expanded'; renderAll(); } }, 650));
      fabTimers.push(setTimeout(() => { if (!state.sheetOpen && state.fabMode === 'expanded') { state.fabMode = 'mini'; renderAll(); } }, 6000));
    }

    function openTutorialSheet(startMs = 0) {
      state.sheetOpen = true;
      state.elapsedMs = startMs;
      state.paused = false;
      state.narrationActiveForLoop = false;
      state.handX = null;
      state.handY = null;
      stageRoot.dataset.key = '';
      stageRoot.dataset.beat = '';
      stageCamera.style.transform = 'translate3d(0px, 0px, 0) scale(1)';
      focusSpotlight.style.opacity = '0';
      if (state.voiceEnabled) stopVoice();
      renderAll();
    }

    function closeTutorialSheet() {
      stopVoice();
      if (isEmbed) {
        if (window.flutter_inappwebview && typeof window.flutter_inappwebview.callHandler === 'function') {
          window.flutter_inappwebview.callHandler('closeTutorial');
        }
        return;
      }
      state.sheetOpen = false;
      stageCamera.style.transform = 'translate3d(0px, 0px, 0) scale(1)';
      focusSpotlight.style.opacity = '0';
      if (state.fabMode === 'expanded') state.fabMode = 'mini';
      renderAll();
    }

    function switchClip(newIdx) {
      if (newIdx === state.clipIdx || newIdx < 0 || newIdx >= clips.length) return;
      stopVoice();
      state.clipIdx = newIdx;
      state.elapsedMs = 0;
      state.narrationActiveForLoop = false;
      state.voiceDrivingTimeline = false;
      state.handX = null;
      state.handY = null;
      stageRoot.dataset.key = '';
      stageRoot.dataset.beat = '';
      stageRoot.dataset.clip = '';
      lastLiveKey = '';
      startFabSequence();
    }

    function togglePlay() {
      state.paused = !state.paused;
      if (state.paused) stopVoice();
      else state.narrationActiveForLoop = false;
      renderAll();
    }

    function toggleVoice() {
      state.voiceEnabled = !state.voiceEnabled;
      state.narrationActiveForLoop = false;
      if (!state.voiceEnabled) stopVoice();
      else if (!state.paused && state.sheetOpen) speakFullNarration();
      renderAll();
    }

    const fabOpenBtn = document.getElementById('fab-open-btn');
    if (fabOpenBtn) fabOpenBtn.addEventListener('click', () => openTutorialSheet(0));
    if (helpFabMini) helpFabMini.addEventListener('click', () => openTutorialSheet(0));
    const openDirectBtn = document.getElementById('open-tut-direct');
    if (openDirectBtn) openDirectBtn.addEventListener('click', () => openTutorialSheet(0));
    const fabDismissBtn = document.getElementById('fab-dismiss-btn');
    if (fabDismissBtn) fabDismissBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      state.fabMode = 'dismissed';
      renderAll();
      showToast('Help prompt dismissed (saved in SharedPreferences)');
    });
    const resetFabBtn = document.getElementById('reset-fab-btn');
    if (resetFabBtn) resetFabBtn.addEventListener('click', () => { closeTutorialSheet(); startFabSequence(); });
    btnCloseSheet.addEventListener('click', closeTutorialSheet);
    btnPlay.addEventListener('click', togglePlay);
    btnReplay.addEventListener('click', () => openTutorialSheet(0));
    btnVoice.addEventListener('click', toggleVoice);
    document.querySelectorAll('.theme-btn').forEach(b => {
      b.addEventListener('click', () => { state.theme = b.dataset.theme; renderAll(); });
    });

    document.addEventListener('keydown', (e) => {
      if (!state.sheetOpen || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.code === 'Space') { e.preventDefault(); togglePlay(); }
      else if (e.code === 'KeyV') { toggleVoice(); }
      else if (e.code === 'ArrowRight' || e.code === 'ArrowLeft') {
        e.preventDefault();
        const clip = currentClip();
        const { beatIdx } = getBeatTiming(clip, state.elapsedMs);
        const delta = e.code === 'ArrowRight' ? 1 : -1;
        const nextIdx = Math.max(0, Math.min(clip.beats.length - 1, beatIdx + delta));
        openTutorialSheet(getBeatStartMs(clip, nextIdx) + 40);
      }
    });

    const scrubArea = document.getElementById('scrub-area');
    let scrubbing = false;
    function seekAtClientX(clientX) {
      const clip = currentClip();
      const rect = singleTrack.getBoundingClientRect();
      if (rect.width <= 0) return;
      const frac = Math.max(0, Math.min(0.999, (clientX - rect.left) / rect.width));
      state.elapsedMs = frac * clip.totalMs;
      state.narrationActiveForLoop = false;
      stageRoot.dataset.key = '';
      stageRoot.dataset.beat = '';
      if (state.voiceEnabled) stopVoice();
      renderAll();
    }
    scrubArea.addEventListener('pointerdown', (e) => {
      scrubbing = true;
      scrubArea.setPointerCapture(e.pointerId);
      seekAtClientX(e.clientX);
    });
    scrubArea.addEventListener('pointermove', (e) => { if (scrubbing) seekAtClientX(e.clientX); });
    scrubArea.addEventListener('pointerup', () => { scrubbing = false; });
    scrubArea.addEventListener('pointercancel', () => { scrubbing = false; });

    let lastFrameTime = performance.now();
    function tickLoop(now) {
      const dt = Math.min(60, Math.max(0, now - lastFrameTime));
      lastFrameTime = now;
      state.frameDt = dt;
      const clip = currentClip();
      if (state.sheetOpen && !state.paused) {
        if (state.voiceEnabled && state.voiceDrivingTimeline) {
          const { beatStart, beatMs } = getBeatTiming(clip, state.elapsedMs);
          state.elapsedMs = Math.min(beatStart + beatMs - 50, state.elapsedMs + dt);
        } else {
          const prevElapsed = state.elapsedMs;
          state.elapsedMs = (state.elapsedMs + dt) % clip.totalMs;
          if (state.elapsedMs < prevElapsed) {
            state.narrationActiveForLoop = false;
            stageRoot.dataset.key = '';
            stageRoot.dataset.beat = '';
            state.handX = null;
            state.handY = null;
          }
        }
        renderTutorial(clip, getPalette(state.theme));
      }
      requestAnimationFrame(tickLoop);
    }

    if ('speechSynthesis' in window) window.speechSynthesis.getVoices();
    if (isEmbed) {
      openTutorialSheet(0);
    } else {
      startFabSequence();
    }
    requestAnimationFrame(tickLoop);
  }

  window.ChristianTutorialEngine = {
    M_ICONS,
    getPalette,
    sermonThumbSvg,
    bookCoverSvg,
    progressRingSvg,
    modalOverReader,
    scripturePopupModalHtml,
    googleAiConsentHtml,
    googleAiConsentAnimate,
    mount,
  };
})();
