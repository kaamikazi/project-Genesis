import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Atlas } from './Atlas';
import { Experiments } from './Experiments';
import { LineageLinks, RetentionPanel, SettlementStores } from './Lifecycle';
import { CohortHistory, EvidenceTrail, SessionsPanel, WorkshopEvidence } from './Teaching';
import { CumulativeReport, TeachingReport } from './Experiments4';
import { ModelPanel } from './ModelPanel';
import { ComponentGraph, FrozenClosures, GenerationsPanel, Milestone5Reports, Milestone5bReports, Milestone5cReports, SearchPanel } from './Milestone5';
import { Icon, type IconName } from './ui/Icon';
import { ProgressRing, Sparkline } from './ui/Sparkline';
import { CommandPalette, type Command } from './ui/CommandPalette';
import type { Agent, Artifact, Comparison, Inheritance, Payload, Removal, Run, Status, World, WorldEvent } from './types';
import './style.css';

type Page = 'Observatory' | 'Inhabitants' | 'Invention lab' | 'Experiments' | 'Archive';
const pages: { name: Page; icon: IconName; hint: string }[] = [
  { name: 'Observatory', icon: 'observatory', hint: 'The living world' }, { name: 'Inhabitants', icon: 'users', hint: 'Lives & local knowledge' },
  { name: 'Invention lab', icon: 'flask', hint: 'Procedures & evidence' }, { name: 'Experiments', icon: 'compare', hint: 'Paired world comparisons' },
  { name: 'Archive', icon: 'archive', hint: 'History & checkpoints' },
];
type Sample = { tick: number; active: number; produced: number; procedures: number; adoptions: number };

async function api<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch('/api' + path, body === undefined ? undefined : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!res.ok) { const error = await res.json().catch(() => ({})); throw new Error(typeof error.detail === 'string' ? error.detail : `Request failed (${res.status})`); }
  return res.json() as Promise<T>;
}
const short = (id: string) => id.slice(0, 8);
const statusTone = (status: string) => status === 'verified' || status === 'admitted' ? 'green' : status === 'rejected' || status === 'not-admitted' ? 'red' : status === 'superseded' ? 'muted' : 'gold';
const nameOf = (world: World, id?: string) => id ? (world.agents[id]?.name ?? id) : 'World';
const words = (value: string) => value.replaceAll('_', ' ');
const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
const modKey = isMac ? '⌘' : 'Ctrl';
const savingOf = (a: Artifact) => a.evaluation ? 1 - a.evaluation.energy / a.evaluation.baseline_energy : a.validation?.score != null && a.validation.baseline_score ? 1 - a.validation.score / a.validation.baseline_score : null;

function eventText(e: WorldEvent, w: World): { title: string; detail: string; tone: string } {
  const r = e.result ?? {};
  const who = nameOf(w, e.agent);
  if (e.type === 'action_rejected') return { title: `${who} · action rejected`, detail: e.reason ?? '', tone: 'red' };
  if (e.type === 'controller_failure') return { title: `${who} · controller failure`, detail: e.reason ?? '', tone: 'red' };
  if (e.type === 'agent_inactive') return { title: `${who} became inactive`, detail: e.reason ?? '', tone: 'red' };
  if (e.type === 'lifecycle_removal') { const removed = ((e as unknown as { removed: string[] }).removed ?? []).map(id => nameOf(w, id)); return { title: removed.length ? `${removed.join(' & ')} retired` : 'Scheduled removal found no creators', detail: `Scenario-scheduled ${(e as unknown as { policy: string }).policy === 'creators' ? 'creator' : 'matched ordinary-worker'} retirement · inventory to withdrawable settlement storage${((e as unknown as { successors?: unknown[] }).successors ?? []).length ? ' · fresh successors joined' : ''}`, tone: 'gold' }; }
  if (e.type === 'session_ended') { const x = e as unknown as { stage: string; reason: string; teacher: string; learner: string }; return { title: `Lesson ${x.stage}: ${nameOf(w, x.teacher)} → ${nameOf(w, x.learner)}`, detail: x.reason ?? '', tone: 'red' }; }
  if (e.type === 'freeze') { const x = e as unknown as { cohort: number; reason: string; cohort_best: { selection_score: number } | null }; return { title: `Freeze · cohort ${x.cohort} (${x.reason})`, detail: x.cohort_best ? `Selected by validation score ${x.cohort_best.selection_score.toFixed(2)}` : 'No admitted workflow created by this cohort', tone: 'gold' }; }
  if (e.type === 'cohort_transition') { const x = e as unknown as { cohort: number; retired: string[] }; return { title: `Cohort ${x.cohort} begins`, detail: `${x.retired.length} agents retired; an identical fresh cohort joined`, tone: 'gold' }; }
  if (e.type === 'environment') return { title: 'Environment advanced', detail: 'Scheduled fatigue, food replenishment & offer expiry', tone: '' };
  switch (e.kind) {
    case 'propose_artifact': return { title: `${who} proposed a procedure`, detail: `Bounded search · ${short(String(r.artifact))}`, tone: 'gold' };
    case 'submit_artifact': return { title: `${who} · workflow ${r.admitted ? 'admitted' : 'not admitted'}`, detail: 'Validation role: the proposer learns only this one bit', tone: r.admitted ? 'green' : 'red' };
    case 'offer_teaching': return { title: `${who} offered a lesson to ${nameOf(w, String(r.learner))}`, detail: `Procedure ${short(String(r.artifact))}`, tone: 'teal' };
    case 'accept_teaching': return { title: `${who} ${r.stage === 'failed' ? 'could not start a lesson' : 'began a lesson'}`, detail: String(r.reason ?? 'Both participants are now reserved for instruction'), tone: r.stage === 'failed' ? 'red' : 'teal' };
    case 'teach_step': case 'learn_step': return { title: `${who} ${e.kind === 'teach_step' ? 'taught' : 'studied'} (${r.work}/${r.required})`, detail: `Instruction work · ${r.energy_charged} energy`, tone: '' };
    case 'practice_step': { const pr = r.practice as { passed: boolean } | undefined; return { title: `${who} practised${r.assessment ? ` · ${String(r.stage)}` : ''}`, detail: `Supervised run ${pr?.passed ? 'no costlier than baseline' : 'costlier than baseline'}`, tone: r.stage === 'acquired' ? 'green' : r.stage === 'failed' ? 'red' : '' }; }
    case 'abandon_session': return { title: `${who} abandoned a lesson`, detail: String(r.reason ?? ''), tone: 'red' };
    case 'test_artifact': if (r.role === 'development') return { title: `${who} · development test`, detail: `Development score ${Number(r.dev_score).toFixed(2)} vs baseline ${Number(r.baseline_dev_score).toFixed(2)} (per-case feedback)`, tone: '' };
      return { title: `${who} · ${r.supersedes ? 'revision' : 'procedure'} ${String(r.status)}`, detail: `Agent feedback: training ${r.training} (${r.training_energy} vs ${r.training_baseline_energy} baseline), held-out ${r.held_out}${r.supersedes ? ` · supersedes ${short(String(r.supersedes))}` : ''}. Full cases are on the procedure record.`, tone: r.status === 'verified' ? 'green' : 'red' };
    case 'inspect_artifact': return { title: `${who} learned a procedure`, detail: `Settlement library · ${short(String(r.artifact))}`, tone: 'teal' };
    case 'use_artifact': return { title: `${who} ${r.independent_adoption ? 'reproduced an energy saving' : 'used a verified procedure'}`, detail: `2 ore → 1 alloy · ${r.energy} energy`, tone: r.independent_adoption ? 'teal' : 'green' };
    case 'produce': return { title: `${who} produced alloy`, detail: `Fixed-mode baseline · ${r.energy} energy`, tone: '' };
    case 'gather': return { title: `${who} gathered ${r.amount} ${r.resource}`, detail: 'Transferred from a tracked resource site', tone: '' };
    case 'consume': return { title: `${who} consumed food`, detail: `1 food → ${r.energy_restored} energy restored`, tone: '' };
    case 'move': return { title: `${who} moved`, detail: `One adjacent tile · ${r.energy} energy`, tone: '' };
    case 'deposit': return { title: `${who} deposited ${r.amount} ${r.resource}`, detail: `Into ${String(r.settlement)} storage`, tone: '' };
    case 'withdraw': return { title: `${who} withdrew ${r.amount} ${r.resource}`, detail: `From ${String(r.settlement)} storage (member access)`, tone: 'teal' };
    case 'transfer': return { title: `${who} shared ${r.amount} ${r.resource}`, detail: `Recipient: ${nameOf(w, String(r.target))}`, tone: 'teal' };
    case 'accept_trade': return { title: `${who} completed a trade`, detail: `${r.give_amount} ${r.give} ↔ ${r.want_amount} ${r.want}`, tone: 'teal' };
    case 'offer_trade': return { title: `${who} offered a trade`, detail: `To ${nameOf(w, String(r.target))} · expires after 6 ticks`, tone: '' };
    default: return { title: `${who} · ${words(e.kind ?? e.type)}`, detail: 'Committed world event', tone: '' };
  }
}

