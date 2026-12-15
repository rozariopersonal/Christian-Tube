import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Activity, AudioLines, Check, ChevronLeft, ChevronRight, CircleAlert,
  Clock3, Cloud, Database, HardDrive, Layers3, PlayCircle, RefreshCw,
  Search, Video, Workflow,
} from 'lucide-react';
import {
  Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';

const API_ROOT = import.meta.env.VITE_PIPELINE_API_BASE_URL ||
  'http://127.0.0.1:3001/api/admin/pipeline';
const PAGE_SIZE = 25;

type WorkerId = 'youtube-processor' | 'transcriber' | 'transcript-chunker';
type TabId = 'overview' | WorkerId;

type Source = { status: string; error?: string | null };
type WorkerSummary = {
  status?: string;
  queue?: number | null;
  completed?: number | null;
  failed?: number | null;
  failedExhausted?: number | null;
  processing?: number | null;
  dead?: number | null;
  ignored?: number | null;
  eligible?: number | null;
  waitingForAudio?: number | null;
  scopeVideos?: number | null;
  languageReview?: number | null;
  skipped?: number | null;
  savedLocally?: number | null;
  savedNotCompleted?: number | null;
  syncPending?: number | null;
  syncSynced?: number | null;
  syncErrors?: number | null;
  chunksPending?: number | null;
  chunksCompleted?: number | null;
  chunksFailed?: number | null;
  dailyOperations?: number | null;
  dailyBudget?: number | null;
  dirtyToNeon?: number | null;
  note?: string;
};
type Channel = {
  channelId?: string | null;
  name: string;
  localVideos?: number | null;
  neonVideos?: number | null;
  audioUploaded?: number | null;
  streamResolved?: number | null;
  streamAwaiting?: number | null;
  transcribedLocal?: number | null;
  neonTranscribed?: number | null;
  chunkedVideos?: number | null;
  chunksIndexed?: number | null;
  chunksPending?: number | null;
  chunksFailed?: number | null;
};
type Overview = {
  snapshotAt: string;
  sources: { local: Source; neon: Source; upstash: Source };
  totals: Record<string, number | null>;
  workers: Record<string, WorkerSummary>;
  storage: { localBytes?: number | null; neonBytes?: number | null; upstashBytes?: number | null };
  costs?: { monthToDate?: number | null; projection?: number | null; basis?: string } | null;
  workerMemory?: { available: boolean; bytes?: number | null; note?: string };
  channelCounts: Channel[];
  neonSnapshot?: Record<string, number | null> | null;
  upstash?: { indexName?: string; namespace?: string; vectorCount?: number | null; storageBytes?: number | null; vectorScope?: string; monthlyUpdates?: number | null; monthlyQueries?: number | null } | null;
  caveats: string[];
};
type QueueItem = {
  id: string;
  title?: string;
  channelName?: string;
  duration?: string;
  publishedAt?: string;
  status?: string;
  retries?: string | number | null;
  error?: string | null;
  pending?: number | null;
  completed?: number | null;
  sentenceCount?: number | null;
  youtubeUrl?: string;
};
type QueueResponse = { worker: WorkerId; available: boolean; items: QueueItem[]; total: number | null };
type ReviewVideo = { id: string; title?: string; channelName?: string; duration?: string; reason?: string | null };
type ReviewResponse = { available: boolean; items: ReviewVideo[]; total: number | null };

const workerDefs: { id: WorkerId; name: string; icon: typeof Video; color: string; key: string }[] = [
  { id: 'youtube-processor', name: 'YouTube processor', icon: Video, color: 'blue', key: 'youtubeProcessor' },
  { id: 'transcriber', name: 'Transcriber', icon: AudioLines, color: 'violet', key: 'transcriber' },
  { id: 'transcript-chunker', name: 'Transcript chunker', icon: Layers3, color: 'teal', key: 'transcriptChunker' },
];

async function getJson<T>(path: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(`${API_ROOT}${path}`, { headers: { Accept: 'application/json' }, signal });
  if (!response.ok) throw new Error(`Dashboard API returned ${response.status}`);
  return response.json() as Promise<T>;
}

const fmt = (value: unknown) => value === null || value === undefined || value === ''
  ? '—'
  : Number(value).toLocaleString();
const pct = (value: unknown, total: unknown) => {
  const n = Number(value), d = Number(total);
  return Number.isFinite(n) && d > 0 ? Math.max(0, Math.min(100, n / d * 100)) : 0;
};
const currency = (value: unknown) => value === null || value === undefined
  ? '—'
  : new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 }).format(Number(value));
