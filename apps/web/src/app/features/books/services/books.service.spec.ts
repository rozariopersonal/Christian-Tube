import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { AuthService } from '../../../core/auth/auth.service';
import { BookReadingProgress } from '../models/book.model';
import { BooksService } from './books.service';

function makeProgress(bookId: string, chapterIndex: number): BookReadingProgress {
  return {
    bookId,
    title: `Book ${bookId}`,
    author: 'Test Author',
    chapterIndex,
    totalChapters: 10,
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

describe('BooksService', () => {
  let service: BooksService;
  let auth: AuthService;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    auth = TestBed.inject(AuthService);
    service = TestBed.inject(BooksService);
  });

  afterEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
  });

  it('reloads progressMap from user-scoped cache when auth.currentUser changes', () => {
    auth.currentUser.set({
      id: 'u1',
      email: 'u1@example.com',
      displayName: 'User 1',
    });
    TestBed.flushEffects();

    service.saveProgress(makeProgress('book-u1', 3));
    expect(service.progressMap()['book-u1']?.chapterIndex).toBe(3);
    expect(localStorage.getItem('books_reading_progress_u1')).toContain('book-u1');

    // Switch to u2 -> progress from u1 must not bleed into u2
    auth.currentUser.set({
      id: 'u2',
      email: 'u2@example.com',
      displayName: 'User 2',
    });
    TestBed.flushEffects();
    expect(service.progressMap()).toEqual({});

    service.saveProgress(makeProgress('book-u2', 7));
    expect(service.progressMap()['book-u2']?.chapterIndex).toBe(7);

    // Sign out -> anon cache is isolated
    auth.currentUser.set(null);
    TestBed.flushEffects();
    expect(service.progressMap()).toEqual({});

    // Switch back to u1 -> restores u1 progress
    auth.currentUser.set({
      id: 'u1',
      email: 'u1@example.com',
      displayName: 'User 1',
    });
    TestBed.flushEffects();
    expect(Object.keys(service.progressMap())).toEqual(['book-u1']);
    expect(service.progressMap()['book-u1']?.chapterIndex).toBe(3);
  });
});
