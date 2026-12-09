/* A small, consistent line-icon set (24px grid, 1.75 stroke) so the observatory no longer depends on
   unicode glyphs that render differently on every platform. Decorative by default (aria-hidden). */
import type { SVGProps } from 'react';

const paths = {
  observatory: <><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/></>,
  users: <><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.2a6.5 6.5 0 0 1 3.5 5.8"/></>,
  flask: <><path d="M9 3h6M10 3v6L4.6 18.4A1.7 1.7 0 0 0 6.1 21h11.8a1.7 1.7 0 0 0 1.5-2.6L14 9V3"/><path d="M7.5 15h9"/></>,
  compare: <><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></>,
  archive: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,
  sun: <><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></>,
  moon: <path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11Z"/>,
  plus: <path d="M12 5v14M5 12h14"/>,
  play: <path d="M7 4.5v15l12-7.5Z" fill="currentColor" stroke="none"/>,
  pause: <><rect x="6" y="4.5" width="4" height="15" rx="1" fill="currentColor" stroke="none"/><rect x="14" y="4.5" width="4" height="15" rx="1" fill="currentColor" stroke="none"/></>,
  step: <><path d="M6 5v14l9-7Z" fill="currentColor" stroke="none"/><path d="M18 5v14"/></>,
  save: <><path d="M5 3h11l3 3v13a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2Z"/><path d="M8 3v5h7V3M8 21v-6h8v6"/></>,
  search: <><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></>,
  arrow: <path d="M7 17 17 7M8 7h9v9"/>,
  arrowRight: <path d="M5 12h14M13 6l6 6-6 6"/>,
  check: <path d="m5 12.5 4.5 4.5L19 7.5"/>,
  x: <path d="M6 6l12 12M18 6 6 18"/>,
  spark: <path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6"/>,
  food: <path d="M12 21c-5-2.5-7-7-5.5-12.5C9 7 15 5.5 19 3c.5 6-1.5 13-7 18Zm0 0c0-5 2-8.5 4.5-11"/>,
  ore: <path d="m12 3 7 5.5-2.7 10.5H7.7L5 8.5Z M5 8.5h14M12 3 9.5 8.5 12 19l2.5-10.5Z"/>,
  alloy: <><path d="M12 2.8 20 7.4v9.2l-8 4.6-8-4.6V7.4Z"/><path d="M12 12v9.2M12 12 4 7.4M12 12l8-4.6"/></>,
  procedure: <><path d="M12 2.5 21.5 12 12 21.5 2.5 12Z"/><path d="M12 8 16 12l-4 4-4-4Z"/></>,
  share: <><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="m8.2 10.8 7.6-3.6M8.2 13.2l7.6 3.6"/></>,
  book: <><path d="M4 4.5A1.5 1.5 0 0 1 5.5 3H20v15H5.5A1.5 1.5 0 0 0 4 19.5Z"/><path d="M4 19.5A1.5 1.5 0 0 0 5.5 21H20v-3"/></>,
  keyboard: <><rect x="2.5" y="6" width="19" height="12" rx="2"/><path d="M6.5 10h1M10.5 10h1M14.5 10h1M6.5 14h11"/></>,
  command: <path d="M9 6a3 3 0 1 0-3 3h12a3 3 0 1 0-3-3v12a3 3 0 1 0 3-3H6a3 3 0 1 0 3 3Z"/>,
  expand: <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>,
  collapse: <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/>,
  history: <><path d="M3.5 12a8.5 8.5 0 1 0 2.5-6"/><path d="M3 4v4h4M12 7.5V12l3 2"/></>,
  fork: <><circle cx="6" cy="5" r="2.2"/><circle cx="6" cy="19" r="2.2"/><circle cx="18" cy="8" r="2.2"/><path d="M6 7.2v9.6M18 10.2c0 4-6 3-11 6.6"/></>,
  download: <path d="M12 4v11M7 10.5l5 5 5-5M5 20h14"/>,
  eye: <><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></>,
  alert: <><path d="M12 3 2 20h20Z"/><path d="M12 10v4.5M12 17.5v.01"/></>,
  info: <><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.01"/></>,
  trade: <path d="M4 8h13l-3.5-3.5M20 16H7l3.5 3.5"/>,
  move: <><circle cx="12" cy="12" r="2"/><path d="M12 3v5M12 16v5M3 12h5M16 12h5"/></>,
  bolt: <path d="M13 2 4 14h7l-1 8 9-12h-7Z"/>,
  layers: <><path d="m12 3 9 5-9 5-9-5Z"/><path d="m3 13 9 5 9-5"/></>,
  filter: <path d="M3 5h18l-7 8.5V20l-4-2v-4.5Z"/>,
  map: <><path d="m9 4-6 2.5v13.5l6-2.5 6 2.5 6-2.5V4l-6 2.5Z"/><path d="M9 4v13.5M15 6.5V20"/></>,
  home: <><path d="M3 11 12 3.5 21 11"/><path d="M5.5 9.5V20h13V9.5"/></>,
  question: <><circle cx="12" cy="12" r="9"/><path d="M9.5 9.2a2.6 2.6 0 0 1 5 .8c0 1.8-2.5 2.2-2.5 4M12 17.5v.01"/></>,
} as const;

export type IconName = keyof typeof paths;

export function Icon({ name, size = 16, label, ...rest }: { name: IconName; size?: number; label?: string } & Omit<SVGProps<SVGSVGElement>, 'name'>) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round"
    aria-hidden={label ? undefined : true} role={label ? 'img' : undefined} aria-label={label} className="icon" {...rest}>{paths[name]}</svg>;
}
