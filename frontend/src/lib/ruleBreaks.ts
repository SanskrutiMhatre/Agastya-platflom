/**
 * The kinds of publish-gate finding a DRAFT may be built past ("Generate anyway"): modules that break business rules (BREX), do not match
 * their schema or have unresolved applicability references. Everything else (malformed XML, a missing or unusable BREX, a module the schema
 * check could not judge, a bad revision reference) still stops it; a missing BREX has its own recorded waiver instead. Never a release.
 * Whether a refusal qualifies is lib/waivers.ts draftChoices (2026-12-15: it replaced onlyRuleBreaks, which decided the same from the error).
 */
export const PASSABLE: ReadonlySet<string> = new Set(['brex', 'schema', 'applic']);
