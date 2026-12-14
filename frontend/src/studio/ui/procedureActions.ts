/** The buttons of the procedure editor (view/procedure.ts), as editing commands: one undo step each, shared live like any other edit. */
import { createEl, elementChildren } from '../core/xml';
import * as ops from '../core/ops';
import { addEntry, addField, completeCodes, insertOrdered, moveSibling, newEntry, removeEntry, templateOf, type EntryDefaults } from '../core/procedureModel';
import { REQUIREMENT_SECTIONS, faultTargetLabel } from '../view/procedure';
import { uniqueId } from '../core/ops';
import type { ModelSelection } from '../core/document';
import type { DocumentEditor } from './editor';
import { flowchartOf } from '../view/faultFlow';
import { modal } from './dialogs';

const first = (ed: DocumentEditor, tag: string): Element | null => ed.doc.xml.getElementsByTagName(tag)[0] ?? null;

function defaults(ed: DocumentEditor): EntryDefaults {
  const refs = ed.app.host?.projectRefs?.();
  const rpc = first(ed, 'responsiblePartnerCompany');
  const manufacturer = refs?.originator?.code || rpc?.getAttribute('enterpriseCode') || '00000';
  return { manufacturer, dmCode: first(ed, 'dmCode'), pmCode: null };
}

/** The caret in the first place of `el` that takes text. */
function caretIn(ed: DocumentEditor, el: Element): ModelSelection {
  const g = ed.grammar;
  const text = ops.firstTextBlock(el, g) ?? el;
  return ops.caret(ops.startOf(text, g));
}

function add(ed: DocumentEditor, section: Element, kind: string, withRemark = false): void {
  let made: Element | null = null;
  ed.exec(`Add <${kind}>`, () => {
    made = addEntry(section, newEntry(ed.doc.xml, kind, defaults(ed), (n) => ops.createSkeleton(ed.doc.xml, ed.grammar, n)), ed.grammar);
    if (withRemark) addField(made, 'remarks', defaults(ed), ed.grammar);
    return caretIn(ed, made);
  });
  const entry = made as Element | null;
  if (!entry) return;
  // a reference is chosen at once, in the editor's own reference dialogs
  const dm = entry.getElementsByTagName('dmRef')[0];
  const external = entry.getElementsByTagName('externalPubRef')[0];
  if (kind === 'reqCondDm' && dm) ed.app.dialogs.dmRef(ed, dm);
  else if (kind === 'reqCondExternalPub' && external) ed.app.dialogs.externalPubRef(ed, external);
  else if (kind === 'reqCondPm') { const pm = entry.getElementsByTagName('pmRef')[0]; if (pm) ed.app.openProperties(pm.getElementsByTagName('pmCode')[0]); }
}

function step(ed: DocumentEditor, into: Element, before: Node | null): Element {
  const made = ed.buildNew('proceduralStep');
  into.insertBefore(made, before);
  return made;
}

/** A new yes/no step (before the endings) or a new ending (last) of the fault isolation `main`. */
function faultNode(ed: DocumentEditor, main: Element, name: 'isolationStep' | 'isolationProcedureEnd'): Element {
  const made = ed.buildNew(name);
  if (!made.getAttribute('id')) made.setAttribute('id', uniqueId(ed.doc.xml, name === 'isolationStep' ? 'isol' : 'isol-end'));
  const firstEnd = name === 'isolationStep' ? elementChildren(main).find((c) => c.nodeName.startsWith('isolationProcedureEnd')) : undefined;
  main.insertBefore(made, firstEnd ?? null);
  return made;
}

/** Where an answer leads: an existing step or ending, or a new one made for it. One undo step. */
function chooseTarget(ed: DocumentEditor, button: HTMLElement, answer: Element): void {
  let main = answer.parentNode as Element;
  while (main && main.nodeName !== 'isolationMainProcedure') main = main.parentNode as Element;
  if (!main) { ed.app.openProperties(answer); return; }
  let own: Node | null = answer;
  while (own && own.nodeName !== 'isolationStep') own = own.parentNode;
  const point = (to: () => Element) => ed.exec('Link the answer', (sel) => {
    const el = to();
    if (!el.getAttribute('id')) el.setAttribute('id', uniqueId(ed.doc.xml, 'isol'));
    answer.setAttribute('nextActionRefId', el.getAttribute('id')!);
    return sel.anchor.node.isConnected ? sel : caretIn(ed, el);
  });
  const targets = elementChildren(main).filter((c) => c !== own && (c.nodeName === 'isolationStep' || c.nodeName === 'isolationProcedureEnd'));
  const r = button.getBoundingClientRect();
  ed.app.popupMenu(r.left, r.bottom + 4, [
    ...targets.map((t) => ({ label: faultTargetLabel(t), detail: t.getAttribute('id') ?? '', run: () => point(() => t) })),
    { label: 'A new yes / no question', run: () => point(() => faultNode(ed, main, 'isolationStep')) },
    { label: 'A new ending', run: () => point(() => faultNode(ed, main, 'isolationProcedureEnd')) },
  ]);
}

