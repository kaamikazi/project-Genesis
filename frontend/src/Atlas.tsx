import { useEffect, useRef, useState, type MouseEvent } from 'react';
import type { Agent, World } from './types';

const W = 1000, H = 580;
const DPR = 2; // render at 2× for crisp lines on high-density displays

type Palette = { sea: string; seaLine: string; terrain: Record<string, string>; tree: [string, string]; hill: string; shore: string; grid: string; text: string; subText: string; labelBg: string; ring: string; hearth: string; haven: string; retired: string; outline: string; food: string; ore: string; gauge: string; trail: string; vignette: string };
const palettes: Record<'dark' | 'light', Palette> = {
  dark: { sea: '#11262a', seaLine: '#1d3a40', terrain: { grass: '#466357', forest: '#365348', hill: '#69766a' }, tree: ['#203f36', '#294a3e'], hill: '#a0aa89', shore: '#9ba77d', grid: 'rgba(181,211,168,.07)',
    text: '#e3e8ce', subText: '#a7baac', labelBg: 'rgba(16,33,30,.88)', ring: '#e9d6a2', hearth: '#efd49d', haven: '#98d9cf', retired: '#78837d', outline: '#13241f', food: '#bfd191', ore: '#cdb797', gauge: '#16352a', trail: 'rgba(233,214,162,', vignette: 'rgba(5,14,14,.55)' },
  light: { sea: '#cfe1dc', seaLine: '#bcd3cd', terrain: { grass: '#a9c39a', forest: '#8eae84', hill: '#c2c09f' }, tree: ['#5f8a5a', '#6f9868'], hill: '#7b7556', shore: '#6f8a5b', grid: 'rgba(40,70,50,.08)',
    text: '#1f2d27', subText: '#4b5d55', labelBg: 'rgba(255,253,246,.92)', ring: '#9a6b14', hearth: '#c8922f', haven: '#2a8b7e', retired: '#9aa29d', outline: '#fdfbf4', food: '#5e8a3a', ore: '#8b6a3d', gauge: 'rgba(40,60,50,.18)', trail: 'rgba(154,107,20,', vignette: 'rgba(120,140,130,.22)' },
};
const hash = (x: number, y: number) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };

