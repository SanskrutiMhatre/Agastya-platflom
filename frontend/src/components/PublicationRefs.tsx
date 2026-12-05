// Publication references (<pmRef>): a publication printed inside another one, without copying it. The dialog that adds one, and how an entry
// that holds one is named in a publication's structure.

import { useState } from 'react';
import { dmManagerApi, type PmRefCandidate, type PmRefs } from '../api/dmManager';
import { Callout, Loading, Modal, errText, useAsync } from './ui';
import '../styles/pages/dm-manager.css';

type Code = Record<string, string> | undefined;
const codeText = (c: Code): string => `PMC-${c?.modelIdentCode ?? ''}-${c?.pmIssuer ?? ''}-${c?.pmNumber ?? ''}-${c?.pmVolume ?? ''}`;

/** The structure entry that refers to a candidate publication. */
export function referenceEntry(c: PmRefCandidate) {
  return { type: 'pmRef' as const, title: c.title, pmCode: { ...c.pmCode } as Record<string, string>, issueInfo: { ...c.issueInfo } as Record<string, string>, language: { ...c.languageAttrs } as Record<string, string>, pmTitle: c.title };
}

export interface ReferenceName { title: string; sub: string; code: string; issue: string; found: boolean }

/** What an entry that refers to a publication is called, and whether the reference leads anywhere. */
export function referenceName(entry: Record<string, unknown>, refs: PmRefs | undefined): ReferenceName {
  const code = codeText(entry.pmCode as Code);
  const named = String(entry.title || entry.pmTitle || '');
  const target = refs?.candidates.find((c) => c.code === code);
  const status = refs?.references.find((r) => r.code === code);
  if (target) return { title: named || target.title, sub: `Publication reference${target.own ? '' : ` · ${target.projectName}`}`, code, issue: target.issue, found: true };
  const why = !refs ? 'Publication reference'
    : status?.state === 'cycle' ? 'Publication reference · leads back to this publication'
      : status?.state === 'forbidden' ? 'Publication reference · in a project you may not read'
        : 'Publication reference · no such publication';
  return { title: named || 'Referenced publication', sub: why, code, issue: '', found: !refs };
}

export function ReferencePublication({ projectId, publication, onClose, onAdd }: { projectId: string; publication: string; onClose: () => void; onAdd: (c: PmRefCandidate) => void }) {
  const data = useAsync(() => dmManagerApi.publicationRefs(projectId, publication), [projectId, publication]);
  const [find, setFind] = useState('');
  const [picked, setPicked] = useState('');
  const q = find.trim().toLowerCase();
  const all = data.data?.candidates ?? [];
  const shown = all.filter((c) => !q || `${c.title} ${c.code} ${c.projectName}`.toLowerCase().includes(q));
  const keyOf = (c: PmRefCandidate) => `${c.projectId}/${c.publication}`;
  const chosen = all.find((c) => keyOf(c) === picked);
  return (
    <Modal title="Reference a publication" onClose={onClose} width={720}
      buttons={<><button type="button" className="btn" onClick={onClose}>Cancel</button><button type="button" className="btn primary" data-testid="pm-ref-add" disabled={!chosen} onClick={() => chosen && onAdd(chosen)}>Add reference</button></>}>
      <div className="v2-stack" data-testid="pm-ref-dialog">
        <p className="faint">The publication is printed here as it is at the time of each build. Nothing is copied into this project. Publications that contain this one are not offered.</p>
        <input className="input search" type="search" placeholder="Search title, code or project" aria-label="Search publications" value={find} onChange={(e) => setFind(e.target.value)} />
        {data.error ? <Callout tone="danger">{errText(data.error)}</Callout> : null}
        {!data.data ? (data.error ? null : <Loading />) : (
          <div className="dmm-rows" role="radiogroup" aria-label="Publications">
            {shown.length ? null : <p className="faint">{all.length ? 'No publication matches.' : 'There is no other publication to refer to.'}</p>}
            {shown.map((c) => (
              <label key={keyOf(c)} className="check" data-testid="pm-ref-option">
                <input type="radio" name="pm-ref" checked={picked === keyOf(c)} onChange={() => setPicked(keyOf(c))} />
                <span className="dmm-dm dmm-grow"><span>{c.title || '(untitled)'}</span><span className="mono faint">{c.code} · {c.issue} · {c.language}</span></span>
                <span className={`badge${c.own ? ' accent' : ''}`}>{c.own ? 'This project' : c.projectName}</span>
              </label>
            ))}
          </div>
        )}
      </div>
    </Modal>
  );
}
