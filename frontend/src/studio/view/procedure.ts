/**
 * The procedural data module as an author works on it (owner's request of 2026-12-04): the preliminary requirements and the requirements after
 * job completion as tables with typed-in cells, "Add" buttons for every kind of entry, controls on the steps, and the end of the data module.
 * Only the Design view draws this; the Tags and XML views show the elements as they are. Every cell that holds text IS the element, so typing,
 * undo and live co-editing work as everywhere else; every button is a model operation (ui/procedureOps.ts).
 */
import { elementChildren } from '../core/xml';
import type { Renderer } from './render';

export interface RequirementKind { name: string; label: string; /** the entry is made with its remark too (every cell of the row is there) */ withRemark?: boolean }
export interface RequirementSection {
  /** the element that holds the items (the section itself, or a group under it) */
  group: string | null;
  none: string;
  items: RequirementKind[];
  columns: string[];
  addLabel: string;
  empty: string;
}

const EQUIPMENT_COLUMNS = ['Name', 'Manufacturer / Part', 'Quantity', 'Remark'];

export const REQUIREMENT_SECTIONS: Record<string, RequirementSection> = {
  reqCondGroup: {
    group: null, none: 'noConds', columns: ['Action / Condition', 'Data module / Technical publication'], addLabel: 'Add condition', empty: 'No required conditions',
    items: [
      { name: 'reqCondNoRef', label: 'Condition without a reference' },
      { name: 'reqCondDm', label: 'Condition with a data module' },
      { name: 'reqCondCircuitBreaker', label: 'Circuit breaker condition' },
      { name: 'reqCondPm', label: 'Condition with a publication module' },
      { name: 'reqCondExternalPub', label: 'Condition with an external publication' },
    ],
  },
  reqSupportEquips: { group: 'supportEquipDescrGroup', none: 'noSupportEquips', columns: EQUIPMENT_COLUMNS, addLabel: 'Add support equipment', empty: 'No support equipment', items: [{ name: 'supportEquipDescr', label: 'Support equipment' }, { name: 'supportEquipDescr', label: 'Support equipment with a remark', withRemark: true }] },
  reqSupplies: { group: 'supplyDescrGroup', none: 'noSupplies', columns: EQUIPMENT_COLUMNS, addLabel: 'Add supplies', empty: 'No consumables, materials or expendables', items: [{ name: 'supplyDescr', label: 'Consumable, material or expendable' }, { name: 'supplyDescr', label: 'Consumable, material or expendable with a remark', withRemark: true }] },
  reqSpares: { group: 'spareDescrGroup', none: 'noSpares', columns: EQUIPMENT_COLUMNS, addLabel: 'Add spares', empty: 'No spares', items: [{ name: 'spareDescr', label: 'Spare' }, { name: 'spareDescr', label: 'Spare with a remark', withRemark: true }] },
  reqSafety: {
    group: 'safetyRqmts', none: 'noSafety', columns: [], addLabel: 'Add safety condition', empty: 'No safety requirements',
    items: [{ name: 'warning', label: 'Warning' }, { name: 'caution', label: 'Caution' }, { name: 'note', label: 'Note' }],
  },
};

/** The sections a preliminary requirements part may gain (the others are required by the schema and always there). */
export const OPTIONAL_PRELIM: RequirementKind[] = [{ name: 'reqPersons', label: 'Add required persons' }, { name: 'reqTechInfoGroup', label: 'Add technical information' }];

const parentName = (el: Element): string => (el.parentNode as Element | null)?.nodeName ?? '';

/** Whether an element is drawn as a requirements table. */
export const isRequirementSection = (el: Element): boolean => el.nodeName in REQUIREMENT_SECTIONS && /^(preliminaryRqmts|closeRqmts)$/.test(parentName(el));

/** The requirements section a node stands in, when it is drawn as a table (its parts are redrawn together). */
export function requirementSectionOf(n: Node): Element | null {
  for (let c: Node | null = n; c && c.nodeType === 1; c = c.parentNode) if (isRequirementSection(c as Element)) return c as Element;
  return null;
}

const child = (el: Element | undefined, name: string): Element | undefined => (el ? elementChildren(el).find((c) => c.nodeName === name) : undefined);

/** A button of the procedure editor: generated content, never part of the text. */
export function procButton(r: Renderer, label: string, op: string, data: Record<string, string> = {}, cls = 'x-proc-add'): HTMLElement {
  const b = r.gen('button', `x-proc-btn ${cls}`, label) as HTMLButtonElement;
  b.type = 'button';
  b.dataset.action = 'proc';
  b.dataset.op = op;
  for (const [k, v] of Object.entries(data)) b.dataset[k] = v;
  return b;
}

const icon = (r: Renderer, glyph: string, title: string, op: string): HTMLElement => {
  const b = procButton(r, glyph, op, {}, 'x-proc-icon');
  b.title = title;
  b.setAttribute('aria-label', title);
  return b;
};

function rowControls(r: Renderer, tag: 'td' | 'span'): HTMLElement {
  const box = r.gen(tag, 'x-proc-row-tools');
  box.append(icon(r, '↑', 'Move up', 'up'), icon(r, '↓', 'Move down', 'down'), icon(r, '✕', 'Remove', 'remove'));
  return box;
}

