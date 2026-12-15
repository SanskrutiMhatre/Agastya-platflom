import { ApiError } from '../api/client';

/**
 * True when a refused build failed ONLY because modules break business rules (BREX), do not match their schema or have unresolved
 * applicability references: the refusals the author may choose to build past in a draft (never a release).
 * The server lists at most 50 findings but names every kind of finding in `kinds`; an older server without `kinds` is judged by the findings it listed.
 */
const PASSABLE = new Set(['brex', 'schema', 'applic']);
export function onlyRuleBreaks(e: unknown): boolean {
  if (!(e instanceof ApiError) || e.code !== 'VALIDATION_FAILED') return false;
  const b = e.body as { findings?: Array<{ kind: string }>; totalFindings?: number; kinds?: string[] } | undefined;
  if (b?.kinds?.length) return b.kinds.every((k) => PASSABLE.has(k));
  return !!b?.findings?.length && b.totalFindings === b.findings.length && b.findings.every((f) => PASSABLE.has(f.kind));
}
