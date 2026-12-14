/** The buttons of the illustrated parts catalogue (view/ipd.ts), as editing commands; and the dialog of one part. */
import { addPart, descriptionOf, moveFigure, movePart, numberRows, partProblems, partValues, removeFigure, removePart, setPart, type PartValues } from '../core/ipdModel';
import * as ops from '../core/ops';
import { elementChildren } from '../core/xml';
import { modal } from './dialogs';
import { h } from './dom';
import type { DocumentEditor } from './editor';

const up = (el: Element, name: string): Element => { let c = el; while (c.nodeName !== name) c = c.parentNode as Element; return c; };
const manufacturerOf = (ed: DocumentEditor): string => ed.app.host?.projectRefs?.()?.originator.code || ed.doc.xml.getElementsByTagName('responsiblePartnerCompany')[0]?.getAttribute('enterpriseCode') || '00000';

let ids = 0;
function partDialog(ed: DocumentEditor, isn: Element): void {
  const v = partValues(isn);
  const inputs = {} as Record<keyof PartValues, HTMLInputElement>;
  const field = (k: keyof PartValues, label: string, max: number): HTMLElement => {
    const id = `ipd-${++ids}`;
    inputs[k] = h('input', { class: 'input', id, value: v[k], maxlength: String(max), spellcheck: 'false', 'data-testid': `part-${k}` }) as HTMLInputElement;
    return h('div', { class: 'field' }, h('label', { for: id }, label), inputs[k]);
  };
  const errors = h('div', { class: 'form-errors', role: 'alert' });
  const body = h('div', null,
    h('div', { class: 'form-grid' }, field('item', 'Item', 3), field('indenture', 'Indenture', 1), field('variant', 'Item sequence number', 3), field('quantity', 'Quantity', 8)),
    h('div', { class: 'form-grid' }, field('partNumber', 'Part number', 32), field('manufacturer', 'Manufacturer (CAGE) code', 5)),
    h('div', { class: 'form-grid' }, field('figureVariant', 'Fig Var. (one letter)', 1), field('modelVersion', 'Model Version', 60), field('icy', 'ICY', 60)),
    field('name', 'Nomenclature', 400),
    errors);
  modal('Part', body, [
    { label: 'Cancel' },
    {
      label: 'Apply', primary: true, action: () => {
        const next = Object.fromEntries(Object.entries(inputs).map(([k, i]) => [k, k === 'name' || k === 'partNumber' || k === 'quantity' || k === 'modelVersion' || k === 'icy' ? i.value.trim() : i.value.trim().toUpperCase()])) as unknown as PartValues;
        const problems = partProblems(next);
        if (problems.length) { errors.textContent = problems.join(' '); return false; }
        ed.exec('Edit part', (s) => { setPart(isn, next); return s.anchor.node.isConnected ? s : ops.caret(ops.after(isn)); });
        return true;
      },
    },
  ], { width: '620px' });
}

export function runIpdAction(ed: DocumentEditor, button: HTMLElement, target: Element): void {
  const op = button.dataset.op ?? '';
  if (ed.readOnlyReason()) { ed.app.toast(ed.readOnlyReason()!, 'warning'); return; }
  switch (op) {
    case 'ipd-add': {
      const catalog = up(target, 'illustratedPartsCatalog');
      let isn: Element | null = null;
      ed.exec('Add part', () => { isn = addPart(catalog, Number(button.dataset.figure ?? -1), manufacturerOf(ed)); return ops.caret(ops.startOf(descriptionOf(isn), ed.grammar)); });
      if (isn) partDialog(ed, isn);
      return;
    }
    case 'ipd-edit': partDialog(ed, up(target, 'itemSeqNumber')); return;
    case 'ipd-level': {
      const isn = up(target, 'itemSeqNumber'); const level = button.dataset.level ?? '1';
      ed.exec('Set indenture', (s) => { setPart(isn, { ...partValues(isn), indenture: level }); return s.anchor.node.isConnected ? s : ops.caret(ops.after(isn)); });
      return;
    }
    case 'ipd-descr': ed.exec('Add nomenclature', () => ops.caret(ops.startOf(descriptionOf(up(target, 'itemSeqNumber')), ed.grammar))); return;
    case 'ipd-up': case 'ipd-down': {
      const isn = up(target, 'itemSeqNumber');
      ed.exec('Move part', () => { if (!movePart(isn, op === 'ipd-up' ? -1 : 1)) throw new ops.OpError('It cannot move further'); return ops.caret(ops.startOf(descriptionOf(isn), ed.grammar)); });
      return;
    }
    case 'ipd-remove': {
      const isn = up(target, 'itemSeqNumber');
      const catalog = up(isn, 'illustratedPartsCatalog');
      ed.exec('Remove part', () => { removePart(isn); return ops.caret({ node: catalog, offset: catalog.childNodes.length }); });
      return;
    }
    case 'ipd-figure-up': case 'ipd-figure-down': {
      const figure = up(target, 'figure');
      ed.exec('Move figure', () => { if (!moveFigure(figure, op === 'ipd-figure-up' ? -1 : 1)) throw new ops.OpError('It cannot move further'); return ops.caret(ops.after(figure)); });
      return;
    }
    case 'ipd-figure-remove': {
      const figure = up(target, 'figure');
      const catalog = up(figure, 'illustratedPartsCatalog');
      let parts = 0;
      if (ed.exec('Remove figure and its parts', () => { parts = removeFigure(figure); return ops.caret({ node: catalog, offset: 0 }); })) ed.app.toast(`Figure removed with its ${parts} part line${parts === 1 ? '' : 's'}. Undo brings both back.`, 'info');
      return;
    }
    case 'ipd-figure-add': {
      const catalog = up(target, 'illustratedPartsCatalog');
      // the rows say whose they are before another figure arrives
      ed.exec('Number parts', (s) => { numberRows(catalog); return s; });
      const figures = elementChildren(catalog).filter((c) => c.nodeName === 'figure');
      if (figures.length) ed.selectElement(figures[figures.length - 1]);
      else { ed.clearElementSelection(); ed.doc.selection = ops.caret({ node: catalog, offset: 0 }); }
      ed.app.dialogs.figure(ed);
      return;
    }
    default:
  }
}
