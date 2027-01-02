import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ChannelService } from '../../features/channels/services/channel.service';
import {
  ContentFilterSelection,
  ContentFilterSheetComponent,
} from './content-filter-sheet.component';

describe('ContentFilterSheetComponent', () => {
  let fixture: ComponentFixture<ContentFilterSheetComponent>;
  let channels: ChannelService;

  beforeEach(async () => {
    localStorage.clear();
    Object.defineProperties(HTMLDialogElement.prototype, {
      showModal: {
        configurable: true,
        value(this: HTMLDialogElement) {
          this.open = true;
        },
      },
      close: {
        configurable: true,
        value(this: HTMLDialogElement) {
          this.open = false;
        },
      },
    });
    await TestBed.configureTestingModule({
      imports: [ContentFilterSheetComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    channels = TestBed.inject(ChannelService);
    TestBed.flushEffects();
    channels.channels.set([
      {
        id: 'ch-1',
        title: 'Grace Church',
        description: '',
        avatarUrl: '',
        bannerUrl: '',
        subscriberCount: 100,
        videoCount: 10,
        isSubscribed: true,
        hasShorts: false,
        isActive: true,
      },
      {
        id: 'ch-2',
        title: 'Living Hope Ministry',
        description: '',
        avatarUrl: '',
        bannerUrl: '',
        subscriberCount: 200,
        videoCount: 20,
        isSubscribed: true,
        hasShorts: false,
        isActive: true,
      },
    ]);
    channels.subscribedIds.set(['ch-1', 'ch-2']);

    fixture = TestBed.createComponent(ContentFilterSheetComponent);
    fixture.componentRef.setInput('open', true);
    fixture.componentRef.setInput('groups', [
      { id: 'grp-1', name: 'Apologetics', iconName: 'bolt', iconColor: 'blue', videoCount: 5 },
      { id: 'grp-2', name: 'Worship', iconName: 'music_note', iconColor: 'amber', videoCount: 8 },
      { id: 'grp-empty', name: 'Empty Group', videoCount: 0 },
    ]);
    fixture.detectChanges();
  });

  afterEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
  });

  it('renders search first, watch-status pills without heading, Groups (N), and subscribed channels', () => {
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('.sheet-title')).toBeNull();
    expect(root.textContent).not.toContain('Watch Status');

    const searchInput = root.querySelector<HTMLInputElement>('.channel-search-input');
    expect(searchInput?.placeholder).toBe('Search channels');

    const statusLabels = Array.from(root.querySelectorAll('.status-pill')).map((el) =>
      el.textContent?.trim(),
    );
    expect(statusLabels).toEqual(['All', 'Unwatched', 'In Progress', 'Watched']);

    expect(root.querySelector('.section-label')?.textContent?.trim()).toBe('Groups (2)');

    const groupLabels = Array.from(root.querySelectorAll('.group-chip')).map((el) =>
      el.textContent?.trim(),
    );
    expect(groupLabels.length).toBe(2);
    expect(groupLabels[0]).toContain('Apologetics');
    expect(groupLabels[1]).toContain('Worship');
    expect(root.querySelectorAll('.group-chip app-group-avatar').length).toBe(2);

    const channelLabels = Array.from(root.querySelectorAll('.channel-row .channel-title')).map((el) =>
      el.textContent?.trim(),
    );
    expect(channelLabels).toEqual(['Grace Church', 'Living Hope Ministry']);

    // Default CTA shows "Show all Videos" and Reset is hidden when nothing staged
    const footerButtons = Array.from(root.querySelectorAll<HTMLButtonElement>('.sheet-actions button'));
    expect(footerButtons.map((b) => b.textContent?.trim())).toEqual(['Show all Videos']);
  });

  it('uses channelOptions override and itemNoun for eligible Shorts channels', () => {
    fixture.componentRef.setInput('itemNoun', 'Shorts');
    fixture.componentRef.setInput('channelOptions', [
      {
        id: 'ch-2',
        title: 'Living Hope Ministry',
        description: '',
        avatarUrl: '',
        bannerUrl: '',
        subscriberCount: 200,
        videoCount: 20,
        isSubscribed: true,
        hasShorts: true,
        isActive: true,
      },
    ]);
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    const channelLabels = Array.from(root.querySelectorAll('.channel-row .channel-title')).map((el) =>
      el.textContent?.trim(),
    );
    expect(channelLabels).toEqual(['Living Hope Ministry']);
    const applyBtn = root.querySelector<HTMLButtonElement>('.sheet-actions button')!;
    expect(applyBtn.textContent?.trim()).toBe('Show all Shorts');
  });

  it('filters the channel list using the search input', () => {
    const root = fixture.nativeElement as HTMLElement;
    const searchInput = root.querySelector<HTMLInputElement>('.channel-search-input')!;
    searchInput.value = 'hope';
    searchInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    const channelLabels = Array.from(root.querySelectorAll('.channel-row .channel-title')).map((el) =>
      el.textContent?.trim(),
    );
    expect(channelLabels).toEqual(['Living Hope Ministry']);

    searchInput.value = 'no-match-channel';
    searchInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    const emptyState = root.querySelector('.empty-channels-wrap[role="status"]');
    expect(emptyState?.textContent).toContain('No channels matching "no-match-channel"');
    const clearBtn = emptyState?.querySelector<HTMLButtonElement>('.clear-search-link');
    expect(clearBtn).not.toBeNull();
    clearBtn!.click();
    fixture.detectChanges();
    expect(root.querySelectorAll('.channel-row').length).toBe(2);
  });

  it('supports multi-select groups and channels, watch status, and emits selection on Apply', () => {
    const root = fixture.nativeElement as HTMLElement;
    const appliedSelections: ContentFilterSelection[] = [];
    let closedCount = 0;

    fixture.componentInstance.applied.subscribe((sel) => appliedSelections.push(sel));
    fixture.componentInstance.closed.subscribe(() => closedCount++);

    // Select 'Unwatched'
    const unwatchedBtn = Array.from(root.querySelectorAll<HTMLButtonElement>('.status-pill button.chip-main')).find(
      (b) => b.textContent?.trim() === 'Unwatched',
    )!;
    unwatchedBtn.click();

    // Multi-select both groups
    const groupBtns = Array.from(root.querySelectorAll<HTMLButtonElement>('.group-chip button.chip-main'));
    groupBtns[0].click();
    groupBtns[1].click();

    // Multi-select first channel
    const channelBtns = Array.from(root.querySelectorAll<HTMLButtonElement>('.channel-row'));
    channelBtns[0].click();
    fixture.detectChanges();

    // Click Apply (no count suffix)
    const applyBtn = Array.from(
      root.querySelectorAll<HTMLButtonElement>('.sheet-actions button'),
    ).find((b) => b.textContent?.includes('Apply'))!;
    expect(applyBtn.textContent?.trim()).toBe('Apply');
    applyBtn.click();

    expect(appliedSelections).toEqual([
      {
        watchStatus: 'unwatched',
        channelIds: ['ch-1'],
        groupIds: ['grp-1', 'grp-2'],
      },
    ]);
    expect(closedCount).toBe(1);
  });

  it('shows Reset button only when staged filters exist and resets draft selections', () => {
    fixture.componentRef.setInput('open', false);
    fixture.detectChanges();
    fixture.componentRef.setInput('watchStatus', 'watched');
    fixture.componentRef.setInput('selectedChannelIds', ['ch-1']);
    fixture.componentRef.setInput('selectedGroupIds', ['grp-1']);
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    const resetBtn = Array.from(
      root.querySelectorAll<HTMLButtonElement>('.sheet-actions button'),
    ).find((b) => b.textContent?.trim() === 'Reset')!;
    expect(resetBtn).toBeDefined();
    resetBtn.click();
    fixture.detectChanges();

    expect(fixture.componentInstance.draftWatchStatus()).toBe('all');
    expect(fixture.componentInstance.draftChannelIds()).toEqual([]);
    expect(fixture.componentInstance.draftGroupIds()).toEqual([]);
    const resetBtnAfter = Array.from(
      root.querySelectorAll<HTMLButtonElement>('.sheet-actions button'),
    ).find((b) => b.textContent?.trim() === 'Reset');
    expect(resetBtnAfter).toBeUndefined();
  });

  it('hides broken channel avatar images on load error', () => {
    fixture.componentRef.setInput('channelOptions', [
      {
        id: 'ch-img',
        title: 'Broken Avatar Channel',
        description: '',
        avatarUrl: 'https://example.invalid/missing.png',
        bannerUrl: '',
        subscriberCount: 10,
        videoCount: 1,
        isSubscribed: true,
        hasShorts: false,
        isActive: true,
      },
    ]);
    fixture.detectChanges();

    const img = (fixture.nativeElement as HTMLElement).querySelector<HTMLImageElement>(
      '.channel-avatar',
    )!;
    expect(img).not.toBeNull();
    img.dispatchEvent(new Event('error'));
    expect(img.style.display).toBe('none');
  });
});
