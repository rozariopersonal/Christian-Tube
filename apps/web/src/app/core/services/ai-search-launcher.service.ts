import { Injectable, signal } from '@angular/core';
import { SUPPORTED_LANGUAGES } from '../../shared/ui/language-meta';
import { normalizeReadingLanguage, readingLanguageHistory } from './reading-languages';

export const ASK_AI_LANGUAGES = [
  { id: 'source', label: 'Match the source' },
  ...Object.values(SUPPORTED_LANGUAGES)
    .filter((language) => language.code !== 'All')
    .map((language) => ({ id: language.code, label: language.englishName })),
];

export type AskAiContext = 'verse' | 'video' | 'moments';
export type AskAiMode = 'quick' | 'detailed';
export type VideoAskAiApproach = 'article' | 'breakdown';
type AskAiLanguage = typeof ASK_AI_LANGUAGES[number]['id'];

interface AskAiPreferences {
  language: AskAiLanguage | null;
  modes: Record<AskAiContext, AskAiMode>;
}

const PREFERENCES_KEY = 'ask-ai-preferences-v1';
const VIDEO_LANGUAGE_KEY = 'ask-ai-video-language-v1';
const READING_KEY = 'read-video-languages-v1';
const ASK_LANGUAGES_KEY = 'ask-ai-recent-languages-v1';

function loadVideoLanguage(): AskAiLanguage | null {
  try {
    return validLanguage(localStorage.getItem(VIDEO_LANGUAGE_KEY));
  } catch {
    return null;
  }
}

function loadRecentLanguages(key: string): string[] {
  try {
    const values: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(values) ? readingLanguageHistory(values) : [];
  } catch {
    return [];
  }
}

function validLanguage(language: unknown): AskAiLanguage | null {
  const known = ASK_AI_LANGUAGES.find((option) => option.id === language)?.id;
  if (known) return known;
  if (typeof language !== 'string' || !language.startsWith('name:')) return null;
  const label = normalizeReadingLanguage(language.slice(5));
  return label ? `name:${label}` : null;
}

function languageChoice(input: string): AskAiLanguage | null {
  const stored = validLanguage(input);
  if (stored) return stored;
  const label = normalizeReadingLanguage(input);
  if (!label) return null;
  return ASK_AI_LANGUAGES.find((option) => option.label.toLowerCase() === label.toLowerCase())?.id
    ?? `name:${label}`;
}

function languageName(code: AskAiLanguage | null): string | null {
  if (!code || code === 'source') return null;
  if (code.startsWith('name:')) return normalizeReadingLanguage(code.slice(5));
  return ASK_AI_LANGUAGES.find((option) => option.id === code)?.label ?? null;
}

function loadPreferences(): AskAiPreferences {
  let saved: { language?: unknown; modes?: Partial<Record<AskAiContext, unknown>> } | null = null;
  try {
    saved = JSON.parse(localStorage.getItem(PREFERENCES_KEY) ?? 'null');
  } catch {
    // A private browser or blocked storage uses the in-memory defaults.
  }
  return {
    language: validLanguage(saved?.language),
    modes: {
      verse: saved?.modes?.verse === 'quick' ? 'quick' : 'detailed',
      video: saved?.modes?.video === 'quick' ? 'quick' : 'detailed',
      moments: saved?.modes?.moments === 'quick' ? 'quick' : 'detailed',
    },
  };
}

@Injectable({ providedIn: 'root' })
export class AiSearchLauncherService {
  launchArticles(query: string, articleUrls: string[], explain = false, forceDialog = false): void {
    this.launch(
      'moments',
      (language, mode) => this.buildArticlesUrl({ query, articleUrls, explain, language, mode }),
      forceDialog,
    );
  }

