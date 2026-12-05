// The picture of a figure or of a symbol: chosen from the project's graphics, or brought from this computer. A picture that has no ICN yet gets one
// generated from the open data module's code (model, system difference, SNS) and the originator, and is stored in the project under it (owner
// request of 2026-12-03). Outside a project the picture is only linked for the preview, and the ICN is typed.

import { SECURITY_LABELS, find, readDmCode } from '../core/s1000d';
import type { App } from './app';
import type { DocumentEditor } from './editor';
import { h, clear } from './dom';
import { ImageStore } from './storage';

export interface ProjectGraphic { /** file name in the project */ name: string; /** the ICN it carries, or null (a picture that has none yet) */ icn: string | null; url: string }
/** What an ICN is built from (backend services/icn.ts). */
export interface IcnParts { mic: string; sdc: string; system: string; subSystem: string; subSubSystem: string; assy: string; rpc: string; originator: string; variant: string; issue: string; security: string }

export interface ChosenGraphic { icn: string; fileName?: string; notation?: string }
export interface GraphicChooser {
  el: HTMLElement;
  /** Store what has to be stored, link the picture for the editor, and say what to insert; a string is why it cannot be done yet. */
  take(): Promise<ChosenGraphic | string>;
  dispose(): void;
}

const NOTATION: Record<string, string> = { jpg: 'jpeg', jpeg: 'jpeg', png: 'png', svg: 'svg', gif: 'gif', cgm: 'cgm', tif: 'tiff', tiff: 'tiff', pdf: 'pdf' };
const STORABLE = /\.(png|jpe?g|gif|svg|bmp|webp)$/i;
const stem = (n: string) => n.replace(/\.[^.]+$/, '');
const ext = (n: string) => (/\.([^.]+)$/.exec(n)?.[1] ?? '').toLowerCase();

/** The ICN parts the open data module gives; the originator may still be missing (the author types it). */
export function icnPartsOf(ed: DocumentEditor, originator: string): IcnParts {
  const xml = ed.doc.xml;
  const ident = find(xml, 'dmIdent');
  const code = ident ? readDmCode(find(ident, 'dmCode')) : null;
  const status = find(xml, 'dmStatus');
  return {
    mic: code?.modelIdentCode ?? '', sdc: code?.systemDiffCode || 'A', system: code?.systemCode ?? '', subSystem: code?.subSystemCode || '0',
    subSubSystem: code?.subSubSystemCode || '0', assy: code?.assyCode || '00', rpc: 'A', originator: originator.trim().toUpperCase(), variant: 'A', issue: '001',
    security: (status && find(status, 'security')?.getAttribute('securityClassification')) || Object.keys(SECURITY_LABELS)[0] || '01',
  };
}

function originatorOf(app: App, ed: DocumentEditor): string {
  const status = find(ed.doc.xml, 'dmStatus');
  const own = (name: string) => (status && find(status, name)?.getAttribute('enterpriseCode')) || '';
  const refs = app.host?.projectRefs?.();
  return [own('originator'), refs?.originator.code, own('responsiblePartnerCompany'), refs?.responsiblePartner.code].find((c) => !!c && /^[A-Za-z0-9]{5}$/.test(c)) ?? '';
}

let uid = 0;
const labelled = (text: string, control: HTMLElement, hint?: string): HTMLElement => {
  control.id = `gc-${++uid}`;
  return h('div', { class: 'field' }, h('label', { for: control.id }, text), control, hint ? h('div', { class: 'field-hint' }, hint) : null);
};

