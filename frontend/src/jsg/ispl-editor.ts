// The JSG Illustrated Spare Parts List editor.
//
// An ISPL is mostly data: a certificate, a standard preface, a few tables, and then plates - each plate a picture (or a grid of pictures with their references) and the
// table of the parts shown on it. So this editor is a structured one: every part of the printed list is a card, the parts table is a grid of cells you type into (and paste rows
// into from a spreadsheet), and the PDF engine on the server sets the pages. It edits the model (./model.ts) directly.
//
// Independent of the User Handbook editor's text editing, of the JSS editor (src/jss) and of the S1000D Studio (src/studio): it shares only ./shared.ts (host, look, picture chooser, cover card).

import { EXTRA_KEYS, PART_COLUMNS, plateColumns, partWords, setPartWords, type PartKey, newPara, newPart, newPlate, newView, newTable, parentRef, text, type Appendix, type Graphic, type Inline, type JsgDoc, type PartRow, type Para, type Plate, type PlateColumn, type PlateView, type Table } from './model';
import { inlineHtml, readInline } from './editor';
import { sheetPart } from './previewMarkers';
import type { PartTarget } from '../lib/previewPart';
import { captureCaret, insertAtCaret, pickSymbol, symbolElement } from '../lib/symbols';
import { plain as plainOf } from './model';
import { TableTools } from './tableTools';
import { PictureTools } from './pictureTools';
import { attachTableResize } from './tableResize';
import { splitNote, withNote } from './notes';
import { BASE_CSS, button, injectCss, mk, openMenu, pickGraphic, tabbedBar, type MenuItem, type JsgCollab, type JsgEditorLike, type JsgEditorOptions, type JsgFinding, type JsgHost, type JsgLiveSurface, type JsgSlot } from './shared';
import { mountIsplPreview, type PreviewHandle } from './ispl-preview';
import { parseJsg, serializeJsg } from './xml';
import { confirmDialog, promptDialog } from '../lib/dialogs';

const CSS = `
.jsg-isplsheet{margin:0 auto;max-width:1180px;padding:18px 24px 60px;background:var(--sheet);color:var(--sheet-ink);box-shadow:var(--paper-sheet-shadow);font:12pt/1.2 var(--font-paper-serif);caret-color:var(--sel)}
.jsg-isplsheet .jsg-card{margin:12px 0}
.jsg-isplsheet .jsg-card h3{font-size:13px}
.jsg-plate{border:1px solid var(--sheet-jsg-placeholder);border-radius:5px;margin:16px 0;background:var(--sheet)}
.jsg-plate>header{display:flex;flex-wrap:wrap;gap:6px;align-items:center;padding:8px 10px;background:var(--sheet-jsg-plate-head);border-bottom:1px solid var(--sheet-jsg-line);font:12px system-ui,sans-serif}
.jsg-plate>header input[type=text]{font:13px system-ui;padding:3px 6px;border:1px solid var(--sheet-jsg-line);border-radius:3px;background:var(--sheet);color:var(--sheet-ink)}
.jsg-plate>header .ref{width:90px;font-weight:bold}.jsg-plate>header .ttl{width:220px}.jsg-plate>header .cap{width:260px}
.jsg-plate.sel>header{background:var(--sheet-jsg-plate-sel)}
.jsg-view{margin:10px;padding:8px;border:1px dashed var(--sheet-jsg-card-border);border-radius:4px;font:12px system-ui,sans-serif}
.jsg-view .pics{display:flex;flex-wrap:wrap;gap:8px;margin:6px 0}
.jsg-view .pic{width:150px;border:1px solid var(--sheet-jsg-line);border-radius:3px;padding:4px;text-align:center;background:var(--sheet-jsg-card-bg)}
.jsg-view .pic img{max-width:100%;max-height:90px;display:block;margin:0 auto 4px}
.jsg-view .pic input{width:100%;box-sizing:border-box;font:11px system-ui;padding:2px 4px;border:1px solid var(--sheet-jsg-line);border-radius:3px;background:var(--sheet);color:var(--sheet-ink)}
.jsg-view .pic button{margin-top:4px;font:11px system-ui;padding:1px 7px;border:1px solid var(--sheet-jsg-line);border-radius:3px;background:var(--sheet);color:var(--sheet-ink);cursor:pointer}
.jsg-grid{overflow:auto;margin-top:6px}
.jsg-grid table{border-collapse:collapse;font:12px "Times New Roman",serif}
.jsg-grid th,.jsg-grid td{border:1px solid var(--sheet-grid-rule);padding:0}
.jsg-grid th{background:var(--sheet-jsg-grid-head);font-weight:bold;padding:3px 4px;text-align:center}
.jsg-grid td input{border:0;width:100%;box-sizing:border-box;padding:3px 4px;font:12px "Times New Roman",serif;background:transparent;color:inherit}
.jsg-grid td input:focus{outline:2px solid var(--sheet-jsg-grid-focus);background:var(--sheet-jsg-focus)}
.jsg-parts th[contenteditable]{outline:none;cursor:text}.jsg-parts th[contenteditable]:focus{background:var(--sheet-jsg-focus)}
.jsg-parts td.jsg-cellsel{outline:2px solid var(--accent);outline-offset:-2px}
.jsg-grid table.jsg-table{width:100%;font:12px "Times New Roman",serif}
.jsg-grid table.jsg-table td,.jsg-grid table.jsg-table th{padding:2px 4px;min-width:60px;vertical-align:middle}
.jsg-cell{min-height:1.2em;outline:none}.jsg-cell:focus{background:var(--sheet-jsg-focus)}
.jsg-noterow{display:flex;gap:6px;align-items:flex-start;margin:4px 0}.jsg-noterow>.lab{font:bold 12pt/1.25 "Times New Roman",serif;padding-top:5px}.jsg-noterow>.jsg-rich{flex:1;min-width:0;overflow-wrap:anywhere}
.jsg-isplsheet img.doc-symbol,.jsg-isplsheet .jsg-grid img{cursor:pointer}.jsg-isplsheet img.jsg-picsel,.jsg-isplsheet .jsg-picked{outline:2px solid var(--accent);outline-offset:1px}
.jsg-isplsheet:focus{outline:0}
.jsg-note{font:11px system-ui;color:var(--sheet-jsg-muted);margin:4px 0}
.jsg-rich{border:1px solid var(--sheet-jsg-line);border-radius:3px;padding:4px 6px;background:var(--sheet);min-height:20px;font:12pt/1.25 "Times New Roman",serif;outline:none;text-align:justify}
.jsg-rich:focus{background:var(--sheet-jsg-focus)}
.jsg-isplbody{flex:1;display:flex;min-height:0}
.jsg-isplbody>.jsg-scroll{flex:1 1 0;min-width:0}
.jsg-pvpane{flex:0 0 44%;min-width:320px;max-width:60%;overflow-y:auto;overflow-x:hidden;border-left:1px solid var(--preview-edge);background:var(--preview-canvas)}
.jsg-pvpane.off{display:none}
`;

