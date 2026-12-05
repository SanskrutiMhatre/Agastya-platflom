/**
 * The model operations of the procedure editor: add, remove, move and complete the entries of the preliminary requirements and of the
 * requirements after job completion, and the steps of the main procedure. Pure DOM work on the S1000D elements, so the schema's structure is
 * kept: a section without entries holds its "none" element, an entry is written with what the schema requires of it.
 */
import { createEl, elementChildren } from './xml';
import type { Grammar } from './grammar';
import { REQUIREMENT_SECTIONS } from '../view/procedure';

const child = (el: Element, name: string): Element | undefined => elementChildren(el).find((c) => c.nodeName === name);

function el(doc: Document, name: string, ...content: Array<Element | string>): Element {
  const e = createEl(doc, name);
  for (const c of content) e.appendChild(typeof c === 'string' ? doc.createTextNode(c) : c);
  return e;
}

/** Put `add` into `parent` at the last place the schema accepts it (else at the end). */
export function insertOrdered(parent: Element, add: Element, g: Grammar | null): void {
  const kids = elementChildren(parent);
  if (g?.has(parent.nodeName)) {
    const names = kids.map((k) => k.nodeName);
    for (let i = kids.length; i >= 0; i--) {
      if (g.canInsert(parent.nodeName, names, i, add.nodeName)) { parent.insertBefore(add, kids[i] ?? null); return; }
    }
  }
  parent.appendChild(add);
}

export interface EntryDefaults {
  /** the manufacturer / enterprise code a new part is identified under */
  manufacturer: string;
  /** the code a new data module reference starts from (the open module's own, so it is complete) */
  dmCode: Element | null;
  pmCode: Element | null;
}

/** A data module code a skeleton left empty starts as the open module's own, so a reference is complete until the author chooses it. */
export function completeCodes(e: Element, d: EntryDefaults): Element {
  if (!d.dmCode) return e;
  for (const code of [...(e.nodeName === 'dmCode' ? [e] : []), ...Array.from(e.getElementsByTagName('dmCode'))]) {
    for (const a of Array.from(d.dmCode.attributes)) if (!code.getAttribute(a.name)) code.setAttribute(a.name, a.value);
  }
  return e;
}

/** A new entry of a requirements section, complete enough to be valid once its text is typed. `make` builds anything this does not spell out. */
export function newEntry(doc: Document, kind: string, d: EntryDefaults, make: (name: string) => Element): Element {
  const cond = (): Element => el(doc, 'reqCond');
  const code = (source: Element | null, name: string, attrs: Record<string, string>): Element => {
    const e = createEl(doc, name);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, source?.getAttribute(k) || v);
    return e;
  };
  switch (kind) {
    case 'reqCondNoRef': return el(doc, kind, cond());
    case 'reqCondDm': {
      const dmCode = d.dmCode ? (doc.importNode(d.dmCode, true) as Element) : code(null, 'dmCode', { modelIdentCode: 'XX', systemDiffCode: 'A', systemCode: '00', subSystemCode: '0', subSubSystemCode: '0', assyCode: '00', disassyCode: '00', disassyCodeVariant: 'A', infoCode: '000', infoCodeVariant: 'A', itemLocationCode: 'D' });
      return el(doc, kind, cond(), el(doc, 'dmRef', el(doc, 'dmRefIdent', dmCode)));
    }
    case 'reqCondPm': return el(doc, kind, cond(), el(doc, 'pmRef', el(doc, 'pmRefIdent', code(d.pmCode, 'pmCode', { modelIdentCode: d.dmCode?.getAttribute('modelIdentCode') ?? 'XX', pmIssuer: '00000', pmNumber: '00001', pmVolume: '00' }))));
    case 'reqCondExternalPub': return el(doc, kind, cond(), el(doc, 'externalPubRef', el(doc, 'externalPubRefIdent', el(doc, 'externalPubCode', 'TBD'), el(doc, 'externalPubTitle', 'Title'))));
    case 'supportEquipDescr': case 'supplyDescr': case 'spareDescr':
      return el(doc, kind, el(doc, 'name'), el(doc, 'identNumber', el(doc, 'manufacturerCode', d.manufacturer), el(doc, 'partAndSerialNumber', el(doc, 'partNumber', 'TBD'))), el(doc, 'reqQuantity', '1'));
    case 'warning': case 'caution': return el(doc, kind, el(doc, 'warningAndCautionPara'));
    case 'note': return el(doc, kind, el(doc, 'notePara'));
    default: return completeCodes(make(kind), d);
  }
}