export function graphicChooser(app: App, ed: DocumentEditor, opts: { current?: string; file?: File; /** the picture is a symbol (a reusable icon) */ symbol?: boolean } = {}): GraphicChooser {
  const host = app.host;
  const canStore = !!host?.createIcn;
  const icn = h('input', { class: 'input', value: opts.current ?? '', placeholder: 'ICN-…', spellcheck: 'false' }) as HTMLInputElement;
  const originator = h('input', { class: 'input', value: originatorOf(app, ed), maxlength: '5', spellcheck: 'false' }) as HTMLInputElement;
  const file = h('input', { type: 'file', accept: 'image/*,.cgm,.svg,.tif,.tiff', class: 'input' }) as HTMLInputElement;
  const search = h('input', { class: 'input', type: 'search', placeholder: 'Search the project’s graphics', 'aria-label': 'Search graphics' }) as HTMLInputElement;
  const grid = h('div', { class: 'symbol-grid' });
  // the two ways to give the picture its number
  let mode: 'auto' | 'manual' = canStore ? 'auto' : 'manual';
  const radio = (value: 'auto' | 'manual', text: string) => {
    const i = h('input', { type: 'radio', name: `gc-icn-${uid + 1}`, value }) as HTMLInputElement;
    i.checked = value === mode;
    i.addEventListener('change', () => { if (i.checked) setMode(value); });
    return h('label', { class: 'check' }, i, h('span', null, text));
  };
  const modes = h('div', { class: 'gc-modes', role: 'radiogroup', 'aria-label': 'ICN number' }, radio('auto', 'Generate the ICN automatically'), radio('manual', 'Write the ICN myself'));
  const gridNote = h('p', { class: 'confirm-text' }, host?.projectGraphics ? 'Loading the project’s graphics…' : 'There is no project here: bring a picture from this computer.');
  const preview = h('div', { class: 'img-preview' }, 'No image selected');
  const note = h('p', { class: 'confirm-text', role: 'status' });
  /** a picture that still has to be stored under an ICN */
  let pending: File | null = null;
  let chosen: ProjectGraphic | null = null;
  let typed = false; // the author wrote the ICN: it is used as it is
  let generated = ''; // the number offered, so that it is told apart from a typed one
  let pictures: ProjectGraphic[] = [];
  let url: string | null = null;
  let turn = 0;
  const release = () => { if (url) URL.revokeObjectURL(url); url = null; };

  const show = (src: string | null, alt: string) => {
    clear(preview);
    if (src) preview.appendChild(h('img', { src, alt }));
    else preview.textContent = alt;
  };

  const setMode = (next: 'auto' | 'manual') => {
    mode = next; typed = false;
    icn.readOnly = mode === 'auto';
    originator.disabled = mode === 'manual';
    if (mode === 'manual') {
      ++turn;
      if (icn.value === generated) icn.value = '';
      note.textContent = 'Write the ICN. It starts with ICN-, and the picture is stored in the project under it.';
      icn.focus();
    } else {
      note.textContent = '';
      if (pending) void offer();
      else if (chosen?.icn) icn.value = chosen.icn;
      else if (chosen) void useProject(chosen);
      else icn.value = opts.current ?? '';
    }
  };

  /** Offer the next ICN for this data module, for a picture that has none. */
  const offer = async () => {
    const mine = ++turn;
    if (!pending || !canStore || mode !== 'auto') return;
    const parts = icnPartsOf(ed, originator.value);
    if (!/^[A-Z0-9]{5}$/.test(parts.originator)) { icn.value = ''; note.textContent = 'Enter the 5-character originator (CAGE) code, and the ICN is generated.'; return; }
    try {
      const next = await host!.nextIcn!(parts);
      if (mine !== turn) return;
      generated = next; icn.value = next; note.textContent = 'A new ICN is generated for this picture; it is stored in the project when you insert it.';
    } catch (e) { if (mine === turn) { icn.value = ''; note.textContent = e instanceof Error ? e.message : String(e); } }
  };

  const mark = () => { for (const b of Array.from(grid.children)) b.setAttribute('aria-pressed', String(b.getAttribute('title') === chosen?.name)); };

  const useProject = async (g: ProjectGraphic) => {
    ++turn; chosen = g; pending = null; typed = false; file.value = ''; release(); mark(); show(g.url, g.name);
    if (g.icn) { icn.value = g.icn; note.textContent = 'This picture already has its ICN. Choose “Write the ICN myself” to store a copy under another number.'; if (mode === 'manual') note.textContent = 'Change the number to store a copy of this picture under it.'; return; }
    if (mode === 'auto') icn.value = ''; note.textContent = 'Reading the picture…';
    const mine = turn;
    try {
      const res = await fetch(g.url, { credentials: 'same-origin' });
      if (!res.ok) throw new Error(`The picture could not be read (${res.status}).`);
      const blob = await res.blob();
      if (mine !== turn) return;
      pending = new File([blob], g.name, { type: blob.type });
      if (mode === 'auto') await offer(); else note.textContent = 'Write the ICN for this picture.';
    } catch (e) { note.textContent = e instanceof Error ? e.message : String(e); }
  };

  const useFile = (f: File) => {
    ++turn; chosen = null; pending = f; typed = false; mark(); release(); note.textContent = '';
    if (f.type.startsWith('image/')) show((url = URL.createObjectURL(f)), f.name); else show(null, `${f.name} (preview not available)`);
    // a file that is already named as an ICN keeps that name; a typed number is never overwritten
    if (/^ICN-/i.test(f.name) || !canStore || !STORABLE.test(f.name)) { if (mode === 'auto' || !icn.value) icn.value = ImageStore.icnName(f.name); generated = ''; return; }
    if (mode === 'auto') void offer();
  };

  const draw = () => {
    clear(grid);
    const q = search.value.trim().toLowerCase();
    for (const g of pictures.filter((p) => !q || p.name.toLowerCase().includes(q))) {
      grid.appendChild(h('button', { class: 'symbol-pick', type: 'button', title: g.name, 'aria-pressed': String(g.name === chosen?.name), on: { click: () => { void useProject(g); } } },
        h('img', { src: g.url, alt: '', loading: 'lazy' }), h('span', null, g.icn ?? g.name), g.icn ? null : h('em', null, 'gets an ICN')));
    }
  };

  file.addEventListener('change', () => { const f = file.files?.[0]; if (f) useFile(f); });
  search.addEventListener('input', draw);
  icn.addEventListener('input', () => { typed = icn.value.trim() !== generated; if (!pending && !chosen) { const u = app.images.resolver(icn.value.trim()); show(u, u ? icn.value : 'No image selected'); } });
  originator.addEventListener('input', () => { typed = false; void offer(); });
  icn.readOnly = mode === 'auto';

  host?.projectGraphics?.().then((list) => {
    pictures = list;
    gridNote.textContent = list.length ? '' : 'The project has no graphics yet: bring one from this computer.';
    draw();
  }, () => { gridNote.textContent = 'The project’s graphics could not be listed.'; });
  if (opts.current) { const u = app.images.resolver(opts.current); show(u, u ? opts.current : 'No image linked'); }
  if (opts.file) useFile(opts.file);

  const el = h('div', { class: 'graphic-chooser' },
    h('div', { class: 'form-section' }, 'From the project'), search, gridNote, grid,
    h('div', { class: 'form-section' }, 'Or upload from this computer'),
    h('div', { class: 'form-grid two' }, h('div', null,
      labelled('Image file', file),
      canStore ? modes : null,
      canStore ? labelled('Originator (CAGE code)', originator, 'Part of a generated ICN') : null,
      labelled('Information control number (ICN)', icn, 'e.g. ICN-EXAMPLE-A-000000-A-00001-00001-A-001-01'),
    ), preview),
    note);

  return {
    el,
    dispose: release,
    async take() {
      let name = icn.value.trim();
      if (!name || !/^[A-Za-z_][\w.-]*$/.test(name)) return mode === 'auto' ? 'Choose a picture or upload one, so that its ICN can be generated.' : 'Write a valid ICN (an XML name, e.g. ICN-…).';
      // a project picture under a number the author wrote instead of its own: a copy of it is stored under that number
      if (canStore && mode === 'manual' && chosen && !pending && name !== chosen.icn) {
        try {
          const res = await fetch(chosen.url, { credentials: 'same-origin' });
          if (!res.ok) return `The picture could not be read (${res.status}).`;
          const blob = await res.blob();
          pending = new File([blob], chosen.name, { type: blob.type });
          typed = true;
        } catch (e) { return `The picture could not be read: ${e instanceof Error ? e.message : String(e)}`; }
      }
      if (canStore && pending && STORABLE.test(pending.name) && !/^ICN-/i.test(name)) return 'An ICN starts with ICN- (for example ICN-MODEL-A-000000-A-00001-00001-A-001-01).';
      if (chosen && !pending) {
        if (!app.images.has(name)) {
          try { const res = await fetch(chosen.url, { credentials: 'same-origin' }); if (res.ok) await app.images.add(await res.blob(), name); } catch { /* the sheet shows the ICN in place of a picture it cannot load */ }
        }
        return { icn: name, fileName: chosen.name, notation: NOTATION[ext(chosen.name)] };
      }
      if (!pending) return { icn: name };
      let fileName = `${name}.${ext(pending.name)}`;
      if (canStore && STORABLE.test(pending.name) && /^ICN-/i.test(name)) {
        try {
          const made = mode === 'auto' && name === generated ? await host!.createIcn!(icnPartsOf(ed, originator.value), pending, !!opts.symbol) : await host!.storeIcn!(name, pending);
          name = made.icn; fileName = made.fileName;
        } catch (e) { return `The picture was not stored: ${e instanceof Error ? e.message : String(e)}`; }
      } else if (canStore) app.toast('The picture is only linked here: add it under Graphics under an ICN- name so that the PDF has it.', 'warning');
      await app.images.add(pending, name);
      return { icn: name, fileName, notation: NOTATION[ext(fileName)] };
    },
  };
}