export class IsplEditor implements JsgEditorLike, JsgLiveSurface {
  private readonly root: HTMLElement;
  private readonly doc: JsgDoc;
  private readonly host: JsgHost;
  private readonly readOnly: boolean;
  private dirty = false;
  private findings: JsgFinding[] = [];
  private sel = -1;
  private nav!: HTMLElement; private bar!: HTMLElement; private sheet!: HTMLElement; private status!: HTMLElement;
  private pvPane!: HTMLElement; private preview!: PreviewHandle; private pvTimer = 0; private pvOn = true; private pvBtn!: HTMLButtonElement;
  // Phase 3 (P3-1): live co-editing (collab/jsg.ts): changes are reported to the binding, "unsaved" is the room's, the fields drawn are listed (slots)
  private collab: JsgCollab | null = null;
  private slotList: JsgSlot[] = [];
  private slot(el: HTMLElement, owner: object, key: string | number, kind: JsgSlot['kind'], show: () => void): void { this.slotList.push({ el, owner, key, kind, show }); }
  private buttons = new Map<string, HTMLButtonElement>();
  private undoStack: string[] = []; private redoStack: string[] = []; private lastXml = ''; private histTimer: ReturnType<typeof setTimeout> | undefined; private restoring = false;
  // where the author is, kept as model objects so that it outlives a redraw
  private curView: { p: Plate; v: PlateView } | null = null; private curRow: PartRow | null = null; private curKey: PartKey | null = null; private headerOf = new WeakMap<Element, PartKey>(); private curTable: Table | null = null;
  private partSel = new Map<PartRow, Set<PartKey>>(); private partCellOf = new WeakMap<Element, { row: PartRow; key: PartKey }>(); private picked: { el: HTMLElement; t: Table } | null = null;
  private tableOwner = new WeakMap<Table, Appendix>(); private pictureEls = new WeakMap<Element, { g: Graphic; remove: () => void }>();
  private readonly cells = new TableTools({
    sheet: () => this.sheet, place: () => this.place(), notify: (m) => this.host.notify(m, 'info'), changed: (t) => this.tableChanged(t),
    insertSymbol: () => this.insertSymbol(), pickSymbol: () => pickSymbol(this.host, { pictures: true }),
  });
  private pictures!: PictureTools;
  private onKey = (e: KeyboardEvent): void => {
    const mod = e.ctrlKey || e.metaKey; const k = e.key.toLowerCase();
    if (mod && k === 's') { e.preventDefault(); this.host.onSaveRequested(); return; }
    if (this.readOnly || !this.root.contains(e.target as Node)) return;
    if (mod && k === 'z' && !e.shiftKey) { e.preventDefault(); this.undo(); }
    else if (mod && (k === 'y' || (k === 'z' && e.shiftKey))) { e.preventDefault(); this.redo(); }
    else if (mod && (k === 'b' || k === 'i' || k === 'u') && (this.cells.count > 1 || this.partCount() > 1)) { e.preventDefault(); this.buttons.get(k === 'b' ? 'tbold' : k === 'i' ? 'titalic' : 'tunder')?.click(); }
    else if (!mod && !e.altKey && this.editKey(e)) e.preventDefault();
  };

  constructor(host: HTMLElement, opts: JsgEditorOptions) {
    this.root = host; this.doc = opts.doc; this.host = opts.host; this.readOnly = opts.readOnly;
    injectCss('jsg-editor-css', BASE_CSS); injectCss('jsg-ispl-css', CSS);
    this.root.innerHTML = ''; this.root.classList.add('jsg-ed'); if (this.readOnly) this.root.classList.add('jsg-ro');
    this.nav = mk('aside', 'jsg-nav'); const main = mk('div', 'jsg-main'); this.bar = mk('div', 'jsg-bar'); const scroll = mk('div', 'jsg-scroll');
    this.sheet = mk('div', 'jsg-isplsheet'); this.sheet.setAttribute('data-testid', 'jsg-sheet');
    scroll.appendChild(this.sheet);
    // the grid on the left, the stencil-style page preview of the selected plate on the right; editing the grid redraws the preview
    const body = mk('div', 'jsg-isplbody'); this.pvPane = mk('div', 'jsg-pvpane'); this.pvPane.setAttribute('data-testid', 'jsg-preview');
    body.append(scroll, this.pvPane); this.status = mk('div', 'jsg-status'); this.status.setAttribute('data-testid', 'jsg-status'); main.append(this.bar, body, this.status); this.root.append(this.nav, main);
    try { this.pvOn = localStorage.getItem('agastya.jsg.ispl.preview') !== 'off'; } catch { /* the choice is only remembered when storage works */ }
    this.preview = mountIsplPreview(this.pvPane, (s) => this.host.imageUrl(s), (i) => { this.sel = i; this.schedulePreview(); document.getElementById(`jsg-pl-${i}`)?.scrollIntoView({ block: 'start' }); });
    this.pvPane.classList.toggle('off', !this.pvOn);
    document.addEventListener('keydown', this.onKey);          // the page, not just the editor: Ctrl+S must save after a dialog closed with focus on the body
    this.pictures = new PictureTools({
      root: host, notify: (m) => this.host.notify(m, 'info'), graphicOf: (img) => this.pictureEls.get(img),
      changed: () => { this.touch(false); this.checkpoint(); }, refocus: () => this.sheet.focus(),
    });
    this.sheet.tabIndex = -1;
    for (const t of ['focusin', 'mousedown']) this.sheet.addEventListener(t, (e) => this.notePlace(e.target as Element));
    this.sheet.addEventListener('mousedown', (e) => { this.unpick(); if (!(e.target as Element).closest('table.jsg-table')) this.cells.clear(); if (!(e.target as Element).closest('.jsg-parts')) this.clearParts(); });
    this.sheet.addEventListener('click', (e) => { if (!this.readOnly) this.pictures.click(e); });
    scroll.addEventListener('scroll', () => this.pictures.close());
    this.buildBar(); this.render();
    this.lastXml = serializeJsg(this.doc); this.refreshHistory();
  }

  destroy(): void { if (this.histTimer) clearTimeout(this.histTimer); this.pictures.close(); window.clearTimeout(this.pvTimer); this.preview.destroy(); document.removeEventListener('keydown', this.onKey); this.root.innerHTML = ''; this.root.classList.remove('jsg-ed', 'jsg-ro'); }
  isDirty(): boolean { return this.collab ? this.collab.dirty() : this.dirty; }
  // ── live co-editing (JsgLiveSurface) ──
  setCollab(c: JsgCollab | null): void { this.collab = c; if (this.histTimer) { clearTimeout(this.histTimer); this.histTimer = undefined; } this.refreshHistory(); }
  liveSlots(): JsgSlot[] { this.slotList = this.slotList.filter((s) => s.el.isConnected); return this.slotList; }
  liveRedraw(): void { const keep = this.sheet.parentElement?.scrollTop ?? 0; this.render(); if (this.sheet.parentElement) this.sheet.parentElement.scrollTop = keep; }
  afterRemote(): void { this.renderNav(); this.refreshStatus(); this.refreshHistory(); this.schedulePreview(); }
  liveParts(): { root: HTMLElement; sheet: HTMLElement; scroll: HTMLElement; nav: HTMLElement } { return { root: this.root, sheet: this.sheet, scroll: this.sheet.parentElement as HTMLElement, nav: this.nav }; }
  markSaved(): void { this.dirty = false; this.host.onDirty(false); }
  /** A recovered draft was loaded (FE-006): it counts as unsaved until it is saved. */
  markDirty(): void { this.dirty = true; this.host.onDirty(true); }
  getXml(): string { return serializeJsg(this.doc); }
  getDoc(): JsgDoc { return this.doc; }
  setFindings(f: JsgFinding[]): void { this.findings = f; this.renderNav(); }
  private touch(typing = true): void {
    if (this.collab) { this.collab.changed(typing); this.refreshHistory(); }
    else {
      if (!this.dirty) { this.dirty = true; this.host.onDirty(true); }
      if (!this.restoring) { if (this.histTimer) clearTimeout(this.histTimer); this.histTimer = setTimeout(() => this.checkpoint(), 600); }
    }
    this.refreshStatus(); this.schedulePreview();
  }
  // ── history: the room's while live, else snapshots of the document ──
  private checkpoint(): void {
    if (this.histTimer) { clearTimeout(this.histTimer); this.histTimer = undefined; }
    if (this.restoring || this.collab) return;
    const now = serializeJsg(this.doc); if (now === this.lastXml) return;
    this.undoStack.push(this.lastXml); if (this.undoStack.length > 100) this.undoStack.shift();
    this.redoStack = []; this.lastXml = now; this.refreshHistory();
  }
  undo(): void { this.step(false); }
  redo(): void { this.step(true); }
  private step(forward: boolean): void {
    if (this.readOnly) return;
    if (this.collab) { if (forward) this.collab.redo(); else this.collab.undo(); return; }
    this.checkpoint();
    const xml = (forward ? this.redoStack : this.undoStack).pop(); if (xml === undefined) return this.host.notify(forward ? 'Nothing to redo.' : 'Nothing to undo.', 'info');
    (forward ? this.undoStack : this.redoStack).push(this.lastXml);
    this.restoring = true;
    try {
      Object.assign(this.doc, parseJsg(xml)); this.lastXml = xml;
      this.curView = null; this.curRow = null; this.curTable = null; this.cells.reset(); this.partSel.clear();
      this.keepScroll(); this.dirty = true; this.host.onDirty(true);
    } finally { this.restoring = false; }
    this.refreshHistory(); this.sheet.focus();
  }
  private refreshHistory(): void {
    const u = this.buttons.get('undo'); const r = this.buttons.get('redo');
    if (u) u.disabled = this.readOnly || !(this.collab ? this.collab.canUndo() : this.undoStack.length); if (r) r.disabled = this.readOnly || !(this.collab ? this.collab.canRedo() : this.redoStack.length);
  }
  /** Redraw the preview shortly after the last edit (typing in the grid must not redraw on every key). */
  private schedulePreview(): void {
    if (!this.pvOn) return; window.clearTimeout(this.pvTimer);
    this.pvTimer = window.setTimeout(() => this.preview.update(this.doc, Math.max(0, Math.min(this.sel < 0 ? 0 : this.sel, this.doc.plates.length - 1))), 120);
  }