/** Add an entry to a requirements section: the "none" element gives way, the group is made when it is missing. */
export function addEntry(section: Element, entry: Element, g: Grammar | null): Element {
  const def = REQUIREMENT_SECTIONS[section.nodeName];
  const doc = section.ownerDocument!;
  const none = child(section, def.none);
  if (none) section.removeChild(none);
  let group = section;
  if (def.group) {
    group = child(section, def.group) ?? section.appendChild(createEl(doc, def.group));
  }
  const inner = group === section ? null : child(group, def.none);
  if (inner) group.removeChild(inner);
  insertOrdered(group, entry, g);
  return entry;
}

/** Remove an entry; the last one gone, the section says so with its "none" element. Returns the section. */
export function removeEntry(section: Element, entry: Element): Element {
  const def = REQUIREMENT_SECTIONS[section.nodeName];
  const group = entry.parentNode as Element;
  group.removeChild(entry);
  if (!elementChildren(group).length) {
    if (group !== section) section.removeChild(group);
    if (!elementChildren(section).length) section.appendChild(createEl(section.ownerDocument!, def.none));
  }
  return section;
}

/** Move an entry (or a step) among its siblings of the same kind family. */
export function moveSibling(entry: Element, dir: -1 | 1): boolean {
  const parent = entry.parentNode as Element;
  const kids = elementChildren(parent);
  const i = kids.indexOf(entry);
  const other = kids[i + dir];
  if (!other || (entry.nodeName === 'proceduralStep' && other.nodeName !== 'proceduralStep')) return false;
  parent.insertBefore(entry, dir < 0 ? other : other.nextSibling);
  return true;
}

/** Add a part of an equipment entry or condition that it does not have yet. Returns the element that takes the text. */
export function addField(entry: Element, field: string, d: EntryDefaults, g: Grammar | null): Element {
  const doc = entry.ownerDocument!;
  if (field === 'partNumber') {
    let ident = child(entry, 'identNumber');
    if (!ident) { ident = el(doc, 'identNumber', el(doc, 'manufacturerCode', d.manufacturer)); insertOrdered(entry, ident, g); }
    const serial = child(ident, 'partAndSerialNumber') ?? ident.appendChild(createEl(doc, 'partAndSerialNumber'));
    return child(serial, 'partNumber') ?? (serial.insertBefore(createEl(doc, 'partNumber'), serial.firstChild) as Element);
  }
  const add = field === 'remarks' ? el(doc, 'remarks', el(doc, 'simplePara')) : createEl(doc, field);
  if (field === 'reqCond') entry.insertBefore(add, entry.firstChild);
  else insertOrdered(entry, add, g);
  return field === 'remarks' ? child(add, 'simplePara')! : add;
}

/** What a project keeps of a procedure as the start of new ones: the structure and text, without what belongs to this module alone. */
export function templateOf(procedure: Element): { xml: string; leftOut: string[] } {
  const copy = procedure.cloneNode(true) as Element;
  const left = new Set<string>();
  const drop = (names: string[], label: string): void => {
    for (const name of names) for (const e of Array.from(copy.getElementsByTagName(name))) { e.parentNode?.removeChild(e); left.add(label); }
  };
  drop(['figure', 'figureAlts', 'multimedia', 'symbol'], 'figures and pictures');
  drop(['internalRef'], 'references inside this module');
  for (const e of [copy, ...Array.from(copy.getElementsByTagName('*'))]) {
    for (const a of ['applicRefId', 'changeMark', 'changeType', 'reasonForUpdateRefIds', 'warningRefs', 'cautionRefs']) if (e.hasAttribute(a)) e.removeAttribute(a);
  }
  return { xml: new XMLSerializer().serializeToString(copy).replace(/ xmlns(:\w+)?="[^"]*"/g, (m) => (/xlink|xsi/.test(m) ? m : '')), leftOut: [...left] };
}