/** An element drawn into a box of its own (a cell): the box is the element, so the caret and the text belong to it. */
function field(r: Renderer, el: Element, label?: string): HTMLElement {
  const d = r.renderNode(el) as HTMLElement;
  d.classList.add('x-proc-field');
  if (label) d.setAttribute('data-label', label);
  return d;
}

function missingField(r: Renderer, label: string, name: string): HTMLElement {
  return procButton(r, `+ ${label}`, 'field', { field: name }, 'x-proc-missing');
}

function cell(...content: Node[]): HTMLElement {
  const td = document.createElement('td');
  td.append(...content);
  return td;
}

function conditionCells(r: Renderer, item: Element): HTMLElement[] {
  const cond = child(item, 'reqCond');
  const rest = elementChildren(item).filter((c) => c.nodeName !== 'reqCond');
  return [
    cell(cond ? field(r, cond) : missingField(r, 'Condition text', 'reqCond')),
    cell(...(rest.length ? rest.map((c) => r.renderNode(c)).filter((n): n is Node => !!n) : [r.gen('span', 'x-proc-none', '—')])),
  ];
}

function equipmentCells(r: Renderer, item: Element): HTMLElement[] {
  const name = child(item, 'name');
  const ident = child(item, 'identNumber');
  const maker = child(ident, 'manufacturerCode');
  const part = child(child(ident, 'partAndSerialNumber'), 'partNumber');
  const qty = child(item, 'reqQuantity');
  const remarks = child(item, 'remarks');
  const shown = new Set([name, ident, qty, remarks]);
  const other = elementChildren(item).filter((c) => !shown.has(c)).map((c) => r.renderNode(c)).filter((n): n is Node => !!n);
  const identCell: Node[] = [];
  if (maker) identCell.push(field(r, maker, 'Manufacturer'));
  identCell.push(part ? field(r, part, 'Part number') : missingField(r, 'Part number', 'partNumber'));
  return [
    cell(name ? field(r, name) : missingField(r, 'Name', 'name'), ...other),
    cell(...identCell),
    cell(qty ? field(r, qty) : missingField(r, 'Quantity', 'reqQuantity')),
    cell(remarks ? field(r, remarks) : missingField(r, 'Remark', 'remarks')),
  ];
}

/** A requirements section: its heading, its entries (a table, or the safety notices as they print), and the button that adds one. */
export function renderRequirementSection(r: Renderer, el: Element, heading: string): HTMLElement {
  const def = REQUIREMENT_SECTIONS[el.nodeName];
  const d = r.baseEl('div', el, 'block');
  d.classList.add('x-proc-section');
  d.appendChild(r.gen('div', 'x-section-label', heading));
  const group = def.group ? child(el, def.group) : el;
  const items = group ? elementChildren(group).filter((c) => c.nodeName !== def.none) : [];
  const groupBox = (tag: string, cls: string): HTMLElement => {
    const box = document.createElement(tag);
    box.className = cls;
    if (group && group !== el) { box.classList.add('x', `x-${group.nodeName}`); box.setAttribute('data-x', group.nodeName); r.map(group, box); }
    return box;
  };
  if (el.nodeName === 'reqSafety') {
    const list = groupBox('div', 'x-proc-safety');
    for (const item of items) {
      const row = document.createElement('div');
      row.className = 'x-proc-safety-item';
      const drawn = r.renderNode(item) as HTMLElement;
      drawn.appendChild(rowControls(r, 'span'));
      row.appendChild(drawn);
      list.appendChild(row);
    }
    if (!items.length) list.appendChild(r.gen('div', 'x-proc-none', def.empty));
    d.appendChild(list);
  } else {
    const table = document.createElement('table');
    table.className = 'x-proc-table';
    table.setAttribute('aria-label', heading);
    const head = r.gen('thead', 'x-proc-head');
    const tr = document.createElement('tr');
    for (const c of [...def.columns, '']) { const th = document.createElement('th'); th.textContent = c; if (!c) th.className = 'x-proc-tools-col'; tr.appendChild(th); }
    head.appendChild(tr);
    table.appendChild(head);
    const body = groupBox('tbody', '');
    for (const item of items) {
      const row = r.baseEl('tr', item, 'block');
      row.classList.add('x-proc-row');
      row.append(...(el.nodeName === 'reqCondGroup' ? conditionCells(r, item) : equipmentCells(r, item)), rowControls(r, 'td'));
      body.appendChild(row);
    }
    if (!items.length) {
      const row = r.gen('tr', 'x-proc-empty-row');
      const td = document.createElement('td');
      td.colSpan = def.columns.length + 1;
      td.textContent = def.empty;
      row.appendChild(td);
      body.appendChild(row);
    }
    table.appendChild(body);
    d.appendChild(table);
  }
  d.appendChild(procButton(r, `+ ${def.addLabel}`, 'add'));
  return d;
}

