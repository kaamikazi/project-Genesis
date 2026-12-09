/* ⌘K / Ctrl+K command palette: jump between pages, inhabitants and procedures, and run world controls
   without reaching for the mouse. Arrow keys move, Enter runs, Escape closes. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon, type IconName } from './Icon';

export interface Command { id: string; group: string; label: string; hint?: string; icon: IconName; keys?: string; disabled?: boolean; run: () => void }

export function CommandPalette({ open, commands, onClose }: { open: boolean; commands: Command[]; onClose: () => void }) {
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => { if (open) { setQuery(''); setIndex(0); requestAnimationFrame(() => input.current?.focus()); } }, [open]);
  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const scored = commands.filter(c => !c.disabled).map(c => {
      const hay = `${c.label} ${c.hint ?? ''} ${c.group}`.toLowerCase();
      if (!q) return { c, s: 0 };
      if (c.label.toLowerCase().startsWith(q)) return { c, s: 3 };
      if (hay.includes(q)) return { c, s: 2 };
      let i = 0; for (const ch of hay) { if (ch === q[i]) i++; if (i === q.length) break; }
      return { c, s: i === q.length ? 1 : -1 };
    }).filter(x => x.s >= 0);
    if (q) scored.sort((a, b) => b.s - a.s);
    return scored.map(x => x.c).slice(0, 40);
  }, [commands, query]);
  useEffect(() => { setIndex(0); }, [query]);
  useEffect(() => { list.current?.querySelector<HTMLElement>('[data-active="true"]')?.scrollIntoView({ block: 'nearest' }); }, [index]);
  if (!open) return null;
  const choose = (c?: Command) => { if (!c) return; onClose(); c.run(); };
  let lastGroup = '';
  return <div className="palette-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
    <div className="palette" role="dialog" aria-modal="true" aria-label="Command palette">
      <div className="palette-input"><Icon name="search" size={18}/>
        <input ref={input} value={query} placeholder="Jump to a page, inhabitant or procedure…" aria-label="Search commands" role="combobox" aria-expanded="true" aria-controls="palette-results"
          aria-activedescendant={results[index] ? `cmd-${results[index].id}` : undefined}
          onChange={e => setQuery(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setIndex(i => Math.min(results.length - 1, i + 1)); }
            else if (e.key === 'ArrowUp') { e.preventDefault(); setIndex(i => Math.max(0, i - 1)); }
            else if (e.key === 'Enter') { e.preventDefault(); choose(results[index]); }
            else if (e.key === 'Escape') { e.preventDefault(); onClose(); }
          }}/>
        <kbd>esc</kbd></div>
      <div className="palette-results" id="palette-results" role="listbox" ref={list}>
        {results.length === 0 && <div className="palette-empty">No matches for “{query}”.</div>}
        {results.map((c, i) => {
          const header = c.group !== lastGroup ? (lastGroup = c.group) : null;
          return <div key={c.id}>{header && <div className="palette-group">{header}</div>}
            <button id={`cmd-${c.id}`} role="option" aria-selected={i === index} data-active={i === index} className="palette-item" onMouseMove={() => setIndex(i)} onClick={() => choose(c)}>
              <span className="palette-icon"><Icon name={c.icon} size={15}/></span>
              <span className="palette-label">{c.label}{c.hint && <small>{c.hint}</small>}</span>
              {c.keys && <kbd>{c.keys}</kbd>}
            </button></div>;
        })}
      </div>
      <div className="palette-foot"><span><kbd>↑</kbd><kbd>↓</kbd> navigate</span><span><kbd>↵</kbd> run</span><span><kbd>?</kbd> all shortcuts</span></div>
    </div>
  </div>;
}
