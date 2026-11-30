// The Ancillary pages tab of a project: the JSG User Handbook's own page (its front matter is part of its one XML document), the JSS page for a JSS document,
// the publication settings page for an S1000D project.

import { Suspense, lazy } from 'react';
import { Loading } from '../../components/ui';
import { useProject } from '../../layouts/ProjectShell';

const JssAncillary = lazy(() => import('./AncillaryPage').then((m) => ({ default: m.AncillaryPage })));
const JsgAncillary = lazy(() => import('./JsgAncillaryPage').then((m) => ({ default: m.JsgAncillaryPage })));
const S1000dAncillary = lazy(() => import('./S1000dAncillaryPage').then((m) => ({ default: m.S1000dAncillaryPage })));

export function AncillaryRoute() {
  const { summary } = useProject();
  const { format, authoring } = summary.project;
  const Page = format === 'jsg' ? JsgAncillary : authoring !== 'jss-xml' && (format ?? 's1000d') === 's1000d' ? S1000dAncillary : JssAncillary;
  return <Suspense fallback={<Loading />}><Page /></Suspense>;
}
