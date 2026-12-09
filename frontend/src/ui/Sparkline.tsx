/* Tiny inline trend line for the stat cards. Values come from the observer's own polling history
   (one sample per committed tick seen), so it describes what this viewer has watched, nothing more. */
import { useId } from 'react';

export function Sparkline({ values, tone = 'green', height = 34 }: { values: number[]; tone?: string; height?: number }) {
  const id = useId().replaceAll(':', '');
  const W = 120;
  if (values.length < 2) return <svg className="sparkline empty-spark" viewBox={`0 0 ${W} ${height}`} preserveAspectRatio="none" aria-hidden="true"><line x1="0" x2={W} y1={height - 2} y2={height - 2}/></svg>;
  const min = Math.min(...values), max = Math.max(...values);
  const span = max - min || 1;
  const pts = values.map((v, i) => [i / (values.length - 1) * W, height - 3 - (v - min) / span * (height - 8)] as const);
  const line = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const [lx, ly] = pts[pts.length - 1];
  return <svg className={`sparkline tone-${tone}`} viewBox={`0 0 ${W} ${height}`} preserveAspectRatio="none" aria-hidden="true">
    <defs><linearGradient id={`g${id}`} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="currentColor" stopOpacity=".28"/><stop offset="1" stopColor="currentColor" stopOpacity="0"/></linearGradient></defs>
    <path d={`${line} L${W},${height} L0,${height} Z`} fill={`url(#g${id})`} stroke="none"/>
    <path d={line} fill="none" stroke="currentColor" strokeWidth="1.6" vectorEffect="non-scaling-stroke" strokeLinejoin="round"/>
    <circle cx={lx} cy={ly} r="2.4" fill="currentColor"/>
  </svg>;
}

export function ProgressRing({ value, max, size = 46, stroke = 4 }: { value: number; max: number; size?: number; stroke?: number }) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r;
  const pct = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  return <svg className="progress-ring" width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
    <circle cx={size / 2} cy={size / 2} r={r} className="ring-track" strokeWidth={stroke} fill="none"/>
    <circle cx={size / 2} cy={size / 2} r={r} className="ring-value" strokeWidth={stroke} fill="none" strokeDasharray={c} strokeDashoffset={c * (1 - pct)} transform={`rotate(-90 ${size / 2} ${size / 2})`} strokeLinecap="round"/>
  </svg>;
}
