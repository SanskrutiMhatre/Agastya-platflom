// The watermark a PDF carries, as the server decides it (backend services/watermarkMark.ts). One list of choices for every screen that offers it.

export const PDF_MARKS = ['auto', 'not-released', 'draft', 'none'] as const;
export type PdfMark = (typeof PDF_MARKS)[number];

export interface WatermarkSettings { enabled: boolean; text: string; style: string; mark: PdfMark }

export const MARK_LABEL: Record<PdfMark, string> = {
  auto: 'Automatic (follows the release)',
  'not-released': 'Not Released',
  draft: 'Draft',
  none: 'No watermark',
};

/** The words a build with this choice prints across its pages; '' = nothing is printed. */
export function markText(mark: PdfMark, settings: { enabled: boolean; text: string }, released: boolean): string {
  if (mark === 'none') return '';
  if (mark === 'draft') return 'DRAFT';
  if (mark === 'not-released' || !released) return 'NOT RELEASED';
  return settings.enabled ? settings.text.trim() : '';
}

/** What a build result says about its watermark, for the note after a build. */
export const markNote = (watermark: string | undefined): string => (watermark === undefined ? '' : watermark ? `stamped ${watermark}` : 'no watermark');
