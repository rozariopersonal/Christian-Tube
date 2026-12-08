import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { ActivatedRoute, Router } from '@angular/router';
import { GroupAvatarComponent } from '../../../shared/ui/group-avatar.component';
import { Video } from '../../videos/models/video.model';
import { VideoService } from '../../videos/services/video.service';
import { CuratedVideosService, VideoGroup } from '../services/curated-videos.service';

@Component({
  selector: 'app-curated-video-detail',
  standalone: true,
  imports: [FormsModule, GroupAvatarComponent],
  template: `
    <div class="detail-page">
      <div class="head">
        <h1>Curated Video Details</h1>
        <button type="button" class="btn-danger" (click)="remove()">Remove</button>
      </div>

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

      <div class="panel">
        <label>
          <span>Title</span>
          <input type="text" [(ngModel)]="titleOverride" />
        </label>

        <div class="chips-row">
          @for (k of ['VIDEO', 'SHORT', 'SONG']; track k) {
            <button
              type="button"
              class="chip"
              [class.active]="mediaKind() === k"
              (click)="mediaKind.set(k)"
            >
              {{ k }}
            </button>
          }
        </div>

        <div class="chips-row">
          <button
            type="button"
            class="chip"
            [class.active]="selectedGroupId() === null"
            (click)="selectedGroupId.set(null)"
          >
            No Group
          </button>
          @for (g of groups(); track g.id) {
            <button
              type="button"
              class="chip"
              [class.active]="selectedGroupId() === g.id"
              (click)="selectedGroupId.set(g.id)"
            >
              <app-group-avatar [iconName]="g.iconName" [iconColor]="g.iconColor" [size]="18" />
              {{ g.name }}
            </button>
          }
        </div>

        <button type="button" class="btn-primary" (click)="save()" [disabled]="saving()">
          {{ saving() ? 'Saving...' : 'Save Changes' }}
        </button>
      </div>
    </div>
  `,
  styles: [
    `
      .detail-page { max-width: 800px; margin: 0 auto; padding: 20px 16px; display: grid; gap: 16px; }
      .head { display: flex; justify-content: space-between; align-items: center; }
      .player-wrap { position: relative; aspect-ratio: 16/9; border-radius: 12px; overflow: hidden; background: #000; }
      .player-wrap iframe { width: 100%; height: 100%; border: 0; }
      .panel { background: var(--ct-surface, #1a1d24); border: 1px solid var(--ct-surface-border, rgba(255,255,255,0.1)); border-radius: 12px; padding: 16px; display: grid; gap: 12px; }
      label { display: grid; gap: 6px; font-size: 0.9rem; }
      input { padding: 10px 12px; border-radius: 8px; border: 1px solid var(--ct-surface-border, rgba(255,255,255,0.14)); background: var(--ct-surface-variant, #111318); color: inherit; }
      .chips-row { display: flex; flex-wrap: wrap; gap: 8px; }
      .chip { display: inline-flex; align-items: center; gap: 6px; padding: 6px 12px; border-radius: 999px; border: 1px solid var(--ct-surface-border, rgba(255,255,255,0.14)); background: transparent; color: inherit; cursor: pointer; }
      .chip.active { background: var(--ct-accent, #ff8a3d); color: #111; border-color: transparent; font-weight: 600; }
      .btn-primary { padding: 10px 16px; border-radius: 8px; border: none; background: var(--ct-accent, #ff8a3d); color: #111; font-weight: 600; cursor: pointer; }
      .btn-danger { padding: 8px 14px; border-radius: 8px; border: 1px solid #ef5350; background: transparent; color: #ef5350; cursor: pointer; }
    `,
  ],
})
export class CuratedVideoDetailComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly videoService = inject(VideoService);
  private readonly curatedService = inject(CuratedVideosService);

  videoId = '';
  titleOverride = '';
  readonly video = signal<Video | null>(null);
  readonly groups = signal<VideoGroup[]>([]);
  readonly mediaKind = signal<string>('VIDEO');
  readonly selectedGroupId = signal<string | null>(null);
  readonly saving = signal(false);
  readonly embedUrl = signal<SafeResourceUrl | null>(null);

  ngOnInit(): void {
    this.videoId = this.route.snapshot.paramMap.get('id') ?? '';
    if (this.videoId) {
      this.embedUrl.set(
        this.sanitizer.bypassSecurityTrustResourceUrl(
          `https://www.youtube-nocookie.com/embed/${encodeURIComponent(this.videoId)}`,
        ),
      );
    }
    void this.load();
  }

  async load(): Promise<void> {
    const [v, g] = await Promise.all([
      this.videoService.fetchVideoById(this.videoId),
      this.curatedService.fetchAdminGroups(),
    ]);
    this.groups.set(g);
    if (v) {
      this.video.set(v);
      this.titleOverride = v.title;
      this.mediaKind.set(
        v.mediaKind ||
          (v.type === 'SHORT' ? 'SHORT' : v.category === 'Songs' ? 'SONG' : 'VIDEO'),
      );
      this.selectedGroupId.set(v.groupId ?? null);
    }
  }

  async save(): Promise<void> {
    this.saving.set(true);
    try {
      await this.curatedService.updateCuratedVideo(this.videoId, {
        mediaKind: this.mediaKind(),
        groupId: this.selectedGroupId(),
        titleOverride: this.titleOverride.trim() || undefined,
      });
    } finally {
      this.saving.set(false);
    }
  }

  async remove(): Promise<void> {
    await this.curatedService.deleteCuratedVideo(this.videoId);
    void this.router.navigate(['/curated-videos']);
  }
}