export function Atlas({ world, selected, onSelect, theme = 'dark' }: { world: World; selected: string; onSelect: (id: string) => void; theme?: 'dark' | 'light' }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const positions = useRef<Record<string, { x: number; y: number }>>({});
  const hitboxes = useRef<{ id: string; x: number; y: number }[]>([]);
  const trails = useRef<Record<string, { x: number; y: number }[]>>({});
  const lastTick = useRef(-1);
  const [hover, setHover] = useState<{ id: string; x: number; y: number } | null>(null);
  const hovered = hover?.id ?? null;

  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const ctx = el.getContext('2d');
    if (!ctx) return;
    const P = palettes[theme];
    const scale = Math.min(38, 890 / world.config.width, 465 / world.config.height);
    const ox = (W - scale * world.config.width) / 2, oy = (H - scale * world.config.height) / 2 + 5;
    const point = (x: number, y: number) => [ox + (x + .5) * scale, oy + (y + .5) * scale];
    const agents = Object.values(world.agents);
    const target: Record<string, { x: number; y: number }> = {};
    agents.forEach(a => {
      const [x, y] = point(a.x, a.y);
      const collocated = agents.filter(b => b.x === a.x && b.y === a.y);
      const index = collocated.findIndex(b => b.id === a.id);
      const angle = index * Math.PI * 2 / collocated.length - Math.PI / 2;
      const radius = collocated.length > 1 ? scale * .37 : 0;
      target[a.id] = { x: x + Math.cos(angle) * radius, y: y + Math.sin(angle) * radius };
    });
    // Trails remember the tile centres an inhabitant occupied on recent committed ticks this viewer saw.
    if (world.tick !== lastTick.current) {
      if (world.tick < lastTick.current) trails.current = {};
      lastTick.current = world.tick;
      agents.forEach(a => {
        const [x, y] = point(a.x, a.y);
        const t = trails.current[a.id] ?? (trails.current[a.id] = []);
        const last = t[t.length - 1];
        if (!last || last.x !== x || last.y !== y) t.push({ x, y });
        if (t.length > 9) t.shift();
      });
    }
    const from = { ...positions.current };
    const start = performance.now();
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let frame = 0;
    const render = (now: number) => {
      const t = reduced ? 1 : Math.min(1, (now - start) / 350);
      const ease = 1 - (1 - t) ** 3;
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = P.sea; ctx.fillRect(0, 0, W, H);
      // Sea texture is decorative only; positions and terrain come from committed state.
      ctx.strokeStyle = P.seaLine; ctx.lineWidth = .7;
      for (let y = 14; y < H; y += 22) { ctx.beginPath(); for (let x = 0; x <= W; x += 20) { const yy = y + Math.sin(x / 38 + y) * 2.2; if (x) ctx.lineTo(x, yy); else ctx.moveTo(x, yy); } ctx.stroke(); }
      // Land shadow
      ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = 24; ctx.shadowOffsetY = 6;
      world.terrain.forEach((row, y) => row.forEach((tile, x) => { if (tile !== 'water') { ctx.fillStyle = P.terrain.grass; ctx.fillRect(ox + x * scale, oy + y * scale, scale + .5, scale + .5); } }));
      ctx.restore();
      world.terrain.forEach((row, y) => row.forEach((tile, x) => {
        if (tile === 'water') return;
        const px = ox + x * scale, py = oy + y * scale;
        ctx.fillStyle = P.terrain[tile] ?? P.terrain.grass; ctx.fillRect(px, py, scale + .3, scale + .3);
        const n = hash(x, y);
        ctx.fillStyle = n > .5 ? `rgba(255,255,255,${(n - .5) * .07})` : `rgba(0,0,0,${(.5 - n) * .1})`; ctx.fillRect(px, py, scale + .3, scale + .3);
        ctx.strokeStyle = P.grid; ctx.lineWidth = 1; ctx.strokeRect(px, py, scale, scale);
        if (tile === 'forest') {
          for (let i = 0; i < 3; i++) {
            const tx = px + scale * (.25 + .24 * i), ty = py + scale * (.32 + .2 * (i % 2));
            ctx.fillStyle = P.tree[i === 1 ? 0 : 1];
            ctx.beginPath(); ctx.moveTo(tx, ty - scale * .17); ctx.lineTo(tx + scale * .13, ty + scale * .15); ctx.lineTo(tx - scale * .13, ty + scale * .15); ctx.fill();
          }
        }
        if (tile === 'hill') {
          ctx.strokeStyle = P.hill; ctx.lineWidth = 1.2;
          ctx.beginPath(); ctx.moveTo(px + scale * .12, py + scale * .72); ctx.lineTo(px + scale * .42, py + scale * .26); ctx.lineTo(px + scale * .58, py + scale * .5); ctx.lineTo(px + scale * .68, py + scale * .38); ctx.lineTo(px + scale * .88, py + scale * .72); ctx.stroke();
        }
        const neighbors = [[0, -1], [1, 0], [0, 1], [-1, 0]];
        neighbors.forEach(([dx, dy], i) => {
          if ((world.terrain[y + dy]?.[x + dx] ?? 'water') === 'water') {
            ctx.strokeStyle = P.shore; ctx.lineWidth = 2;
            ctx.beginPath();
            const lines = [[px, py, px + scale, py], [px + scale, py, px + scale, py + scale], [px, py + scale, px + scale, py + scale], [px, py, px, py + scale]];
            const l = lines[i]; ctx.moveTo(l[0], l[1]); ctx.lineTo(l[2], l[3]); ctx.stroke();
          }
        });
      }));
      Object.values(world.settlements).forEach(s => {
        const [x, y] = point(s.x, s.y);
        const glow = ctx.createRadialGradient(x, y, 0, x, y, scale * 2.8);
        const tone = s.id === 'hearth' ? P.hearth : P.haven;
        glow.addColorStop(0, tone + '40'); glow.addColorStop(1, tone + '00');
        ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(x, y, scale * 2.8, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = tone + '88'; ctx.setLineDash([4, 5]); ctx.lineWidth = 1;
        ctx.beginPath(); ctx.ellipse(x, y, scale * 2.6, scale * 2.6, 0, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
        ctx.fillStyle = '#d5bf89'; ctx.fillRect(x - 9, y - 8, 18, 15);
        ctx.fillStyle = '#414d3c'; ctx.beginPath(); ctx.moveTo(x - 13, y - 8); ctx.lineTo(x, y - 20); ctx.lineTo(x + 13, y - 8); ctx.fill();
        ctx.fillStyle = '#243b34'; ctx.fillRect(x - 3, y, 6, 7);
        const ly = y - scale * 3.2;
        ctx.fillStyle = P.labelBg; ctx.beginPath(); ctx.roundRect(x - 66, ly - 18, 132, 42, 8); ctx.fill();
        ctx.strokeStyle = tone + '66'; ctx.lineWidth = 1; ctx.stroke();
        ctx.textAlign = 'center'; ctx.font = '700 12.5px system-ui, "Segoe UI", sans-serif'; ctx.fillStyle = P.text; ctx.fillText(s.name.toUpperCase(), x, ly);
        ctx.font = '10.5px system-ui, "Segoe UI", sans-serif'; ctx.fillStyle = P.subText;
        ctx.fillText(`${agents.filter(a => a.home === s.id && a.status === 'active').length} inhabitants · library`, x, ly + 15);
      });
      Object.values(world.sites).forEach(s => {
        const [x, y] = point(s.x, s.y);
        const color = s.resource === 'food' ? P.food : P.ore;
        ctx.fillStyle = color; ctx.strokeStyle = P.outline; ctx.lineWidth = 2;
        ctx.beginPath();
        if (s.resource === 'food') { ctx.ellipse(x, y, 4, 8, .4, 0, Math.PI * 2); }
        else { ctx.moveTo(x, y - 7); ctx.lineTo(x + 6, y); ctx.lineTo(x, y + 7); ctx.lineTo(x - 6, y); ctx.closePath(); }
        ctx.fill(); ctx.stroke();
        ctx.fillStyle = P.gauge; ctx.beginPath(); ctx.roundRect(x - 10, y + 11, 20, 3.5, 2); ctx.fill();
        ctx.fillStyle = color; ctx.beginPath(); ctx.roundRect(x - 10, y + 11, Math.max(1, 20 * s.stock / s.capacity), 3.5, 2); ctx.fill();
      });
      // Trails for the selected and hovered inhabitants.
      [selected, hovered].filter((id, i, arr): id is string => !!id && arr.indexOf(id) === i).forEach(id => {
        const tr = trails.current[id]; if (!tr || tr.length < 2) return;
        for (let i = 1; i < tr.length; i++) {
          ctx.strokeStyle = `${P.trail}${(i / tr.length * .7).toFixed(2)})`; ctx.lineWidth = 2; ctx.setLineDash([2, 4]);
          ctx.beginPath(); ctx.moveTo(tr[i - 1].x, tr[i - 1].y); ctx.lineTo(tr[i].x, tr[i].y); ctx.stroke();
        }
        ctx.setLineDash([]);
      });
      hitboxes.current = [];
      agents.forEach(a => {
        const end = target[a.id], old = from[a.id] ?? end;
        const x = old.x + (end.x - old.x) * ease, y = old.y + (end.y - old.y) * ease;
        positions.current[a.id] = { x, y }; hitboxes.current.push({ id: a.id, x, y });
        const isSel = a.id === selected, isHover = a.id === hovered;
        const color = a.status !== 'active' ? P.retired : a.home === 'hearth' ? P.hearth : P.haven;
        if (isSel || isHover) {
          const g = ctx.createRadialGradient(x, y, 0, x, y, 20); g.addColorStop(0, color + '66'); g.addColorStop(1, color + '00');
          ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, 20, 0, Math.PI * 2); ctx.fill();
        }
        // Energy ring: share of the 40-energy reserve.
        if (a.status === 'active') {
          ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(0,0,0,.25)'; ctx.beginPath(); ctx.arc(x, y, 8.5, 0, Math.PI * 2); ctx.stroke();
          ctx.strokeStyle = a.energy < 10 ? '#e0907f' : color; ctx.beginPath(); ctx.arc(x, y, 8.5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0, Math.min(1, a.energy / 40))); ctx.stroke();
        }
        if (isSel) { ctx.strokeStyle = P.ring; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, y, 13, 0, Math.PI * 2); ctx.stroke(); }
        ctx.fillStyle = color; ctx.strokeStyle = P.outline; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(x, y, isHover || isSel ? 6 : 5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        if (isSel) {
          ctx.font = '600 11px system-ui, "Segoe UI", sans-serif'; ctx.textAlign = 'center';
          const w = ctx.measureText(a.name).width + 18;
          ctx.fillStyle = P.labelBg; ctx.beginPath(); ctx.roundRect(x - w / 2, y + 18, w, 21, 10); ctx.fill();
          ctx.strokeStyle = P.ring + '88'; ctx.lineWidth = 1; ctx.stroke();
          ctx.fillStyle = P.text; ctx.fillText(a.name, x, y + 32);
        }
      });
      // Vignette
      const v = ctx.createRadialGradient(W / 2, H / 2, H * .35, W / 2, H / 2, W * .65);
      v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, P.vignette); ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = P.subText; ctx.font = '10px ui-monospace, monospace'; ctx.textAlign = 'left';
      ctx.fillText('LOCAL ATLAS / ' + world.config.width + ' × ' + world.config.height, 25, H - 24);
      ctx.textAlign = 'right'; ctx.fillText('1 CELL = 1 TRAVEL UNIT', W - 25, H - 24);
      ctx.save(); ctx.translate(W - 38, 44); ctx.strokeStyle = P.subText; ctx.fillStyle = P.subText; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.arc(0, 0, 13, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(3.5, 2); ctx.lineTo(0, 0); ctx.lineTo(-3.5, 2); ctx.closePath(); ctx.fill();
      ctx.font = '600 9px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.fillText('N', 0, -18); ctx.restore();
      if (t < 1) frame = requestAnimationFrame(render);
    };
    frame = requestAnimationFrame(render);
    return () => cancelAnimationFrame(frame);
  }, [world, selected, hovered, theme]);

  const locate = (e: MouseEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect(); const x = (e.clientX - r.left) * W / r.width, y = (e.clientY - r.top) * H / r.height;
    const near = [...hitboxes.current].sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))[0];
    return near && Math.hypot(near.x - x, near.y - y) < 22 ? { id: near.id, x: near.x / W * 100, y: near.y / H * 100 } : null;
  };
  const tip: Agent | undefined = hover ? world.agents[hover.id] : undefined;
  return <>
    <canvas ref={canvas} width={W * DPR} height={H * DPR} style={{ cursor: hover ? 'pointer' : 'crosshair' }} aria-label={`World map, tick ${world.tick}. Select inhabitants using the adjacent inspector or Inhabitants tab.`} role="img"
      onMouseMove={e => { const h = locate(e); setHover(prev => (prev?.id === h?.id ? prev : h)); }} onMouseLeave={() => setHover(null)}
      onClick={e => { const h = locate(e); if (h) onSelect(h.id); }}/>
    {tip && hover && <div className={`atlas-tooltip ${hover.y < 30 ? 'below' : ''}`} style={{ left: `${hover.x}%`, top: `${hover.y}%` }} role="tooltip">
      <div className="tt-head"><span className={`avatar tiny ${tip.home}`}>{tip.name[0]}</span><b>{tip.name}</b><span className={`pill small ${tip.status === 'active' ? 'green' : 'muted'}`}>{tip.status}</span></div>
      <div className="tt-sub">{world.settlements[tip.home]?.name} · {tip.role} · ({tip.x}, {tip.y})</div>
      <div className="tt-meter"><span>Energy</span><div className="meter"><i className={tip.energy < 10 ? 'low' : tip.energy < 20 ? 'mid' : ''} style={{ width: `${tip.energy / 40 * 100}%` }}/></div><b>{tip.energy}</b></div>
      <div className="tt-inv"><span>{tip.inventory.food} food</span><span>{tip.inventory.ore} ore</span><span>{tip.inventory.alloy} alloy</span><span>{tip.known.length} known</span></div>
    </div>}
  </>;
}