  private lastField: Element | null = null;
  private lastAt: Element | null = null;
  private watched = false;
  /** The data module the author is in (a plate or an appendix): what the Quick preview renders. */
  previewPart(): PartTarget | undefined { return sheetPart(this.sheet, this.doc, this.lastAt); }
  private watchPlace(): void { if (this.watched) return; this.watched = true; for (const t of ['focusin', 'mousedown']) this.sheet.addEventListener(t, (e) => { if (e.target !== this.sheet) this.lastAt = e.target as Element; }); }
  private async insertSymbol(): Promise<void> {
    const caret = captureCaret(this.sheet, this.lastField);
    if (!caret) { this.host.notify('Click where the symbol should go first, for example in a table cell.', 'info'); return; }
    const pick = await pickSymbol(this.host, { pictures: caret.kind === 'text' && caret.el.dataset.rich === '1' });
    if (!pick) return;
    insertAtCaret(caret, pick.kind === 'char' ? pick.ch : symbolElement(document, pick.src, pick.height, this.host.imageUrl(pick.src)));
  }

  // ── toolbar: a ribbon; everything done to a table is here, not beside the table ─────────────────────────────────────────────
  private buildBar(): void {
    const b = (id: string, label: string, title: string, run: (btn: HTMLButtonElement) => void) => ({ id, label, title, run });
    // formatting works on both kinds of table: the chosen cells, else the one the cursor is in
    const either = (table: (btn: HTMLButtonElement) => void, parts: (btn: HTMLButtonElement) => void) => (btn: HTMLButtonElement): void => {
      if (this.curTable) table(btn); else if (this.partTargets().length) parts(btn); else this.host.notify('Click in a table cell first.', 'info');
    };
    const cellsOnly = (run: (btn: HTMLButtonElement) => void) => (btn: HTMLButtonElement): void => {
      if (this.curTable) run(btn);
      else this.host.notify(this.curView ? 'This works on the tables of the appendices, not on the parts list.' : 'Click in a table cell first.', 'info');
    };
    this.buttons = tabbedBar(this.bar, [
      { id: 'plates', label: 'Plates', groups: [
        { label: 'Add', buttons: [
          b('plate', '+ Plate', 'Add a plate after the selected one (the reference is suggested from it)', () => this.addPlate(false)),
          b('subplate', '+ Sub-plate', 'Add a plate under the selected one (I-A -> I-A/1)', () => this.addPlate(true)),
          b('view', '+ View', 'Add a view (a picture page and its parts table) to the selected plate', () => { const p = this.plate(); if (p) { p.views.push(newView()); this.redraw(); } }),
        ] },
        { label: 'Selected plate', buttons: [
          b('plateup', '↑', 'Move the selected plate up', () => this.movePlate(-1)), b('platedown', '↓', 'Move the selected plate down', () => this.movePlate(1)),
          b('duplicate', 'Duplicate', 'Copy the selected plate with its views and parts', () => this.duplicatePlate()),
          b('delplate', 'Delete plate', 'Delete the selected plate', () => this.deletePlate()),
          b('delview', 'Remove view', 'Remove the view the cursor is in', () => this.removeView()),
        ] },
      ] },
      { id: 'insert', label: 'Insert', groups: [
        { label: 'Appendix', buttons: [
          b('appendix', '+ Appendix', 'Add an appendix (APPX ‘A’ ...: a list of spares, tools, suppliers ...) with a table', () => this.addAppendix()),
          b('sentence', '+ Sentence', 'Add a sentence under the title of the appendix you are in', () => { const a = this.appendix(); if (a) { a.children.unshift(newPara('', 2)); this.redraw(); } }),
          b('table', '+ Table', 'Add a table to the appendix you are in', () => { const a = this.appendix(); if (a) { a.children.push(newTable(2, 4)); this.redraw(); } }),
        ] },
        { label: 'Plate', buttons: [b('note', 'Note', 'Add a "Note:" line under the parts table of the view you are in', () => this.addNote())] },
        { label: 'Character', buttons: [b('symbol', 'Symbol…', 'Put a character where you are typing, in a table cell or a field (picture symbols go in the sentences and cells)', () => void this.insertSymbol())] },
      ] },
      { id: 'table', label: 'Table', hint: 'Click in a cell first.', groups: [
        { label: 'Rows', buttons: [
          b('row+', 'Row +', 'Add a row below the cursor (in a parts list: a new part)', () => this.rowOp('row+')),
          b('row-', 'Row −', 'Delete the row, or the selected rows', () => this.rowOp('row-')),
          b('rowup', 'Row ↑', 'Move the part up', () => this.rowOp('up')), b('rowdown', 'Row ↓', 'Move the part down', () => this.rowOp('down')),
          b('rowcopy', 'Copy row', 'Copy the part below itself', () => this.rowOp('copy')),
          b('grouprow', 'Group row', 'Add a row that is one cell across the table', () => this.groupRow()),
          b('paste', 'Paste rows', 'Add rows copied from a spreadsheet', () => this.pasteRows()),
        ] },
        { label: 'Columns', buttons: [
          b('col+', 'Col +', 'Add a column right of the cursor', () => this.columnOp('add')),
          b('col-', 'Col −', 'Delete the column, or the selected columns', () => this.columnOp('delete')),
          b('colleft', 'Col ←', 'Move the column left (parts list)', () => this.columnOp('left')),
          b('colright', 'Col →', 'Move the column right (parts list)', () => this.columnOp('right')),
          b('colreset', 'Stencil columns', 'Put the parts list back to the stencil’s columns', () => this.columnOp('reset')),
        ] },
        { label: 'Cells', buttons: [
          b('tselect', 'Select ▾', 'Select a row, a column or the whole table (or drag across cells, Shift+click, Ctrl+click)', either((btn) => openMenu(btn, this.cells.selectMenu()), (btn) => openMenu(btn, this.partSelectMenu()))),
          b('merge', 'Merge cells', 'Merge the selected cells into one', cellsOnly(() => this.cells.merge())),
          b('mergeright', 'Merge right', 'Merge this cell with the one to its right', cellsOnly(() => this.cells.merge('right'))),
          b('mergedown', 'Merge down', 'Merge this cell with the one below it', cellsOnly(() => this.cells.merge('down'))),
          b('split', 'Split', 'Split merged cells back into single cells', cellsOnly(() => this.cells.split())),
        ] },
        { label: 'In a cell', buttons: [
          b('tsymbol', 'Picture / symbol…', 'Put a picture or a character in the current cell, or in every selected cell', either(() => void this.cells.symbol(), () => void this.partSymbol())),
          b('tbold', 'Bold cells', 'Switch the selected cells to bold or back', either(() => this.cells.bold(), () => this.partToggle('bold'))),
          b('titalic', 'Italic cells', 'Switch the text of the selected cells to italic or back', either(() => this.cells.mark('i'), () => this.partToggle('italic'))),
          b('tunder', 'Underline cells', 'Underline the text of the selected cells, or take it off', either(() => this.cells.mark('u'), () => this.partToggle('underline'))),
        ] },
        { label: 'Alignment and size', buttons: [
          b('talign', 'Align ▾', 'Align the text of a cell, a column or the whole table', either((btn) => openMenu(btn, this.cells.alignMenu()), (btn) => openMenu(btn, this.partAlignMenu()))),
          b('thead', 'Header row', 'Switch the first row between a header and an ordinary row', cellsOnly(() => this.cells.toggleHeader())),
          b('equal', 'Equal columns', 'Give every column the same width', cellsOnly(() => this.cells.equalColumns())),
          b('deltable', 'Remove table', 'Remove the table the cursor is in', cellsOnly(() => this.removeTable(this.curTable!))),
        ] },
      ] },
      { id: 'document', label: 'Document', groups: [
        { label: 'Check', buttons: [{ ...b('check', 'Check', 'Check the document without saving', () => this.host.onCheckRequested()), edit: false }] },
      ] },
    ], { readOnly: this.readOnly, storageKey: 'agastya.jsg.ispl.tab', quick: [
      { id: 'undo', label: '↶ Undo', title: 'Undo (Ctrl+Z)', run: () => this.undo() }, { id: 'redo', label: '↷ Redo', title: 'Redo (Ctrl+Y)', run: () => this.redo() },
      { id: 'preview', label: 'Page preview', title: 'Show the stencil-style pages of the selected plate beside the grid', run: () => this.togglePreview(), edit: false },
    ] });
    this.sheet.addEventListener('focusin', (e) => { this.lastField = e.target as Element; });
    this.pvBtn = this.buttons.get('preview')!; this.pvBtn.setAttribute('aria-pressed', String(this.pvOn)); this.pvBtn.setAttribute('data-testid', 'jsg-preview-toggle');
  }
  private togglePreview(): void {
    this.pvOn = !this.pvOn; try { localStorage.setItem('agastya.jsg.ispl.preview', this.pvOn ? 'on' : 'off'); } catch { /* not remembered */ }
    this.pvPane.classList.toggle('off', !this.pvOn); this.pvBtn.setAttribute('aria-pressed', String(this.pvOn)); if (this.pvOn) this.schedulePreview();
  }

