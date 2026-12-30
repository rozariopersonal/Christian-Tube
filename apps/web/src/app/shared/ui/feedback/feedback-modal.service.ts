import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ApiService } from '../../../core/api/api.service';
import { AppConfig } from '../../../core/config/app-config';
import { ScreenClassService } from '../../../core/layout/screen-class.service';
import { CaToastService } from './ca-toast.service';

export type FeedbackCategory = 'bug' | 'feature' | 'content' | 'general';

export type FeedbackSubmitState = 'idle' | 'submitting' | 'success' | 'error';

export interface FeedbackCategoryOption {
  readonly id: FeedbackCategory;
  readonly label: string;
  readonly titleTag: string;
  readonly icon: string;
  readonly placeholder: string;
}

export const FEEDBACK_CATEGORIES: readonly FeedbackCategoryOption[] = [
  {
    id: 'bug',
    label: 'Bug',
    titleTag: 'Bug',
    icon: 'bug_report',
    placeholder: 'What happened? Steps to reproduce help us fix it faster.',
  },
  {
    id: 'feature',
    label: 'Feature',
    titleTag: 'Feature',
    icon: 'lightbulb',
    placeholder: 'Describe the feature or improvement you would love to see.',
  },
  {
    id: 'content',
    label: 'Content',
    titleTag: 'Content',
    icon: 'menu_book',
    placeholder: 'Let us know about a verse, audio, video, or book issue.',
  },
  {
    id: 'general',
    label: 'General',
    titleTag: 'Feedback',
    icon: 'chat_bubble',
    placeholder: 'Share your thoughts, questions, or suggestions with us.',
  },
];

export const FEEDBACK_MIN_LENGTH = 5;
export const FEEDBACK_MAX_LENGTH = 2000;

export interface FeedbackDiagnostics {
  readonly appName: string;
  readonly instanceId: string;
  readonly platform: string;
  readonly isWeb: boolean;
  readonly screenWidth?: number;
  readonly screenHeight?: number;
  readonly pixelRatio?: number;
  readonly screenClass: string;
  readonly isDark: boolean;
  readonly locale: string;
}

export interface FeedbackReportPayload {
  title: string;
  body: string;
  screenContext: string;
  route: string;
  diagnostics?: FeedbackDiagnostics;
  rawText: string;
}

export interface FeedbackApiResponse {
  success?: boolean;
  isSuccess?: boolean;
  issueNumber?: number | string;
  issueUrl?: string;
  message?: string;
}

export interface OpenFeedbackOptions {
  category?: FeedbackCategory;
  initialMessage?: string;
  route?: string;
  screenContext?: string;
}

@Injectable({ providedIn: 'root' })
export class FeedbackModalService {
  private readonly api = inject(ApiService);
  private readonly router = inject(Router);
  private readonly screenClass = inject(ScreenClassService);
  private readonly toast = inject(CaToastService);

  readonly isOpen = signal(false);
  readonly category = signal<FeedbackCategory>('general');
  readonly message = signal('');
  readonly includeDiagnostics = signal(true);
  readonly submitState = signal<FeedbackSubmitState>('idle');
  readonly errorMessage = signal<string | null>(null);
  readonly submittedIssueNumber = signal<string | null>(null);
  readonly submittedIssueUrl = signal<string | null>(null);
  readonly screenContext = signal('General App');
  readonly route = signal('/');
  readonly diagnostics = signal<FeedbackDiagnostics>(this.collectDiagnostics());
  readonly touched = signal(false);

  readonly activeCategoryOption = computed<FeedbackCategoryOption>(() => {
    const id = this.category();
    return FEEDBACK_CATEGORIES.find((c) => c.id === id) ?? FEEDBACK_CATEGORIES[3];
  });

  readonly trimmedLength = computed(() => this.message().trim().length);

  readonly validationError = computed<string | null>(() => {
    const raw = this.message();
    const trimmed = raw.trim();
    if (trimmed.length === 0) {
      return 'Please enter your feedback before submitting.';
    }
    if (trimmed.length < FEEDBACK_MIN_LENGTH) {
      return `Please enter at least ${FEEDBACK_MIN_LENGTH} characters.`;
    }
    if (raw.length > FEEDBACK_MAX_LENGTH) {
      return `Feedback must be ${FEEDBACK_MAX_LENGTH} characters or fewer.`;
    }
    return null;
  });

