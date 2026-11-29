// Bug fix 2026-11-29 (owner): a PDF review comment opened from the editor's Comments tab, or with "Open in editor" from the PDF review page,
// opens the data module (S1000D) or the section (JSS / JSG) it is about AND brings the editor's PDF pane to the page the comment is on.
// The pane is a sibling of the Comments tab, so the request goes through this small store: `go` asks for a jump, the pane shows the
// generated publication if a Quick preview was on show, and hands the jump to the viewer (PdfJsViewer `jumpTo`, repeated by `seq`).

import { useRef } from 'react';
import { create } from 'zustand';
import type { PdfJump } from '../components/pdf/PdfJsViewer';

interface PdfJumpState { jump: PdfJump | null; go: (page: number, x?: number, y?: number) => void }

let seq = 0;
export const usePdfJump = create<PdfJumpState>((set) => ({
  jump: null,
  go: (page, x, y) => { if (page >= 1) set({ jump: { page, x, y, seq: ++seq } }); },
}));

/** The jump a pane should follow: only one asked for after the pane appeared (an old request left in the store is not replayed). */
export function useLiveJump(): PdfJump | null {
  const base = useRef<number | null>(null);
  if (base.current === null) base.current = usePdfJump.getState().jump?.seq ?? 0;
  const jump = usePdfJump((s) => s.jump);
  return jump && jump.seq > base.current ? jump : null;
}