export function runProcedureAction(ed: DocumentEditor, button: HTMLElement, target: Element): void {
  const op = button.dataset.op ?? '';
  const g = ed.grammar;
  if (ed.readOnlyReason() && !op.startsWith('template')) { ed.app.toast(ed.readOnlyReason()!, 'warning'); return; }
  const section = (): Element => { let c: Element = target; while (!(c.nodeName in REQUIREMENT_SECTIONS)) c = c.parentNode as Element; return c; };
  switch (op) {
    case 'answer-target': chooseTarget(ed, button, target); return;
    case 'fault-remove': {
      const main = target.parentNode as Element;
      const parts = elementChildren(main).filter((c) => c.nodeName.startsWith('isolationStep') || c.nodeName.startsWith('isolationProcedureEnd'));
      if (parts.length < 2) { ed.app.toast('A fault isolation needs at least one question or ending.', 'warning'); return; }
      ed.exec(`Remove <${target.nodeName}>`, () => {
        // answers that led here lose their target (the button then asks for a new one) instead of pointing at nothing
        const id = target.getAttribute('id');
        if (id) for (const e of Array.from(ed.doc.xml.getElementsByTagName('*'))) if (e.getAttribute('nextActionRefId') === id) e.setAttribute('nextActionRefId', '');
        const next = target.nextElementSibling ?? target.previousElementSibling;
        main.removeChild(target);
        return next ? caretIn(ed, next) : ops.caret(ops.startOf(main, ed.grammar));
      });
      return;
    }
    case 'fault-flow': {
      const wrap = document.createElement('div'); wrap.className = 'ff-wrap';
      const legend = document.createElement('div'); legend.className = 'ff-legend'; legend.textContent = 'Each box is a numbered card of the page. Rounded ends finish the procedure. A red dashed arrow is an answer that leads nowhere yet.';
      wrap.append(legend, flowchartOf(target));
      modal('Fault isolation flowchart', wrap, [{ label: 'Close' }], { width: 'min(960px, 94vw)' });
      return;
    }
    case 'fault-action': {
      // another thing to do in this step (or ending): it goes where the schema wants it, before the question
      const g = ed.grammar;
      if (!g) return;
      ed.exec('Add an action', () => { const made = ed.buildNew('action'); ops.insertInside(target, 'action', g, made); return caretIn(ed, made); });
      return;
    }
    case 'fault-step': case 'fault-end':
      ed.exec(op === 'fault-end' ? 'Add an ending' : 'Add a question', () => caretIn(ed, faultNode(ed, target, op === 'fault-end' ? 'isolationProcedureEnd' : 'isolationStep')));
      return;
    case 'add': {
      const s = section(); const def = REQUIREMENT_SECTIONS[s.nodeName];
      const kinds = def.items.filter((k) => !g || g.has(k.name));
      if (kinds.length === 1) { add(ed, s, kinds[0].name, kinds[0].withRemark); return; }
      const r = button.getBoundingClientRect();
      ed.app.popupMenu(r.left, r.bottom + 4, kinds.map((k) => ({ label: k.label, detail: `<${k.name}>`, run: () => add(ed, s, k.name, k.withRemark) })));
      return;
    }
    case 'remove': {
      const s = section();
      let item = target; while (item.parentNode !== s && (item.parentNode as Element).nodeName !== REQUIREMENT_SECTIONS[s.nodeName].group) item = item.parentNode as Element;
      ed.exec(`Remove <${item.nodeName}>`, () => ops.caret(ops.after(removeEntry(s, item))));
      return;
    }
    case 'up': case 'down': {
      ed.exec(op === 'up' ? 'Move up' : 'Move down', (sel) => { if (!moveSibling(target, op === 'up' ? -1 : 1)) throw new ops.OpError('It cannot move further'); return sel.anchor.node.isConnected ? sel : caretIn(ed, target); });
      return;
    }
    case 'field': {
      const name = button.dataset.field!;
      ed.exec(`Add <${name}>`, () => caretIn(ed, addField(target, name, defaults(ed), g)));
      return;
    }
    case 'section': {
      const name = button.dataset.section!;
      ed.exec(`Add <${name}>`, () => {
        const made = completeCodes(ed.buildNew(name), defaults(ed));
        if (name === 'commonInfo' && !made.getElementsByTagName('commonInfoDescrPara').length) { const p = createEl(ed.doc.xml, 'commonInfoDescrPara'); p.appendChild(createEl(ed.doc.xml, 'para')); made.appendChild(p); }
        if (name === 'commonInfo') target.insertBefore(made, elementChildren(target).find((c) => c.nodeName === 'preliminaryRqmts') ?? target.firstChild);
        else insertOrdered(target, made, g);
        return caretIn(ed, made);
      });
      return;
    }
    case 'step-end': ed.exec('Add step', () => caretIn(ed, step(ed, target, null))); return;
    case 'step-after': ed.exec('Add step', () => caretIn(ed, step(ed, target.parentNode as Element, target.nextSibling))); return;
    case 'step-sub': ed.exec('Add sub-step', () => {
      const made = ed.buildNew('proceduralStep');
      insertOrdered(target, made, g);
      return caretIn(ed, made);
    }); return;
    case 'step-remove': ed.exec('Remove step', () => {
      const parent = target.parentNode as Element;
      parent.removeChild(target);
      // the main procedure holds at least one step
      if (parent.nodeName === 'mainProcedure' && !elementChildren(parent).some((c) => c.nodeName === 'proceduralStep')) return caretIn(ed, step(ed, parent, null));
      return ops.caret(ops.endOf(parent, g));
    }); return;
    case 'template-save': {
      const { xml, leftOut } = templateOf(target);
      const issue = ed.doc.schemaRef?.issue ?? '';
      void ed.app.host?.saveProcedureTemplate?.(xml, issue)
        .then(() => { ed.app.toast(`New procedural data modules now start with this structure.${leftOut.length ? ` Not kept: ${leftOut.join(', ')}.` : ''}`, 'info'); ed.design.invalidate(); })
        .catch((e: Error) => ed.app.toast(e.message, 'error'));
      return;
    }
    case 'template-reset':
      void ed.app.host?.saveProcedureTemplate?.(null, '')
        .then(() => { ed.app.toast('New procedural data modules start with the standard structure again.', 'info'); ed.design.invalidate(); })
        .catch((e: Error) => ed.app.toast(e.message, 'error'));
      return;
    default:
  }
}
