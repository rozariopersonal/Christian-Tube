import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { ActivatedRoute, Router } from '@angular/router';
import {
  GroupAvatarComponent,
  WEB_GROUP_ICONS,
} from '../../../shared/ui/group-avatar.component';
import { Video } from '../../videos/models/video.model';
import { VideoService } from '../../videos/services/video.service';
import {
  CuratedVideosService,
  VideoGroup,
  VideoRequestItem,
  YoutubeSearchResult,
} from '../services/curated-videos.service';

type DetailMode = 'curated' | 'search' | 'request' | 'submit';

@Component({
  selector: 'app-curated-video-detail',
  standalone: true,
  imports: [FormsModule, GroupAvatarComponent],
  template: `
    <div class="detail-shell">
      <div class="player-layout">
        <div class="player-primary">
          @if (embedUrl()) {
            <div class="player-wrap">
              <iframe
                [src]="embedUrl()"
                frameborder="0"
                allowfullscreen
                title="YouTube preview"
              ></iframe>
            </div>
          }

          <div class="player-meta">
            <h1 class="player-title">{{ displayTitle() }}</h1>
            @if (displayDuration()) {
              <p class="player-stats">{{ displayDuration() }}</p>
            }

            <div class="player-channel-row">
              <div class="channel-avatar">{{ displayChannel().charAt(0).toUpperCase() }}</div>
              <div class="channel-meta">
                <strong>{{ displayChannel() }}</strong>
                <span class="muted">{{ displaySub() }}</span>
              </div>
            </div>

            <div class="player-action-scroll">
              <button type="button" class="action-pill" [class.active]="mediaKind() === 'VIDEO'" (click)="mediaKind.set('VIDEO')">
                <span class="material-symbols-rounded sm">play_circle</span> Video
              </button>
              <button type="button" class="action-pill" [class.active]="mediaKind() === 'SHORT'" (click)="mediaKind.set('SHORT')">
                <span class="material-symbols-rounded sm">bolt</span> Short
              </button>
              <button type="button" class="action-pill" [class.active]="mediaKind() === 'SONG'" (click)="mediaKind.set('SONG')">
                <span class="material-symbols-rounded sm">music_note</span> Song
              </button>
              <button type="button" class="action-pill primary" [disabled]="saving()" (click)="commitPrimary()">
                <span class="material-symbols-rounded sm">{{ primaryIcon() }}</span>
                {{ saving() ? 'Working...' : primaryLabel() }}
              </button>
              @if (mode() === 'curated') {
                <button type="button" class="action-pill danger" [disabled]="saving()" (click)="remove()">
                  Remove
                </button>
              } @else if (mode() === 'request') {
                <button type="button" class="action-pill danger" [disabled]="saving()" (click)="reject()">
                  Reject
                </button>
              }
            </div>

            @if (error()) {
              <p class="error-text">{{ error() }}</p>
            }
          </div>
        </div>

        <aside class="player-sidebar">
          <div class="group-head">
            <span class="group-title">{{ mode() === 'submit' ? 'SUGGEST GROUP' : 'GROUP' }}</span>
            <button type="button" class="action-pill compact" (click)="showNewGroup.set(!showNewGroup())">
              <span class="material-symbols-rounded sm">add</span>
              {{ mode() === 'submit' ? 'Suggest New' : 'New Group' }}
            </button>
          </div>

          @if (showNewGroup()) {
            <div class="inline-group-card">
              <input
                type="text"
                [(ngModel)]="inlineGroupName"
                [placeholder]="mode() === 'submit' ? 'Suggested group name...' : 'Group name...'"
              />
              <div class="icon-grid">
                @for (ic of iconKeys; track ic) {
                  <button
                    type="button"
                    class="icon-box"
                    [class.active]="inlineIcon() === ic"
                    (click)="inlineIcon.set(ic)"
                  >
                    <span class="material-symbols-rounded">{{ iconsMap[ic] }}</span>
                  </button>
                }
              </div>
              <div class="color-row">
                @for (c of colorKeys; track c) {
                  <button
                    type="button"
                    class="chip-sm"
                    [class.selected]="inlineColor() === c"
                    (click)="inlineColor.set(c)"
                  >
                    {{ c }}
                  </button>
                }
              </div>
              <button type="button" class="action-pill primary full" [disabled]="saving()" (click)="createOrAttachInlineGroup()">
                {{ mode() === 'submit' ? 'Use Suggested Group' : 'Create Group' }}
              </button>
            </div>
          }

          @if (suggestedGroupName() && selectedGroupId() === null) {
            <button type="button" class="group-row selected" (click)="suggestedGroupName.set(null)">
              <app-group-avatar [iconName]="inlineIcon()" [iconColor]="inlineColor()" [size]="32" />
              <span class="group-name">Suggested: {{ suggestedGroupName() }}</span>
              <span class="material-symbols-rounded sm check">check</span>
            </button>
          }

          <button
            type="button"
            class="group-row"
            [class.selected]="selectedGroupId() === null && !suggestedGroupName()"
            (click)="selectedGroupId.set(null); suggestedGroupName.set(null)"
          >
            <app-group-avatar iconName="folder" iconColor="accent" [size]="32" />
            <span class="group-name">Ungrouped</span>
            @if (selectedGroupId() === null && !suggestedGroupName()) {
              <span class="material-symbols-rounded sm check">check</span>
            }
          </button>

          @for (g of groups(); track g.id) {
            <button
              type="button"
              class="group-row"
              [class.selected]="selectedGroupId() === g.id"
              (click)="selectedGroupId.set(g.id); suggestedGroupName.set(null)"
            >
              <app-group-avatar [iconName]="g.iconName" [iconColor]="g.iconColor" [size]="32" />
              <span class="group-name">{{ g.name }}</span>
              @if (selectedGroupId() === g.id) {
                <span class="material-symbols-rounded sm check">check</span>
              }
            </button>
          }

          @if (mode() === 'submit') {
            <textarea
              [(ngModel)]="notes"
              rows="2"
              placeholder="Note for admin (optional)"
              class="notes-input"
            ></textarea>
          }
        </aside>
      </div>
    </div>
  `,
  styles: [
    `
      .detail-shell { width: 100%; max-width: none; margin: 0 auto; padding: 16px; }
      .player-layout { display: grid; grid-template-columns: 1fr; gap: 20px; align-items: start; }
      @media (min-width: 840px) {
        .player-layout { grid-template-columns: minmax(0, 1fr) 360px; }
      }
      .player-wrap { position: relative; aspect-ratio: 16 / 9; border-radius: 12px; overflow: hidden; background: #000; }
      .player-wrap iframe { width: 100%; height: 100%; border: 0; }
      .player-meta { padding: 14px 4px; display: grid; gap: 10px; }
      .player-title { margin: 0; font-size: 1.15rem; font-weight: 700; }
      .player-stats { margin: 0; font-size: 12.5px; color: var(--on-surface-muted); }
      .player-channel-row { display: flex; align-items: center; gap: 10px; }
      .channel-avatar { width: 38px; height: 38px; border-radius: 50%; background: rgba(59, 130, 246, 0.14); color: var(--accent, #3B82F6); display: flex; align-items: center; justify-content: center; font-weight: 700; flex-shrink: 0; }
      .channel-meta { display: grid; gap: 2px; min-width: 0; }
      .muted { color: var(--on-surface-muted); font-size: 12px; }
      .player-action-scroll { display: flex; flex-wrap: wrap; gap: 8px; padding-top: 4px; }
      .action-pill { display: inline-flex; align-items: center; gap: 5px; height: 36px; padding: 0 14px; border-radius: 20px; border: 1px solid transparent; background: var(--surface-variant); color: var(--on-surface); font-size: 13px; font-weight: 600; cursor: pointer; }
      .action-pill.compact { height: 28px; padding: 0 10px; font-size: 12px; }
      .action-pill.active { background: rgba(59, 130, 246, 0.14); color: var(--accent, #3B82F6); border-color: var(--accent, #3B82F6); }
      .action-pill.primary { background: var(--accent, #3B82F6); color: #fff; }
      .action-pill.danger { color: #ef5350; border-color: rgba(239, 83, 80, 0.45); background: transparent; }
      .action-pill.full { width: 100%; justify-content: center; }
      .player-sidebar { display: grid; gap: 8px; }
      .group-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px; }
      .group-title { font-size: 12px; font-weight: 700; color: var(--on-surface-muted); letter-spacing: 0.4px; }
      .inline-group-card { background: var(--surface); border: 1px solid var(--surface-border); border-radius: 12px; padding: 12px; display: grid; gap: 10px; }
      .inline-group-card input, .notes-input { width: 100%; padding: 8px 10px; border-radius: 8px; border: 1px solid var(--surface-border); background: var(--surface-variant); color: var(--on-surface); }
      .icon-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; }
      .icon-box { height: 36px; border-radius: 8px; border: 1px solid var(--surface-border); background: var(--surface-variant); color: var(--on-surface); cursor: pointer; display: flex; align-items: center; justify-content: center; }
      .icon-box.active { border-color: var(--accent, #3B82F6); color: var(--accent, #3B82F6); background: rgba(59, 130, 246, 0.14); }
      .color-row { display: flex; flex-wrap: wrap; gap: 6px; }
      .chip-sm { padding: 4px 8px; border-radius: 6px; border: 1px solid var(--surface-border); background: transparent; color: var(--on-surface); font-size: 12px; cursor: pointer; }
      .chip-sm.selected { background: var(--accent, #3B82F6); color: #fff; border-color: transparent; }
      .group-row { display: flex; align-items: center; gap: 10px; width: 100%; padding: 10px 12px; border-radius: 12px; border: 1px solid var(--surface-border); background: var(--surface); color: var(--on-surface); cursor: pointer; text-align: left; }
      .group-row.selected { border-color: var(--accent, #3B82F6); background: rgba(59, 130, 246, 0.1); }
      .group-name { flex: 1; font-weight: 600; font-size: 13.5px; }
      .check { color: var(--accent, #3B82F6); }
      .material-symbols-rounded.sm { font-size: 17px; }
      .error-text { color: #ef5350; margin: 0; font-size: 13px; }
    `,
  ],
})
export class CuratedVideoDetailComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly videoService = inject(VideoService);
  private readonly curatedService = inject(CuratedVideosService);

  readonly iconsMap = WEB_GROUP_ICONS;
  readonly iconKeys = Object.keys(WEB_GROUP_ICONS).slice(0, 8);
  readonly colorKeys = ['accent', 'primary', 'watchLater', 'secondary', 'tertiary', 'favourite'];

  videoId = '';
  inlineGroupName = '';
  notes = '';
  readonly mode = signal<DetailMode>('curated');
  readonly video = signal<Video | null>(null);
  readonly searchResult = signal<YoutubeSearchResult | null>(null);
  readonly requestItem = signal<VideoRequestItem | null>(null);
  readonly groups = signal<VideoGroup[]>([]);
  readonly mediaKind = signal<string>('VIDEO');
  readonly selectedGroupId = signal<string | null>(null);
  readonly suggestedGroupName = signal<string | null>(null);
  readonly showNewGroup = signal(false);
  readonly inlineIcon = signal('menu_book');
  readonly inlineColor = signal('secondary');
  readonly saving = signal(false);
  readonly error = signal<string | null>(null);
  readonly embedUrl = signal<SafeResourceUrl | null>(null);

  ngOnInit(): void {
    this.videoId = this.route.snapshot.paramMap.get('id') ?? '';
    const state = history.state as {
      mode?: DetailMode;
      video?: Video;
      searchResult?: YoutubeSearchResult;
      requestItem?: VideoRequestItem;
      initialKind?: string;
      initialGroupId?: string | null;
    };
    const qpMode = this.route.snapshot.queryParamMap.get('mode') as DetailMode | null;
    const m = state?.mode ?? qpMode ?? 'curated';
    this.mode.set(m);
    if (state?.video) this.video.set(state.video);
    if (state?.searchResult) this.searchResult.set(state.searchResult);
    if (state?.requestItem) {
      this.requestItem.set(state.requestItem);
      if (state.requestItem.requestedGroupName) {
        this.suggestedGroupName.set(state.requestItem.requestedGroupName);
      }
    }
    const qpKind = this.route.snapshot.queryParamMap.get('kind');
    const initKind = (state?.initialKind ?? qpKind ?? state?.requestItem?.requestedKind)?.toUpperCase();
    if (initKind === 'SHORT' || initKind === 'SONG' || initKind === 'VIDEO') {
      this.mediaKind.set(initKind);
    }
    if (state?.initialGroupId !== undefined) {
      this.selectedGroupId.set(state.initialGroupId);
    }
    if (this.videoId) {
      this.embedUrl.set(
        this.sanitizer.bypassSecurityTrustResourceUrl(
          `https://www.youtube-nocookie.com/embed/${encodeURIComponent(this.videoId)}`,
        ),
      );
    }
    void this.load();
  }

  displayTitle(): string {
    return (
      this.searchResult()?.title ??
      this.requestItem()?.title ??
      this.video()?.title ??
      'YouTube Video'
    );
  }

  displayChannel(): string {
    return (
      this.searchResult()?.channelName ??
      this.requestItem()?.channelName ??
      this.video()?.channelTitle ??
      'YouTube'
    );
  }

  displayDuration(): string {
    return (
      this.searchResult()?.duration ??
      this.requestItem()?.duration ??
      this.video()?.duration ??
      ''
    );
  }

  displaySub(): string {
    if (this.mode() === 'request') {
      const by = this.requestItem()?.submittedBy;
      return by ? `Pending request · ${by}` : 'Pending request';
    }
    if (this.searchResult()?.isChannelSynced || this.video()?.channelId) {
      return 'Source channel synced';
    }
    return 'Source channel not synced';
  }

  primaryIcon(): string {
    if (this.mode() === 'submit') return 'send';
    if (this.mode() === 'search') return 'add';
    return 'check';
  }

  primaryLabel(): string {
    if (this.mode() === 'submit') return 'Submit';
    if (this.mode() === 'request') return 'Approve';
    if (this.mode() === 'search') return 'Add';
    return 'Save';
  }

  async load(): Promise<void> {
    const isSubmit = this.mode() === 'submit';
    const [v, g] = await Promise.all([
      !this.video() && this.mode() === 'curated' && this.videoId
        ? this.videoService.fetchVideoById(this.videoId)
        : Promise.resolve(this.video()),
      isSubmit
        ? this.curatedService.fetchPublicGroups(true)
        : this.curatedService.fetchAdminGroups(),
    ]);
    this.groups.set(g);
    if (v && this.mode() === 'curated') {
      this.video.set(v);
      this.mediaKind.set(
        v.mediaKind ||
          (v.type === 'SHORT' ? 'SHORT' : v.category === 'Songs' ? 'SONG' : 'VIDEO'),
      );
      this.selectedGroupId.set(v.groupId ?? null);
    }
  }

  async createOrAttachInlineGroup(): Promise<void> {
    const name = this.inlineGroupName.trim();
    if (!name) return;
    if (this.mode() === 'submit') {
      this.suggestedGroupName.set(name);
      this.selectedGroupId.set(null);
      this.showNewGroup.set(false);
      return;
    }
    this.saving.set(true);
    try {
      const created = await this.curatedService.createGroup({
        name,
        iconName: this.inlineIcon(),
        iconColor: this.inlineColor(),
      });
      this.groups.set(await this.curatedService.fetchAdminGroups());
      this.selectedGroupId.set(created.id);
      this.inlineGroupName = '';
      this.showNewGroup.set(false);
    } finally {
      this.saving.set(false);
    }
  }

  async commitPrimary(): Promise<void> {
    this.saving.set(true);
    this.error.set(null);
    try {
      const m = this.mode();
      if (m === 'submit') {
        const sr = this.searchResult();
        await this.curatedService.submitVideoRequest({
          videoUrl: sr?.url ?? `https://www.youtube.com/watch?v=${this.videoId}`,
          youtubeVideoId: this.videoId,
          title: sr?.title,
          thumbnail: sr?.thumbnail,
          channelName: sr?.channelName,
          duration: sr?.duration,
          requestedKind: this.mediaKind(),
          groupId: this.selectedGroupId() ?? undefined,
          requestedGroupName: this.suggestedGroupName() ?? undefined,
          requestedGroupIcon: this.suggestedGroupName() ? this.inlineIcon() : undefined,
          notes: this.notes.trim() || undefined,
        });
        void this.router.navigate(['/submit-video']);
        return;
      }

      if (m === 'search') {
        await this.curatedService.addCuratedVideo({
          videoUrlOrId: this.videoId,
          mediaKind: this.mediaKind(),
          groupId: this.selectedGroupId() ?? undefined,
        });
        void this.router.navigate(['/curated-videos']);
        return;
      }

      if (m === 'request' && this.requestItem()) {
        await this.curatedService.approveVideoRequest(this.requestItem()!.id, {
          mediaKind: this.mediaKind(),
          groupId: this.selectedGroupId() ?? undefined,
          newGroupName: this.selectedGroupId() ? undefined : (this.suggestedGroupName() ?? undefined),
          newGroupIconName: this.selectedGroupId() || !this.suggestedGroupName() ? undefined : this.inlineIcon(),
          newGroupIconColor: this.selectedGroupId() || !this.suggestedGroupName() ? undefined : this.inlineColor(),
        });
        void this.router.navigate(['/channels']);
        return;
      }

      await this.curatedService.updateCuratedVideo(this.videoId, {
        mediaKind: this.mediaKind(),
        groupId: this.selectedGroupId(),
      });
      void this.router.navigate(['/curated-videos']);
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'Action failed');
    } finally {
      this.saving.set(false);
    }
  }

  async reject(): Promise<void> {
    if (!this.requestItem()) return;
    this.saving.set(true);
    try {
      await this.curatedService.rejectVideoRequest(this.requestItem()!.id);
      void this.router.navigate(['/channels']);
    } finally {
      this.saving.set(false);
    }
  }

  async remove(): Promise<void> {
    this.saving.set(true);
    try {
      await this.curatedService.deleteCuratedVideo(this.videoId);
      void this.router.navigate(['/curated-videos']);
    } finally {
      this.saving.set(false);
    }
  }
}
