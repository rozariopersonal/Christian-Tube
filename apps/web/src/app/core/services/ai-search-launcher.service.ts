import { Injectable, signal } from '@angular/core';
import { SUPPORTED_LANGUAGES } from '../../shared/ui/language-meta';

export const ASK_AI_LANGUAGES = [
  { id: 'source', label: 'Match the source' },
  ...Object.values(SUPPORTED_LANGUAGES)
    .filter((language) => language.code !== 'All')
    .map((language) => ({ id: language.code, label: language.englishName })),
];

export type AskAiContext = 'verse' | 'video' | 'moments';
export type AskAiMode = 'quick' | 'detailed';
type AskAiLanguage = typeof ASK_AI_LANGUAGES[number]['id'];

interface AskAiPreferences {
  language: AskAiLanguage | null;
  modes: Record<AskAiContext, AskAiMode>;
}

const PREFERENCES_KEY = 'ask-ai-preferences-v1';
const SOURCE_GROUNDING =
  'Answer from the supplied sources and identifiable books, articles, or other material. ' +
  'Cite a title/link, Bible passage, or timestamp. Distinguish evidence from ' +
  'interpretation. Say if a source is inaccessible or a claim unsupported. ' +
  'Never invent facts, quotes, or citations.\n';

function validLanguage(language: unknown): AskAiLanguage | null {
  return ASK_AI_LANGUAGES.find((option) => option.id === language)?.id ?? null;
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
  static readonly MAX_ENCODED_URL_LENGTH = 1900;

  private readonly preferencesState = signal(loadPreferences());
  readonly preferences = this.preferencesState.asReadonly();
  private readonly pendingState = signal<AskAiContext | null>(null);
  readonly pendingContext = this.pendingState.asReadonly();
  private pendingLaunch: ((language: AskAiLanguage) => void) | null = null;

  setLanguage(value: string): boolean {
    const language = validLanguage(value);
    if (!language) return false;
    this.savePreferences({ ...this.preferences(), language });
    return true;
  }

  setMode(context: AskAiContext, mode: AskAiMode): void {
    const preferences = this.preferences();
    this.savePreferences({ ...preferences, modes: { ...preferences.modes, [context]: mode } });
  }

  confirmFirstLanguage(value: string): void {
    const launch = this.pendingLaunch;
    const language = validLanguage(value);
    if (!launch || !language) return;
    this.setLanguage(language);
    this.cancelFirstLanguage();
    launch(language);
  }

  cancelFirstLanguage(): void {
    this.pendingLaunch = null;
    this.pendingState.set(null);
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
  ): void {
    const perform = (language: AskAiLanguage) => {
      const name = language === 'source'
        ? null
        : ASK_AI_LANGUAGES.find((option) => option.id === language)?.label ?? null;
      this.openUrl(build(name, this.preferences().modes[context]));
    };
    const language = this.preferences().language;
    if (language) {
      perform(language);
    } else {
      this.pendingLaunch = perform;
      this.pendingState.set(context);
    }
  }

  buildVideoSummaryUrl(options: {
    videoId: string;
    title?: string | null;
    responseLanguage?: string | null;
    mode?: AskAiMode;
  }): string {
    const url = `https://youtu.be/${options.videoId}`;
    const cleanTitle = options.title?.trim() ?? '';
    const prefix = this.responseLanguagePrefix(options.responseLanguage) + SOURCE_GROUNDING;

    const buildPrompt = (maybeTitle: string) => {
      const header =
        maybeTitle.length > 0
          ? `Analyze this Christian video "${maybeTitle}": ${url}`
          : `Analyze this Christian video: ${url}`;
      if (options.mode === 'quick') {
        return `${prefix}${header}\nSummarize the core teaching in 2–3 sentences. List key Bible references and one practical takeaway. Skip unrelated filler.`;
      }
      return (
        `${prefix}${header}\n` +
        `If it's a full meeting/service recording, skip singing, announcements, and filler—focus only on the core teaching/message (sermon, Q&A, family session, or skit lesson) meant for spiritual learning. Provide a complete study guide so a reader gets the full substance without watching:\n` +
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
    const prefix = this.responseLanguagePrefix(options.responseLanguage) + SOURCE_GROUNDING;

    const prompt = options.mode === 'quick'
      ? `${prefix}Briefly explain ${cleanRef}. Include the main meaning, essential context, and one practical takeaway.`
      : `${prefix}Explain ${cleanRef} as a Bible study guide:\n` +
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
    this.launch('video', (responseLanguage, mode) =>
      this.buildVideoSummaryUrl({ ...options, responseLanguage, mode }));
  }

  launchBibleStudy(options: {
    reference: string;
    responseLanguage?: string | null;
  }): void {
    this.launch('verse', (responseLanguage, mode) =>
      this.buildBibleStudyUrl({ ...options, responseLanguage, mode }));
  }

  buildMomentsSummaryUrl(options: {
    userQuery: string;
    moments: Array<{ videoId: string; startSeconds: number }>;
    responseLanguage?: string | null;
    mode?: AskAiMode;
  }): string {
    const prefix = this.responseLanguagePrefix(options.responseLanguage) + SOURCE_GROUNDING;

    const headerFor = (query: string) => options.mode === 'quick'
      ? `${prefix}Question: "${query}"\n\nGive a short answer from the matched sermon moments with key Bible references and one practical takeaway.\n\nMoments:\n`
      : `${prefix}Question: "${query}"\n\n` +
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

    const sourceLine = (moment: { videoId: string; startSeconds: number }, i: number) =>
      `${i}. https://youtu.be/${moment.videoId}?t=${Math.max(0, moment.startSeconds)}\n`;
    // Fit the question around at least the first ranked source, rather than
    // truncating a timestamped source at the end of a long query.
    const question = Array.from(options.userQuery.trim());
    const firstSource = options.moments.length ? sourceLine(options.moments[0], 1) : '';
    let prompt = headerFor(question.join(''));
    while (question.length && !this.fitsGoogleAiUrl(`${prompt}${firstSource}`.trimEnd())) {
      question.length = Math.floor(question.length * 0.85);
      prompt = headerFor(question.join(''));
    }
    let count = 0;
    for (const moment of options.moments) {
      const candidate = `${prompt}${sourceLine(moment, count + 1)}`;
      if (!this.fitsGoogleAiUrl(candidate.trimEnd())) break;
      prompt = candidate;
      count++;
    }
    return this.buildGoogleAiUrl(prompt.trimEnd());
  }

  launchMomentsSummary(options: {
    userQuery: string;
    moments: Array<{ videoId: string; startSeconds: number }>;
    responseLanguage?: string | null;
  }): void {
    this.launch('moments', (responseLanguage, mode) =>
      this.buildMomentsSummaryUrl({ ...options, responseLanguage, mode }));
  }

  private responseLanguagePrefix(responseLanguage?: string | null): string {
    const language = responseLanguage?.trim() ?? '';
    return language
      ? `Respond in ${language}.\n`
      : 'Respond in the language of the question or source material.\n';
  }

  private encodeGoogleAiUrl(prompt: string): string {
    return `https://www.google.com/search?${new URLSearchParams({ udm: '50', q: prompt }).toString()}`;
  }

  private fitsGoogleAiUrl(prompt: string): boolean {
    return this.encodeGoogleAiUrl(prompt).length <= AiSearchLauncherService.MAX_ENCODED_URL_LENGTH;
  }

  private buildGoogleAiUrl(prompt: string): string {
    const full = this.encodeGoogleAiUrl(prompt);
    if (full.length <= AiSearchLauncherService.MAX_ENCODED_URL_LENGTH) {
      return full;
    }

    let trimmed = prompt;
    while (trimmed.length > 0) {
      trimmed = trimmed.slice(0, Math.floor(trimmed.length * 0.85));
      const candidate = this.encodeGoogleAiUrl(trimmed);
      if (candidate.length <= AiSearchLauncherService.MAX_ENCODED_URL_LENGTH) {
        return candidate;
      }
    }
    return 'https://www.google.com/search?udm=50&q=';
  }

  private openUrl(url: string): void {
    if (typeof window !== 'undefined') {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  }
}
