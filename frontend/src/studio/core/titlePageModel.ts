/**
 * The title page of a front matter data module (frontMatterTitlePage): the facts an author fills in (publication title, code, issue, date,
 * security, responsible company, product) read from and written to the element, in the order the S1000D schema requires. Pure DOM work;
 * the dialog (ui/titlePageActions.ts) and the Design view (view/titlePage.ts) use it. Elements a field leaves empty are removed only when
 * the schema makes them optional; everything the dialog does not know (logos, bar codes, notes) is left as it is.
 */
import { createEl, elementChildren } from './xml';

export const isTitlePage = (el: Element): boolean => el.nodeName === 'frontMatterTitlePage';

/** The children of frontMatterTitlePage in schema order (identical in issues 4.1 to 7). */
const ORDER = ['productIntroName', 'pmTitle', 'shortPmTitle', 'pmCode', 'issueInfo', 'issueDate', 'externalPubCode', 'productAndModel', 'security',
  'derivativeClassification', 'dataRestrictions', 'productIllustration', 'enterpriseSpec', 'enterpriseLogo', 'responsiblePartnerCompany',
  'publisherLogo', 'barCode', 'frontMatterInfo'];

export interface TitlePageValues {
  productIntroName: string; pmTitle: string; shortPmTitle: string;
  modelIdentCode: string; pmIssuer: string; pmNumber: string; pmVolume: string;
  issueNumber: string; inWork: string; year: string; month: string; day: string;
  securityClassification: string; enterpriseCode: string; enterpriseName: string;
  productName: string; modelName: string;
  /** the notice printed on the page (frontMatterInfo: the first paragraph) */
  info: string;
}

const kid = (el: Element | undefined | null, name: string): Element | undefined => (el ? elementChildren(el).find((c) => c.nodeName === name) : undefined);
const path = (el: Element | undefined, ...names: string[]): Element | undefined => names.reduce<Element | undefined>((e, n) => kid(e, n), el);

export function titlePageValues(page: Element): TitlePageValues {
  const attr = (name: string, a: string) => kid(page, name)?.getAttribute(a) ?? '';
  return {
    productIntroName: path(page, 'productIntroName', 'name')?.textContent ?? '',
    pmTitle: kid(page, 'pmTitle')?.textContent ?? '',
    shortPmTitle: kid(page, 'shortPmTitle')?.textContent ?? '',
    modelIdentCode: attr('pmCode', 'modelIdentCode'), pmIssuer: attr('pmCode', 'pmIssuer'), pmNumber: attr('pmCode', 'pmNumber'), pmVolume: attr('pmCode', 'pmVolume'),
    issueNumber: attr('issueInfo', 'issueNumber'), inWork: attr('issueInfo', 'inWork'),
    year: attr('issueDate', 'year'), month: attr('issueDate', 'month'), day: attr('issueDate', 'day'),
    securityClassification: attr('security', 'securityClassification'),
    enterpriseCode: attr('responsiblePartnerCompany', 'enterpriseCode'),
    enterpriseName: path(page, 'responsiblePartnerCompany', 'enterpriseName')?.textContent ?? '',
    productName: path(page, 'productAndModel', 'productName', 'name')?.textContent ?? '',
    modelName: path(page, 'productAndModel', 'productModel', 'modelName', 'name')?.textContent ?? '',
    info: path(page, 'frontMatterInfo', 'reducedPara')?.textContent ?? '',
  };
}

export const TITLE_PAGE_RULES: Array<[keyof TitlePageValues, RegExp, string]> = [
  ['modelIdentCode', /^[A-Z0-9]{2,14}$/, 'Model identification code: 2 to 14 capital letters or digits.'],
  ['pmIssuer', /^[A-Z0-9]{5}$/, 'Publication issuer (CAGE) code: 5 capital letters or digits.'],
  ['pmNumber', /^[A-Z0-9]{5}$/, 'Publication number: 5 capital letters or digits.'],
  ['pmVolume', /^[0-9]{2}$/, 'Volume: 2 digits (for example 00).'],
  ['issueNumber', /^[0-9]{3}$/, 'Issue number: 3 digits (for example 001).'],
  ['inWork', /^[0-9]{2}$/, 'In work: 2 digits (for example 00).'],
  ['year', /^[0-9]{4}$/, 'Year: 4 digits.'],
  ['month', /^(0[1-9]|1[0-2])$/, 'Month: 01 to 12.'],
  ['day', /^(0[1-9]|[12][0-9]|3[01])$/, 'Day: 01 to 31.'],
  ['securityClassification', /^[0-9]{2}$/, 'Security classification: 2 digits (01 unclassified, 02 restricted, 03 confidential, 04 secret, 05 top secret).'],
  ['enterpriseCode', /^[A-Z0-9]{5}$/, 'Responsible company (CAGE) code: 5 capital letters or digits.'],
];

export function titlePageProblems(v: TitlePageValues): string[] {
  const out: string[] = [];
  if (!v.pmTitle.trim()) out.push('The publication title cannot be empty.');
  for (const [k, re, msg] of TITLE_PAGE_RULES) if (!re.test(v[k])) out.push(msg);
  if (!v.enterpriseName.trim()) out.push('The responsible company needs a name.');
  return out;
}

/** The element called `name`, created in schema order when the page has none. */
function ensure(page: Element, name: string): Element {
  const found = kid(page, name);
  if (found) return found;
  const el = createEl(page.ownerDocument, name);
  const later = new Set(ORDER.slice(ORDER.indexOf(name) + 1));
  const next = elementChildren(page).find((c) => later.has(c.nodeName));
  page.insertBefore(el, next ?? null);
  return el;
}

