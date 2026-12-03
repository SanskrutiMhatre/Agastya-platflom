// Which data module the author is in, for the JSS and JSG editors' Quick preview (owner request of 2026-12-03: the preview renders only that one).
// A module is a JSS section, a JSG section, appendix or plate; in a chapter's introduction, the chapter. The server counts the same way
// (backend/src/services/previewPart.ts).

export interface PreviewPart { kind: 'chapter' | 'section' | 'appendix' | 'plate'; chapter?: number; index?: number }
export interface PartTarget { part: PreviewPart; /** what the note under the preview calls it */ label: string }
/** An element of the sheet that opens (a heading) or holds (a box) a part. */
export interface PartMarker extends PartTarget { el: Element }

/**
 * The part at `last` (where the author last clicked or typed) while that is still on show; otherwise the part at the top of the view, so that
 * scrolling or choosing a line of the outline is followed. Markers are given in document order.
 */
export function currentPart(scroller: Element, markers: PartMarker[], last: Element | null): PartTarget | undefined {
  if (!markers.length) return undefined;
  const view = scroller.getBoundingClientRect();
  const shown = (e: Element): boolean => { if (!view.height) return true; const r = e.getBoundingClientRect(); return r.bottom > view.top && r.top < view.bottom; };
  let found: PartMarker | undefined;
  if (last && last.isConnected && scroller.contains(last) && shown(last)) {
    for (const m of markers) if (m.el === last || m.el.contains(last) || (m.el.compareDocumentPosition(last) & Node.DOCUMENT_POSITION_FOLLOWING)) found = m;
  } else {
    const line = view.top + view.height * 0.4;
    for (const m of markers) if (m.el.getBoundingClientRect().top <= line) found = m;
  }
  const m = found ?? markers[0];
  return { part: m.part, label: m.label };
}