  // ── where the author is ──────────────────────────────────────────────────────────────────────────────────────────────────────
  private viewOf = new WeakMap<Element, { p: Plate; v: PlateView }>(); private rowOf = new WeakMap<Element, PartRow>(); private appendixOf = new WeakMap<Element, Appendix>();
  private curAppendix: Appendix | null = null;
  private notePlace(at: Element): void {
    if (at === this.sheet) return;                                     // focus taken by the sheet itself (a click on a label): not a place
    const view = at.closest('.jsg-isplview'); const row = at.closest('.jsg-parts tr'); const table = at.closest('table.jsg-table') as unknown as { _jsg?: Table } | null; const app = at.closest('.jsg-plate');
    this.curView = view ? this.viewOf.get(view) ?? null : null; this.curRow = row ? this.rowOf.get(row) ?? null : null;
    const cell = at.closest('.jsg-parts td, .jsg-parts th'); this.curKey = cell ? this.partCellOf.get(cell)?.key ?? this.headerOf.get(cell) ?? null : null;
    this.curTable = table?._jsg ?? null; this.curAppendix = app ? this.appendixOf.get(app) ?? null : null;
  }
  private place(): Element | null {
    const a = document.activeElement;
    if (a && a !== this.sheet && this.sheet.contains(a) && a.closest('table.jsg-table')) return a;
    return this.lastAt?.isConnected ? this.lastAt : null;
  }
  private appendix(): Appendix | null {
    const a = this.curAppendix ?? (this.doc.appendices.length === 1 ? this.doc.appendices[0] : null);
    if (!a) this.host.notify('Click in an appendix first.', 'info');
    return a;
  }
  private view(): { p: Plate; v: PlateView } | null {
    const p = this.doc.plates[this.sel];
    const x = this.curView ?? (p && p.views.length === 1 ? { p, v: p.views[0] } : null);
    if (!x) this.host.notify('Click in a view of a plate first.', 'info');
    return x;
  }
  private addAppendix(): void {
    const a: Appendix = { k: 'appendix', label: String.fromCharCode(65 + this.doc.appendices.length), title: 'NEW APPENDIX', orientation: 'landscape', children: [newPara('', 2), newTable(2, 4)] };
    (a.children[1] as Table).head = [{ cells: ['Sr. No.', 'Description', 'Quantity', 'Remark'].map((t) => ({ parts: [{ k: 'text' as const, inline: text(t) }] })) }];
    this.doc.appendices.push(a); this.redraw();
  }
  private addNote(): void {
    const x = this.view(); if (!x) return;
    (x.v.notes ??= []).push(text('Note: ')); this.redraw();
    const card = Array.from(this.sheet.querySelectorAll('.jsg-isplview')).find((e) => this.viewOf.get(e)?.v === x.v);
    const fields = card?.querySelectorAll<HTMLElement>('.jsg-noterow .jsg-rich'); fields?.[fields.length - 1]?.focus();
  }
  private removeView(): void {
    const x = this.view(); if (!x) return; const { p, v } = x;
    const drop = (): void => { const i = p.views.indexOf(v); if (i >= 0) { p.views.splice(i, 1); this.curView = null; this.redraw(); } };
    if (p.views.length > 1) { drop(); return; }
    void confirmDialog({ title: 'Remove the only view?', message: `This removes the only view of plate ${p.ref} with its ${v.parts.length} part${v.parts.length === 1 ? '' : 's'}.`, confirmLabel: 'Remove view', danger: true }).then((ok) => { if (ok) drop(); });
  }