function ensurePath(page: Element, ...names: string[]): Element {
  let at = ensure(page, names[0]);
  for (const n of names.slice(1)) {
    let c = kid(at, n);
    if (!c) { c = createEl(page.ownerDocument, n); at.appendChild(c); }
    at = c;
  }
  return at;
}

/** Sets the text of an element without disturbing its other children; an optional element with no text is removed. */
function setText(el: Element, text: string): void {
  const only = el.childNodes.length === 1 && el.firstChild!.nodeType === 3;
  if (only) { if (el.textContent !== text) el.firstChild!.nodeValue = text; return; }
  const textNodes = Array.from(el.childNodes).filter((n) => n.nodeType === 3);
  if (textNodes.length && !elementChildren(el).length) { textNodes[0].nodeValue = text; textNodes.slice(1).forEach((n) => n.parentNode!.removeChild(n)); return; }
  el.textContent = text;
}

function setOptional(page: Element, names: string[], text: string): void {
  const value = text.trim();
  const existing = path(page, ...names);
  if (!value) {
    if (!existing) return;
    // drop the wrapper chain (productIntroName > name) only when nothing else is in it
    let at: Element = existing;
    while (at.parentNode !== page && elementChildren(at.parentNode as Element).length === 1) at = at.parentNode as Element;
    at.parentNode!.removeChild(at);
    return;
  }
  setText(ensurePath(page, ...names), value);
}

/** Writes the values into the page. Only what differs is touched. */
export function setTitlePage(page: Element, v: TitlePageValues): void {
  setOptional(page, ['productIntroName', 'name'], v.productIntroName);
  setText(ensurePath(page, 'pmTitle'), v.pmTitle.trim());
  setOptional(page, ['shortPmTitle'], v.shortPmTitle);
  const put = (name: string, attrs: Record<string, string>) => {
    const el = ensure(page, name);
    for (const [a, val] of Object.entries(attrs)) if (el.getAttribute(a) !== val) el.setAttribute(a, val);
  };
  put('pmCode', { modelIdentCode: v.modelIdentCode, pmIssuer: v.pmIssuer, pmNumber: v.pmNumber, pmVolume: v.pmVolume });
  put('issueInfo', { issueNumber: v.issueNumber, inWork: v.inWork });
  put('issueDate', { year: v.year, month: v.month, day: v.day });
  put('security', { securityClassification: v.securityClassification });
  put('responsiblePartnerCompany', { enterpriseCode: v.enterpriseCode });
  setText(ensurePath(page, 'responsiblePartnerCompany', 'enterpriseName'), v.enterpriseName.trim());
  // the notice: the text of the first paragraph of the first frontMatterInfo, left alone when it is unchanged (it may hold markup)
  const info = v.info.trim();
  const para = path(page, 'frontMatterInfo', 'reducedPara');
  if (!info) { if (para && !elementChildren(para).length && elementChildren(para.parentNode as Element).length === 1) para.parentNode!.parentNode!.removeChild(para.parentNode!); }
  else if (!para || para.textContent !== info) setText(ensurePath(page, 'frontMatterInfo', 'reducedPara'), info);
  // the product: the first product and model; its model is optional, the product name is what makes the entry
  const product = v.productName.trim(); const model = v.modelName.trim();
  if (!product) {
    const pm = kid(page, 'productAndModel');
    if (pm && !model) pm.parentNode!.removeChild(pm);
  } else {
    setText(ensurePath(page, 'productAndModel', 'productName', 'name'), product);
    const pm = kid(page, 'productAndModel')!;
    if (model) setText(ensurePath(pm, 'productModel', 'modelName', 'name'), model);
    else { const pmod = kid(pm, 'productModel'); if (pmod && elementChildren(pmod).length === 1 && elementChildren(pmod)[0].nodeName === 'modelName') pm.removeChild(pmod); }
  }
}

/** The picture of the product (productIllustration): the ICN of its first graphic, or ''. */
export function productPicture(page: Element): string {
  return path(page, 'productIllustration', 'graphic')?.getAttribute('infoEntityIdent') ?? '';
}

/** Sets the product picture's ICN (creating the illustration in schema order), or removes the illustration when the ICN is empty. */
export function setProductPicture(page: Element, icn: string): void {
  if (!icn) { const el = kid(page, 'productIllustration'); if (el) page.removeChild(el); return; }
  const illustration = ensure(page, 'productIllustration');
  let graphic = kid(illustration, 'graphic');
  if (!graphic) { graphic = createEl(page.ownerDocument, 'graphic'); illustration.appendChild(graphic); }
  graphic.setAttribute('infoEntityIdent', icn);
}

export const SECURITY_CLASS: Record<string, string> = { '01': 'Unclassified', '02': 'Restricted', '03': 'Confidential', '04': 'Secret', '05': 'Top secret' };

/** The ICN of the publisher's logo on the title page (publisherLogo > symbol), or ''. */
export function publisherLogo(page: Element): string {
  return path(page, 'publisherLogo', 'symbol')?.getAttribute('infoEntityIdent') ?? '';
}

/** Sets the publisher's logo (creating it in schema order), or removes it when the ICN is empty: the build then prints the platform's default publisher logo. */
export function setPublisherLogo(page: Element, icn: string): void {
  if (!icn) { const el = kid(page, 'publisherLogo'); if (el) page.removeChild(el); return; }
  const logo = ensure(page, 'publisherLogo');
  let symbol = kid(logo, 'symbol');
  if (!symbol) { symbol = createEl(page.ownerDocument, 'symbol'); logo.appendChild(symbol); }
  symbol.setAttribute('infoEntityIdent', icn);
}