function eventIcon(e: WorldEvent): IconName {
  if (e.type === 'action_rejected' || e.type === 'controller_failure' || e.type === 'agent_inactive') return 'x';
  if (e.type === 'lifecycle_removal' || e.type === 'cohort_transition') return 'users';
  if (e.type === 'session_ended') return 'book';
  if (e.type === 'freeze') return 'spark';
  if (e.type === 'environment') return 'layers';
  const k = e.kind ?? '';
  if (k.includes('artifact')) return k === 'use_artifact' ? 'bolt' : 'procedure';
  if (k.includes('teach') || k.includes('learn') || k.includes('practice') || k.includes('session')) return 'book';
  if (k.includes('trade')) return 'trade';
  if (k === 'transfer' || k === 'deposit' || k === 'withdraw') return 'share';
  if (k === 'gather') return e.result?.resource === 'ore' ? 'ore' : 'food';
  if (k === 'consume') return 'food';
  if (k === 'produce') return 'alloy';
  if (k === 'move') return 'move';
  return 'spark';
}

function App() {
  const [page, setPage] = useState<Page>('Observatory');
  const [runId, setRunId] = useState('');
  const [runs, setRuns] = useState<Run[]>([]);
  const [data, setData] = useState<Payload | null>(null);
  const [status, setStatus] = useState<Status | null>(null);
  const [selected, setSelected] = useState('a00');
  const [error, setError] = useState('');
  const [online, setOnline] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [replay, setReplay] = useState<number | null>(null);
  const [historyTick, setHistoryTick] = useState(0);
  const [newWorld, setNewWorld] = useState(false);
  const [seed, setSeed] = useState(42);
  const [sharing, setSharing] = useState(true);
  const [mode, setMode] = useState<'search' | 'baseline'>('search');
  const [removal, setRemoval] = useState<Removal>('none');
  const [removalTick, setRemovalTick] = useState(80);
  const [succession, setSuccession] = useState(false);
  const [heirAccess, setHeirAccess] = useState<'library' | 'none' | 'direct'>('library');
  const [task, setTask] = useState<'phase-1' | 'workshop-1'>('phase-1');
  const [teachingOn, setTeachingOn] = useState(false);
  const [v05, setV05] = useState(false);
  const [fixtureModel, setFixtureModel] = useState(false);
  const [cohortsOn, setCohortsOn] = useState(false);
  const [theme, setTheme] = useState<'dark' | 'light'>(() => { try { const t = localStorage.getItem('genesis-theme'); if (t === 'light' || t === 'dark') return t; } catch { /* storage unavailable */ } return matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'; });
  const [filter, setFilter] = useState('notable');
  const [artifact, setArtifact] = useState<string | null>(null);
  const [event, setEvent] = useState<WorldEvent | null>(null);
  const [rules, setRules] = useState(false);
  const [palette, setPalette] = useState(false);
  const [shortcuts, setShortcuts] = useState(false);
  const [focusMap, setFocusMap] = useState(false);
  const [series, setSeries] = useState<Sample[]>([]);
  const [labFilter, setLabFilter] = useState('all');
  const [labSort, setLabSort] = useState<'newest' | 'saving' | 'adopted'>('newest');
  const [labQuery, setLabQuery] = useState('');
  const [homeFilter, setHomeFilter] = useState('all');
  const [peopleQuery, setPeopleQuery] = useState('');
  const [comparison, setComparison] = useState<Comparison | null>(null);
  const [inheritance, setInheritance] = useState<Inheritance | null>(null);
  const [twenty, setTwenty] = useState<Inheritance | null>(null);
  const [m5, setM5] = useState<Record<string, unknown> | null>(null);
  const [m5b, setM5b] = useState<Record<string, unknown> | null>(null);
  const [m5c, setM5c] = useState<Record<string, unknown> | null>(null);
  const [m4, setM4] = useState<{ teaching: Record<string, unknown> | null; cumulative: Record<string, unknown> | null; sealed: Record<string, unknown> | null }>({ teaching: null, cumulative: null, sealed: null });

  useEffect(() => { api<Status>('/status').then(s => { setStatus(s); setRunId(s.run_id); }).catch(e => setError(e.message)); }, []);
  const refresh = useCallback(async () => {
    if (!runId) return;
    try {
      const [next, list] = await Promise.all([api<Payload>(`/runs/${runId}${replay === null ? '' : `?tick=${replay}`}`), api<Run[]>('/runs')]);
      setData(next); setRuns(list); setStatus(next.status); setOnline(true);
    } catch (e) { setOnline(false); setError((e as Error).message); }
  }, [runId, replay]);
  useEffect(() => { let active = true; let inFlight = false;
    const poll = async () => { if (inFlight) return; inFlight = true;
      try { const [next, list] = await Promise.all([api<Payload>(`/runs/${runId}${replay === null ? '' : `?tick=${replay}`}`), api<Run[]>('/runs')]);
        if (active) { setData(next); setRuns(list); setStatus(next.status); setOnline(true); }
      } catch (e) { if (active) { setOnline(false); setError((e as Error).message); } } finally { inFlight = false; }
    };
    if (runId) { void poll(); }
    const timer = setInterval(() => { if (runId) void poll(); else api<Status>('/status').then(s => { if (active) setRunId(s.run_id); }).catch(() => {}); }, 1000);
    return () => { active = false; clearInterval(timer); };
  }, [runId, replay]);
  useEffect(() => { if (page === 'Experiments') api<{ available: boolean; report?: Comparison | null; inheritance?: Inheritance | null; inheritance_twenty?: Inheritance | null }>('/experiments').then(x => { setComparison(x.report ?? null); setInheritance(x.inheritance ?? null); setTwenty(x.inheritance_twenty ?? null); setM5((x as Record<string, unknown>).m5 as Record<string, unknown> | null ?? null); setM5b((x as Record<string, unknown>).m5b as Record<string, unknown> | null ?? null); setM5c((x as Record<string, unknown>).m5c as Record<string, unknown> | null ?? null); setM4({ teaching: (x as Record<string, unknown>).teaching as Record<string, unknown> | null ?? null, cumulative: (x as Record<string, unknown>).cumulative as Record<string, unknown> | null ?? null, sealed: (x as Record<string, unknown>).sealed as Record<string, unknown> | null ?? null }); }).catch(e => setError(e.message)); }, [page]);
  useEffect(() => { document.documentElement.dataset.theme = theme; try { localStorage.setItem('genesis-theme', theme); } catch { /* storage unavailable */ } }, [theme]);
  useEffect(() => { if (!notice) return; const timer = setTimeout(() => setNotice(''), 5000); return () => clearTimeout(timer); }, [notice]);
  useEffect(() => { window.scrollTo({ top: 0 }); }, [page]);

  const world = data?.state;
  // Observer-side trend history: one sample per distinct committed tick this viewer has seen for this run.
  useEffect(() => { setSeries([]); }, [runId, replay]);
  useEffect(() => {
    if (!world) return;
    const arts = Object.values(world.artifacts);
    const sample: Sample = { tick: world.tick, active: Object.values(world.agents).filter(a => a.status === 'active').length, produced: world.metrics.produced,
      procedures: arts.filter(a => a.status === 'verified' || a.status === 'admitted').length, adoptions: world.metrics.adoptions };
    setSeries(prev => { const last = prev[prev.length - 1]; if (last && last.tick === sample.tick) return prev; if (last && sample.tick < last.tick) return [sample]; return [...prev, sample].slice(-90); });
  }, [world]);

  const perform = async (fn: () => Promise<void>) => {
    setBusy(true); setError('');
    try { await fn(); await refresh(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const control = (operation: string, extra: Record<string, unknown> = {}) => perform(async () => {
    const next = await api<Status>('/control', { operation, request_id: crypto.randomUUID(), ...extra }); setStatus(next);
  });
  const inspectHistory = (tick: number) => perform(async () => { await api('/control', { operation: 'pause' }); setReplay(tick); setNotice(`Inspecting committed tick ${tick}. History is read-only.`); });
  const saveCheckpoint = () => perform(async () => { const cp = await api<{ tick: number }>(`/runs/${runId}/checkpoint`, {}); setNotice(`Checkpoint saved at tick ${cp.tick}.`); });
  const agent = world?.agents[selected] ?? (world ? Object.values(world.agents)[0] : null);
  const artifacts = world ? Object.values(world.artifacts).sort((a, b) => b.created_tick - a.created_tick) : [];
  const currentRun = runs.find(r => r.id === runId);
  const maxTick = currentRun?.tick ?? world?.tick ?? 0;
  const historical = replay !== null;
  const activeRun = status?.run_id === runId;
  const readOnly = currentRun ? !currentRun.compatible : false;
  const disabled = busy || !online || historical || !activeRun || readOnly;
  const removalRecord = world?.lifecycle?.removal ?? null;
  const population = world ? Object.keys(world.agents).length : 8;
  const events = (data?.events ?? []).filter(e => filter === 'all' || (filter === 'rejected' ? e.type === 'action_rejected' || e.type === 'controller_failure' : ['propose_artifact', 'test_artifact', 'inspect_artifact', 'offer_trade', 'accept_trade', 'transfer'].includes(e.kind ?? '') || !!e.result?.independent_adoption));
  const chosen = artifact ? world?.artifacts[artifact] : undefined;
  const titles: Record<Page, string> = { Observatory: 'A world in the making.', Inhabitants: `${population} lives. Limited horizons.`, 'Invention lab': 'Ideas must earn their place.', Experiments: 'Does shared knowledge help?', Archive: 'Every world leaves a trace.' };
  const running = !!status?.running && !historical;
  const activeCount = world ? Object.values(world.agents).filter(a => a.status === 'active').length : 0;
  const progress = world ? Math.min(100, world.tick / world.config.max_ticks * 100) : 0;
  const statusLabel = !online ? 'OFFLINE' : historical ? 'REPLAY' : running ? 'RUNNING' : 'PAUSED';
  const statusClass = !online ? 'off' : historical || !running ? 'paused' : '';
  const anyModal = newWorld || !!artifact || !!event || rules || shortcuts;

  // Keyboard: a ref keeps the single window listener reading the latest state.
  const keyHandler = useRef<(e: KeyboardEvent) => void>(() => {});
  keyHandler.current = (e: KeyboardEvent) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPalette(p => !p); return; }
    if (e.key === 'Escape') { setNewWorld(false); setArtifact(null); setEvent(null); setRules(false); setShortcuts(false); setPalette(false); return; }
    const t = e.target as HTMLElement | null;
    if (palette || anyModal || e.metaKey || e.ctrlKey || e.altKey || (t && (t.isContentEditable || ['INPUT', 'SELECT', 'TEXTAREA'].includes(t.tagName)))) return;
    const n = Number(e.key);
    if (n >= 1 && n <= pages.length) { setPage(pages[n - 1].name); return; }
    if (e.key === ' ' && page === 'Observatory') { if (!disabled) { e.preventDefault(); void control(status?.running ? 'pause' : 'run'); } return; }
    if (e.key === '.' && !disabled && !status?.running) { void control('step'); return; }
    if (e.key === '/') { e.preventDefault(); setPalette(true); return; }
    if (e.key === '?') { setShortcuts(true); return; }
    if (e.key.toLowerCase() === 't') { setTheme(x => x === 'dark' ? 'light' : 'dark'); return; }
    if (e.key.toLowerCase() === 'n') { setNewWorld(true); return; }
    if (e.key.toLowerCase() === 'f' && page === 'Observatory') { setFocusMap(f => !f); return; }
  };
  useEffect(() => { const key = (e: KeyboardEvent) => keyHandler.current(e); window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key); }, []);

  const commands = useMemo<Command[]>(() => {
    const list: Command[] = pages.map((p, i) => ({ id: `page-${p.name}`, group: 'Navigate', label: `Go to ${p.name}`, hint: p.hint, icon: p.icon, keys: String(i + 1), run: () => setPage(p.name) }));
    list.push(
      { id: 'run', group: 'World', label: status?.running ? 'Pause simulation' : 'Run simulation', icon: status?.running ? 'pause' : 'play', keys: 'Space', disabled, run: () => { void control(status?.running ? 'pause' : 'run'); } },
      { id: 'step', group: 'World', label: 'Step one tick', icon: 'step', keys: '.', disabled: disabled || !!status?.running, run: () => { void control('step'); } },
      ...[1, 2, 5, 10].map(s => ({ id: `speed-${s}`, group: 'World', label: `Set speed to ${s} tick${s > 1 ? 's' : ''} / sec`, icon: 'bolt' as IconName, disabled, run: () => { void control('speed', { speed: s }); } })),
      { id: 'checkpoint', group: 'World', label: 'Save checkpoint', icon: 'save', disabled: busy || historical, run: () => { void saveCheckpoint(); } },
      { id: 'new', group: 'World', label: 'Begin a new world…', icon: 'plus', keys: 'N', run: () => setNewWorld(true) },
      ...(historical ? [{ id: 'present', group: 'World', label: 'Return to present', icon: 'history' as IconName, run: () => setReplay(null) }] : []),
      { id: 'theme', group: 'Preferences', label: `Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`, icon: theme === 'dark' ? 'sun' : 'moon', keys: 'T', run: () => setTheme(theme === 'dark' ? 'light' : 'dark') },
      { id: 'focus', group: 'Preferences', label: focusMap ? 'Exit map focus' : 'Focus the atlas', icon: focusMap ? 'collapse' : 'expand', keys: 'F', run: () => { setPage('Observatory'); setFocusMap(f => !f); } },
      { id: 'rules', group: 'Help', label: 'Field notes & world rules', icon: 'book', run: () => setRules(true) },
      { id: 'keys', group: 'Help', label: 'Keyboard shortcuts', icon: 'keyboard', keys: '?', run: () => setShortcuts(true) },
    );
    if (world) {
      Object.values(world.agents).forEach(a => list.push({ id: `agent-${a.id}`, group: 'Inhabitants', label: a.name, hint: `${world.settlements[a.home]?.name ?? a.home} · ${a.role} · ${a.status}`, icon: 'users', run: () => { setSelected(a.id); if (page !== 'Inhabitants') setPage('Observatory'); } }));
      artifacts.slice(0, 30).forEach((a, i) => list.push({ id: `art-${a.id}`, group: 'Procedures', label: `Procedure ${String(artifacts.length - i).padStart(2, '0')} · ${a.status}`, hint: `${nameOf(world, a.creator)} · tick ${a.created_tick} · ${short(a.id)}`, icon: 'procedure', run: () => setArtifact(a.id) }));
    }
    return list;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [world, status?.running, disabled, theme, focusMap, historical, busy, page]);

  const statSeries = (k: keyof Sample) => series.map(s => s[k]);
  const delta = (k: keyof Sample) => series.length > 1 ? series[series.length - 1][k] - series[0][k] : null;
  const span = series.length > 1 ? series[series.length - 1].tick - series[0].tick : 0;

  const labCounts = artifacts.reduce<Record<string, number>>((m, a) => { m[a.status] = (m[a.status] ?? 0) + 1; return m; }, {});
  const labList = artifacts.map((a, i) => ({ a, n: artifacts.length - i }))
    .filter(({ a }) => labFilter === 'all' || a.status === labFilter)
    .filter(({ a }) => !labQuery || `${world ? nameOf(world, a.creator) : ''} ${a.id} ${a.status}`.toLowerCase().includes(labQuery.toLowerCase()))
    .sort((x, y) => labSort === 'saving' ? (savingOf(y.a) ?? -9) - (savingOf(x.a) ?? -9) : labSort === 'adopted' ? y.a.adopters.length - x.a.adopters.length : 0);
  const people = world ? Object.values(world.agents)
    .filter(a => homeFilter === 'all' || (homeFilter === 'retired' ? a.status !== 'active' : a.home === homeFilter))
    .filter(a => !peopleQuery || `${a.name} ${a.role}`.toLowerCase().includes(peopleQuery.toLowerCase()))
    .sort((x, y) => Number(x.status === 'retired') - Number(y.status === 'retired') || x.id.localeCompare(y.id)) : [];

  return <div className={`shell ${focusMap && page === 'Observatory' ? 'focus-map' : ''}`}>
    <a className="skip-link" href="#main">Skip to content</a>
    <aside className="sidebar">
      <a className="brand" href="#" onClick={e => { e.preventDefault(); setPage('Observatory'); }}><img src="/genesis.svg" alt=""/><span>GENESIS<small>WORLD LABORATORY</small></span></a>
      <button className="search-trigger" onClick={() => setPalette(true)}><Icon name="search" size={15}/><span>Search or jump to…</span><kbd>{modKey} K</kbd></button>
      <div className="side-label">WORKSPACE <span>01</span></div>
      <nav aria-label="Main navigation">{pages.map((p, i) => <button key={p.name} className={page === p.name ? 'nav-item active' : 'nav-item'} aria-current={page === p.name ? 'page' : undefined} onClick={() => setPage(p.name)}><span className="nav-icon"><Icon name={p.icon} size={16}/></span><span>{p.name}</span>{p.name === 'Invention lab' && artifacts.length > 0 ? <span className="nav-count">{artifacts.length}</span> : <kbd className="nav-key">{i + 1}</kbd>}</button>)}</nav>
      <div className="side-world">
        <div className="side-world-top"><span className="eyebrow">CURRENT WORLD</span><span className={`live-chip ${statusClass}`}><span className={`dot ${statusClass}`}/>{statusLabel}</span></div>
        <div className="side-world-body"><div className="ring-wrap"><ProgressRing value={world?.tick ?? 0} max={world?.config.max_ticks ?? 300}/><span>{Math.round(progress)}%</span></div><div><strong>The First Valley</strong><p>Tick {world?.tick ?? 0} of {world?.config.max_ticks ?? '—'}</p></div></div>
        <div className="side-world-tags"><span className="pill small">SEED {world?.config.seed ?? '—'}</span><span className={`pill small ${world?.config.sharing ? 'green' : 'gold'}`}>{world?.config.sharing ? 'SHARING' : 'RESTRICTED'}</span></div>
      </div>
      <div className="side-bottom"><button className="quiet" onClick={() => setRules(true)}><span><Icon name="book" size={15}/> Field notes & rules</span><Icon name="arrow" size={14}/></button><button className="quiet" onClick={() => setShortcuts(true)}><span><Icon name="keyboard" size={15}/> Keyboard shortcuts</span><kbd>?</kbd></button><div className="local-indicator"><span className={`dot ${online ? '' : 'off'}`}/><span>{online ? 'Running on your machine' : 'Connecting to local engine'}<small>No live model calls · $0 API cost</small></span></div><div className="version">FOUNDATION RELEASE <span>v{status?.engine ?? '0.2'}</span></div></div>
    </aside>
    <main id="main">
      <header className="topbar"><div className="breadcrumb">Workspace <span>/</span> The First Valley <span>/</span> <strong>{page}</strong></div><div className="top-actions">
        {world && <span className={`top-status ${statusClass}`}><span className={`dot ${statusClass}`}/>{statusLabel}<b>T{String(world.tick).padStart(4, '0')}</b></span>}
        <button className="icon-button mobile-only" aria-label="Search" onClick={() => setPalette(true)}><Icon name="search"/></button>
        <span className="local-badge"><span className="dot"/> LOCAL SIMULATION</span>
        <button className="icon-button" aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`} title="Toggle theme (T)" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}><Icon name={theme === 'dark' ? 'sun' : 'moon'}/></button>
        <button className="button small primary" onClick={() => setNewWorld(true)}><Icon name="plus" size={14}/> New world</button></div></header>
      <div className="content">
        <section className="page-heading"><div><div className="eyebrow">PROJECT GENESIS <span className="slash">/</span> {pages.find(p => p.name === page)?.hint}</div><h1>{titles[page]}</h1><p>A persistent world. Executable ideas. Evidence you can follow.</p></div>
          <div className="heading-meta"><span className={`pill ${world?.config.sharing ? 'green' : 'gold'}`}><Icon name={world?.config.sharing ? 'share' : 'x'} size={13}/>{world?.config.sharing ? 'Knowledge sharing on' : 'Knowledge sharing restricted'}</span><small>{world?.config.controller === 'search' ? 'Bounded search + deterministic agents' : 'Deterministic baseline only'}</small>
            {world && <div className="run-progress" title={`${world.tick} of ${world.config.max_ticks} ticks`}><div className="run-progress-bar"><i style={{ width: `${progress}%` }}/></div><span>{world.tick} / {world.config.max_ticks} ticks</span></div>}</div></section>
        {error && <div className="alert" role="alert"><Icon name="alert" size={16}/><span>{error}</span><button onClick={() => { setError(''); void refresh(); }}>Retry / dismiss</button></div>}
        {status?.error && <div className="alert" role="alert"><Icon name="alert" size={16}/>Engine paused: {status.error}</div>}
        {!activeRun && runId && status && <div className="replay-banner"><Icon name="info" size={16}/>Another viewer selected a different world. <button onClick={() => { setRunId(status.run_id); setReplay(null); }}>Follow active world</button></div>}
        {readOnly && <div className="replay-banner"><Icon name="info" size={16}/>This run was written by engine {currentRun?.manifest.engine_version}. Its history is preserved read-only; create a new world to continue simulating.</div>}
        {world && world.config.removal && world.config.removal !== 'none' && <div className="removal-banner"><span className="eyebrow">LIFECYCLE SCENARIO</span>{removalRecord ? <span>Tick {removalRecord.tick}: {removalRecord.removed.length ? `${removalRecord.removed.map(id => nameOf(world, id)).join(' & ')} retired (${removalRecord.policy === 'creators' ? 'procedure creators' : 'matched ordinary workers; the procedure creators remain active'})` : removalRecord.note}.{(removalRecord.successors ?? []).length > 0 && <> Successors: {removalRecord.successors!.map(x => `${x.name} (${x.policy === 'library' ? 'library access' : x.policy === 'none' ? 'no library access' : 'direct-transfer control'})`).join(', ')}.</>} Post-removal window: ticks {removalRecord.tick + 1}–{world.tick} · production energy per alloy in window: <b>{world.metrics.produced_after_removal ? ((world.metrics.production_energy_after_removal ?? 0) / world.metrics.produced_after_removal).toFixed(2) : 'unavailable (no production yet)'}</b>{removalRecord.policy === 'creators' && <> · procedure uses by others since creators left: <b>{world.metrics.uses_after_creator_removal ?? 0}</b></>}</span> : <span>{world.config.removal === 'creators' ? 'Verified-procedure creators' : 'Matched ordinary workers'} will retire at tick {world.config.removal_tick}{world.config.succession === 'fresh' ? `, replaced by fresh ${world.config.successor_role ?? 'producer'}s with ${world.config.successor_access === 'none' ? 'no library access' : world.config.successor_access === 'direct' ? 'a direct-transfer package (control)' : 'library access'}` : ''}. Their inventory moves to withdrawable settlement storage.</span>}{world.config.invention === 'frozen' && <span className="pill small gold">INVENTION FROZEN</span>}</div>}
        {historical && <div className="replay-banner"><Icon name="history" size={16}/>REPLAY · Tick {replay} · verified committed state <button onClick={() => setReplay(null)}>Return to present ↗</button></div>}
        {!world || !data ? <div className="empty loading"><span className="spinner"/><h2>Connecting to your world</h2><p>Start the local engine with <code>python -m genesis.cli serve</code>.</p><button className="button" onClick={() => void refresh()}>Reconnect</button></div> : <>
          <section className="stats" aria-label="World metrics">
            <Stat label="Active inhabitants" value={`${activeCount}`} unit={`/ ${Object.keys(world.agents).length}`} detail="Across 2 settlements" icon="users" tone="teal" values={statSeries('active')} delta={delta('active')} span={span}/>
            <Stat label="Alloy produced" value={String(world.metrics.produced)} unit="units" detail={`${world.metrics.produced ? (world.metrics.production_energy / world.metrics.produced).toFixed(2) : '—'} production energy per alloy (travel, search & learning excluded)`} icon="alloy" tone="gold" values={statSeries('produced')} delta={delta('produced')} span={span}/>
            <Stat label="Current procedures" value={String(artifacts.filter(a => a.status === 'verified' || a.status === 'admitted').length).padStart(2, '0')} detail={`${world.metrics.revisions_verified ?? 0} verified revisions · ${artifacts.length} candidates proposed`} icon="procedure" tone="green" values={statSeries('procedures')} delta={delta('procedures')} span={span}/>
            <Stat label="Independent adoptions" value={String(world.metrics.adoptions).padStart(2, '0')} detail="Recipients with a measured energy saving" icon="share" tone="teal" values={statSeries('adoptions')} delta={delta('adoptions')} span={span}/>
          </section>
          <div className="page-enter" key={page}>
          {page === 'Observatory' && <>
            <div className="observatory-grid">
              <section className="panel atlas-panel"><div className="panel-header"><div><span className="eyebrow">LIVE ATLAS</span><h2>The First Valley <span className="subtle">/ 01</span></h2></div><div className="header-tools"><span className={`pill small ${statusClass === '' ? 'green' : ''}`}><span className={`dot ${statusClass} ${running ? 'pulse' : ''}`}/>{statusLabel}</span><button className="icon-button" aria-pressed={focusMap} aria-label={focusMap ? 'Exit map focus' : 'Focus the atlas'} title={`${focusMap ? 'Exit focus' : 'Focus the atlas'} (F)`} onClick={() => setFocusMap(f => !f)}><Icon name={focusMap ? 'collapse' : 'expand'}/></button></div></div>
                <div className="atlas-wrap"><Atlas world={world} selected={selected} onSelect={setSelected} theme={theme}/><div className="atlas-caption">A designed world, an observable history.</div></div>
                <div className="atlas-legend"><span><i className="legend-dot hearth"/>Hearth</span><span><i className="legend-dot haven"/>Haven</span><span><i className="legend-diamond"/>Ore</span><span><i className="legend-leaf"/>Food</span><span><i className="legend-ring"/>Energy ring</span><span className="legend-note">Hover to preview · click to inspect</span></div>
                <div className="transport">
                  <div className="transport-buttons"><button aria-label={status?.running ? 'Pause simulation' : 'Run simulation'} title={`${status?.running ? 'Pause' : 'Run'} (Space)`} className={`play ${running ? 'is-running' : ''}`} disabled={disabled} onClick={() => void control(status?.running ? 'pause' : 'run')}><Icon name={status?.running ? 'pause' : 'play'} size={18}/></button><button className="step" aria-label="Step one tick" title="Advance one committed tick (.)" disabled={disabled || status?.running} onClick={() => void control('step')}><Icon name="step" size={16}/></button><span className="transport-divider"/>
                    <div className="speed-group" role="radiogroup" aria-label="Simulation speed">{[1, 2, 5, 10].map(s => <button key={s} role="radio" aria-checked={(status?.speed ?? 2) === s} className={(status?.speed ?? 2) === s ? 'on' : ''} disabled={disabled} onClick={() => void control('speed', { speed: s })}>{s}×</button>)}</div>
                    <span className="small-text transport-telemetry" title="The selected speed is a target; the engine may achieve less" aria-live="polite">{status?.running ? `achieved ${status.achieved_ticks_per_second ?? '…'}/s${status.last_step_ms ? ` · step ${status.last_step_ms} ms` : ''}${status.lag_seconds ? ` · lag ${status.lag_seconds.toFixed(1)} s` : ''}` : `${activeCount} active / ${world.config.population} base`}</span></div>
                  <div className="tick"><span>TICK</span><strong>{String(world.tick).padStart(4, '0')}</strong><small>/ {world.config.max_ticks}</small></div><button className="icon-button" aria-label="Save checkpoint" title="Save checkpoint" disabled={busy || historical} onClick={() => void saveCheckpoint()}><Icon name="save"/></button></div>
                <div className="tick-track" aria-hidden="true"><i style={{ width: `${progress}%` }}/>{data.checkpoints.map(cp => <b key={cp.tick} style={{ left: `${Math.min(100, cp.tick / world.config.max_ticks * 100)}%` }} title={`Checkpoint · tick ${cp.tick}`}/>)}</div>
              </section>
              {agent && !focusMap && <AgentInspector agent={agent} world={world} select={setSelected} onArtifact={setArtifact} onEvent={setEvent}/>}
            </div>
            <div className="lower-grid"><section className="panel timeline"><div className="panel-header"><div><span className="eyebrow">COMMITTED HISTORY</span><h2>From the world</h2></div><FilterSelect value={filter} onChange={setFilter} label="Event filter"/></div><EventList events={events.slice(0, 6)} world={world} onSelect={setEvent} onShowAll={filter !== 'all' ? () => setFilter('all') : undefined}/><div className="panel-foot">Latest 100 events · {world.metrics.accepted} accepted / {world.metrics.rejected} rejected <button onClick={() => setPage('Archive')}>Open archive <Icon name="arrow" size={13}/></button></div></section>
              <section className="panel research-note"><span className="eyebrow">THE CENTRAL QUESTION</span><span className="note-symbol"><Icon name="spark" size={22}/></span><h2>Can knowledge outlive<br/>its inventor?</h2><p>The first experiment asks whether sharing verified procedures improves collective production.</p><div className="note-line"/><span className="small-text">Designed mechanics. Bounded search.<br/>No claims of emergent intelligence.</span><button className="text-button" onClick={() => setPage('Experiments')}>Explore the experiment <Icon name="arrowRight" size={14}/></button></section></div>
            <RetentionPanel world={world} onArtifact={setArtifact}/>
            <SessionsPanel world={world}/>
            <EvidenceTrail world={world} onArtifact={setArtifact}/>
            <CohortHistory world={world} onArtifact={setArtifact}/>
            {(data as unknown as { model_enabled?: boolean }).model_enabled && <ModelPanel runId={runId} tick={world.tick}/>}
            {world.config.task === 'workshop-1' && <><SearchPanel world={world} diagnostics={(data as unknown as { diagnostics?: Record<string, unknown>[] }).diagnostics ?? []}/><ComponentGraph world={world} onArtifact={setArtifact}/><GenerationsPanel world={world}/><FrozenClosures world={world}/></>}
            <SettlementStores world={world}/>
          </>}
          {page === 'Inhabitants' && <><div className="section-intro"><h2>Meet the inhabitants <span className="count">{Object.keys(world.agents).length}</span></h2><p>Identities persist across restarts. Each controller sees only its own state, nearby sites, and accessible knowledge.</p></div>
            <div className="toolbar"><Segmented value={homeFilter} onChange={setHomeFilter} label="Filter inhabitants" options={[{ value: 'all', label: 'Everyone', count: Object.keys(world.agents).length }, ...Object.values(world.settlements).map(s => ({ value: s.id, label: s.name, count: Object.values(world.agents).filter(a => a.home === s.id).length })), ...(Object.values(world.agents).some(a => a.status !== 'active') ? [{ value: 'retired', label: 'Retired', count: Object.values(world.agents).filter(a => a.status !== 'active').length }] : [])]}/><SearchBox value={peopleQuery} onChange={setPeopleQuery} placeholder="Find by name or role"/></div>
            <div className="inhabitants-layout"><div className="agent-grid">{people.length ? people.map(a => <button className={`agent-card ${selected === a.id ? 'chosen' : ''} ${a.home}`} key={a.id} onClick={() => setSelected(a.id)}><div className="agent-card-top"><span className={`avatar ${a.home}`}>{a.name[0]}</span><span className={`pill small ${a.status === 'active' ? 'green' : 'muted'}`}>{a.status}</span></div><h2>{a.name} <span>#{a.id.slice(1)}</span></h2>{a.predecessor && <small className="succession-tag">successor of {nameOf(world, a.predecessor)}</small>}{a.successor && <small className="succession-tag">succeeded by {nameOf(world, a.successor)}</small>}<p>{world.settlements[a.home].name} · {a.role}</p><div className="energy"><span>Energy</span><b>{a.energy}/40</b></div><div className="meter"><i className={a.energy < 10 ? 'low' : a.energy < 20 ? 'mid' : ''} style={{ width: `${a.energy / 40 * 100}%` }}/></div><div className="mini-inventory"><span><Icon name="food" size={12}/>{a.inventory.food}</span><span><Icon name="ore" size={12}/>{a.inventory.ore}</span><span><Icon name="alloy" size={12}/>{a.inventory.alloy}</span></div><div className="card-footer"><span>{a.known.length} known procedures</span><span>{a.memories.length} memories</span></div></button>) : <div className="panel empty"><Icon name="users" size={28}/><h2>No inhabitants match</h2><p>Try another settlement or clear the search.</p></div>}</div>{agent && <AgentInspector agent={agent} world={world} select={setSelected} onArtifact={setArtifact} onEvent={setEvent}/>}</div></>}
          {page === 'Invention lab' && <><div className="section-intro"><h2>The procedure collection <span className="count">{artifacts.length}</span></h2><p>Immutable programs generated during this run. A revision is accepted only if it beats its parent on the same independent evaluation; verification covers only the documented phase-conversion task.</p></div><div className="protocol-strip">{['Generate candidate', 'Test actual costs', 'Revise & beat parent', 'Copy & execute', 'Measure adoption'].map((s, i) => <React.Fragment key={s}>{i > 0 && <i><Icon name="arrowRight" size={13}/></i>}<span><b>{String(i + 1).padStart(2, '0')}</b>{s}</span></React.Fragment>)}</div>
            {artifacts.length > 0 && <div className="toolbar"><Segmented value={labFilter} onChange={setLabFilter} label="Filter procedures by status" options={[{ value: 'all', label: 'All', count: artifacts.length }, ...Object.keys(labCounts).sort().map(s => ({ value: s, label: words(s).replace(/^./, c => c.toUpperCase()), count: labCounts[s], tone: statusTone(s) }))]}/><div className="toolbar-right"><SearchBox value={labQuery} onChange={setLabQuery} placeholder="Creator or id"/><label className="sort"><Icon name="filter" size={14}/><select aria-label="Sort procedures" value={labSort} onChange={e => setLabSort(e.target.value as typeof labSort)}><option value="newest">Newest first</option><option value="saving">Largest saving</option><option value="adopted">Most adopted</option></select></label></div></div>}
            {!artifacts.length ? <div className="panel empty"><span className="large-symbol"><Icon name="procedure" size={34}/></span><h2>No procedures yet</h2><p>{world.config.controller === 'baseline' ? 'This is a behavioral baseline. It does not search for programs.' : 'Advance the world. Researchers will generate candidates within their search budgets.'}</p></div> : !labList.length ? <div className="panel empty"><Icon name="filter" size={28}/><h2>Nothing matches these filters</h2><button className="text-button" onClick={() => { setLabFilter('all'); setLabQuery(''); }}>Clear filters</button></div> : <div className="artifact-grid">{labList.map(({ a, n }) => { const saving = a.evaluation ? Math.round((1 - a.evaluation.energy / a.evaluation.baseline_energy) * 100) : null; return <button className={`artifact-card tone-${statusTone(a.status)}`} key={a.id} onClick={() => setArtifact(a.id)}><div className="artifact-top"><span className="artifact-icon"><Icon name="procedure" size={17}/></span><span className={`pill small ${statusTone(a.status)}`}>{a.status}</span></div><span className="eyebrow">{a.parent ? `GENERATION ${a.generation} · REVISES ${short(a.parent)}` : 'ORIGINAL CANDIDATE'}</span><h2>Procedure {String(n).padStart(2, '0')}</h2><p>Proposed by {nameOf(world, a.creator)} · Tick {a.created_tick}</p><div className="efficiency">{a.task === 'workshop-1' ? <><strong>{a.validation?.score?.toFixed(2) ?? a.development?.score?.toFixed(2) ?? '—'}</strong><span>{a.validation ? `validation cost per alloy (baseline ${a.validation.baseline_score?.toFixed(2)})` : a.development ? `development cost per alloy (baseline ${a.development.baseline_score?.toFixed(2)})` : a.kind === 'component' ? 'component (used by workflows)' : 'awaiting development test'}</span></> : a.evaluation && saving !== null ? <><strong className={saving < 0 ? 'negative' : ''}>{saving < 0 ? '+' : ''}{Math.abs(saving)}%</strong><span>{saving < 0 ? 'more energy than baseline' : 'evaluation energy saving'}</span></> : <><strong>—</strong><span>awaiting evaluation</span></>}</div>{a.evaluation && <div className="energy-compare" title={`${a.evaluation.energy} candidate vs ${a.evaluation.baseline_energy} baseline energy`}><div><span>Candidate</span><div className="bar"><i className={a.evaluation.energy > a.evaluation.baseline_energy ? 'worse' : ''} style={{ width: `${Math.min(100, a.evaluation.energy / Math.max(a.evaluation.energy, a.evaluation.baseline_energy) * 100)}%` }}/></div><b>{a.evaluation.energy}</b></div><div><span>Baseline</span><div className="bar"><i className="base" style={{ width: `${Math.min(100, a.evaluation.baseline_energy / Math.max(a.evaluation.energy, a.evaluation.baseline_energy) * 100)}%` }}/></div><b>{a.evaluation.baseline_energy}</b></div></div>}{a.evaluation?.failures?.length ? <p className="failure-line">{a.evaluation.failures[0]}</p> : null}<div className="card-footer"><span>{a.adopters.length} independent adoption{a.adopters.length === 1 ? '' : 's'}</span><span className="card-link">Inspect evidence <Icon name="arrow" size={12}/></span></div></button>; })}</div>}</>}
          {page === 'Experiments' && <ExperimentsPage>
            <section id="exp-overview" className="exp-section"><div className="section-intro"><h2>Two kinds of experiment</h2><p>The <b>inheritance diagnostic</b> is the controlled test: matched forks from one checkpoint, with only the successors' knowledge policy varied. The <b>whole-run comparison</b> is descriptive. All numbers come from the independent event reducer.</p></div></section>
            <section id="exp-m5c" className="exp-section"><div className="section-intro"><span className="milestone-tag">v0.5.2</span><h2>M5c · paired diverse worlds and admission panels</h2><p>A bounded study on a frozen manifest of paired worlds with distinct hidden parameters: fixed admission cases versus cohort-specific admission panels, for two fixed search policies under preserved knowledge, plus leave-one-out tests of the allocation bundle if the declared budget allowed. Final picks are chosen on one shared selection panel and scored on fresh sealed-4 cases after every run closed.</p></div><Milestone5cReports m5c={m5c}/></section>
            <section id="exp-m5b" className="exp-section"><div className="section-intro"><span className="milestone-tag">v0.5.1</span><h2>M5b · repairs, allocation and mentorship</h2><p>Three defects found after v0.5.0 are repaired and shown on minimal reproductions; v0.5.0's results stay as published, labelled as run with those defects. A prospective allocation experiment and a mentorship experiment ran under a protocol frozen before evaluation, with fresh sealed-3 cases. Every paired comparison shows its expected, eligible and missing worlds.</p></div><Milestone5bReports m5b={m5b}/></section>
            <section id="exp-m5" className="exp-section"><div className="section-intro"><span className="milestone-tag">v0.5.0</span><h2>Milestone 5 · search policies and overlapping generations</h2><p>Experiment P compares the v0.4 search policy with beam search under the same per-lifetime credit pool, with and without access to earlier cohorts' work. Experiment T compares library access, teaching only, and neither, with successor cohorts arriving 30 ticks before their seniors retire. Final scores use a fresh sealed set committed before any evaluation run.</p></div><Milestone5Reports m5={m5}/></section>
            <section id="exp-m4" className="exp-section"><div className="section-intro"><span className="milestone-tag">v0.4.0</span><h2>Milestone 4 · teaching and cumulative cohorts</h2><p>Experiment A compares how fresh successors acquire a workshop procedure. Experiment B asks whether preserved knowledge builds across scheduled cohorts. Sealed scores were computed after each run closed, for artifacts frozen by validation evidence.</p></div>{m4.teaching ? <TeachingReport report={m4.teaching}/> : <div className="panel empty"><h2>Experiment A not generated</h2><code>python tools/generate_evidence_m4.py</code></div>}{m4.cumulative ? <CumulativeReport report={m4.cumulative} sealed={m4.sealed}/> : <div className="panel empty"><h2>Experiment B not generated</h2><code>python tools/generate_evidence_m4.py</code></div>}</section>
            <section id="exp-m3" className="exp-section"><div className="section-intro"><span className="milestone-tag muted">v0.3.0</span><h2>Milestone 3 · phase-1 task (historical)</h2></div><Experiments comparison={comparison} inheritance={inheritance} twenty={twenty}/></section>
          </ExperimentsPage>}
          {page === 'Archive' && <><div className="archive-grid"><section className="panel padded"><span className="eyebrow">RUN LIBRARY</span><h2>Pick a history</h2><label className="field">Stored world<select value={runId} onChange={e => { const id = e.target.value; void perform(async () => { const s = await api<Status>('/control', { operation: 'select', run_id: id }); setStatus(s); setRunId(id); setReplay(null); setHistoryTick(0); }); }}>{runs.map(r => <option value={r.id} key={r.id}>Seed {r.manifest.config.seed} · {r.manifest.config.sharing ? 'sharing' : 'restricted'}{r.manifest.config.removal && r.manifest.config.removal !== 'none' ? ` · remove ${r.manifest.config.removal}` : ''} · {r.tick} ticks · {short(r.id)}{r.compatible ? '' : ` · read-only v${r.manifest.engine_version}`}</option>)}</select></label><div className="facts"><span>Run identity<b className="mono">{runId}</b></span><span>State fingerprint<b className="mono">{short(data.hash)}…</b></span><span>Parent run<b>{currentRun?.manifest.parent ? `${short(currentRun.manifest.parent.run_id)} / tick ${currentRun.manifest.parent.tick}` : 'Fresh origin'}</b></span><span>Recorded event bytes<b>{((data.telemetry.bytes ?? 0) / 1024 / 1024).toFixed(2)} MB</b></span></div><a className="button full" href={`/api/runs/${runId}/export`}><Icon name="download" size={15}/> Export complete run</a></section>
            <section className="panel padded"><span className="eyebrow">REPLAY & CONTINUATION</span><h2>Return to a committed moment</h2><p>Replay reads recorded transitions. Forking creates a separate continuation and preserves the original history.</p><label className="field">Tick to inspect <input aria-label="Replay tick" type="number" min={currentRun?.manifest.origin_tick ?? 0} max={maxTick} value={historyTick} onChange={e => setHistoryTick(Number(e.target.value))}/></label>
              <div className="scrubber"><input aria-label="History position" type="range" min={currentRun?.manifest.origin_tick ?? 0} max={maxTick} value={historyTick} onChange={e => setHistoryTick(Number(e.target.value))}/><div className="scrubber-marks" aria-hidden="true">{data.checkpoints.map(cp => { const o = currentRun?.manifest.origin_tick ?? 0; return <i key={cp.tick} style={{ left: `${maxTick > o ? (cp.tick - o) / (maxTick - o) * 100 : 0}%` }}/>; })}</div><div className="scrubber-scale"><span>T{currentRun?.manifest.origin_tick ?? 0}</span><span>T{maxTick}</span></div></div>
              <div className="button-row"><button className="button primary" disabled={busy || historyTick > maxTick || historyTick < (currentRun?.manifest.origin_tick ?? 0)} onClick={() => void inspectHistory(historyTick)}><Icon name="eye" size={15}/> Inspect tick {historyTick}</button><button className="button" disabled={busy || readOnly} onClick={() => void perform(async () => { const s = await api<Status>(`/runs/${runId}/fork`, { tick: historical ? replay : world.tick }); setRunId(s.run_id); setStatus(s); setReplay(null); setNotice('Created a separate continuation from the displayed state.'); })}><Icon name="fork" size={15}/> Fork displayed state</button></div><div className="checkpoint-list"><h3>Saved checkpoints <span>{data.checkpoints.length}</span></h3>{data.checkpoints.map(cp => <button key={cp.tick} onClick={() => void inspectHistory(cp.tick)}><span><Icon name="save" size={14}/> Tick {cp.tick}</span><small>{cp.label} · {short(cp.state_hash)}</small><Icon name="arrow" size={13}/></button>)}</div><button className="text-button" disabled={historical || busy} onClick={() => void saveCheckpoint()}><Icon name="plus" size={14}/> Save present checkpoint</button></section></div>
            <section className="panel timeline"><div className="panel-header"><div><span className="eyebrow">EVENT EVIDENCE</span><h2>Latest committed events</h2></div><FilterSelect value={filter} onChange={setFilter} label="Archive event filter"/></div><EventList events={events} world={world} onSelect={setEvent} onShowAll={filter !== 'all' ? () => setFilter('all') : undefined}/></section></>}
          </div>
          <footer className="content-footer"><span><span className="dot"/> Authoritative state · tick {world.tick} · {short(data.hash)}</span><span>{data.telemetry.avg_ms ? `${data.telemetry.avg_ms.toFixed(1)} ms average pre-commit tick` : 'Waiting for first tick'} <span className="slash">/</span> No model calls</span></footer>
        </>}
      </div>
    </main>
    <nav className="mobile-tabs" aria-label="Main navigation (mobile)">{pages.map(p => <button key={p.name} className={page === p.name ? 'active' : ''} aria-current={page === p.name ? 'page' : undefined} onClick={() => setPage(p.name)}><Icon name={p.icon} size={19}/><span>{p.name === 'Invention lab' ? 'Lab' : p.name}</span></button>)}</nav>
    {notice && <div className="toast" role="status"><span className="toast-icon"><Icon name="check" size={14}/></span><span>{notice}</span><button aria-label="Dismiss" onClick={() => setNotice('')}><Icon name="x" size={14}/></button><i className="toast-timer"/></div>}
    <CommandPalette open={palette} commands={commands} onClose={() => setPalette(false)}/>
    {shortcuts && <Modal title="Keyboard shortcuts" onClose={() => setShortcuts(false)}><div className="shortcut-grid">{([[`${modKey} K`, 'Open command palette'], ['/', 'Search'], ['1 – 5', 'Switch page'], ['Space', 'Run / pause (Observatory)'], ['.', 'Step one tick'], ['F', 'Focus the atlas'], ['T', 'Toggle theme'], ['N', 'New world'], ['?', 'This help'], ['Esc', 'Close dialogs']] as const).map(([k, d]) => <div key={k}><kbd>{k}</kbd><span>{d}</span></div>)}</div></Modal>}
    {newWorld && <Modal title="Begin a new world" onClose={() => setNewWorld(false)}><p>A fresh eight-inhabitant world starts paused, 300 ticks long. Your existing runs stay in the archive.</p><form onSubmit={e => { e.preventDefault(); void perform(async () => { const cfg = { seed, sharing, controller: mode, removal, removal_tick: removalTick, succession: succession && removal !== 'none' ? 'fresh' : 'none', successor_access: heirAccess, task, teaching: teachingOn, ...(task === 'workshop-1' ? { ore_per_site: 900 } : {}), ...(cohortsOn ? { lifecycle: 'cohorts', cohort_ticks: 60, cohort_count: 3, ...(v05 ? { cohort_overlap: 30 } : {}) } : {}), ...(v05 && task === 'workshop-1' ? { search_policy: 'beam', budget_unit: 'credits', search_budget: 48, teaching_policy: 'package' } : {}) }; const s = fixtureModel ? await api<Status>('/model-runs', { config: cfg, agents: ['a01'] }) : await api<Status>('/runs', cfg); setRunId(s.run_id); setStatus(s); setReplay(null); setSelected('a00'); setNewWorld(false); setPage('Observatory'); setNotice('Fresh world created. Press play to begin.'); }); }}>
      <fieldset className="form-section"><legend>World</legend>
        <div className="field-row"><label className="field">World seed<div className="input-with-button"><input type="number" min="0" max="2147483647" required value={seed} onChange={e => setSeed(Number(e.target.value))}/><button type="button" className="icon-button" title="Random seed" aria-label="Random seed" onClick={() => setSeed(Math.floor(Math.random() * 100000))}><Icon name="spark" size={15}/></button></div></label>
          <label className="field">Controller mode<select value={mode} onChange={e => setMode(e.target.value as 'search' | 'baseline')}><option value="search">Bounded search + deterministic agents</option><option value="baseline">Deterministic behavioral baseline</option></select></label></div>
        <label className="field">Task family<select value={task} onChange={e => setTask(e.target.value as 'phase-1' | 'workshop-1')}><option value="phase-1">phase-1 (legacy 16-program task)</option><option value="workshop-1">workshop-1 (multi-stage batch workflow)</option></select></label>
        <label className="check-field"><input type="checkbox" checked={sharing} onChange={e => setSharing(e.target.checked)}/><span>Allow verified procedure sharing<small>Material trade remains available in both conditions.</small></span></label></fieldset>
      <fieldset className="form-section"><legend>Lifecycle</legend>
        <div className="field-row"><label className="field">Lifecycle removal<select value={removal} onChange={e => setRemoval(e.target.value as Removal)}><option value="none">None</option><option value="creators">Retire procedure creators</option><option value="matched">Retire matched non-creators (control)</option></select></label><label className="field">At tick<input type="number" min="1" max="299" disabled={removal === 'none'} value={removalTick} onChange={e => setRemovalTick(Number(e.target.value))}/></label></div>
        <div className="field-row"><label className="check-field"><input type="checkbox" disabled={removal === 'none'} checked={succession} onChange={e => setSuccession(e.target.checked)}/><span>Replace retirees with fresh successors<small>New identities with no inherited memories.</small></span></label><label className="field">Successor knowledge<select disabled={removal === 'none' || !succession} value={heirAccess} onChange={e => setHeirAccess(e.target.value as 'library' | 'none' | 'direct')}><option value="library">Settlement library access</option><option value="none">No library access</option><option value="direct">Direct transfer (debug control)</option></select></label></div>
        <label className="check-field"><input type="checkbox" checked={cohortsOn} onChange={e => setCohortsOn(e.target.checked)}/><span>Scheduled cohorts (3 × 60 ticks)<small>Every 60 ticks the whole cohort retires and an identical fresh cohort joins.</small></span></label></fieldset>
      <fieldset className="form-section"><legend>Learning & models</legend>
        <label className="check-field"><input type="checkbox" checked={teachingOn} onChange={e => setTeachingOn(e.target.checked)}/><span>Enable teaching sessions<small>Costly lessons with practice and assessment; adds the request_lesson message.</small></span></label>
        <label className="check-field"><input type="checkbox" disabled={task !== 'workshop-1'} checked={v05} onChange={e => setV05(e.target.checked)}/><span>v0.5 search and mentorship<small>Beam search with components, 48 shared search credits, dependency-aware lessons, and (with cohorts) a 30-tick overlap. Requires workshop-1.</small></span></label>
        <label className="check-field"><input type="checkbox" checked={fixtureModel} onChange={e => setFixtureModel(e.target.checked)}/><span>Fixture model inhabitant (a01)<small>Scripted responses through the model-controller pipeline; no provider or network is used. Not a real model.</small></span></label></fieldset>
      <button className="button primary full" disabled={busy}>Create world <Icon name="arrowRight" size={15}/></button></form></Modal>}
    {chosen && world && <Modal title="Procedure evidence" onClose={() => setArtifact(null)} wide><ArtifactEvidence artifact={chosen} world={world}/></Modal>}
    {event && world && <Modal title={eventText(event, world).title} onClose={() => setEvent(null)}><span className="pill small">COMMITTED TICK {event.tick}</span><p>{eventText(event, world).detail}</p><pre>{JSON.stringify(event, null, 2)}</pre>{typeof event.result?.artifact === 'string' && <button className="button" onClick={() => { setArtifact(event.result!.artifact as string); setEvent(null); }}>Inspect procedure evidence <Icon name="arrow" size={14}/></button>}</Modal>}
    {rules && <Modal title="Field notes & world rules" onClose={() => setRules(false)}><p>GENESIS is an offline simulation laboratory. These are designed affordances and deterministic policies, not a claim of autonomous civilization.</p><div className="rule-cards">
      <div><Icon name="bolt" size={18}/><h3>Every action has a cost</h3><p>Adjacent movement costs 1 energy on grass or 2 on forest and hills. Gathering moves up to 4 units from a finite tracked site. Consuming 1 food restores up to 20 energy. All active agents lose 1 energy per tick.</p></div>
      <div><Icon name="ore" size={18}/><h3>Scarcity is explicit</h3><p>Food sites replenish 2 units per tick up to capacity. Ore never replenishes. Production converts 2 ore into 1 alloy, costing 2 or 6 energy depending on the phase and selected mode.</p></div>
      <div><Icon name="procedure" size={18}/><h3>Ideas need evidence</h3><p>A bounded JSON program selects a conversion mode. Verification requires at least 25% energy savings in each evaluation partition and no case worse than the fixed-mode baseline. Adoption requires a logged transmission and a recipient’s measured energy saving.</p></div>
      <div><Icon name="users" size={18}/><h3>Lifecycle removal</h3><p>A scenario can retire the verified-procedure creators, or a matched set of non-creators from the same settlements, at a fixed tick. Retirees stop acting; their inventory moves to settlement storage. This is scheduled lifecycle management, not death or reproduction.</p></div>
    </div><h3>What is still ahead</h3><p>Institutions, succession with new agents, teaching, cumulative revisions, and optional model controllers. No paid calls are implemented in this release.</p><div className="small-text">Observer panels can inspect the world. Controllers receive restricted local observations. Replays never invoke controllers.</div></Modal>}
  </div>;
}

function ExperimentsPage({ children }: { children: React.ReactNode }) {
  const sections = [['exp-overview', 'Overview'], ['exp-m5c', 'M5c · v0.5.2'], ['exp-m5b', 'M5b · v0.5.1'], ['exp-m5', 'M5 · v0.5.0'], ['exp-m4', 'M4 · v0.4.0'], ['exp-m3', 'M3 · v0.3.0']] as const;
  const [current, setCurrent] = useState<string>('exp-overview');
  useEffect(() => {
    const obs = new IntersectionObserver(entries => { const vis = entries.filter(e => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0]; if (vis) setCurrent(vis.target.id); }, { rootMargin: '-120px 0px -60% 0px' });
    sections.forEach(([id]) => { const el = document.getElementById(id); if (el) obs.observe(el); });
    return () => obs.disconnect();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return <><nav className="jump-nav" aria-label="Experiment sections">{sections.map(([id, label]) => <a key={id} href={`#${id}`} className={current === id ? 'on' : ''} onClick={e => { e.preventDefault(); document.getElementById(id)?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }); setCurrent(id); }}>{label}</a>)}</nav>{children}</>;
}

function Segmented({ value, onChange, options, label }: { value: string; onChange: (v: string) => void; options: { value: string; label: string; count?: number; tone?: string }[]; label: string }) {
  return <div className="segmented" role="radiogroup" aria-label={label}>{options.map(o => <button key={o.value} role="radio" aria-checked={value === o.value} className={value === o.value ? 'on' : ''} onClick={() => onChange(o.value)}>{o.tone && <i className={`seg-dot ${o.tone}`}/>}{o.label}{o.count !== undefined && <span>{o.count}</span>}</button>)}</div>;
}

function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return <label className="search-box"><Icon name="search" size={14}/><input type="search" value={value} placeholder={placeholder} aria-label={placeholder} onChange={e => onChange(e.target.value)}/></label>;
}

function FilterSelect({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  return <Segmented value={value} onChange={onChange} label={label} options={[{ value: 'notable', label: 'Notable' }, { value: 'all', label: 'All' }, { value: 'rejected', label: 'Failures' }]}/>;
}

function Stat({ label, value, unit, detail, icon, tone, values, delta, span }: { label: string; value: string; unit?: string; detail: string; icon: IconName; tone: string; values: number[]; delta: number | null; span: number }) {
  return <article className={`stat tone-${tone}`}><div className="stat-label"><span className="stat-icon"><Icon name={icon} size={15}/></span>{label}{delta !== null && delta !== 0 && <span className={`delta-chip ${delta > 0 ? 'up' : 'down'}`} title={`Change over the last ${span} ticks watched`}>{delta > 0 ? '+' : ''}{delta}</span>}</div><div className="stat-row"><div className="stat-number">{value}<small>{unit}</small></div><Sparkline values={values} tone={tone}/></div><div className="stat-detail">{detail}</div></article>;
}

function AgentInspector({ agent: a, world: w, select, onArtifact, onEvent }: { agent: Agent; world: World; select: (id: string) => void; onArtifact: (id: string) => void; onEvent: (e: WorldEvent) => void }) {
  return <section className="panel inspector"><div className="panel-header"><span className="eyebrow">INHABITANT INSPECTOR</span><span className="observer-tag" title="Observer-only view; controllers receive restricted observations"><Icon name="eye" size={12}/> Observer</span></div><div className="profile"><span className={`avatar large ${a.home}`}>{a.name[0]}<i/></span><div><select aria-label="Inspect inhabitant" value={a.id} onChange={e => select(e.target.value)}>{Object.values(w.agents).map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</select><p>{w.settlements[a.home].name} <span>·</span> {a.role}</p></div></div><LineageLinks agent={a} world={w} select={select}/><div className="profile-tags"><span className={`pill small ${a.status === 'active' ? 'green' : 'muted'}`}>{a.status}</span><span className="pill small">{w.tick - a.created_tick} ticks old</span><span className="coordinates"><Icon name="map" size={12}/> {a.x}, {a.y}</span></div><div className="inspector-body"><div className="energy"><span>Energy reserve</span><b>{a.energy}<span> / 40</span></b></div><div className="meter"><i className={a.energy < 10 ? 'low' : a.energy < 20 ? 'mid' : ''} style={{ width: `${a.energy / 40 * 100}%` }}/></div><h3>Inventory</h3><div className="inventory">{(['food', 'ore', 'alloy'] as const).map(r => <div key={r}><span className={`resource-icon ${r}`}><Icon name={r} size={14}/></span><strong>{a.inventory[r]}</strong><small>{r}</small></div>)}</div><div className="inspector-section"><h3>Latest action <span>ACTUAL OUTCOME</span></h3>{a.last_result ? <button className="action-result" onClick={() => onEvent(a.last_result!)}><span className={a.last_result.accepted ? 'result-check' : 'result-reject'}><Icon name={a.last_result.accepted ? 'check' : 'x'} size={12}/></span><span><b>{words(a.last_result.kind ?? 'wait')}</b><small>{a.last_result.accepted ? `Committed tick ${a.last_result.tick}` : a.last_result.reason}</small></span><Icon name="arrow" size={13}/></button> : <p className="small-text">No actions yet. The world is ready to begin.</p>}</div><div className="inspector-section"><h3>Known procedures <span>{a.known.length.toString().padStart(2, '0')}</span></h3>{a.known.length ? a.known.map(id => <button className="knowledge-link" key={id} onClick={() => onArtifact(id)}><span><Icon name="procedure" size={14}/></span><span>Phase procedure · gen {w.artifacts[id]?.generation ?? 0}<small>{short(id)} · {w.artifacts[id]?.status === 'superseded' ? 'superseded' : 'current'} · {w.artifacts[id]?.creator === a.id ? 'created' : 'learned'}{a.used.includes(id) ? ' · executed' : ' · not yet executed'}</small></span><Icon name="arrow" size={13}/></button>) : <p className="small-text">No procedure learned yet.</p>}</div><details className="memory-details"><summary>Local memory & goals <span>{a.memories.length} records</span></summary><p className="small-text">{a.goals.join(' · ')}</p>{a.memories.slice(-5).reverse().map((e, i) => <button key={i} onClick={() => onEvent(e)}>T{e.tick} · {words(e.kind ?? e.type)} {e.accepted ? '✓' : '×'}</button>)}</details></div></section>;
}

function EventList({ events, world, onSelect, onShowAll }: { events: WorldEvent[]; world: World; onSelect: (e: WorldEvent) => void; onShowAll?: () => void }) {
  return <div className="event-list">{events.length ? events.map((e, i) => { const x = eventText(e, world); return <button className="event-row" key={`${e.tick}-${e.id}-${i}`} onClick={() => onSelect(e)}><span className="event-tick">T{String(e.tick).padStart(3, '0')}</span><span className={`event-mark ${x.tone}`}><Icon name={eventIcon(e)} size={12}/></span><span className="event-description"><b>{x.title}</b><small>{x.detail}</small></span><span className="event-arrow"><Icon name="arrow" size={13}/></span></button>; }) : <div className="empty compact"><span><Icon name="history" size={22}/></span><p>No matching events in the latest 100 records.<br/>Advance the world or choose another filter.</p>{onShowAll && <button className="button small" onClick={onShowAll}>Show all events</button>}</div>}</div>;
}

function ArtifactEvidence({ artifact: a, world: w }: { artifact: Artifact; world: World }) {
  if (a.task === 'workshop-1') return <><div className="evidence-heading"><span className={`pill ${statusTone(a.status)}`}>{a.status}</span><code>{short(a.id)}</code><span>By {nameOf(w, a.creator)} · Tick {a.created_tick}</span></div><p>{a.claim}. <strong>A claim until evaluated; admission is validation evidence, not a sealed test.</strong></p><WorkshopEvidence artifact={a} world={w}/><Lineage artifact={a} world={w}/></>;
  return <><div className="evidence-heading"><span className={`pill ${statusTone(a.status)}`}>{a.status}</span><code>{short(a.id)}</code><span>By {nameOf(w, a.creator)} · Tick {a.created_tick}</span></div><p>{a.claim}. <strong>This is a claim until evaluated.</strong></p><div className="evidence-columns"><section><h3>Immutable program</h3><pre>{JSON.stringify(a.content.program, null, 2)}</pre><div className="small-text">Parent: {a.parent ? short(a.parent) : 'Original candidate; no parent'} · generation {a.generation}<br/>Creation event: {a.creation_event}{a.superseded_by ? <><br/>Superseded by {short(a.superseded_by)}</> : null}</div></section><section><h3>Independent evaluation</h3>{a.evaluation ? <><p className="small-text">{a.evaluation.criterion}</p><div className="evidence-totals"><span><strong>{a.evaluation.energy}</strong>candidate energy</span><span><strong>{a.evaluation.baseline_energy}</strong>baseline energy</span></div>{a.evaluation.parent_energy !== undefined && <p className="small-text">Parent recomputed by the evaluator: {a.evaluation.parent_energy} energy.</p>}{a.evaluation.failures.length > 0 && <ul className="failure-list">{a.evaluation.failures.map(f => <li key={f}>{f}</li>)}</ul>}<p className="small-text">Scope: {a.evaluation.scope}</p></> : <p>Evaluation pending. No benefit is verified.</p>}</section></div><Lineage artifact={a} world={w}/>{a.evaluation && <div className="table-scroll"><table className="evidence-table"><thead><tr><th>Partition</th><th>Phase</th><th>Mode</th><th>Input → output</th><th>Energy</th><th>Baseline</th><th>Saved</th></tr></thead><tbody>{a.evaluation.cases.map(c => <tr key={c.phase}><td>{words(c.group)}</td><td>{c.phase}</td><td>{c.mode}</td><td>{c.ore} ore → {c.alloy} alloy</td><td>{c.energy}</td><td>{c.baseline_energy}</td><td className={c.energy <= c.baseline_energy ? 'positive' : 'negative'}>{c.baseline_energy - c.energy}</td></tr>)}</tbody></table></div>}<h3>Transmission & independent use</h3>{a.transmissions.length ? a.transmissions.map(t => { const first = a.uses.find(u => u.agent === t.to && u.energy < u.baseline_energy); return <div className="transmission" key={t.event}><span>{nameOf(w, t.from)} <b>→</b> {t.via} <b>→</b> {nameOf(w, t.to)}</span><small>Learned T{t.tick} · {a.adopters.includes(t.to) ? `benefit reproduced${first ? ` T${first.tick} (${first.energy} vs ${first.baseline_energy} energy)` : '; earlier evidence in full event export'}` : 'no measured saving yet'}</small></div>; }) : <p className="small-text">No transmission recorded. {w.config.sharing ? 'Recipients must learn and execute this procedure.' : 'Sharing is restricted in this world.'}</p>}<details><summary>Full artifact fingerprint</summary><code className="hash">{a.id}</code></details></>;
}

function Lineage({ artifact: a, world: w }: { artifact: Artifact; world: World }) {
  const chain: Artifact[] = [];
  let node: Artifact | undefined = a;
  while (node) { chain.unshift(node); node = node.parent ? w.artifacts[node.parent] : undefined; }
  for (let next = a.superseded_by ? w.artifacts[a.superseded_by] : undefined; next; next = next.superseded_by ? w.artifacts[next.superseded_by] : undefined) chain.push(next);
  if (chain.length < 2) return null;
  return <><h3>Lineage</h3><div className="lineage">{chain.map((x, i) => <div key={x.id} className={`lineage-node ${x.id === a.id ? 'here' : ''}`}><span className="eyebrow">GEN {x.generation}</span><b className="mono">{short(x.id)}</b><small>{x.evaluation ? `${x.evaluation.energy} energy` : 'pending'} · {x.status}</small>{i < chain.length - 1 && <i>→</i>}</div>)}</div></>;
}

function Modal({ title, onClose, children, wide = false }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  const ref = React.useRef<HTMLDialogElement>(null);
  useEffect(() => { const dialog = ref.current; dialog?.showModal(); return () => dialog?.close(); }, []);
  return <dialog className={`modal ${wide ? 'wide' : ''}`} ref={ref} onCancel={onClose} onClick={e => { if (e.target === e.currentTarget) { const r = e.currentTarget.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) onClose(); } }}><div className="modal-heading"><div><span className="eyebrow">GENESIS / EVIDENCE FIRST</span><h2>{title}</h2></div><button className="icon-button" aria-label="Close dialog" onClick={onClose}><Icon name="x"/></button></div><div className="modal-body">{children}</div></dialog>;
}

createRoot(document.getElementById('root')!).render(<App/>);
