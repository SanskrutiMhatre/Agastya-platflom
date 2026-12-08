/**
 * The title page of a front matter module in the Design view, set out like the printed cover: the big headline (the product introduction name),
 * the publication title, the publication code, the issue line, the security class, the picture, the company and the notice. The values S1000D
 * keeps in attributes (code, issue, date, security class) are drawn as lines of their own (they are not typed into: a click opens the title
 * page dialog, ui/titlePageActions.ts); the elements that hold text are typed into as usual.
 */
import { isTitlePage, SECURITY_CLASS, titlePageValues } from '../core/titlePageModel';
import { procButton } from './procedure';
import type { Renderer } from './render';

export { isTitlePage };

/** The title page a node stands in: it is redrawn as one. */
export function titlePageOf(n: Node): Element | null {
  for (let c: Node | null = n; c && c.nodeType === 1; c = c.parentNode) if (isTitlePage(c as Element)) return c as Element;
  return null;
}

/** The buttons above the page. */
export function titlePageHead(r: Renderer, el: Element): HTMLElement | null {
  if (!isTitlePage(el)) return null;
  const bar = r.gen('div', 'x-proc-bar x-titlepage-bar');
  const edit = procButton(r, 'Edit title page details', 'title-edit', {}, 'x-proc-add');
  edit.dataset.testid = 'title-page-edit';
  const picture = procButton(r, el.getElementsByTagName('productIllustration').length ? 'Change product picture' : '+ Product picture', 'title-picture', {}, 'x-proc-add');
  picture.dataset.testid = 'title-page-picture';
  const logo = procButton(r, el.getElementsByTagName('publisherLogo').length ? 'Change publisher logo' : '+ Publisher logo', 'title-logo', {}, 'x-proc-add');
  logo.dataset.testid = 'title-page-logo';
  const text = procButton(r, '+ Text', 'title-info', {}, 'x-proc-add');
  text.title = 'Add a block of text to the title page (printed at the foot of the cover)';
  text.dataset.testid = 'title-page-text';
  bar.append(edit, picture, logo, text);
  return bar;
}

/** One generated line (code, issue, security class): a button that looks like text and opens the dialog. */
function line(r: Renderer, el: Element, text: string, title: string): HTMLElement {
  const d = r.baseEl('div', el, 'block');
  d.classList.add('x-titlepage-line');
  const b = procButton(r, text || '—', 'title-edit', {}, 'x-titlepage-value');
  b.title = title;
  d.appendChild(b);
  return d;
}

/**
 * What the Design view draws for an element of the title page that has no text of its own: undefined = not one of these (drawn as any element),
 * null = nothing (the issue date is part of the issue line).
 */
export function titlePageElement(r: Renderer, el: Element): HTMLElement | null | undefined {
  const page = el.parentNode as Element | null;
  if (!page || !isTitlePage(page)) return undefined;
  const v = titlePageValues(page);
  switch (el.nodeName) {
    case 'pmCode': return line(r, el, [v.modelIdentCode, v.pmIssuer, v.pmNumber, v.pmVolume].filter(Boolean).join('-'), 'Publication code: edit the title page details');
    case 'issueInfo': return line(r, el, `Issue No. ${v.issueNumber || '---'}/${v.inWork || '--'}, ${[v.year, v.month, v.day].filter(Boolean).join('-')}`, 'Issue and date: edit the title page details');
    case 'issueDate': return null;
    case 'security': return line(r, el, `Security classification: ${v.securityClassification}${SECURITY_CLASS[v.securityClassification] ? ` (${SECURITY_CLASS[v.securityClassification]})` : ''}`, 'Security classification: edit the title page details');
    default: return undefined;
  }
}
