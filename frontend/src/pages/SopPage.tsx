// The Standard Operating Procedure inside the application: the PDF that ships with the client (public/sop, built from docs/sop), so it
// opens offline and everyone reads the same issued copy.

import { Icon } from '../components/Icon';
import { LazyPdfViewer } from '../components/pdf/LazyPdfViewer';
import '../styles/pages/help.css';
import { AdmHead } from './adminParts';

export const SOP_URL = '/sop/Agastya-Platform-SOP.pdf';

export function SopPage() {
  return (
    <div className="v2-page adm help-sop" data-testid="sop-page">
      <AdmHead title="Standard Operating Procedure" sub="How to use the platform, for every role."
        actions={<a className="btn" href={SOP_URL} download="Agastya-Platform-SOP.pdf" data-testid="sop-download"><Icon name="download" />Download PDF</a>} />
      <div className="card help-viewer"><LazyPdfViewer autoFit compact={false} download={false} src={SOP_URL} /></div>
    </div>
  );
}
