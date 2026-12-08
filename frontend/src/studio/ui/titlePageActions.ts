/** The title page dialog of a front matter module (view/titlePage.ts): every fact of the page in one form, written back in one undo step. */
import { productPicture, publisherLogo, setProductPicture, setPublisherLogo, setTitlePage, titlePageProblems, titlePageValues, type TitlePageValues } from '../core/titlePageModel';
import * as ops from '../core/ops';
import { createEl } from '../core/xml';
import { modal } from './dialogs';
import { h } from './dom';
import { graphicChooser } from './graphicChooser';
import type { DocumentEditor } from './editor';

const CAPS: Array<keyof TitlePageValues> = ['modelIdentCode', 'pmIssuer', 'pmNumber', 'enterpriseCode'];
let ids = 0;

export function titlePageDialog(ed: DocumentEditor, page: Element): void {
  const v = titlePageValues(page);
  const inputs = {} as Record<keyof TitlePageValues, HTMLInputElement>;
  const field = (k: keyof TitlePageValues, label: string, max: number, hint = ''): HTMLElement => {
    const id = `tp-${++ids}`;
    inputs[k] = h('input', { class: 'input', id, value: v[k], maxlength: String(max), spellcheck: 'false', 'data-testid': `title-${k}` }) as HTMLInputElement;
    return h('div', { class: 'field' }, h('label', { for: id }, label), inputs[k], hint ? h('small', { class: 'hint' }, hint) : '');
  };
  const errors = h('div', { class: 'form-errors', role: 'alert' });
  const body = h('div', null,
    field('productIntroName', 'Product introduction name', 200),
    field('pmTitle', 'Publication title', 400),
    field('shortPmTitle', 'Short title', 200),
    h('div', { class: 'form-grid' }, field('modelIdentCode', 'Model identification code', 14), field('pmIssuer', 'Issuer (CAGE) code', 5), field('pmNumber', 'Publication number', 5), field('pmVolume', 'Volume', 2)),
    h('div', { class: 'form-grid' }, field('issueNumber', 'Issue number', 3), field('inWork', 'In work', 2), field('securityClassification', 'Security classification', 2, '01 unclassified … 05 top secret')),
    h('div', { class: 'form-grid' }, field('year', 'Year', 4), field('month', 'Month', 2), field('day', 'Day', 2)),
    h('div', { class: 'form-grid' }, field('enterpriseCode', 'Responsible company code', 5), field('enterpriseName', 'Responsible company name', 200)),
    h('div', { class: 'form-grid' }, field('productName', 'Product name', 200), field('modelName', 'Product model', 200)),
    field('info', 'Notice printed on the page (for example: the pictures are for representation only)', 600),
    errors);
  modal('Title page', body, [
    { label: 'Cancel' },
    {
      label: 'Apply', primary: true, action: () => {
        const next = Object.fromEntries(Object.entries(inputs).map(([k, i]) => [k, CAPS.includes(k as keyof TitlePageValues) ? i.value.trim().toUpperCase() : i.value.trim()])) as unknown as TitlePageValues;
        const problems = titlePageProblems(next);
        if (problems.length) { errors.textContent = problems.join(' '); return false; }
        ed.exec('Edit title page', (s) => { setTitlePage(page, next); return s.anchor.node.isConnected ? s : ops.caret({ node: page, offset: 0 }); });
        return true;
      },
    },
  ], { width: '680px' });
}

export function runTitlePageAction(ed: DocumentEditor, button: HTMLElement, target: Element): void {
  if (ed.readOnlyReason()) { ed.app.toast(ed.readOnlyReason()!, 'warning'); return; }
  const op = button.dataset.op;
  if (op !== 'title-edit' && op !== 'title-picture' && op !== 'title-logo' && op !== 'title-info') return;
  let page: Element | null = target;
  while (page && page.nodeName !== 'frontMatterTitlePage') page = page.parentNode as Element | null;
  if (page && op === 'title-info') { addTextBlock(ed, page); return; }
  if (page) (op === 'title-picture' ? productPictureDialog : op === 'title-logo' ? publisherLogoDialog : titlePageDialog)(ed, page);
}

/** The picture of the product: chosen from the project's graphics or brought from this computer, like the picture of a figure. */
export function productPictureDialog(ed: DocumentEditor, page: Element): void {
  const chooser = graphicChooser(ed.app, ed, { current: productPicture(page) });
  const err = h('div', { class: 'form-errors', role: 'alert' });
  const body = h('div', null, chooser.el, err);
  modal('Product picture', body, [
    { label: 'Cancel' },
    ...(productPicture(page) ? [{ label: 'Remove picture', action: () => { ed.exec('Remove product picture', (s) => { setProductPicture(page, ''); return s.anchor.node.isConnected ? s : ops.caret({ node: page, offset: 0 }); }); ed.design.invalidate(); return true; } }] : []),
    {
      label: 'Apply', primary: true, action: async () => {
        const got = await chooser.take();
        if (typeof got === 'string') { err.textContent = got; return false; }
        ed.exec('Set product picture', (s) => { setProductPicture(page, got.icn); ed.ensureEntity(got.icn, got.fileName, got.notation ?? ed.app.settings.defaultNotation); return s.anchor.node.isConnected ? s : ops.caret({ node: page, offset: 0 }); });
        ed.design.invalidate();
        return true;
      },
    },
  ], { width: '720px', onClose: chooser.dispose });
}

/** The publisher's logo of the cover (a symbol): chosen from the project's graphics or brought from this computer. Without one the build prints the platform's default logo. */
export function publisherLogoDialog(ed: DocumentEditor, page: Element): void {
  const chooser = graphicChooser(ed.app, ed, { current: publisherLogo(page), symbol: true });
  const err = h('div', { class: 'form-errors', role: 'alert' });
  const body = h('div', null, h('p', { class: 'hint' }, 'The logo printed under "Publisher:" on the cover. Without one of its own, the platform\'s default publisher logo is printed.'), chooser.el, err);
  modal('Publisher logo', body, [
    { label: 'Cancel' },
    ...(publisherLogo(page) ? [{ label: 'Use the default logo', action: () => { ed.exec('Remove publisher logo', (s) => { setPublisherLogo(page, ''); return s.anchor.node.isConnected ? s : ops.caret({ node: page, offset: 0 }); }); ed.design.invalidate(); return true; } }] : []),
    {
      label: 'Apply', primary: true, action: async () => {
        const got = await chooser.take();
        if (typeof got === 'string') { err.textContent = got; return false; }
        ed.exec('Set publisher logo', (s) => { setPublisherLogo(page, got.icn); ed.ensureEntity(got.icn, got.fileName, got.notation ?? ed.app.settings.defaultNotation); return s.anchor.node.isConnected ? s : ops.caret({ node: page, offset: 0 }); });
        ed.design.invalidate();
        return true;
      },
    },
  ], { width: '720px', onClose: chooser.dispose });
}

/** Another block of text on the page (frontMatterInfo with one paragraph), after the others; the caret goes into it, ready to type. */
function addTextBlock(ed: DocumentEditor, page: Element): void {
  ed.exec('Add text to the title page', () => {
    const info = createEl(page.ownerDocument, 'frontMatterInfo');
    const para = createEl(page.ownerDocument, 'reducedPara');
    info.appendChild(para);
    page.appendChild(info);
    return ops.caret(ops.startOf(para, ed.grammar));
  });
}