  // ── tables ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────
  /** After a command changed a table: record it, draw again, and put the cursor back where it was. */
  private tableChanged(t: Table): void {
    const at = this.cells.activeCell(); this.redraw();
    const tb = Array.from(this.sheet.querySelectorAll<HTMLElement>('table.jsg-table')).find((x) => (x as unknown as { _jsg?: Table })._jsg === t);
    const cell = (at && tb?.querySelector<HTMLElement>(`[data-r="${at.r}"][data-c="${at.c}"] [contenteditable="true"]`)) || tb?.querySelector<HTMLElement>('[contenteditable="true"]');
    if (cell) { cell.focus(); this.lastAt = cell; this.notePlace(cell); }
  }
  private emptyRow(n: number): Table['body'][number] { return { cells: Array.from({ length: n }, () => ({ parts: [{ k: 'text' as const, inline: [] }] })) }; }
  private newPartRow(p: Plate, v: PlateView): PartRow { const n = v.parts.length + 1; const r = newPart(String(n).padStart(2, '0')); r.plateRef = `${p.ref}/${n}`; return r; }
  /** Rows: of the appendix table the cursor is in, else of the parts list of the view the cursor is in. */
  private rowOp(op: 'row+' | 'row-' | 'up' | 'down' | 'copy'): void {
    if (this.curTable) {
      if (op === 'row+' || op === 'row-') return this.cells.rowsAndColumns(op);
      return this.host.notify('Moving and copying rows works on the parts list.', 'info');
    }
    const x = this.view(); if (!x) return; const { p, v } = x;
    const at = this.curRow ? v.parts.indexOf(this.curRow) : -1;
    if (op === 'row+') { const r = this.newPartRow(p, v); v.parts.splice(at < 0 ? v.parts.length : at + 1, 0, r); this.curRow = r; }
    else {
      const chosen = this.partSel.size && op === 'row-' ? v.parts.filter((r) => this.partSel.has(r)) : at >= 0 ? [v.parts[at]] : [];
      if (!chosen.length) return this.host.notify('Click in a row of the parts list first.', 'info');
      if (op === 'row-') { v.parts = v.parts.filter((r) => !chosen.includes(r)); this.curRow = null; }
      else if (op === 'copy') v.parts.splice(at + 1, 0, { ...v.parts[at] });
      else { const to = at + (op === 'up' ? -1 : 1); if (to < 0 || to >= v.parts.length) return; [v.parts[at], v.parts[to]] = [v.parts[to], v.parts[at]]; }
    }
    this.partSel.clear(); this.curView = x; this.redraw();
  }
  /** Columns: of the appendix table the cursor is in, else of the parts list (they are the plate's: every view of it has the same). */
  private columnOp(op: 'add' | 'delete' | 'left' | 'right' | 'reset'): void {
    if (this.curTable) {
      if (op === 'add' || op === 'delete') return this.cells.rowsAndColumns(op === 'add' ? 'col+' : 'col-');
      return this.host.notify('This works on the parts list.', 'info');
    }
    const x = this.view(); if (!x) return; const { p } = x;
    const extras = (keys: PartKey[]): void => { for (const r of p.views.flatMap((v) => v.parts)) for (const k of keys) { delete r[k]; setPartWords(r, k, []); } };
    if (op === 'reset') {
      if (!p.columns) return this.host.notify('This parts list has the stencil’s columns.', 'info');
      extras(EXTRA_KEYS); delete p.columns; this.curKey = null; this.partSel.clear(); this.redraw(); return;
    }
    const shown = plateColumns(p).map((c) => c.key);
    const chosen = this.partSel.size ? shown.filter((k) => [...this.partSel.values()].some((set) => set.has(k))) : this.curKey ? [this.curKey] : [];
    if (op !== 'add' && !chosen.length) return this.host.notify('Click in a column of the parts list first.', 'info');
    const list: PlateColumn[] = p.columns ?? plateColumns(p).map((c) => ({ key: c.key }));
    const at = (key: PartKey): number => list.findIndex((c) => c.key === key);
    let added: PartKey | null = null;
    if (op === 'add') {
      added = EXTRA_KEYS.find((k) => at(k) < 0) ?? null;
      if (!added) return this.host.notify('A parts list takes up to six added columns.', 'info');
      extras([added]);
      list.splice(chosen.length ? at(chosen[chosen.length - 1]) + 1 : list.length, 0, { key: added, title: 'New column' });
    } else if (op === 'delete') {
      if (chosen.length >= shown.length) return this.host.notify('A table keeps at least one column.', 'info');
      for (const k of chosen) list.splice(at(k), 1);
      extras(chosen.filter((k) => EXTRA_KEYS.includes(k)));                    // a stencil column keeps its words: "Stencil columns" brings it back
      if (chosen.includes('qtySet')) p.setColumn = false;
      this.curKey = null;
    } else {
      const from = at(chosen[0]); const to = from + (op === 'left' ? -1 : 1);
      if (to < 0 || to >= list.length) return;
      [list[from], list[to]] = [list[to], list[from]]; this.curKey = chosen[0];
    }
    p.columns = list; this.partSel.clear(); this.curView = x; this.redraw();
    if (!added) return;
    const head = Array.from(this.sheet.querySelectorAll<HTMLElement>('.jsg-parts th')).find((th) => this.headerOf.get(th) === added && this.viewOf.get(th.closest('.jsg-isplview')!)?.v === x.v);
    if (head) { head.focus(); window.getSelection()?.selectAllChildren(head); }                  // type its heading
  }
  private groupRow(): void {
    const t = this.curTable; if (!t) return this.host.notify('Click in a table of an appendix first.', 'info');
    const n = Math.max(1, ...[...t.head, ...t.body].map((r) => r.cells.reduce((m, c) => m + (c.colspan ?? 1), 0)));
    t.body.push({ cells: [{ colspan: n, parts: [{ k: 'text', inline: [] }] }] }); this.tableChanged(t);
  }
  private pasteRows(): void {
    const t = this.curTable;
    const lines = (txt: string): string[][] => txt.split(/\r?\n/).filter((l) => l.trim()).map((l) => l.split('\t').map((c) => c.trim()));
    if (t) {
      const n = Math.max(1, ...[...t.head, ...t.body].map((r) => r.cells.reduce((m, c) => m + (c.colspan ?? 1), 0)));
      void promptDialog({ title: 'Paste rows', label: 'Rows', hint: 'Tab-separated, one row per line.', message: 'Paste rows copied from a spreadsheet (tab-separated, one row per line).', multiline: true, confirmLabel: 'Add rows' }).then((txt) => {
        if (!txt) return;
        for (const cells of lines(txt)) { const row = this.emptyRow(n); row.cells.forEach((c, k) => { c.parts = [{ k: 'text', inline: text(cells[k] ?? '') }]; }); t.body.push(row); }
        this.redraw();
      });
      return;
    }
    const x = this.view(); if (!x) return;
    const cols = plateColumns(x.p);
    void promptDialog({ title: 'Paste parts', label: 'Rows', hint: `Columns in order: ${cols.map((c) => c.label).join(' | ')}`, message: 'Paste rows copied from a spreadsheet (tab-separated, one part per line).', multiline: true, confirmLabel: 'Add parts' }).then((txt) => {
      if (!txt) return;
      for (const cells of lines(txt)) { const r = newPart(); cols.forEach((c, k) => { r[c.key] = cells[k] ?? ''; }); x.v.parts.push(r); }
      this.redraw();
    });
  }
  private removeTable(t: Table): void {
    const a = this.tableOwner.get(t); const i = a ? a.children.indexOf(t) : -1; if (!a || i < 0) return;
    a.children.splice(i, 1); this.curTable = null; this.cells.reset(); this.redraw(); this.sheet.focus();
  }

