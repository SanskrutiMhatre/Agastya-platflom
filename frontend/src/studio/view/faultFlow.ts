/**
 * The fault isolation procedure drawn as a flowchart (the reading the s1kd flowchart tool gives: a question is a diamond-like step with a Yes
 * and a No arrow to the step or ending each leads to, an ending is a rounded box). Drawn from the data module as it stands, so it also shows what
 * is wrong: an answer that leads nowhere is drawn as a red dashed stub. Pure DOM; no stylesheet of the document is needed (classes ff-* in app.css).
 */
import { elementChildren } from '../core/xml';

const NS = 'http://www.w3.org/2000/svg';
const W = 200; const H = 74; const GX = 40; const GY = 54;

interface Card { el: Element; no: number; end: boolean; text: string; sub: string; yes?: string | null; no2?: string | null; yesSet: boolean; noSet: boolean; level: number; col: number }

const say = (el: Element | undefined): string => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
const child = (el: Element, n: string): Element | undefined => elementChildren(el).find((c) => c.nodeName === n);
const clip = (t: string, n: number): string => (t.length > n ? `${t.slice(0, n - 1)}…` : t);
const lines = (t: string, per: number, max: number): string[] => {
  const out: string[] = []; let cur = '';
  for (const w of t.split(' ')) { if ((cur + ' ' + w).trim().length > per && cur) { out.push(cur); cur = w; } else cur = (cur + ' ' + w).trim(); }
  if (cur) out.push(cur);
  return out.length > max ? [...out.slice(0, max - 1), clip(out.slice(max - 1).join(' '), per)] : out;
};

export function flowchartOf(main: Element): SVGSVGElement {
  const cards: Card[] = elementChildren(main).filter((c) => c.nodeName === 'isolationStep' || c.nodeName === 'isolationProcedureEnd').map((el, i) => {
    const answers = el.getElementsByTagName('yesNoAnswer')[0];
    const yes = answers ? child(answers, 'yesAnswer') : undefined; const no = answers ? child(answers, 'noAnswer') : undefined;
    const end = el.nodeName === 'isolationProcedureEnd';
    const question = say(child(el, 'isolationStepQuestion')); const action = say(child(el, 'action'));
    return { el, no: i + 1, end, text: end ? action || 'End' : question || action || 'Step', sub: end ? '' : question ? action : '', yes: yes?.getAttribute('nextActionRefId'), no2: no?.getAttribute('nextActionRefId'), yesSet: !!yes, noSet: !!no, level: -1, col: 0 };
  });
  const byId = new Map(cards.map((c) => [c.el.getAttribute('id') ?? '', c]));
  // levels: how many answers from the first step; cards nothing reaches go after the others
  if (cards.length) {
    cards[0].level = 0;
    const queue = [cards[0]];
    while (queue.length) { const c = queue.shift()!; for (const id of [c.yes, c.no2]) { const t = id ? byId.get(id) : undefined; if (t && t.level < 0) { t.level = c.level + 1; queue.push(t); } } }
    const deepest = Math.max(0, ...cards.map((c) => c.level));
    for (const c of cards) if (c.level < 0) c.level = deepest + 1;
  }
  const perLevel = new Map<number, number>();
  for (const c of cards) { c.col = perLevel.get(c.level) ?? 0; perLevel.set(c.level, c.col + 1); }
  const cols = Math.max(1, ...perLevel.values()); const rows = Math.max(1, ...cards.map((c) => c.level + 1));
  const width = cols * W + (cols + 1) * GX; const height = rows * H + (rows + 1) * GY;
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`); svg.setAttribute('width', String(Math.min(width, 900))); svg.setAttribute('class', 'ff-svg'); svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'Fault isolation flowchart');
  const make = <K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string>, text?: string, parent: Element = svg): SVGElementTagNameMap[K] => {
    const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); if (text !== undefined) e.textContent = text; parent.appendChild(e); return e;
  };
  const defs = make('defs', {});
  const marker = make('marker', { id: 'ff-arrow', viewBox: '0 0 10 10', refX: '9', refY: '5', markerWidth: '7', markerHeight: '7', orient: 'auto-start-reverse' }, undefined, defs);
  make('path', { d: 'M0 0 L10 5 L0 10 z', class: 'ff-arrowhead' }, undefined, marker);
  const pos = (c: Card): { x: number; y: number } => {
    const inLevel = perLevel.get(c.level) ?? 1;
    return { x: GX + (c.col + (cols - inLevel) / 2) * (W + GX), y: GY + c.level * (H + GY) };
  };
  // arrows first, so the boxes sit on top of them
  for (const c of cards) {
    const a = pos(c);
    for (const [label, id, set] of [['Yes', c.yes, c.yesSet], ['No', c.no2, c.noSet]] as const) {
      if (c.end || !set) continue;
      const t = id ? byId.get(id) : undefined;
      const sx = a.x + W / 2 + (label === 'Yes' ? -W / 5 : W / 5); const sy = a.y + H;
      if (!t) { make('line', { x1: String(sx), y1: String(sy), x2: String(sx), y2: String(sy + GY * 0.6), class: 'ff-edge ff-broken', 'marker-end': 'url(#ff-arrow)' }); make('text', { x: String(sx + 6), y: String(sy + GY * 0.45), class: 'ff-label ff-broken-text' }, `${label} → ?`); continue; }
      const b = pos(t); const down = b.y > a.y;
      const ex = b.x + W / 2 + (t === c ? 0 : (label === 'Yes' ? -W / 8 : W / 8)); const ey = down ? b.y : b.y + H;
      const my = sy + GY / 2;
      const left = Math.min(a.x, b.x) - 14;
      const d = t === c ? `M${sx} ${sy} v14 h${W / 2 + 14} V${a.y + H / 2} h-14` : down ? `M${sx} ${sy} V${my} H${ex} V${ey}` : `M${sx} ${sy} V${my} H${left} V${b.y + H / 2} H${b.x}`;
      make('path', { d, class: 'ff-edge', 'marker-end': 'url(#ff-arrow)', fill: 'none' });
      make('text', { x: String(sx + 5), y: String(sy + 14), class: 'ff-label' }, label);
    }
  }
  for (const c of cards) {
    const p = pos(c);
    const g = make('g', { class: `ff-node ${c.end ? 'ff-end' : 'ff-step'}`, 'data-card': String(c.no) });
    make('title', {}, `${c.no}. ${c.text}`, g);
    make('rect', { x: String(p.x), y: String(p.y), width: String(W), height: String(H), rx: c.end ? String(H / 2) : '8', class: 'ff-box' }, undefined, g);
    make('text', { x: String(p.x + 12), y: String(p.y + 16), class: 'ff-no' }, `${c.end ? 'END' : 'STEP'} ${c.no}`, g);
    const body = [...(c.sub ? lines(c.sub, 30, 1).map((t) => ({ t, small: true })) : []), ...lines(c.text, 28, c.sub ? 2 : 3).map((t) => ({ t, small: false }))];
    body.forEach((l, i) => make('text', { x: String(p.x + W / 2), y: String(p.y + 34 + i * 14), class: l.small ? 'ff-sub' : 'ff-text', 'text-anchor': 'middle' }, l.t, g));
  }
  svg.setAttribute('height', String(Math.round(height * Math.min(width, 900) / width)));
  return svg;
}