  readonly canSubmit = computed(
    () =>
      this.validationError() === null &&
      this.submitState() !== 'submitting' &&
      this.submitState() !== 'success',
  );

  readonly diagnosticEntries = computed<Array<{ key: string; value: string }>>(() => {
    const d = this.diagnostics();
    return Object.entries(d)
      .filter(([, value]) => value !== undefined && value !== null && value !== '')
      .map(([key, value]) => ({ key, value: String(value) }));
  });

  open(options: OpenFeedbackOptions = {}): void {
    const currentRoute = options.route ?? this.router.url ?? '/';
    const resolvedContext = options.screenContext ?? this.resolveScreenContext(currentRoute);

    this.category.set(options.category ?? 'general');
    this.message.set(options.initialMessage ?? '');
    this.includeDiagnostics.set(true);
    this.submitState.set('idle');
    this.errorMessage.set(null);
    this.submittedIssueNumber.set(null);
    this.submittedIssueUrl.set(null);
    this.touched.set(false);
    this.route.set(currentRoute);
    this.screenContext.set(resolvedContext);
    this.diagnostics.set(this.collectDiagnostics());
    this.isOpen.set(true);
  }

  close(): void {
    if (this.submitState() === 'submitting') return;
    this.isOpen.set(false);
  }

  setCategory(category: FeedbackCategory): void {
    if (this.submitState() === 'submitting') return;
    this.category.set(category);
  }

  updateMessage(value: string): void {
    if (this.submitState() === 'submitting') return;
    this.message.set(value);
    if (!this.touched() && value.length > 0) {
      this.touched.set(true);
    }
    if (this.submitState() === 'error') {
      this.resetToIdle();
    }
  }

  setIncludeDiagnostics(include: boolean): void {
    if (this.submitState() === 'submitting') return;
    this.includeDiagnostics.set(include);
  }

  resetToIdle(): void {
    this.submitState.set('idle');
    this.errorMessage.set(null);
  }

  resolveScreenContext(routeUrl: string): string {
    const [rawPath, rawQuery = ''] = routeUrl.split('?');
    const path = (rawPath || '/').toLowerCase();
    const params = new URLSearchParams(rawQuery);

    if (path.startsWith('/bible')) {
      const version = params.get('version') || 'Bible';
      const book = params.get('book');
      const chapter = params.get('chapter');
      const verse = params.get('verse');
      const parts: string[] = [];
      if (book) parts.push(book);
      if (chapter) {
        parts.push(verse ? `${chapter}:${verse}` : `Ch ${chapter}`);
      }
      const location = parts.length > 0 ? parts.join(' ') : 'Reader';
      return `Bible • ${location} (${version})`;
    }

    if (path.startsWith('/watch')) {
      const segments = path.split('/').filter(Boolean);
      const videoId = segments.length > 1 ? segments[segments.length - 1] : '';
      return videoId ? `Video Player • ID: ${videoId}` : 'Video Player';
    }

    if (path.startsWith('/audio')) {
      return 'Audio Library';
    }

    if (path.startsWith('/shorts')) {
      return 'Shorts Feed';
    }

    if (path.startsWith('/words')) {
      return 'Words Micro-Feed';
    }

    if (path.startsWith('/books')) {
      return 'Book Reader';
    }

    if (path.startsWith('/articles')) {
      return 'Articles';
    }

    if (path.startsWith('/songs')) {
      return 'Songs Library';
    }

    if (path.startsWith('/settings')) {
      return 'Settings & Customization';
    }

    if (path.startsWith('/profile')) {
      return 'Profile & Account';
    }

    if (path.startsWith('/search')) {
      return 'Search';
    }

    if (path.startsWith('/feed') || path === '/') {
      return 'Home Video Feed';
    }

    return 'General App';
  }

  collectDiagnostics(): FeedbackDiagnostics {
    const isBrowser = typeof window !== 'undefined';
    const isDark =
      isBrowser && typeof document !== 'undefined'
        ? document.documentElement.classList.contains('dark') ||
          document.documentElement.getAttribute('data-theme') === 'dark' ||
          document.documentElement.getAttribute('data-theme') === 'amoled'
        : false;
    const locale =
      isBrowser && typeof navigator !== 'undefined' && navigator.language
        ? navigator.language
        : 'en';

    return {
      appName: AppConfig.appName,
      instanceId: AppConfig.instanceId,
      platform: 'web',
      isWeb: true,
      screenWidth: isBrowser ? Math.round(window.innerWidth) : undefined,
      screenHeight: isBrowser ? Math.round(window.innerHeight) : undefined,
      pixelRatio: isBrowser ? Number((window.devicePixelRatio || 1).toFixed(2)) : undefined,
      screenClass: this.screenClass.screenClass(),
      isDark,
      locale,
    };
  }