  buildArticlesUrl(options: {
    query: string; articleUrls: string[]; explain: boolean; language?: string | null; mode?: AskAiMode;
  }): string {
    let query = Array.from(options.query.trim());
    const header = () => this.responseLanguagePrefix(options.language ?? null) +
      'Explain in simple language. ' +
      (options.mode === 'quick' ? 'Use 3–5 short points. ' : 'Explain the main ideas with practical examples. ') +
      (options.explain ? 'Explain this article. ' : 'Answer the search question: ' + query.join('') + '. ') +
      'Read the articles at these public GitHub links. Cite the links and say if a source is inaccessible.\n';
    const first = options.articleUrls[0] ?? '';
    while (query.length && this.rawGoogleAiUrl(header() + first).length > AiSearchLauncherService.MAX_ENCODED_URL_LENGTH) {
      query = query.slice(0, Math.floor(query.length * .85));
    }
    let prompt = header();
    for (const url of options.articleUrls) {
      const candidate = prompt + url + '\n';
      if (this.rawGoogleAiUrl(candidate).length > AiSearchLauncherService.MAX_ENCODED_URL_LENGTH) break;
      prompt = candidate;
    }
    return this.buildGoogleAiUrl(prompt.trimEnd());
  }
  static readonly MAX_ENCODED_URL_LENGTH = 1900;
  private static readonly SERMON_ONLY =
    'Focus only on the sermon; skip singing, announcements, and filler. Exclude skits and other non-sermon content. If no sermon is identifiable or accessible, say so.\n';
  private static readonly SOURCE_GROUNDING =
    'Use verifiable books, articles, or other sources relevant to the material. Cite them; do not invent claims, quotes, or citations. Say when sources do not support an answer.\n';

  private readonly preferencesState = signal(loadPreferences());
  readonly preferences = this.preferencesState.asReadonly();
  private readonly videoLanguageState = signal<AskAiLanguage | null>(loadVideoLanguage());
  readonly videoLanguage = this.videoLanguageState.asReadonly();
  private readonly pendingState = signal<AskAiContext | null>(null);
  readonly pendingContext = this.pendingState.asReadonly();
  private readonly readingLanguagesState = signal(loadRecentLanguages(READING_KEY));
  private readonly askLanguagesState = signal(loadRecentLanguages(ASK_LANGUAGES_KEY));
  readonly recentAskLanguages = this.askLanguagesState.asReadonly();
  readonly recentReadingLanguages = this.readingLanguagesState.asReadonly();
  private pendingVideo: { videoId: string; title?: string | null } | null = null;
  private pendingLaunch: ((language: AskAiLanguage) => void) | null = null;

  setLanguage(value: string): boolean {
    const language = languageChoice(value);
    if (!language) return false;
    this.savePreferences({ ...this.preferences(), language });
    const name = languageName(language);
    if (name) {
      const history = readingLanguageHistory([name, ...this.recentAskLanguages()]);
      this.askLanguagesState.set(history);
      try {
        localStorage.setItem(ASK_LANGUAGES_KEY, JSON.stringify(history));
      } catch {
        // Keep the current browser session usable without persisted history.
      }
    }
    return true;
  }

  askLanguageSelection(): string {
    const code = this.preferences().language;
    return code === 'source' ? 'source' : languageName(code) ?? '';
  }

  videoLanguageSelection(): string {
    const code = this.videoLanguageState() ?? this.preferences().language;
    return code === 'source' ? 'source' : languageName(code) ?? '';
  }

  private saveVideoLanguage(language: AskAiLanguage): void {
    this.videoLanguageState.set(language);
    try {
      localStorage.setItem(VIDEO_LANGUAGE_KEY, language);
    } catch {
      // The current page remains usable without persistent storage.
    }
  }

  setMode(context: AskAiContext, mode: AskAiMode): void {
    const preferences = this.preferences();
    this.savePreferences({ ...preferences, modes: { ...preferences.modes, [context]: mode } });
  }

  confirmFirstLanguage(value: string): void {
    const launch = this.pendingLaunch;
    const language = languageChoice(value);
    if (!launch || !language) return;
    this.setLanguage(language);
    this.cancelFirstLanguage();
    launch(language);
  }

  cancelFirstLanguage(): void {
    this.pendingLaunch = null;
    this.pendingState.set(null);
    this.pendingVideo = null;
  }

  private savePreferences(preferences: AskAiPreferences): void {
    this.preferencesState.set(preferences);
    try {
      localStorage.setItem(PREFERENCES_KEY, JSON.stringify(preferences));
    } catch {
      // The current page remains usable without persistent storage.
    }
  }

