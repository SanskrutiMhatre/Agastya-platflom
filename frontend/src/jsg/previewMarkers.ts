// The headings of a JSG sheet (both editors give them ids) as the parts a Quick preview can render.

import { currentPart, type PartMarker, type PartTarget } from '../lib/previewPart';
import type { JsgDoc } from './model';

export function sheetPart(sheet: HTMLElement, doc: JsgDoc, last: Element | null): PartTarget | undefined {
  const markers: PartMarker[] = [];
  for (const el of Array.from(sheet.querySelectorAll<HTMLElement>('[id^="jsg-"]'))) {
    const m = /^jsg-(ch|sec|app|ap|pl)-(\d+)(?:-(\d+))?$/.exec(el.id);
    if (!m) continue;
    const a = Number(m[2]); const b = Number(m[3]);
    if (m[1] === 'ch') markers.push({ el, part: { kind: 'chapter', chapter: a }, label: `Chapter ${a + 1}` });
    else if (m[1] === 'sec') markers.push({ el, part: { kind: 'section', chapter: a, index: b }, label: `Chapter ${a + 1}, Section ${b + 1} ${doc.chapters[a]?.sections[b]?.title ?? ''}`.trim() });
    else if (m[1] === 'pl') markers.push({ el, part: { kind: 'plate', index: a }, label: `plate ${doc.plates[a]?.ref ?? a + 1}` });
    else markers.push({ el, part: { kind: 'appendix', index: a }, label: `appendix ${doc.appendices[a]?.label ?? a + 1}` });
  }
  return currentPart(sheet.parentElement ?? sheet, markers, last);
}
