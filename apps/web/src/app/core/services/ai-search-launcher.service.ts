import { Injectable } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class AiSearchLauncherService {
  static readonly MAX_ENCODED_URL_LENGTH = 1900;

  buildVideoSummaryUrl(options: {
    videoId: string;
    title?: string | null;
    responseLanguage?: string | null;
  }): string {
    const url = `https://youtu.be/${options.videoId}`;
    const cleanTitle = options.title?.trim() ?? '';
    const langLine =
      options.responseLanguage && options.responseLanguage.trim().length > 0
        ? `\nRespond in ${options.responseLanguage.trim()}.`
        : '';

    const buildPrompt = (maybeTitle: string) => {
      const header =
        maybeTitle.length > 0
          ? `Analyze this Christian video "${maybeTitle}": ${url}`
          : `Analyze this Christian video: ${url}`;
      return (
        `${header}\n` +
        `If it's a full meeting/service recording, skip singing, announcements, and filler—focus only on the core teaching/message (sermon, Q&A, family session, or skit lesson) meant for spiritual learning. Provide a complete study guide so a reader gets the full substance without watching:\n` +
        `1. Short Summary (2-3 sentences capturing the core message)\n` +
        `2. Detailed Breakdown (main points in order, key illustrations, and Q&A/lessons)\n` +
        `3. Scripture References (Bible verses cited or alluded to, with brief context)\n` +
        `4. Spiritual Revelations (deeper spiritual meanings or fresh insights on verses shared by the preacher)\n` +
        `5. Deep Analysis (New Covenant truths, theological insights, and warnings/misconceptions)\n` +
        `6. Memorable Quotes & Counsel (impactful spiritual quotes and practical advice actually spoken in the message)\n` +
        `7. Key Takeaways & Reflection (actionable daily application and a one-line prayer/meditation)\n` +
        `8. Recall Q&A (3-5 quick questions with brief answers to help retain the key points)${langLine}`
      );
    };

    const fullUri = this.buildGoogleAiUrl(buildPrompt(cleanTitle));
    const parsedQuery = new URL(fullUri).searchParams.get('q') ?? '';
    if (parsedQuery.includes('8. Recall Q&A')) {
      return fullUri;
    }

    return this.buildGoogleAiUrl(buildPrompt(''));
  }

  buildBibleStudyUrl(options: {
    reference: string;
    verseText?: string | null;
    responseLanguage?: string | null;
  }): string {
    const cleanRef = options.reference.trim();
    const cleanText = options.verseText?.trim() ?? '';
    const quote = cleanText.length > 0 ? ` ("${cleanText}")` : '';
    const langLine =
      options.responseLanguage && options.responseLanguage.trim().length > 0
        ? `\nRespond in ${options.responseLanguage.trim()}.`
        : '';

    const buildPrompt = (q: string) =>
      `Explain ${cleanRef}${q} as a Bible study guide:\n` +
      `1. Zac Poonen's commentaries and teachings on this passage\n` +
      `2. Chapter & surrounding-verses context, historical setting, and speaker/audience\n` +
      `3. Key words glossary (important words & Greek/Hebrew lexical meanings) and OT/NT connections\n` +
      `4. Related Scripture cross-references and common misunderstandings\n` +
      `5. How The Living Bible (TLB), The Message (MSG), and other major translations render and clarify it\n` +
      `6. Practical New Covenant application and a one-line meditation/prayer takeaway${langLine}`;

    const fullUri = this.buildGoogleAiUrl(buildPrompt(quote));
    if (fullUri.length <= AiSearchLauncherService.MAX_ENCODED_URL_LENGTH) {
      return fullUri;
    }
    return this.buildGoogleAiUrl(buildPrompt(''));
  }

  launchVideoSummary(options: {
    videoId: string;
    title?: string | null;
    responseLanguage?: string | null;
  }): void {
    this.openUrl(this.buildVideoSummaryUrl(options));
  }

  launchBibleStudy(options: {
    reference: string;
    verseText?: string | null;
    responseLanguage?: string | null;
  }): void {
    this.openUrl(this.buildBibleStudyUrl(options));
  }

  buildMomentsSummaryUrl(options: {
    userQuery: string;
    moments: Array<{ videoId: string; startSeconds: number }>;
    responseLanguage?: string | null;
  }): string {
    const cleanQuery = options.userQuery.trim();
    const langLine =
      options.responseLanguage && options.responseLanguage.trim().length > 0
        ? ` Respond in ${options.responseLanguage.trim()}.`
        : '';

    const links = options.moments
      .map((m) => `https://youtu.be/${m.videoId}?t=${Math.max(0, m.startSeconds)}`)
      .join('\n');

    const prompt =
      `Answer "${cleanQuery}" using these sermon moments. ` +
      `Analyze up to 15 minutes from each timestamp and provide a summarized answer.${langLine}\n\n` +
      links;

    return this.buildGoogleAiUrl(prompt);
  }

  launchMomentsSummary(options: {
    userQuery: string;
    moments: Array<{ videoId: string; startSeconds: number }>;
    responseLanguage?: string | null;
  }): void {
    this.openUrl(this.buildMomentsSummaryUrl(options));
  }

  private buildGoogleAiUrl(prompt: string): string {
    const params = new URLSearchParams({ udm: '50', q: prompt });
    const full = `https://www.google.com/search?${params.toString()}`;
    if (full.length <= AiSearchLauncherService.MAX_ENCODED_URL_LENGTH) {
      return full;
    }

    let trimmed = prompt;
    while (trimmed.length > 0) {
      trimmed = trimmed.slice(0, Math.floor(trimmed.length * 0.85));
      const candidate = `https://www.google.com/search?${new URLSearchParams({
        udm: '50',
        q: trimmed,
      }).toString()}`;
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
