// The picture beside a command of the JSS and JSG toolbars. The button's words stay as they are (an icon adds no text), so names, tests and
// screen readers are unchanged. A command whose label is itself a drawing (B, I, U, x², an arrow) gets none.
import { icon } from '../../studio/ui/dom';

const ICON_OF: Record<string, string> = {
  align: 'alignLeft', talign: 'alignLeft', symbol: 'symbol', tsymbol: 'image', xref: 'dmref', link: 'link', find: 'find',
  para: 'para', section: 'section', heading: 'section', list: 'bullets', table: 'table', figure: 'figure', notice: 'warning', note: 'note',
  pagebreak: 'gotoLine', orient: 'sync', check: 'validate', details: 'props2', outline: 'outline', source: 'xml', preview: 'view', delete: 'trash',
  plate: 'insert', subplate: 'substep', view: 'image', appendix: 'file', sentence: 'para', duplicate: 'copy', delplate: 'trash', delview: 'clear',
  'row+': 'rowBelow', 'row-': 'delRow', rowcopy: 'copy', grouprow: 'header', paste: 'paste', 'col+': 'colRight', 'col-': 'delCol', colreset: 'recent',
  tselect: 'grid', merge: 'merge', mergeright: 'merge', mergedown: 'merge', split: 'splitCell', tbold: 'bold', titalic: 'italic', tunder: 'underline',
  thead: 'header', equal: 'split', deltable: 'trash',
};

export function addIcon(button: HTMLElement, command: string): void {
  const name = ICON_OF[command];
  if (name) button.prepend(icon(name, 15));
}

// The JSS toolbar draws every command as a large button, the picture over the name (as Word does), so each one needs a picture.
const JSS_EXTRA: Record<string, string> = {
  undo: 'undo', redo: 'redo', nest: 'indent', unnest: 'outdent', demote: 'indent', promote: 'outdent', noindent: 'colLeft', linebreak: 'gotoLine', up: 'up', down: 'down',
};
// B, I, U, x², x₂ are drawings in themselves; their names go underneath through CSS (the button's text stays the one character).
const JSS_CAPTION: Record<string, string> = { bold: 'Bold', italic: 'Italic', underline: 'Underline', sup: 'Superscript', sub: 'Subscript' };

export function addJssIcon(button: HTMLElement, command: string): void {
  const name = JSS_EXTRA[command] ?? ICON_OF[command];
  if (name) button.prepend(icon(name, 22));
  if (JSS_CAPTION[command]) button.dataset.caption = JSS_CAPTION[command];
}
