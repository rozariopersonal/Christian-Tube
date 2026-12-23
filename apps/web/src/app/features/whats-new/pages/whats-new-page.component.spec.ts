import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { ReleaseDataService } from '../../../core/api/release-data.service';
import { WhatsNewPageComponent } from './whats-new-page.component';
import { WhatsNewService } from '../services/whats-new.service';

const SAMPLE_RELEASES = {
  releases: [
    {
      version: '2.5.0',
      showOnUpdate: true,
      items: [
        {
          id: 'item-1',
          badge: 'new',
          title: 'Web Notifications Center',
          summary: 'Check updates and manage preferences.',
          detail: 'All recent uploads in one place.',
          action: { label: 'Open Notifications', route: '/notifications' },
        },
        {
          id: 'item-2',
          badge: 'fix',
          title: 'Reader polish',
          summary: 'Smoother chapter transitions.',
          detail: 'Fixed scroll reset edge case.',
        },
      ],
    },
  ],
};

describe('WhatsNewPageComponent', () => {
  it('renders summary-only highlights without an empty expandable section', async () => {
    const releasesApi = TestBed.inject(ReleaseDataService);
    vi.spyOn(releasesApi, 'getJson').mockResolvedValue({
      releases: [{ version: '2.5.0', showOnUpdate: true, items: [
        { id: 'brief', badge: 'fix', title: 'Quick fix', summary: 'A short summary.' },
      ] }],
    });
    const fixture = TestBed.createComponent(WhatsNewPageComponent);
    fixture.detectChanges();
    await fixture.componentInstance.reload();
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const trigger = root.querySelector('.feature-trigger') as HTMLButtonElement;
    expect(trigger.disabled).toBe(true);
    expect(trigger.hasAttribute('aria-expanded')).toBe(false);
    expect(root.querySelector('.feature-detail')).toBeNull();
  });
  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [WhatsNewPageComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
      ],
    }).compileComponents();
  });

  it('renders releases grouped by version, expands first item, and marks seen', async () => {
    const releasesApi = TestBed.inject(ReleaseDataService);
    const service = TestBed.inject(WhatsNewService);
    vi.spyOn(releasesApi, 'getJson').mockResolvedValue(SAMPLE_RELEASES);

    const fixture = TestBed.createComponent(WhatsNewPageComponent);
    fixture.detectChanges();
    await fixture.componentInstance.reload();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('v2.5.0');
    expect(el.textContent).toContain('Web Notifications Center');
    expect(el.textContent).toContain('All recent uploads in one place.');

    const markBtn = el.querySelector('.mark-seen-btn') as HTMLButtonElement | null;
    expect(markBtn).toBeTruthy();
    markBtn?.click();
    fixture.detectChanges();

    expect(service.isVersionSeen('2.5.0')).toBe(true);
    expect(el.textContent).toContain('Up to date');
  });

  it('navigates on internal action click and collapses/expands cards', async () => {
    const releasesApi = TestBed.inject(ReleaseDataService);
    const router = TestBed.inject(Router);
    const navSpy = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    vi.spyOn(releasesApi, 'getJson').mockResolvedValue(SAMPLE_RELEASES);

    const fixture = TestBed.createComponent(WhatsNewPageComponent);
    fixture.detectChanges();
    await fixture.componentInstance.reload();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const firstTrigger = el.querySelector('.feature-trigger') as HTMLButtonElement;
    expect(firstTrigger.getAttribute('aria-controls')).toBe('page-item-detail-2.5.0::item-1');
    expect(el.querySelector('[id="page-item-detail-2.5.0::item-1"]')).not.toBeNull();

    const actionBtn = el.querySelector('.action-btn') as HTMLButtonElement | null;
    expect(actionBtn).toBeTruthy();
    actionBtn?.click();
    expect(navSpy).toHaveBeenCalledWith('/notifications');

    fixture.componentInstance.toggle('2.5.0', 'item-2');
    fixture.detectChanges();
    expect(el.textContent).toContain('Fixed scroll reset edge case.');
  });

  it('shows graceful empty state when no release notes exist', async () => {
    const releasesApi = TestBed.inject(ReleaseDataService);
    vi.spyOn(releasesApi, 'getJson').mockResolvedValue({ releases: [] });

    const fixture = TestBed.createComponent(WhatsNewPageComponent);
    fixture.detectChanges();
    await fixture.componentInstance.reload();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('No release notes yet');
  });

  it('renders simple markdown bold and bullet lists safely without literal tokens', async () => {
    const releasesApi = TestBed.inject(ReleaseDataService);
    vi.spyOn(releasesApi, 'getJson').mockResolvedValue({
      releases: [
        {
          version: '2.6.0',
          showOnUpdate: true,
          items: [
            {
              id: 'md-1',
              badge: 'improved',
              title: 'Formatted Notes',
              summary: 'Now supports markdown.',
              detail: 'Intro **bold text** here.\n- First **item**\n- Second item',
            },
          ],
        },
      ],
    });

    const fixture = TestBed.createComponent(WhatsNewPageComponent);
    fixture.detectChanges();
    await fixture.componentInstance.reload();
    fixture.detectChanges();

    const detail = (fixture.nativeElement as HTMLElement).querySelector('.detail-body')!;
    expect(detail.textContent).not.toContain('**');
    expect(detail.querySelectorAll('strong').length).toBe(2);
    expect(detail.querySelectorAll('ul.detail-list li').length).toBe(2);
  });
});
