import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import {
  GroupAvatarComponent,
  WEB_GROUP_ICONS,
} from '../../../shared/ui/group-avatar.component';
import { CuratedVideosService, VideoGroup } from '../services/curated-videos.service';

@Component({
  selector: 'app-group-editor',
  standalone: true,
  imports: [FormsModule, GroupAvatarComponent],
  template: `
    <div class="group-page">
      <h1>Video Groups</h1>

      <div class="panel">
        <div class="preview-row">
          <app-group-avatar [iconName]="iconName()" [iconColor]="iconColor()" [size]="38" />
          <strong>{{ editingId() ? 'Edit Group' : 'Create Group' }}</strong>
        </div>

        <input type="text" [(ngModel)]="name" placeholder="Group name" />
        <input type="text" [(ngModel)]="description" placeholder="Description (optional)" />

        <div class="chips-row">
          @for (entry of iconKeys; track entry) {
            <button
              type="button"
              class="chip"
              [class.active]="iconName() === entry"
              (click)="iconName.set(entry)"
            >
              {{ iconsMap[entry] }} {{ entry }}
            </button>
          }
        </div>

        <div class="chips-row">
          @for (c of colorKeys; track c) {
            <button
              type="button"
              class="chip"
              [class.active]="iconColor() === c"
              (click)="iconColor.set(c)"
            >
              {{ c }}
            </button>
          }
        </div>

        <div class="actions">
          @if (editingId()) {
            <button type="button" class="btn-outline" (click)="startEdit(null)">Cancel</button>
          }
          <button type="button" class="btn-primary" (click)="save()" [disabled]="saving()">
            {{ saving() ? 'Saving...' : (editingId() ? 'Save Changes' : 'Create Group') }}
          </button>
        </div>
      </div>

      <div class="list">
        @for (g of groups(); track g.id) {
          <div class="row-card">
            <app-group-avatar [iconName]="g.iconName" [iconColor]="g.iconColor" [size]="36" />
            <div class="meta">
              <strong>{{ g.name }}</strong>
              <span class="muted">
                {{ g.videoCount }} videos · {{ g.shortCount }} shorts · {{ g.songCount }} songs
              </span>
            </div>
            <button type="button" class="btn-outline" (click)="startEdit(g)">Edit</button>
            <button type="button" class="btn-danger" (click)="remove(g.id)">Delete</button>
          </div>
        }
      </div>
    </div>
  `,
  styles: [
    `
      .group-page { width: 100%; max-width: none; margin: 0 auto; padding: 20px 16px; display: grid; gap: 16px; }
      .panel { background: var(--ct-surface, #1a1d24); border: 1px solid var(--ct-surface-border, rgba(255,255,255,0.1)); border-radius: 12px; padding: 16px; display: grid; gap: 12px; }
      .preview-row { display: flex; align-items: center; gap: 10px; }
      input { padding: 10px 12px; border-radius: 8px; border: 1px solid var(--ct-surface-border, rgba(255,255,255,0.14)); background: var(--ct-surface-variant, #111318); color: inherit; }
      .chips-row { display: flex; flex-wrap: wrap; gap: 8px; }
      .chip { padding: 6px 10px; border-radius: 999px; border: 1px solid var(--ct-surface-border, rgba(255,255,255,0.14)); background: transparent; color: inherit; cursor: pointer; }
      .chip.active { background: var(--ct-accent, #ff8a3d); color: #111; border-color: transparent; font-weight: 600; }
      .actions { display: flex; gap: 8px; }
      .btn-primary { padding: 8px 16px; border-radius: 8px; border: none; background: var(--ct-accent, #ff8a3d); color: #111; font-weight: 600; cursor: pointer; }
      .btn-outline { padding: 8px 12px; border-radius: 8px; border: 1px solid var(--ct-surface-border, rgba(255,255,255,0.2)); background: transparent; color: inherit; cursor: pointer; }
      .btn-danger { padding: 8px 12px; border-radius: 8px; border: 1px solid #ef5350; background: transparent; color: #ef5350; cursor: pointer; }
      .list { display: grid; gap: 10px; }
      .row-card { display: flex; align-items: center; gap: 12px; padding: 12px; border-radius: 10px; background: var(--ct-surface, #1a1d24); border: 1px solid var(--ct-surface-border, rgba(255,255,255,0.1)); }
      .meta { flex: 1; display: grid; gap: 2px; }
      .muted { color: var(--ct-on-surface-muted, #9aa0a6); font-size: 0.85rem; }
    `,
  ],
})
export class GroupEditorComponent implements OnInit {
  private readonly service = inject(CuratedVideosService);
  private readonly route = inject(ActivatedRoute);

  readonly iconsMap = WEB_GROUP_ICONS;
  readonly iconKeys = Object.keys(WEB_GROUP_ICONS);
  readonly colorKeys = [
    'accent',
    'primary',
    'favourite',
    'watchLater',
    'secondary',
    'tertiary',
  ];

  name = '';
  description = '';
  readonly editingId = signal<string | null>(null);
  readonly iconName = signal<string>('folder');
  readonly iconColor = signal<string>('accent');
  readonly groups = signal<VideoGroup[]>([]);
  readonly saving = signal(false);

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    const list = await this.service.fetchAdminGroups();
    this.groups.set(list);
    const idParam = this.route.snapshot.queryParamMap.get('id');
    if (idParam && !this.editingId()) {
      const match = list.find((g) => g.id === idParam);
      if (match) this.startEdit(match);
    }
  }

  startEdit(g: VideoGroup | null): void {
    if (!g) {
      this.editingId.set(null);
      this.name = '';
      this.description = '';
      this.iconName.set('folder');
      this.iconColor.set('accent');
      return;
    }
    this.editingId.set(g.id);
    this.name = g.name;
    this.description = g.description ?? '';
    this.iconName.set(g.iconName || 'folder');
    this.iconColor.set(g.iconColor || 'accent');
  }

  async save(): Promise<void> {
    if (!this.name.trim()) return;
    this.saving.set(true);
    try {
      const id = this.editingId();
      if (id) {
        await this.service.updateGroup(id, {
          name: this.name.trim(),
          description: this.description.trim(),
          iconName: this.iconName(),
          iconColor: this.iconColor(),
        });
      } else {
        await this.service.createGroup({
          name: this.name.trim(),
          description: this.description.trim() || undefined,
          iconName: this.iconName(),
          iconColor: this.iconColor(),
        });
      }
      this.startEdit(null);
      await this.load();
    } finally {
      this.saving.set(false);
    }
  }

  async remove(id: string): Promise<void> {
    await this.service.deleteGroup(id);
    if (this.editingId() === id) this.startEdit(null);
    await this.load();
  }
}