/** What stands under an element of a procedure besides its content: the buttons that extend it, and the end of the data module. */
export function procedureFooter(r: Renderer, el: Element): HTMLElement | null {
  const name = el.nodeName;
  if (name === 'isolationMainProcedure') {
    const bar = r.gen('div', 'x-proc-bar');
    bar.append(procButton(r, '+ Add yes / no question', 'fault-step'), procButton(r, '+ Add ending', 'fault-end'), procButton(r, 'Show as flowchart', 'fault-flow'));
    return bar;
  }
  if (name === 'isolationStep' || name === 'isolationProcedureEnd') {   // more to do in this step: a further action (before its question)
    const bar = r.gen('div', 'x-proc-bar x-fault-bar');
    bar.append(procButton(r, '+ Add action', 'fault-action', {}, 'x-proc-missing'));
    return bar;
  }
  if (name === 'preliminaryRqmts') {
    const missing = OPTIONAL_PRELIM.filter((k) => !child(el, k.name) && r.allows(el.nodeName, k.name));
    if (!missing.length) return null;
    const bar = r.gen('div', 'x-proc-bar');
    for (const k of missing) bar.appendChild(procButton(r, `+ ${k.label}`, 'section', { section: k.name }));
    return bar;
  }
  if (name === 'mainProcedure') {
    const bar = r.gen('div', 'x-proc-bar');
    bar.appendChild(procButton(r, '+ Add step', 'step-end'));
    return bar;
  }
  if (name === 'procedure') {
    const box = r.gen('div', 'x-proc-end');
    if (r.opts.procedureTemplate) {
      const bar = r.gen('div', 'x-proc-bar');
      bar.appendChild(procButton(r, 'Use this structure for new procedures', 'template-save'));
      if (r.opts.procedureTemplate.custom) bar.appendChild(procButton(r, 'Use the standard structure again', 'template-reset'));
      box.appendChild(bar);
    }
    box.appendChild(r.gen('div', 'x-proc-end-bar', '— End of data module —'));
    return box;
  }
  return null;
}

/** The "add common information" button at the head of a procedure that has none. */
export function procedureHead(r: Renderer, el: Element): HTMLElement | null {
  if (el.nodeName !== 'procedure' || child(el, 'commonInfo') || !r.allows('procedure', 'commonInfo')) return null;
  const bar = r.gen('div', 'x-proc-bar');
  bar.appendChild(procButton(r, '+ Add common information', 'section', { section: 'commonInfo' }));
  return bar;
}

/** The controls of one step of the main procedure. */
/** A step or an ending of a fault isolation as the author knows it. */
export function faultTargetLabel(el: Element): string {
  const said = (n: string): string => (child(el, n)?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const text = said('isolationStepQuestion') || said('action') || said('title');
  const cards = el.parentNode ? Array.from(el.parentNode.childNodes).filter((n) => n.nodeName === 'isolationStep' || n.nodeName === 'isolationProcedureEnd') : [];   // the numbers on the cards
  return `${cards.indexOf(el) + 1}. ${el.nodeName === 'isolationStep' ? 'Step' : 'End'}: ${text ? (text.length > 48 ? `${text.slice(0, 47)}…` : text) : el.getAttribute('id') ?? ''}`;
}

/** Where an answer of a fault isolation leads, as a button that changes it. */
export function answerTarget(r: Renderer, el: Element): HTMLElement | null {
  if (el.nodeName !== 'yesAnswer' && el.nodeName !== 'noAnswer' && el.nodeName !== 'choice') return null;
  const id = el.getAttribute('nextActionRefId');
  const to = id ? Array.from(el.ownerDocument.getElementsByTagName('*')).find((e) => e.getAttribute('id') === id) : undefined;
  return procButton(r, to ? faultTargetLabel(to) : id ? `Missing: ${id}` : 'Choose where it leads…', 'answer-target', {}, 'x-proc-target');
}

/** Move and remove for a question or an ending of a fault isolation. */
export function faultControls(r: Renderer, el: Element): HTMLElement | null {
  if (el.nodeName !== 'isolationStep' && el.nodeName !== 'isolationProcedureEnd') return null;
  const what = el.nodeName === 'isolationStep' ? 'question' : 'ending';
  const box = r.gen('span', 'x-proc-step-tools');
  box.append(icon(r, '↑', `Move this ${what} up`, 'up'), icon(r, '↓', `Move this ${what} down`, 'down'), icon(r, '✕', `Remove this ${what}`, 'fault-remove'));
  return box;
}

export function stepControls(r: Renderer, el: Element): HTMLElement | null {
  if (el.nodeName !== 'proceduralStep') return null;
  let top: Node | null = el.parentNode;
  while (top && top.nodeName === 'proceduralStep') top = top.parentNode;
  if (!top || top.nodeName !== 'mainProcedure') return null;
  const box = r.gen('span', 'x-proc-step-tools');
  box.append(icon(r, '+', 'Add a step after this one', 'step-after'), icon(r, '↳', 'Add a sub-step', 'step-sub'), icon(r, '↑', 'Move step up', 'up'), icon(r, '↓', 'Move step down', 'down'), icon(r, '✕', 'Remove step', 'step-remove'));
  return box;
}
