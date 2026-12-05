// The watermark of ONE build: the project's setting (Review and release), or another choice for this build only.

import { contentApi } from '../api';
import { MARK_LABEL, PDF_MARKS, markText, type PdfMark } from '../lib/watermark';
import { useAsync } from './ui';

export function WatermarkChoice({ projectId, released, value, onChange, disabled, fieldId = 'pub-wm' }: {
  projectId: string; released: boolean; /** undefined: the project's setting */ value: PdfMark | undefined; onChange: (v: PdfMark | undefined) => void; disabled?: boolean; fieldId?: string;
}) {
  const data = useAsync(() => contentApi.watermark(projectId), [projectId]);
  const settings = data.data?.watermark ?? { enabled: false, text: '', style: 'diagonal', mark: 'auto' as PdfMark };
  const effective = value ?? settings.mark;
  const text = markText(effective, settings, released);
  return (
    <div className="field">
      <label htmlFor={fieldId}>Watermark</label>
      <select className="select" id={fieldId} data-testid="watermark-choice" disabled={disabled} value={value ?? ''} onChange={(e) => onChange((e.target.value || undefined) as PdfMark | undefined)}>
        <option value="">Project setting: {MARK_LABEL[settings.mark]}</option>
        {PDF_MARKS.map((m) => <option key={m} value={m}>{MARK_LABEL[m]}</option>)}
      </select>
      <span className="hint" data-testid="watermark-effect">{text ? `Every page is stamped “${text}”.` : 'No watermark is printed.'}{!released && !text ? ' This copy will look like a released one.' : ''}</span>
    </div>
  );
}