  private launch(
    context: AskAiContext,
    build: (language: string | null, mode: AskAiMode) => string,
    forceDialog = false,
  ): void {
    const perform = (language: AskAiLanguage) => {
      this.openUrl(build(languageName(language), this.preferences().modes[context]));
    };
    const savedLanguage = this.preferences().language;
    if (!forceDialog && savedLanguage !== null) {
      perform(savedLanguage);
      return;
    }
    this.pendingLaunch = perform;
    this.pendingState.set(context);
  }

  buildReadVideoUrl(videoId: string, responseLanguage: string | null): string {
    return this.buildGoogleAiUrl(this.responseLanguagePrefix(responseLanguage) +
      `Video: https://youtu.be/${videoId}\n` +
      'Use only this video’s transcript. Rewrite the sermon as a readable article with short paragraphs and helpful headings. ' +
      'Remove filler and repetition, but keep the speaker’s meaning, details, and examples. ' +
      'Do not add outside information or turn it into a summary. ' +
      'If the transcript is unavailable or contains no sermon, say so.');
  }

  confirmVideoChoice(approach: VideoAskAiApproach, value: string): void {
    const video = this.pendingVideo;
    if (!video) return;
    const code = languageChoice(value);
    if (!code) return;
    const language = languageName(code);
    this.saveVideoLanguage(code);
    if (approach === 'article') {
      if (language) {
        const history = readingLanguageHistory([language, ...this.recentReadingLanguages()]);
        this.readingLanguagesState.set(history);
        try {
          localStorage.setItem(READING_KEY, JSON.stringify(history));
        } catch {
          // The open page can still remember the choice.
        }
      }
      this.cancelFirstLanguage();
      this.openUrl(this.buildReadVideoUrl(video.videoId, language));
      return;
    }
    this.cancelFirstLanguage();
    this.openUrl(this.buildVideoSummaryUrl({
      ...video, responseLanguage: language, mode: this.preferences().modes.video,
    }));
  }

  buildVideoSummaryUrl(options: {
    videoId: string;
    title?: string | null;
    responseLanguage?: string | null;
    mode?: AskAiMode;
  }): string {
    const url = `https://youtu.be/${options.videoId}`;
    const cleanTitle = options.title?.trim() ?? '';
    const langLine = this.responseLanguagePrefix(options.responseLanguage) +
      AiSearchLauncherService.SOURCE_GROUNDING;

    const buildPrompt = (maybeTitle: string) => {
      const header =
        maybeTitle.length > 0
          ? `Analyze this Christian video "${maybeTitle}": ${url}`
          : `Analyze this Christian video: ${url}`;
      if (options.mode === 'quick') {
        return `${langLine}${header}\n${AiSearchLauncherService.SERMON_ONLY}Summarize the main teaching in 3–5 concise bullet points.`;
      }
      return (
        `${langLine}${header}\n` +
        AiSearchLauncherService.SERMON_ONLY +
        `Break down the sermon using these sections:\n` +
        `1. Short Summary (2-3 sentences capturing the core message)\n` +
        `2. Detailed Breakdown (main points in order, key illustrations, and Q&A/lessons)\n` +
        `3. Scripture References (Bible verses cited or alluded to, with brief context)\n` +
        `4. Spiritual Revelations (deeper spiritual meanings or fresh insights on verses shared by the preacher)\n` +
        `5. Deep Analysis (New Covenant truths, theological insights, and warnings/misconceptions)\n` +
        `6. Memorable Quotes & Counsel (impactful spiritual quotes and practical advice actually spoken in the message)\n` +
        `7. Key Takeaways & Reflection (actionable daily application and a one-line prayer/meditation)\n` +
        `8. Recall Q&A (3-5 quick questions with brief answers to help retain the key points)`
      );
    };

    const promptWithTitle = buildPrompt(cleanTitle);
    const fullUri = this.buildGoogleAiUrl(promptWithTitle);
    const parsedQuery = new URL(fullUri).searchParams.get('q') ?? '';
    if (parsedQuery === promptWithTitle) {
      return fullUri;
    }

    return this.buildGoogleAiUrl(buildPrompt(''));
  }