const bytes = (value: unknown) => {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return '—';
  if (n < 1024 ** 2) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 ** 3) return `${(n / 1024 ** 2).toFixed(1)} MB`;
  return `${(n / 1024 ** 3).toFixed(2)} GB`;
};

function App() {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [queue, setQueue] = useState<QueueResponse | null>(null);
  const [reviewQueue, setReviewQueue] = useState<ReviewResponse | null>(null);
  const [tab, setTab] = useState<TabId>('overview');
  const [page, setPage] = useState(0);
  const [reviewPage, setReviewPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [queueLoading, setQueueLoading] = useState(false);
  const [reviewLoading, setReviewLoading] = useState(false);
  const [error, setError] = useState('');
  const [queueError, setQueueError] = useState('');
  const [reviewError, setReviewError] = useState('');
  const refreshInFlight = useRef(false);

  const refresh = useCallback(async (showLoader = true) => {
    if (refreshInFlight.current) return;
    refreshInFlight.current = true;
    if (showLoader) setLoading(true);
    try {
      setOverview(await getJson<Overview>('/overview'));
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load dashboard data.');
    } finally {
      refreshInFlight.current = false;
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(false), 30_000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  useEffect(() => {
    if (tab === 'overview') return;
    const selected = tab;
    const controller = new AbortController();
    setQueueLoading(true);
    setQueueError('');
    getJson<QueueResponse>(`/queue?worker=${selected}&limit=${PAGE_SIZE}&offset=${page * PAGE_SIZE}`, controller.signal)
      .then((data) => { if (!controller.signal.aborted) setQueue(data); })
      .catch((e: unknown) => {
        if (!controller.signal.aborted) {
          setQueue(null);
          setQueueError(e instanceof Error ? e.message : 'Could not load this worker queue.');
        }
      })
      .finally(() => { if (!controller.signal.aborted) setQueueLoading(false); });
    return () => controller.abort();
  }, [tab, page]);

  useEffect(() => {
    if (tab !== 'transcriber') return;
    const controller = new AbortController();
    setReviewLoading(true);
    setReviewError('');
    getJson<ReviewResponse>(`/transcriber-review?limit=${PAGE_SIZE}&offset=${reviewPage * PAGE_SIZE}`, controller.signal)
      .then((data) => { if (!controller.signal.aborted) setReviewQueue(data); })
      .catch((e: unknown) => {
        if (!controller.signal.aborted) {
          setReviewQueue(null);
          setReviewError(e instanceof Error ? e.message : 'Could not load language-review videos.');
        }
      })
      .finally(() => { if (!controller.signal.aborted) setReviewLoading(false); });
    return () => controller.abort();
  }, [tab, reviewPage]);

  const topChannels = useMemo(() => (overview?.channelCounts || []).slice(0, 8), [overview]);
  const activeWorker = tab === 'overview' ? null : workerDefs.find((worker) => worker.id === tab) || null;
  const activeSummary = activeWorker && overview ? overview.workers[activeWorker.key] : null;

  function selectTab(next: TabId) {
    setTab(next);
    setPage(0);
    setReviewPage(0);
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand-lockup">
          <div className="brand-mark"><Activity size={19} strokeWidth={2.4} /></div>
          <div><strong>Pipeline</strong><span>Christian Tube · Operations</span></div>
        </div>
        <div className="header-tools">
          <span className="live-pill">Read only · refreshes every 30s</span>
          <span className="updated"><Clock3 size={14} /> {overview?.snapshotAt ? new Date(overview.snapshotAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '—'}</span>
          <button className="icon-button" title="Refresh dashboard" onClick={() => void refresh()} disabled={loading}>
            <RefreshCw size={17} className={loading ? 'spinning' : ''} />
          </button>
        </div>
      </header>

      <main className="main-wrap">
        <div className="page-heading">
          <div>
            <div className="eyebrow">MEDIA PIPELINE</div>
            <h1>{activeWorker ? activeWorker.name : 'System overview'}</h1>
            <p>{activeWorker ? 'Inspect this worker’s eligible backlog and processing order.' : 'One place to see videos, audio, transcripts, vectors, storage and worker queues.'}</p>
          </div>
          <div className="refresh-copy"><RefreshCw size={13} /> Auto refreshes every 30 seconds</div>
        </div>

        <nav className="page-nav" aria-label="Dashboard pages">
          <button className={tab === 'overview' ? 'active' : ''} onClick={() => selectTab('overview')}><Activity size={15} /> Overview</button>
          {workerDefs.map((worker) => {
            const Icon = worker.icon;
            return <button key={worker.id} className={tab === worker.id ? 'active' : ''} onClick={() => selectTab(worker.id)}><Icon size={15} /> {worker.name}</button>;
          })}
        </nav>

        {error && <div className="alert error"><CircleAlert size={17} />{error}<button onClick={() => void refresh()}>Retry</button></div>}
        {loading && !overview ? <div className="loading-card"><span className="loader" /> Loading pipeline data…</div> : overview ? (
          <>
            <SourceStrip sources={overview.sources} />
            {tab === 'overview' ? (
              <OverviewView overview={overview} topChannels={topChannels} onSelect={selectTab} />
            ) : activeWorker ? (
              <WorkerView
                worker={activeWorker}
                summary={activeSummary}
                queue={queue}
                loading={queueLoading}
                error={queueError}
                page={page}
                onPage={(next) => setPage(Math.max(0, next))}
                reviewQueue={reviewQueue}
                reviewLoading={reviewLoading}
                reviewError={reviewError}
                reviewPage={reviewPage}
                onReviewPage={(next) => setReviewPage(Math.max(0, next))}
              />
            ) : null}
            <footer className="page-footer">
              <span>Dashboard data is read-only</span>
              <span>Snapshot · {new Date(overview.snapshotAt).toLocaleString()}</span>
            </footer>
          </>
        ) : null}
      </main>
    </div>
  );
}

function SourceStrip({ sources }: { sources: Overview['sources'] }) {
  const items = [
    { label: 'Local database', icon: HardDrive, data: sources?.local },
    { label: 'Neon', icon: Database, data: sources?.neon },
    { label: 'Upstash', icon: Cloud, data: sources?.upstash },
  ];
  return <section className="source-strip" aria-label="Data source status">
    {items.map(({ label, icon: Icon, data }) => <div className="source-item" key={label}>
      <span className={`source-icon ${data?.status === 'connected' ? 'good' : 'bad'}`}><Icon size={15} /></span>
      <span className="source-name">{label}</span>
      <span className={`source-status ${data?.status === 'connected' ? 'good-text' : ''}`}>{data?.status || 'unknown'}</span>
    </div>)}
    <span className="source-readonly"><Check size={13} /> Read-only connection</span>
  </section>;
}

function OverviewView({ overview, topChannels, onSelect }: { overview: Overview; topChannels: Channel[]; onSelect: (tab: TabId) => void }) {
  const [channelSearch, setChannelSearch] = useState('');
  const total = overview.totals.videos;
  const transcriber = overview.workers.transcriber;
  const chunker = overview.workers.transcriptChunker;
  const chunkRows = Number(overview.totals.chunkRowsCompleted || 0) + Number(overview.totals.chunkRowsPending || 0) + Number(overview.totals.chunkRowsFailed || 0);
  const channelRows = (overview.channelCounts || []).filter((channel) => channel.name.toLowerCase().includes(channelSearch.trim().toLowerCase()));
  return <>
    <section className="worker-summary-grid" aria-label="Worker queue summaries">
      {workerDefs.map((worker) => {
        const Icon = worker.icon;
        const summary = overview.workers[worker.key] || {};
        return <button className={`worker-summary ${worker.color}`} key={worker.id} onClick={() => onSelect(worker.id)}>
          <div className="worker-card-top"><span className="worker-card-icon"><Icon size={20} /></span><span className={`worker-live ${summary.status === 'queue data available' ? 'available' : ''}`}>{summary.status || 'unavailable'}</span></div>
          <div className="worker-card-name">{worker.name}</div>
          <div className="worker-card-stats"><b>{fmt(summary.queue)}</b><span>queued</span><b>{fmt(summary.processing)}</b><span>processing</span><b>{fmt(summary.failed)}</b><span>errors</span></div>
          <div className="worker-card-note">{summary.note || 'Queue is not available.'}</div>
        </button>;
      })}
    </section>

    <section className="metric-grid" aria-label="Pipeline totals">
      <Metric label="Video library · local" value={overview.totals.videos} note={`Neon catalog: ${fmt(overview.totals.neonVideos)}`} icon={Video} accent="blue" />
      <Metric label="Audio uploaded" value={overview.totals.audioUploaded} note="Audio.com assets · local DB" icon={AudioLines} accent="violet" />
      <Metric label="Audio stream URLs" value={overview.totals.streamResolved} note={`${fmt(overview.totals.streamAwaiting)} tracks have no stream URL`} icon={Activity} accent="teal" />
      <Metric label="Transcribed · selected channels" value={overview.totals.transcriptionCompleted} note={`${fmt(overview.totals.transcriptionPending)} queued · ${fmt(overview.totals.transcriptionFailed)} errors`} icon={Layers3} accent="amber" />
      <Metric label="Indexed transcript chunks" value={overview.totals.chunkRowsCompleted} note={`${fmt(overview.totals.chunkRowsPending)} waiting · ${fmt(overview.totals.chunkRowsFailed)} errors`} icon={Workflow} accent="purple" />
      <Metric label="Upstash vectors · index" value={overview.totals.vectorCount} note={`Storage ${bytes(overview.storage?.upstashBytes)} · all namespaces`} icon={Cloud} accent="teal" />
    </section>

    <div className="provenance-banner"><Database size={18} /><span><b>Counts are source-labeled.</b> Worker queues and upload/transcription/chunking progress use the local database. Neon numbers are shown as a separate replica snapshot and can lag behind the 100-item sync batch.</span></div>

    <section className="content-grid">
      <article className="panel stage-panel">
        <PanelHeading title="Pipeline coverage" subtitle="Latest local worker state" aside={`${fmt(total)} local videos`} />
        <ProgressStage label="Audio uploaded" value={overview.totals.audioUploaded} total={total} color="blue" />
        <ProgressStage label="Stream URL resolved" value={overview.totals.streamResolved} total={overview.totals.audioUploaded} color="teal" />
        <ProgressStage label="Transcribed · scope" value={overview.totals.transcriptionCompleted} total={overview.totals.transcriptionScopeVideos} color="amber" />
        <ProgressStage label="Transcripts chunked" value={overview.totals.chunkCompleted} total={transcriber?.savedLocally} color="purple" />
        <ProgressStage label="Chunks indexed" value={overview.totals.chunkRowsCompleted} total={chunkRows} color="violet" />
        <div className="sync-bucket"><span><span className="sync-dot" /> Local video updates waiting for Neon</span><b>{fmt(overview.totals.dirtyToNeon)}</b><small>100-video batch</small></div>
      </article>

      <article className="panel storage-panel">
        <PanelHeading title="Cost & storage" subtitle="Usage from connected data sources" />
        <div className="cost-highlight"><span>Upstash · month to date</span><strong>{currency(overview.costs?.monthToDate)}</strong></div>
        <div className="cost-projection"><span>Month-end estimate · linear pace</span><b>{currency(overview.costs?.projection)}</b></div>
        <div className="storage-rows">
          <StorageRow icon={HardDrive} label="Local PostgreSQL" value={bytes(overview.storage?.localBytes)} />
          <StorageRow icon={Database} label="Neon PostgreSQL" value={bytes(overview.storage?.neonBytes)} />
          <StorageRow icon={Cloud} label="Upstash index" value={bytes(overview.storage?.upstashBytes)} />
          <StorageRow icon={Activity} label="Worker container RAM" value={overview.workerMemory?.available ? bytes(overview.workerMemory.bytes) : 'Not instrumented'} />
        </div>
        <small className="cost-basis">{overview.costs?.basis || 'Cost data unavailable.'}</small>
      </article>
    </section>

    <section className="content-grid channel-grid">
      <article className="panel chart-panel">
        <PanelHeading title="Largest channels" subtitle="Top 8 from the local video catalog" />
        {topChannels.length ? <div className="chart-wrap">
          <ResponsiveContainer width="100%" height={310}>
            <BarChart data={topChannels} layout="vertical" margin={{ top: 2, right: 20, bottom: 0, left: 14 }}>
              <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#e9edf3" />
              <XAxis type="number" axisLine={false} tickLine={false} tick={{ fontSize: 13, fill: '#78859a' }} />
              <YAxis type="category" dataKey="name" width={180} axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: '#43516a' }} />
              <Tooltip cursor={{ fill: '#f4f7fb' }} formatter={(value) => [Number(value).toLocaleString(), 'Local videos']} />
              <Bar dataKey="localVideos" fill="#3477df" radius={[0, 6, 6, 0]} barSize={18} />
            </BarChart>
          </ResponsiveContainer>
        </div> : <Empty>No channel breakdown is available.</Empty>}
      </article>
      <article className="panel quick-facts">
        <PanelHeading title="Transcripts & index" subtitle="Local work and Neon sync are separate" />
        <QuickFact label="Videos in transcriber scope · ≥30 min" value={transcriber?.scopeVideos} />
        <QuickFact label="Waiting for audio ingest" value={transcriber?.waitingForAudio} />
        <QuickFact label="Transcriber processing now" value={transcriber?.processing} />
        <QuickFact label="Language review" value={transcriber?.languageReview} />
        <QuickFact label="Skipped · non-English" value={transcriber?.skipped} />
        <QuickFact label="Transcript records · local" value={transcriber?.savedLocally} />
        <QuickFact label="Saved with incomplete status" value={transcriber?.savedNotCompleted} />
        <QuickFact label="Transcript outbox · waiting / synced / errors" value={`${fmt(transcriber?.syncPending)} / ${fmt(transcriber?.syncSynced)} / ${fmt(transcriber?.syncErrors)}`} />
        <QuickFact label="Chunker daily Upstash operations" value={`${fmt(chunker?.dailyOperations)} / ${fmt(chunker?.dailyBudget)}`} />
        <QuickFact label="Upstash updates / queries · month to date" value={`${fmt(overview.upstash?.monthlyUpdates)} / ${fmt(overview.upstash?.monthlyQueries)}`} />
        <QuickFact label="Neon transcription · complete / pending / errors" value={`${fmt(overview.neonSnapshot?.transcriptionCompleted)} / ${fmt(overview.neonSnapshot?.transcriptionPending)} / ${fmt(overview.neonSnapshot?.transcriptionFailed)}`} />
        <QuickFact label="Neon transcription · processing / review / skipped" value={`${fmt(overview.neonSnapshot?.transcriptionProcessing)} / ${fmt(overview.neonSnapshot?.transcriptionLanguageReview)} / ${fmt(overview.neonSnapshot?.transcriptionSkipped)}`} />
      </article>
    </section>

    <article className="panel table-panel">
      <div className="channel-table-heading">
        <PanelHeading title="Channel coverage" subtitle="Local worker state beside Neon replica counts" aside={`${channelRows.length} of ${overview.channelCounts?.length || 0} channels`} />
        <label className="channel-search"><Search size={17} /><input value={channelSearch} onChange={(event) => setChannelSearch(event.target.value)} placeholder="Filter channels" aria-label="Filter channels" /></label>
      </div>
      <div className="table-scroll"><table className="channel-table">
        <thead><tr><th>Channel</th><th>Videos · local</th><th>Videos · Neon</th><th>Audio.com</th><th>Stream URLs</th><th>Transcripts · local / Neon</th><th>Chunked videos</th><th>Chunks · indexed / waiting / errors</th></tr></thead>
        <tbody>{channelRows.map((channel) => <tr key={channel.channelId || channel.name}>
          <td className="channel-cell">{channel.name}</td><td>{fmt(channel.localVideos)}</td><td>{fmt(channel.neonVideos)}</td>
          <td>{fmt(channel.audioUploaded)}</td><td><b>{fmt(channel.streamResolved)}</b><span className="table-muted"> / {fmt(channel.streamAwaiting)} no URL</span></td>
          <td><b>{fmt(channel.transcribedLocal)}</b><span className="table-muted"> / {fmt(channel.neonTranscribed)} Neon</span></td>
          <td>{fmt(channel.chunkedVideos)}</td><td><b>{fmt(channel.chunksIndexed)}</b><span className="table-muted"> / {fmt(channel.chunksPending)} / {fmt(channel.chunksFailed)} errors</span></td>
        </tr>)}</tbody>
      </table></div>
      {channelRows.length === 0 && <Empty>No channels match this filter.</Empty>}
    </article>
    <Caveats items={overview.caveats} />
  </>;
}

function WorkerView({ worker, summary, queue, loading, error, page, onPage, reviewQueue, reviewLoading, reviewError, reviewPage, onReviewPage }: {
  worker: (typeof workerDefs)[number]; summary: WorkerSummary | null;
  queue: QueueResponse | null; loading: boolean; error: string; page: number;
  onPage: (page: number) => void;
  reviewQueue: ReviewResponse | null; reviewLoading: boolean; reviewError: string; reviewPage: number;
  onReviewPage: (page: number) => void;
}) {
  const Icon = worker.icon;
  return <>
    <section className="worker-detail-strip">
      <div className={`worker-detail-icon ${worker.color}`}><Icon size={20} /></div>
      <div className="worker-detail-title"><span className="eyebrow">WORKER QUEUE</span><b>{worker.name}</b><small>{summary?.note || 'Current eligible items in processor order.'}</small></div>
      <div className="worker-detail-stat"><span>In queue</span><b>{fmt(summary?.queue)}</b></div>
      <div className="worker-detail-stat"><span>Completed</span><b>{fmt(summary?.completed)}</b></div>
      <div className="worker-detail-stat"><span>Errors</span><b>{fmt(summary?.failed)}</b></div>
      {summary?.eligible !== undefined && <div className="worker-detail-stat"><span>Eligible now</span><b>{fmt(summary.eligible)}</b></div>}
      {worker.id === 'transcriber' && <>
        <div className="worker-detail-stat"><span>Language review</span><b>{fmt(summary?.languageReview)}</b></div>
        <div className="worker-detail-stat"><span>Skipped · non-English</span><b>{fmt(summary?.skipped)}</b></div>
      </>}
    </section>
    {worker.id === 'youtube-processor' && <section className="metric-grid transcriber-sync-grid" aria-label="YouTube processor retry and sync status">
      <Metric label="Failed retries exhausted today" value={summary?.failedExhausted} note="Daily retry window has been used" icon={CircleAlert} accent="amber" />
      <Metric label="Dead-letter videos" value={summary?.dead} note="Processor marked these terminal" icon={CircleAlert} accent="blue" />
      <Metric label="Ignored videos" value={summary?.ignored} note="Explicitly skipped by processor policy" icon={Check} accent="violet" />
      <Metric label="Waiting for Neon sync" value={summary?.dirtyToNeon} note="Local video updates · 100-item batch" icon={Database} accent="teal" />
    </section>}
    {worker.id === 'transcriber' && <section className="metric-grid transcriber-sync-grid" aria-label="Transcript storage and Neon sync">
      <Metric label="Transcript records · local" value={summary?.savedLocally} note="Saved on the worker database" icon={HardDrive} accent="violet" />
      <Metric label="Saved, status not completed" value={summary?.savedNotCompleted} note="Transcript content exists; status differs" icon={CircleAlert} accent="blue" />
      <Metric label="Waiting for Neon sync" value={summary?.syncPending} note="Outbox · sync in 100-item batches" icon={Database} accent="amber" />
      <Metric label="Synced to Neon" value={summary?.syncSynced} note="Confirmed outbox records" icon={Check} accent="teal" />
      <Metric label="Neon sync errors" value={summary?.syncErrors} note="Outbox records with last error" icon={CircleAlert} accent="blue" />
    </section>}
    {worker.id === 'transcript-chunker' && <section className="metric-grid transcriber-sync-grid" aria-label="Transcript chunking and Upstash status">
      <Metric label="Videos waiting to chunk" value={summary?.queue} note="Transcript content exists in local PostgreSQL" icon={Layers3} accent="violet" />
      <Metric label="Videos fully chunked" value={summary?.completed} note="Chunk status and transcript hash match" icon={Check} accent="teal" />
      <Metric label="Chunk rows indexed" value={summary?.chunksCompleted} note={`${fmt(summary?.chunksPending)} waiting · ${fmt(summary?.failed)} failed videos`} icon={Cloud} accent="purple" />
      <Metric label="Upstash daily operations" value={`${fmt(summary?.dailyOperations)} / ${fmt(summary?.dailyBudget)}`} note="Configured daily budget" icon={Activity} accent="amber" />
    </section>}
    {worker.id === 'transcriber' && <ReviewVideos
      reviewQueue={reviewQueue}
      loading={reviewLoading}
      error={reviewError}
      page={reviewPage}
      onPage={onReviewPage}
    />}
    <article className="panel queue-panel">
      <PanelHeading title="Ordered backlog" subtitle="Items follow this worker’s selection and priority rules" aside={queue?.total === null || queue?.total === undefined ? '—' : `${fmt(queue.total)} matching videos`} />
      {error && <div className="alert error"><CircleAlert size={16} />{error}</div>}
      {loading ? <Empty><span className="loader" /> Loading queue…</Empty> : queue?.available === false ? <Empty>This queue is unavailable from the current data source.</Empty> : queue && queue.items.length ? <>
        <div className="table-scroll"><table className="queue-table">
          <thead><tr><th>Order</th><th>Video</th><th>Channel</th><th>Duration</th><th>State</th><th>Retries</th><th>Issue</th></tr></thead>
          <tbody>{queue.items.map((item, index) => <tr key={item.id}>
            <td className="row-order">{fmt(page * PAGE_SIZE + index + 1)}</td>
            <td className="video-cell"><a className="youtube-title" href={`https://www.youtube.com/watch?v=${encodeURIComponent(item.id)}`} target="_blank" rel="noreferrer">{item.title || 'Untitled video'}</a><small>{item.id}</small></td>
            <td>{item.channelName || 'Unknown'}</td><td>{item.duration || '—'}</td>
            <td><span className={`state-tag ${item.status === 'failed' ? 'failed' : ''}`}>{item.status || (worker.id === 'transcript-chunker' ? `${fmt(item.pending)} chunks pending` : 'pending')}</span></td>
            <td>{fmt(item.retries)}</td><td className="error-cell">{item.error || '—'}</td>
          </tr>)}</tbody>
        </table></div>
        <div className="pager"><span>Page {page + 1} of {Math.max(1, Math.ceil((queue.total || 0) / PAGE_SIZE))}</span><div>
          <button onClick={() => onPage(page - 1)} disabled={page === 0}><ChevronLeft size={15} /> Previous</button>
          <button onClick={() => onPage(page + 1)} disabled={(page + 1) * PAGE_SIZE >= (queue.total || 0)}>Next <ChevronRight size={15} /></button>
        </div></div>
      </> : <Empty>{worker.id === 'transcriber'
        ? `No videos are eligible in the local worker queue. ${fmt(summary?.languageReview)} need language review; ${fmt(summary?.skipped)} are marked non-English. Neon counts are shown separately.`
        : 'No pending videos in this worker queue.'}</Empty>}
    </article>
  </>;
}

function ReviewVideos({ reviewQueue, loading, error, page, onPage }: {
  reviewQueue: ReviewResponse | null; loading: boolean; error: string; page: number;
  onPage: (page: number) => void;
}) {
  const total = reviewQueue?.total || 0;
  return <article className="panel queue-panel review-panel">
    <PanelHeading title="Videos needing language review" subtitle="Open a video on YouTube to review its spoken language, then decide whether it should be retried." aside={`${fmt(total)} videos`} />
    {error && <div className="alert error"><CircleAlert size={16} />{error}</div>}
    {loading ? <Empty><span className="loader" /> Loading review videos…</Empty> : reviewQueue?.available === false ? <Empty>Language-review videos are unavailable from the local database.</Empty> : reviewQueue && reviewQueue.items.length ? <>
      <div className="table-scroll"><table className="queue-table review-table">
        <thead><tr><th>Order</th><th>Video</th><th>Channel</th><th>Duration</th><th>Review reason</th><th>Open</th></tr></thead>
        <tbody>{reviewQueue.items.map((item, index) => {
          const youtubeUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(item.id)}`;
          return <tr key={item.id}>
            <td className="row-order">{fmt(page * PAGE_SIZE + index + 1)}</td>
            <td className="video-cell"><a className="youtube-title" href={youtubeUrl} target="_blank" rel="noreferrer">{item.title || 'Untitled video'}</a><small>{item.id}</small></td>
            <td>{item.channelName || 'Unknown'}</td><td>{item.duration || '—'}</td>
            <td className="error-cell">{item.reason || 'Needs manual language review'}</td>
            <td><a className="youtube-link" href={youtubeUrl} target="_blank" rel="noreferrer"><PlayCircle size={14} /> Play</a></td>
          </tr>;
        })}</tbody>
      </table></div>
      <div className="pager"><span>Page {page + 1} of {Math.max(1, Math.ceil(total / PAGE_SIZE))}</span><div>
        <button onClick={() => onPage(page - 1)} disabled={page === 0}><ChevronLeft size={15} /> Previous</button>
        <button onClick={() => onPage(page + 1)} disabled={(page + 1) * PAGE_SIZE >= total}>Next <ChevronRight size={15} /></button>
      </div></div>
    </> : <Empty>No videos are waiting for language review.</Empty>}
  </article>;
}

function Metric({ label, value, note, icon: Icon, accent }: { label: string; value: unknown; note: string; icon: typeof Video; accent: string }) {
  const displayValue = typeof value === 'string' ? value : fmt(value);
  return <article className="metric-card"><div className={`metric-icon ${accent}`}><Icon size={16} /></div><span className="metric-label">{label}</span><b className="metric-value">{displayValue}</b><small>{note}</small></article>;
}
function PanelHeading({ title, subtitle, aside }: { title: string; subtitle: string; aside?: string }) {
  return <div className="panel-heading"><div><h2>{title}</h2><p>{subtitle}</p></div>{aside && <span className="panel-aside">{aside}</span>}</div>;
}
function ProgressStage({ label, value, total, color }: { label: string; value: unknown; total: unknown; color: string }) {
  return <div className="progress-stage"><span>{label}</span><div className="progress-track"><i className={color} style={{ width: `${pct(value, total)}%` }} /></div><b>{fmt(value)}</b></div>;
}
function StorageRow({ icon: Icon, label, value }: { icon: typeof Video; label: string; value: string }) {
  return <div className="storage-row"><span><Icon size={14} />{label}</span><b>{value}</b></div>;
}
function QuickFact({ label, value }: { label: string; value?: unknown }) {
  const displayValue = typeof value === 'string' ? value : fmt(value);
  return <div className="quick-fact"><span>{label}</span><b>{displayValue}</b></div>;
}
function Empty({ children }: { children: ReactNode }) {
  return <div className="empty-state">{children}</div>;
}
function Caveats({ items }: { items: string[] }) {
  return <details className="caveats"><summary>Data notes <span>{items?.length || 0}</span></summary><ul>{(items || []).map((item) => <li key={item}>{item}</li>)}</ul></details>;
}

export default App;
