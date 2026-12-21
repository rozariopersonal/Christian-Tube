import { Injectable, inject, signal } from '@angular/core';
import { ReleaseDataService } from '../../../core/api/release-data.service';
import { ArticleData, ArticleIndexEntry } from '../models/article.model';

@Injectable({ providedIn: 'root' })
export class ArticlesService {
  private readonly releases = inject(ReleaseDataService);
  private readonly sourcePaths = new Map<string, string>();

  private articlePath(id: string, lang: string): string {
    const code = lang.trim().toLowerCase() || 'en';
    return `articles/${code === 'en' ? 'wftw' : code}/${id}.json`;
  }

  articlePublicUrl(id: string, lang: string): string {
    const key = `${lang.trim().toLowerCase() || 'en'}:${id}`;
    return this.releases.publicUrlFor(this.sourcePaths.get(key) ?? this.articlePath(id, lang));
  }

  readonly entries = signal<ArticleIndexEntry[]>([]);
  readonly loading = signal<boolean>(false);
  readonly error = signal<string | null>(null);

  async loadIndex(forceRefresh = false): Promise<void> {
    if (!forceRefresh && this.entries().length > 0) return;
    this.loading.set(true);
    this.error.set(null);
    try {
      const list = await this.releases.getJson<ArticleIndexEntry[]>(
        'articles/articles_index.json',
        !forceRefresh,
      );
      const sorted = Array.isArray(list)
        ? [...list].sort((a, b) => (b.date || '').localeCompare(a.date || ''))
        : [];
      this.entries.set(sorted);
    } catch (err) {
      this.error.set(
        err instanceof Error ? err.message : 'Unable to load articles',
      );
    } finally {
      this.loading.set(false);
    }
  }

  async fetchArticle(id: string, lang?: string): Promise<ArticleData> {
    const code = (lang ?? 'en').trim().toLowerCase() || 'en';
    const path = this.articlePath(id, code);
    try {
      const article = await this.releases.getJson<ArticleData>(path);
      this.sourcePaths.set(`${code}:${id}`, path);
      return article;
    } catch {
      if (code !== 'en') {
        const fallback = this.articlePath(id, 'en');
        const article = await this.releases.getJson<ArticleData>(fallback);
        this.sourcePaths.set(`${code}:${id}`, fallback);
        return article;
      }
      throw new Error('Article not found');
    }
  }
}