  buildBibleStudyUrl(options: {
    reference: string;
    responseLanguage?: string | null;
    mode?: AskAiMode;
  }): string {
    const cleanRef = options.reference.trim();
    const langLine = this.responseLanguagePrefix(options.responseLanguage) +
      AiSearchLauncherService.SOURCE_GROUNDING;

    const prompt = options.mode === 'quick'
      ? `${langLine}Summarize ${cleanRef} in 3–5 concise bullet points. Include the main meaning and one practical takeaway.`
      : `${langLine}Explain ${cleanRef} as a Bible study guide:\n` +
      `1. Zac Poonen's commentaries and teachings on this passage\n` +
      `2. Chapter & surrounding-verses context, historical setting, and speaker/audience\n` +
      `3. Key words glossary (important words & Greek/Hebrew lexical meanings) and OT/NT connections\n` +
      `4. Related Scripture cross-references and common misunderstandings\n` +
      `5. How The Living Bible (TLB), The Message (MSG), and other major translations render and clarify it\n` +
      `6. Practical New Covenant application and a one-line meditation/prayer takeaway`;

    return this.buildGoogleAiUrl(prompt);
  }

  launchVideoSummary(options: {
    videoId: string;
    title?: string | null;
    responseLanguage?: string | null;
  }): void {
    this.pendingLaunch = null;
    this.pendingVideo = options;
    this.pendingState.set('video');
  }

  launchBibleStudy(options: {
    reference: string;
    responseLanguage?: string | null;
    forceDialog?: boolean;
  }): void {
    this.launch(
      'verse',
      (responseLanguage, mode) => this.buildBibleStudyUrl({ ...options, responseLanguage, mode }),
      options.forceDialog ?? false,
    );
  }

  buildBibleSearchUrl(options: {
    userQuery: string;
    references: string[];
    responseLanguage?: string | null;
    mode?: AskAiMode;
  }): string {
    const prefix = this.responseLanguagePrefix(options.responseLanguage) +
      AiSearchLauncherService.SOURCE_GROUNDING;
    let question = Array.from(options.userQuery.trim()).slice(0, 300);
    const instruction = options.mode === 'quick'
      ? 'Answer briefly with the main meaning and one practical takeaway.'
      : 'Explain how the passages answer the question, including their biblical context, key distinctions, and practical application.';
    const references = [...new Set(options.references.map((r) => r.trim()).filter(Boolean))].slice(0, 10);
    const header = () => `${prefix}Question: "${question.join('')}"\n${instruction}\nCite the relevant passages. If they do not answer the question, say so.\nPassages:`;
    const firstLine = references[0] ? `\n- ${references[0]}` : '';
    while (question.length && this.rawGoogleAiUrl(header() + firstLine).length > AiSearchLauncherService.MAX_ENCODED_URL_LENGTH) {
      question = question.slice(0, Math.floor(question.length / 2));
    }
    let prompt = header();
    for (const ref of references) {
      const candidate = `${prompt}\n- ${ref}`;
      if (this.rawGoogleAiUrl(candidate).length > AiSearchLauncherService.MAX_ENCODED_URL_LENGTH) break;
      prompt = candidate;
    }
    return this.buildGoogleAiUrl(prompt);
  }

  launchBibleSearch(options: { userQuery: string; references: string[]; forceDialog?: boolean }): void {
    this.launch(
      'verse',
      (responseLanguage, mode) => this.buildBibleSearchUrl({ ...options, responseLanguage, mode }),
      options.forceDialog ?? false,
    );
  }