  // ── the keyboard ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
  private unpick(): void { this.picked?.el.classList.remove('jsg-picked'); this.picked = null; }
  private clearParts(): void { this.partSel.clear(); this.paintParts(); }
  /** As in the handbook: Delete empties the chosen cells or rows; Esc in a table selects it and Delete removes it; a picture clicked is removed. */
  private editKey(e: KeyboardEvent): boolean {
    if (e.defaultPrevented || ['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return false;
    if (this.pictures.key(e)) return true;
    const del = e.key === 'Delete' || e.key === 'Backspace'; const at = e.target as HTMLElement;
    if (e.key === 'Escape') {
      const el = at.closest<HTMLElement>('table.jsg-table'); const t = (el as unknown as { _jsg?: Table } | null)?._jsg;
      if (!el || !t) { this.unpick(); return false; }
      this.unpick(); this.picked = { el, t }; el.classList.add('jsg-picked'); window.getSelection()?.removeAllRanges();
      this.host.notify('The table is selected: Delete removes it, Ctrl+Z brings it back.', 'info'); return true;
    }
    if (this.picked) { const t = this.picked.t; this.unpick(); if (del) this.removeTable(t); return del; }
    if (!del) return false;
    if (this.cells.count > 1) { this.cells.clearContents(); return true; }
    if (this.partCount() > 1) {
      for (const [r, keys] of this.partSel) for (const k of keys) r[k] = '';
      this.redraw(); this.sheet.focus(); return true;
    }
    const note = at.closest<HTMLElement>('.jsg-noterow .jsg-rich');
    if (note && !(note.textContent ?? '').trim() && !note.querySelector('img')) { note.parentElement!.querySelector('button')?.click(); this.sheet.focus(); return true; }
    return false;
  }

  private plate(): Plate | null { const p = this.doc.plates[this.sel]; if (!p) this.host.notify('Click a plate first.', 'info'); return p ?? null; }
  private keepScroll(): void { const keep = this.sheet.parentElement?.scrollTop ?? 0; this.render(); if (this.sheet.parentElement) this.sheet.parentElement.scrollTop = keep; }
  private redraw(): void { this.touch(false); this.checkpoint(); this.keepScroll(); }

  private addPlate(under: boolean): void {
    const cur = this.doc.plates[this.sel]; let ref = '';
    // the stencil's references: I -> I-A (a letter) -> I-A/1 (a number) -> I-A/1/1
    if (cur && under) { const n = this.doc.plates.filter((x) => parentRef(x.ref) === cur.ref).length + 1; ref = cur.ref.includes('-') ? `${cur.ref}/${n}` : `${cur.ref}-${String.fromCharCode(64 + n)}`; }
    else if (cur) ref = cur.ref;
    const p = newPlate(ref, 'New plate'); p.setColumn = cur ? cur.setColumn : false;
    const at = this.sel >= 0 ? this.sel + 1 : this.doc.plates.length; this.doc.plates.splice(at, 0, p); this.sel = at; this.redraw();
  }
  private movePlate(d: number): void {
    const i = this.sel, j = i + d; if (i < 0 || j < 0 || j >= this.doc.plates.length) return;
    const [p] = this.doc.plates.splice(i, 1); this.doc.plates.splice(j, 0, p); this.sel = j; this.redraw();
  }
  private deletePlate(): void {
    const p = this.doc.plates[this.sel]; if (!p) return;
    // WP-35 (GAP-002): the application's dialog with the exact consequence; the plate is found again after the answer (the list may have moved)
    const parts = p.views.reduce((n, v) => n + v.parts.length, 0);
    void confirmDialog({ title: 'Delete the plate?', message: `This removes plate ${p.ref} ${p.title} with its ${p.views.length} view${p.views.length === 1 ? '' : 's'} and ${parts} part${parts === 1 ? '' : 's'}.`, confirmLabel: 'Delete plate', danger: true })
      .then((ok) => {
        const i = this.doc.plates.indexOf(p); if (!ok || i < 0) return;
        this.doc.plates.splice(i, 1); this.sel = Math.min(this.sel, this.doc.plates.length - 1); this.redraw();
      });
  }

  // ── rendering ────────────────────────────────────────────────────────────────────────────────────────────────────────────────
  private card(title: string): HTMLElement { const c = mk('div', 'jsg-card'); c.append(mk('h3', '', title)); this.sheet.appendChild(c); return c; }

  private rich(get: () => Inline[], set: (i: Inline[]) => void, ph = '', owner?: object, key: string | number = 'inline'): HTMLElement {
    const draw = (): string => inlineHtml(get(), (s) => this.host.imageUrl(s));
    const e = mk('div', 'jsg-rich'); e.innerHTML = draw(); e.dataset.rich = '1'; if (ph) e.dataset.ph = ph;
    if (owner) this.slot(e, owner, key, 'rich', () => { e.innerHTML = draw(); });
    if (!this.readOnly) {
      e.setAttribute('contenteditable', 'true');
      e.addEventListener('input', () => { set(readInline(e)); this.touch(); });
      e.addEventListener('paste', (ev) => { ev.preventDefault(); document.execCommand('insertText', false, ev.clipboardData?.getData('text/plain') ?? ''); });
    }
    return e;
  }

  private render(): void {
    this.watchPlace();
    this.pictures.close(); this.unpick();
    this.sheet.innerHTML = ''; this.slotList = [];
    const note = this.card('Cover and ancillary pages');
    note.append(mk('div', 'jsg-note', 'The cover, certificate, preface, amendments, abbreviations, the list of equipment already supplied and the contents are edited under "Ancillary pages" in the project menu on the left. This editor holds the plates and the appendices.'));

    const head = mk('h2', '', 'Plates'); head.style.cssText = 'font:600 14px system-ui;margin:22px 0 4px'; this.sheet.appendChild(head);
    this.sheet.appendChild(mk('div', 'jsg-note', 'Each view prints a picture page and a parts-table page. The Contents page (with page ranges) is produced from the plates; the first plate marked "divider" also prints the big PLATE page and an index of its sub-plates.'));
    this.doc.plates.forEach((p, i) => this.plateCard(p, i));
    if (!this.doc.plates.length) this.sheet.appendChild(mk('div', 'jsg-note', 'No plates yet: press + Plate in the Plates tab.'));
    this.appendicesSection();
    this.renderNav(); this.refreshStatus(); this.schedulePreview();
  }

  private duplicatePlate(): void {
    const p = this.doc.plates[this.sel]; if (!p) { this.host.notify('Click a plate first.', 'info'); return; }
    const copy: Plate = { ...p, ...(p.columns ? { columns: p.columns.map((c) => ({ ...c })) } : {}), id: undefined, ref: `${p.ref}`, title: `${p.title}`, views: p.views.map((v) => ({ ...v, graphics: v.graphics.map((g) => ({ ...g })), parts: v.parts.map((r) => ({ ...r })), notes: (v.notes ?? []).map((n) => JSON.parse(JSON.stringify(n)) as Inline[]) })) };
    delete copy.id; this.doc.plates.splice(this.sel + 1, 0, copy); this.sel += 1; this.redraw();
    this.host.notify('Copied: change its reference and title.', 'info');
  }

  /** Plates, views, parts and pictures counted under the sheet. */
  private refreshStatus(): void {
    const views = this.doc.plates.reduce((n, p) => n + p.views.length, 0); const parts = this.doc.plates.reduce((n, p) => n + p.views.reduce((m, v) => m + v.parts.length, 0), 0);
    const pics = this.doc.plates.reduce((n, p) => n + p.views.reduce((m, v) => m + v.graphics.length, 0), 0);
    this.status.textContent = `${this.doc.plates.length} plates \u00b7 ${views} views \u00b7 ${parts} parts \u00b7 ${pics} pictures \u00b7 ${this.doc.appendices.length} appendices`;
  }

  // ── appendices ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
  private appendicesSection(): void {
    const apps = this.doc.appendices; if (!apps.length && this.readOnly) return;
    const head = mk('h2', '', 'Appendices'); head.style.cssText = 'font:600 14px system-ui;margin:26px 0 4px'; this.sheet.appendChild(head);
    this.sheet.appendChild(mk('div', 'jsg-note', 'Each appendix prints on its own landscape page: APPX \u2018A\u2019 at the right, its title, a sentence, and a table. Press + Appendix in the Insert tab to add one.'));
    apps.forEach((a, ai) => {
      const card = mk('div', 'jsg-plate'); card.id = `jsg-ap-${ai}`; this.appendixOf.set(card, a); const h = mk('header'); card.appendChild(h);
      const inp = (cls: string, ph: string, get: () => string, set: (v: string) => void, key: string): HTMLInputElement => { const i = document.createElement('input'); i.type = 'text'; i.className = cls; i.placeholder = ph; i.value = get(); i.disabled = this.readOnly; i.addEventListener('input', () => { set(i.value); this.touch(); }); this.slot(i, a, key, 'input', () => { i.value = get(); }); return i; };
      h.append(mk('b', '', 'APPX \u2018'), inp('ref', 'A', () => a.label, (v) => { a.label = v; }, 'label'), mk('b', '', '\u2019'), inp('ttl', 'LIST OF CARRIED SPARES', () => a.title, (v) => { a.title = v; }, 'title'));
      if (!this.readOnly) {
        h.append(button('\u2191', () => { if (ai) { [apps[ai - 1], apps[ai]] = [apps[ai], apps[ai - 1]]; this.redraw(); } }), button('\u2193', () => { if (ai < apps.length - 1) { [apps[ai + 1], apps[ai]] = [apps[ai], apps[ai + 1]]; this.redraw(); } }),
          button('Delete', () => {
            void confirmDialog({ title: 'Delete the appendix?', message: `This removes appendix ${a.label} ${a.title} and everything in it.`, confirmLabel: 'Delete appendix', danger: true })
              .then((ok) => { const i = apps.indexOf(a); if (ok && i >= 0) { apps.splice(i, 1); this.redraw(); } });
          }));
      }
      a.children.forEach((b) => {
        if (b.k === 'para') {
          const box = mk('div', 'jsg-view'); box.append(mk('b', '', 'Sentence under the title'));
          box.appendChild(this.rich(() => b.inline, (v) => { b.inline = v; }, '', b)); card.appendChild(box);
        } else if (b.k === 'table') { this.tableOwner.set(b, a); card.appendChild(this.appendixTable(b)); }
      });
      this.sheet.appendChild(card);
    });
  }

  /** A table of an appendix: text and pictures in its cells; what is done to it is in the Table tab. */
  private appendixTable(t: Table): HTMLElement {
    const box = mk('div', 'jsg-view'); const wrap = mk('div', 'jsg-grid'); box.appendChild(wrap);
    const tb = document.createElement('table'); tb.className = 'jsg-table'; (tb as unknown as { _jsg?: Table })._jsg = t;
    let r = 0;
    const rows = (list: Table['body'], head: boolean): void => { for (const row of list) {
      const tr = document.createElement('tr');
      row.cells.forEach((c, ci) => {
        const td = document.createElement(head ? 'th' : 'td'); td.dataset.r = String(r); td.dataset.c = String(ci);
        if (c.colspan) td.colSpan = c.colspan; if (c.rowspan) td.rowSpan = c.rowspan; if (c.align) td.style.textAlign = c.align; if (c.bold || head) td.style.fontWeight = 'bold';
        if (this.cells.has(c)) td.classList.add('jsg-cellsel');
        if (!c.parts.length) c.parts.push({ k: 'text', inline: [] });
        for (const part of c.parts) {
          if (part.k === 'text' || part.k === 'para') { const e = this.rich(() => part.inline, (v) => { part.inline = v; }, '', part); e.className = 'jsg-cell'; td.appendChild(e); }
          else if (part.k === 'graphic') {
            const img = document.createElement('img'); img.src = this.host.imageUrl(part.graphic.src); img.alt = part.graphic.src; img.style.maxWidth = '100%'; if (part.graphic.width) img.style.width = part.graphic.width;
            this.pictureEls.set(img, { g: part.graphic, remove: () => { c.parts.splice(c.parts.indexOf(part), 1); this.redraw(); } }); td.appendChild(img);
          } else if (part.k === 'list') td.appendChild(mk('div', '', part.items.map((it) => it.parts.map((x) => (x.k === 'text' || x.k === 'para' ? plainOf(x.inline) : '')).join(' ')).join('; ')));
        }
        if (!this.readOnly) this.cells.mouse(td, t, c);
        tr.appendChild(td);
      });
      tb.appendChild(tr); r++;
    } };
    rows(t.head, true); rows(t.body, false);
    attachTableResize(tb, t, { readOnly: () => this.readOnly, changed: () => this.tableChanged(t) });
    wrap.appendChild(tb); return box;
  }

  private plateCard(p: Plate, index: number): void {
    const card = mk('div', `jsg-plate${index === this.sel ? ' sel' : ''}`); card.id = `jsg-pl-${index}`;
    const h = mk('header'); card.appendChild(h);
    const inp = (cls: string, ph: string, get: () => string, set: (v: string) => void, key: string): HTMLInputElement => { const i = document.createElement('input'); i.type = 'text'; i.className = cls; i.placeholder = ph; i.value = get(); i.disabled = this.readOnly; i.addEventListener('input', () => { set(i.value); this.touch(); }); this.slot(i, p, key, 'input', () => { i.value = get(); }); return i; };
    const ref = inp('ref', 'Ref (I-A)', () => p.ref, (v) => { p.ref = v; }, 'ref');
    ref.addEventListener('change', () => this.redraw());
    h.append(mk('b', '', 'PLATE –'), ref, inp('ttl', 'Title (Bridging System)', () => p.title, (v) => { p.title = v; }, 'title'), inp('cap', 'Caption line (optional)', () => p.caption, (v) => { p.caption = v; }, 'caption'));
    const chk = (label: string, get: () => boolean, set: (v: boolean) => void, title: string): void => { const l = document.createElement('label'); l.title = title; const c = document.createElement('input'); c.type = 'checkbox'; c.checked = get(); c.disabled = this.readOnly; c.addEventListener('change', () => { set(c.checked); this.redraw(); }); l.append(c, document.createTextNode(` ${label}`)); h.appendChild(l); };
    chk('divider page', () => p.divider, (v) => { p.divider = v; }, 'Print the big PLATE page and the index of the sub-plates');
    chk('"for 1 set" column', () => p.setColumn, (v) => { p.setColumn = v; if (v && p.columns && !p.columns.some((c) => c.key === 'qtySet')) { const i = p.columns.findIndex((c) => c.key === 'qty'); p.columns.splice(i < 0 ? p.columns.length : i + 1, 0, { key: 'qtySet' }); } }, 'The parts table has the extra column No. Off (For 1 Set)');
    card.addEventListener('focusin', () => { if (this.sel !== index) { this.sel = index; this.sheet.querySelectorAll('.jsg-plate.sel').forEach((e) => e.classList.remove('sel')); card.classList.add('sel'); this.schedulePreview(); } });
    p.views.forEach((v, vi) => card.appendChild(this.viewCard(p, v, vi)));
    this.sheet.appendChild(card);
  }

  private viewCard(p: Plate, v: PlateView, vi: number): HTMLElement {
    const box = mk('div', 'jsg-view jsg-isplview'); this.viewOf.set(box, { p, v }); box.append(mk('b', '', `View ${vi + 1}`));
    const cap = document.createElement('input'); cap.type = 'text'; cap.placeholder = 'Red caption under the picture (e.g. 100M INFANTRY FOOT BRIDGE FLOATING (ISOMETRIC VIEW 1))'; cap.value = v.caption; cap.disabled = this.readOnly; cap.style.cssText = 'width:100%;box-sizing:border-box;margin:4px 0;font:13px system-ui;padding:3px 6px;border:1px solid var(--sheet-jsg-line);border-radius:3px;background:var(--sheet);color:var(--sheet-ink)';
    cap.addEventListener('input', () => { v.caption = cap.value; this.touch(); }); this.slot(cap, v, 'caption', 'input', () => { cap.value = v.caption; }); box.appendChild(cap);
    const pics = mk('div', 'pics'); box.appendChild(pics);
    v.graphics.forEach((g, gi) => {
      const d = mk('div', 'pic'); const img = document.createElement('img'); img.src = this.host.imageUrl(g.src); img.alt = g.src; d.appendChild(img);
      const lab = document.createElement('input'); lab.placeholder = 'label (I-B/1)'; lab.value = g.label ?? ''; lab.disabled = this.readOnly; lab.addEventListener('input', () => { g.label = lab.value || undefined; this.touch(); }); this.slot(lab, g, 'label', 'input', () => { lab.value = g.label ?? ''; }); d.appendChild(lab);
      if (!this.readOnly) d.appendChild(button('remove', () => { v.graphics.splice(gi, 1); this.redraw(); }));
      pics.appendChild(d);
    });
    if (!this.readOnly) pics.appendChild(button('+ picture', () => void pickGraphic(this.host).then((g) => { if (g) { v.graphics.push({ src: g.src }); this.redraw(); } })));
    if (!v.graphics.length) box.append(mk('div', 'jsg-note', 'No picture yet: a view with parts should have one.'));

    const cols = plateColumns(p);
    const wrap = mk('div', 'jsg-grid jsg-parts'); box.appendChild(wrap);
    const t = document.createElement('table'); const hr = document.createElement('tr');
    for (const c of cols) {
      const th = document.createElement('th'); th.textContent = c.label; th.style.minWidth = `${c.width}px`; this.headerOf.set(th, c.key); hr.appendChild(th);
      if (this.readOnly) continue;
      // a heading is typed over like any text; the first change gives the plate columns of its own
      th.setAttribute('contenteditable', 'plaintext-only'); th.setAttribute('aria-label', `Heading of column ${c.label}`);
      th.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); th.blur(); } });
      th.addEventListener('input', () => { p.columns ??= plateColumns(p).map((x): PlateColumn => ({ key: x.key })); const col = p.columns.find((x) => x.key === c.key); if (col) { col.title = th.textContent ?? ''; this.touch(); } });
      const own = p.columns?.find((x) => x.key === c.key); if (own) this.slot(th, own, 'title', 'title', () => { th.textContent = own.title ?? c.label; });
    }
    t.appendChild(hr);
    v.parts.forEach((row) => {
      const tr = document.createElement('tr'); this.rowOf.set(tr, row);
      for (const c of cols) { const td = document.createElement('td'); const i = document.createElement('input'); i.value = row[c.key] ?? ''; i.disabled = this.readOnly; if (c.align) i.style.textAlign = c.align; i.addEventListener('input', () => { row[c.key] = i.value; this.touch(); }); this.slot(i, row, c.key, 'input', () => { i.value = row[c.key] ?? ''; }); td.appendChild(i); tr.appendChild(td);
        const w = partWords(row, c.key); const align = ['left', 'center', 'right'].find((a) => w.includes(a)); if (align) i.style.textAlign = align;
        if (w.includes('bold')) i.style.fontWeight = 'bold'; if (w.includes('italic')) i.style.fontStyle = 'italic'; if (w.includes('underline')) i.style.textDecoration = 'underline';
        this.partCellOf.set(td, { row, key: c.key }); if (this.partSel.get(row)?.has(c.key)) td.className = 'jsg-cellsel';
        if (!this.readOnly) this.partMouse(td, v, row, c.key);
      }
      t.appendChild(tr);
    });
    wrap.appendChild(t);
    if (!v.parts.length) wrap.appendChild(mk('div', 'jsg-note', 'No parts yet: click here and press Row + in the Table tab.'));
    // the lines printed under the parts table: "Note:" is already there, what is typed or pasted follows it
    const notes = mk('div', 'jsg-view'); notes.style.margin = '8px 0 0'; box.appendChild(notes);
    notes.append(mk('b', '', 'Notes under the table'));
    (v.notes ??= []).forEach((n, ni) => {
      const r = mk('div', 'jsg-row jsg-noterow'); const labelled = splitNote(n).labelled;
      if (labelled) r.appendChild(mk('span', 'lab', 'Note:'));
      r.appendChild(this.rich(() => { const now = v.notes[ni] ?? n; return labelled ? splitNote(now).rest : now; }, (x) => { v.notes[ni] = labelled ? withNote(x) : x; }, 'Above mentioned quantity is for one ...', v.notes, ni));
      if (!this.readOnly) r.appendChild(button('×', () => { v.notes.splice(ni, 1); this.redraw(); }));
      notes.appendChild(r);
    });
    if (!this.readOnly) notes.appendChild(button('+ note', () => { this.curView = { p, v }; this.addNote(); }));
    return box;
  }
  // ── cells of a parts list: choosing several (drag, Shift+click, Ctrl+click) and formatting them ───────────────────────────────
  private partAnchor: { v: PlateView; row: PartRow; key: PartKey } | null = null;
  private partCount(): number { let n = 0; for (const keys of this.partSel.values()) n += keys.size; return n; }
  private paintParts(): void {
    for (const td of Array.from(this.sheet.querySelectorAll('.jsg-parts td'))) { const at = this.partCellOf.get(td); td.classList.toggle('jsg-cellsel', !!at && !!this.partSel.get(at.row)?.has(at.key)); }
  }
  private partColumns(v: PlateView): PartKey[] { return plateColumns(this.doc.plates.find((x) => x.views.includes(v))).map((c) => c.key); }
  private chooseBlock(v: PlateView, rows: PartRow[], keys: PartKey[]): void { this.partSel = new Map(rows.map((r) => [r, new Set(keys)])); this.paintParts(); }
  private partRange(v: PlateView, row: PartRow, key: PartKey): void {
    const a = this.partAnchor!; const cols = this.partColumns(v);
    const span = <T>(list: T[], x: T, y: T): T[] => { const [i, j] = [list.indexOf(x), list.indexOf(y)].sort((m, n) => m - n); return list.slice(i, j + 1); };
    this.chooseBlock(v, span(v.parts, a.row, row), span(cols, a.key, key));
  }
  private partMouse(td: HTMLElement, v: PlateView, row: PartRow, key: PartKey): void {
    const mine = (): boolean => this.partAnchor?.v === v && v.parts.includes(this.partAnchor.row);
    td.addEventListener('mousedown', (ev) => {
      if (ev.button !== 0) return;
      if (ev.shiftKey && mine()) { ev.preventDefault(); this.partRange(v, row, key); }
      else if (ev.ctrlKey || ev.metaKey) {
        ev.preventDefault();
        if (!this.partSel.size && mine()) this.partSel.set(this.partAnchor!.row, new Set([this.partAnchor!.key]));
        const keys = this.partSel.get(row) ?? new Set<PartKey>();
        if (keys.has(key)) keys.delete(key); else keys.add(key);
        if (keys.size) this.partSel.set(row, keys); else this.partSel.delete(row);
        this.paintParts();
      } else { this.clearParts(); this.partAnchor = { v, row, key }; }
    });
    td.addEventListener('mouseenter', (ev) => { if ((ev.buttons & 1) && mine() && (row !== this.partAnchor!.row || key !== this.partAnchor!.key || this.partSel.size)) { window.getSelection()?.removeAllRanges(); this.partRange(v, row, key); } });
  }
  /** The parts cells a command works on: the chosen ones, else the one the cursor is in. */
  private partTargets(): Array<{ row: PartRow; key: PartKey }> {
    if (this.partSel.size) return [...this.partSel].flatMap(([row, keys]) => [...keys].map((key) => ({ row, key })));
    const a = this.partAnchor;
    return a && this.curView?.v === a.v && this.curRow === a.row ? [{ row: a.row, key: a.key }] : [];
  }
  private partsChanged(): void { this.redraw(); this.sheet.focus(); }
  private partToggle(word: 'bold' | 'italic' | 'underline'): void {
    const cells = this.partTargets(); const off = cells.every((c) => partWords(c.row, c.key).includes(word));
    for (const c of cells) { const rest = partWords(c.row, c.key).filter((w) => w !== word); setPartWords(c.row, c.key, off ? rest : [...rest, word]); }
    this.partsChanged();
  }
  private partAlignMenu(): MenuItem[] {
    const set = (align: string): void => {
      for (const c of this.partTargets()) { const rest = partWords(c.row, c.key).filter((w) => !['left', 'center', 'right'].includes(w)); setPartWords(c.row, c.key, align ? [...rest, align] : rest); }
      this.partsChanged();
    };
    return [['left', 'Left'], ['center', 'Centre'], ['right', 'Right'], ['', 'Default']].map(([a, label]) => ({ label: `Selected cells: ${label}`, run: () => set(a) }));
  }
  private partSelectMenu(): MenuItem[] {
    const v = this.partAnchor?.v ?? this.curView?.v; const cells = this.partTargets();
    if (!v) return [];
    const rows = v.parts.filter((r) => cells.some((c) => c.row === r)); const keys = this.partColumns(v).filter((k) => cells.some((c) => c.key === k));
    return [
      { label: 'This row (or the selected rows)', run: () => this.chooseBlock(v, rows, this.partColumns(v)) }, { label: 'This column (or the selected columns)', run: () => this.chooseBlock(v, v.parts, keys) },
      { label: 'Whole table', run: () => this.chooseBlock(v, v.parts, this.partColumns(v)) }, { label: 'Clear the selection', run: () => this.clearParts() },
    ];
  }
  /** The same character at the end of every chosen cell (a parts line holds text only). */
  private async partSymbol(): Promise<void> {
    const cells = this.partTargets(); const pick = await pickSymbol(this.host, { pictures: false });
    if (pick?.kind !== 'char') return;
    for (const c of cells) c.row[c.key] = (c.row[c.key] ?? '') + pick.ch;
    this.partsChanged();
  }

  // ── the outline ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
  private renderNav(): void {
    this.nav.innerHTML = '';
    this.nav.append(mk('h4', '', 'Plates'));
    this.doc.plates.forEach((p, i) => {
      const a = mk('a', parentRef(p.ref) ? 'l2' : '', `${p.ref}  ${p.title}`); a.title = `${p.ref} ${p.title}`; a.onclick = () => { this.sel = i; document.getElementById(`jsg-pl-${i}`)?.scrollIntoView({ block: 'start', behavior: 'smooth' }); }; this.nav.appendChild(a);
    });
    if (this.doc.appendices.length) {
      this.nav.append(mk('h4', '', 'Appendices'));
      this.doc.appendices.forEach((a, i) => { const l = mk('a', 'l2', `APPX \u2018${a.label}\u2019  ${a.title}`); l.onclick = () => document.getElementById(`jsg-ap-${i}`)?.scrollIntoView({ block: 'start', behavior: 'smooth' }); this.nav.appendChild(l); });
    }
    if (this.findings.length) {
      this.nav.append(mk('h4', '', `Problems (${this.findings.length})`));
      for (const f of this.findings) { const d = mk('div', `jsg-find ${f.severity}`, f.message); d.title = `${f.rule}, line ${f.line}`; this.nav.appendChild(d); }
    }
  }
}

export { text };
export type { Para };