  deriveIssueTitle(text: string, screenContext: string, category: FeedbackCategory = this.category()): string {
    const option = FEEDBACK_CATEGORIES.find((c) => c.id === category);
    const prefix = option && option.id !== 'general' ? `[Feedback] [${option.titleTag}] ` : '[Feedback] ';
    const clean = text.replace(/\s+/g, ' ').trim();
    if (!clean) {
      return `${prefix}User report on ${screenContext}`;
    }

    const match = clean.match(/^.*?[.!?]/);
    let summary = match ? match[0].trim() : clean;
    const maxTotalLength = 75;
    const maxSummaryLength = Math.max(12, maxTotalLength - prefix.length);

    if (summary.length > maxSummaryLength) {
      summary = `${summary.slice(0, maxSummaryLength - 3).trimEnd()}...`;
    }
    return `${prefix}${summary}`;
  }

  formatMarkdownBody(
    text: string,
    screenContext: string,
    route: string,
    category: FeedbackCategory,
    diagnostics?: FeedbackDiagnostics,
    timestamp: Date = new Date(),
  ): string {
    const lines: string[] = [
      '### User Feedback',
      '',
      text.trim(),
      '',
      '---',
      '### Context',
      `- **Category:** \`${category}\``,
      `- **Screen:** \`${screenContext}\``,
      `- **Route:** \`${route}\``,
    ];

    if (diagnostics) {
      lines.push('', '---', '### Diagnostics', '| Property | Value |', '| :--- | :--- |');
      for (const [key, value] of Object.entries(diagnostics)) {
        if (value !== undefined && value !== null && value !== '') {
          lines.push(`| **${key}** | \`${value}\` |`);
        }
      }
      lines.push(`| **Timestamp** | \`${timestamp.toISOString()}\` |`);
    } else {
      lines.push(`- **Timestamp:** \`${timestamp.toISOString()}\``);
    }
    return lines.join('\n');
  }

  async submit(): Promise<boolean> {
    this.touched.set(true);
    const validationErr = this.validationError();
    if (validationErr || this.submitState() === 'submitting') {
      return false;
    }

    const text = this.message().trim();
    const category = this.category();
    const screenContext = this.screenContext();
    const route = this.route();
    const diagnostics = this.includeDiagnostics() ? this.diagnostics() : undefined;

    const payload: FeedbackReportPayload = {
      title: this.deriveIssueTitle(text, screenContext, category),
      body: this.formatMarkdownBody(text, screenContext, route, category, diagnostics),
      screenContext,
      route,
      ...(diagnostics ? { diagnostics } : {}),
      rawText: text,
    };

    this.submitState.set('submitting');
    this.errorMessage.set(null);

    try {
      const response = await firstValueFrom(
        this.api.post<FeedbackApiResponse>('/api/feedback', payload),
      );

      const ok = response?.success === true || response?.isSuccess === true;
      if (!ok) {
        const msg = response?.message || 'Unable to submit feedback. Please try again.';
        this.submitState.set('error');
        this.errorMessage.set(msg);
        this.toast.show(msg, 'error');
        return false;
      }

      const issueNum =
        response.issueNumber !== undefined && response.issueNumber !== null
          ? String(response.issueNumber)
          : null;
      const issueUrl = response.issueUrl ?? null;

      this.submitState.set('success');
      this.submittedIssueNumber.set(issueNum);
      this.submittedIssueUrl.set(issueUrl);
      this.toast.show(
        issueNum
          ? `Feedback submitted as issue #${issueNum}.`
          : 'Thank you! Your feedback has been submitted.',
        'success',
      );
      return true;
    } catch {
      const msg = 'Unable to submit feedback. Please check your connection and try again.';
      this.submitState.set('error');
      this.errorMessage.set(msg);
      this.toast.show(msg, 'error');
      return false;
    }
  }
}