  buildMomentsSummaryUrl(options: {
    userQuery: string;
    moments: Array<{ videoId: string; startSeconds: number }>;
    responseLanguage?: string | null;
    mode?: AskAiMode;
    matchedExcerptsOnly?: boolean;
  }): string {
    let cleanQuery = options.userQuery.trim();
    const langLine = this.responseLanguagePrefix(options.responseLanguage) +
      AiSearchLauncherService.SOURCE_GROUNDING;

    const headerFor = (query: string) => options.matchedExcerptsOnly
      ? `${this.responseLanguagePrefix(options.responseLanguage)}Question: "${query}"\n\n` +
        'Answer using only the matched sermon excerpts at the timestamps below. ' +
        'Cite the timestamps you use. If the excerpts do not answer the question, say so. ' +
        `${options.mode === 'quick' ? 'Use 3–5 concise bullet points.' : 'Explain the main points and practical takeaways.'}\n\nMoments:\n`
      : options.mode === 'quick'
      ? `${langLine}Question: "${query}"\n\nAnswer briefly in 3–5 bullet points using the timestamped excerpts. Cite the relevant moments.\n\nMoments:\n`
      : `${langLine}Question: "${query}"\n\n` +
      'Analyze the entire matched sermon videos below—especially focusing on ' +
      'the timestamped moments—for this question (skip any unrelated filler) ' +
      'and answer thoroughly using this structure:\n' +
      '1. Short Summary (a clear, direct overview of the answer)\n' +
      '2. Step-by-Step Mental Model (build an incremental, organized ' +
      'framework—moving logically from foundation, to core principles/' +
      'stages, to how they connect)\n' +
      '3. Deep Analysis & Scriptural Synthesis (thoroughly unpack the ' +
      'teaching across the videos and moments, citing Bible references and ' +
      'key distinctions)\n' +
      '4. Practical Application (concrete takeaways to live out this truth)\n' +
      '\n' +
      'Moments:\n';

    let header = headerFor(cleanQuery);
    const first = options.moments[0];
    if (first) {
      const firstLink = `1. https://youtu.be/${first.videoId}?t=${Math.max(0, first.startSeconds)}`;
      while (cleanQuery && this.rawGoogleAiUrl(header + firstLink).length >
          AiSearchLauncherService.MAX_ENCODED_URL_LENGTH) {
        const chars = Array.from(cleanQuery);
        cleanQuery = chars.slice(0, Math.floor(chars.length / 2)).join('');
        header = headerFor(cleanQuery);
      }
    }
    let prompt = header;
    let count = 0;
    for (const m of options.moments) {
      const t = Math.max(0, m.startSeconds);
      const line = `${count + 1}. https://youtu.be/${m.videoId}?t=${t}\n`;
      const candidate = this.rawGoogleAiUrl(`${prompt}${line}`.trimEnd());
      if (
        candidate.length > AiSearchLauncherService.MAX_ENCODED_URL_LENGTH &&
        count > 0
      ) {
        break;
      }
      prompt += line;
      count++;
    }

    return this.buildGoogleAiUrl(prompt.trimEnd());
  }

  launchMomentsSummary(options: {
    userQuery: string;
    moments: Array<{ videoId: string; startSeconds: number }>;
    responseLanguage?: string | null;
    matchedExcerptsOnly?: boolean;
    forceDialog?: boolean;
  }): void {
    this.launch(
      'moments',
      (responseLanguage, mode) => this.buildMomentsSummaryUrl({ ...options, responseLanguage, mode }),
      options.forceDialog ?? false,
    );
  }

  private responseLanguagePrefix(responseLanguage?: string | null): string {
    const language = responseLanguage?.trim() ?? '';
    return language
      ? `Respond in ${language}.\n`
      : 'Respond in the language of the question or source material.\n';
  }

  private rawGoogleAiUrl(prompt: string): string {
    // Match the native Dart Uri.https query encoding: spaces become "+", "~"
    // remains literal, and "*" is percent-encoded. The browser still owns navigation.
    const query = new URLSearchParams({ udm: '50', q: prompt })
      .toString()
      .replaceAll('*', '%2A')
      .replaceAll('%7E', '~');
    return `https://www.google.com/search?${query}`;
  }

  private buildGoogleAiUrl(prompt: string): string {
    const full = this.rawGoogleAiUrl(prompt);
    if (full.length <= AiSearchLauncherService.MAX_ENCODED_URL_LENGTH) {
      return full;
    }

    let trimmed = prompt;
    while (trimmed.length > 0) {
      trimmed = trimmed.slice(0, Math.floor(trimmed.length * 0.85));
      const candidate = this.rawGoogleAiUrl(trimmed);
      if (candidate.length <= AiSearchLauncherService.MAX_ENCODED_URL_LENGTH) {
        return candidate;
      }
    }
    return this.rawGoogleAiUrl('');
  }

  private openUrl(url: string): void {
    if (typeof window !== 'undefined') {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  }
}
