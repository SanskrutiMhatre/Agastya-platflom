// The Standard Operating Procedures inside the application: the PDFs that ship with the client (public/sop, built from docs/sop), so they
// open offline and everyone reads the same issued copy. Four SOPs, one per tab: the general one and one per manual format.

import { useSearchParams } from 'react-router-dom';
import { tablistKeys } from '../components/a11y';
import { Icon } from '../components/Icon';
import { LazyPdfViewer } from '../components/pdf/LazyPdfViewer';
import '../styles/pages/help.css';
import { AdmHead } from './adminParts';

interface SopDoc { id: string; tab: string; title: string; file: string }

const SOPS: SopDoc[] = [
  { id: 'general', tab: '1 General', title: 'SOP 1: General', file: 'Agastya-Platform-SOP.pdf' },
  { id: 's1000d', tab: '2 S1000D', title: 'SOP 2: S1000D authoring', file: 'Agastya-SOP-2-S1000D.pdf' },
  { id: 'jss', tab: '3 JSS', title: 'SOP 3: JSS authoring', file: 'Agastya-SOP-3-JSS.pdf' },
  { id: 'jsg', tab: '4 JSG', title: 'SOP 4: JSG authoring', file: 'Agastya-SOP-4-JSG.pdf' },
];

export function SopPage() {
  const [params, setParams] = useSearchParams();
  const doc = SOPS.find((s) => s.id === params.get('sop')) ?? SOPS[0];
  const url = `/sop/${doc.file}`;
  return (
    <div className="v2-page adm help-sop" data-testid="sop-page">
      <AdmHead title="Standard Operating Procedure" sub="How to use the platform, for every role, and how to write each manual format."
        actions={<a className="btn" href={url} download={doc.file} data-testid="sop-download"><Icon name="download" />Download PDF</a>} />
      <div className="tabs help-sop-tabs" role="tablist" aria-label="Standard Operating Procedures" onKeyDown={tablistKeys}>
        {SOPS.map((s) => (
          <button key={s.id} type="button" role="tab" className="tab" aria-selected={s.id === doc.id} title={s.title} data-testid={`sop-tab-${s.id}`}
            onClick={() => setParams(s.id === SOPS[0].id ? {} : { sop: s.id }, { replace: true })}>{s.tab}</button>
        ))}
      </div>
      <div className="card help-viewer" role="tabpanel" aria-label={doc.title}><LazyPdfViewer key={doc.id} autoFit compact={false} download={false} src={url} /></div>
    </div>
  );
}
