// The dependency between a data module's type (its schema) and its information code, in both directions.
//
// What pairs them: the type's own default code, the codes the S1000D specification text names for the schema, and the schema map used as
// advice (backend services/s1000dRef.ts typeAdvice). A code can belong to more than one type (000, 131, ...): then nothing is chosen for
// the author unless the type they already chose is one of them. A code no type is paired with (a project's own code) leaves the type alone,
// and a type that is paired with no code keeps whatever code is picked for it.

export interface PairedType {
  schema: string;
  /** The type's default information code, or '' when it has none. */
  defaultCode: string;
  /** Codes paired with the type, beyond the default. */
  recommended: string[];
  /** Set when the default is a placeholder the specification does not confirm: it then pairs nothing. */
  unresolved?: string | null;
}

export type Pairing = Map<string, string[]>;

/** The information codes of each type, the confirmed default first. `enabled` (the project's codes) narrows them; the default stays. */
export function pairing(types: PairedType[], enabled?: ReadonlySet<string> | null): Pairing {
  const on = (c: string) => !enabled || !enabled.size || enabled.has(c);
  return new Map(types.map((t) => {
    const own = t.unresolved ? '' : t.defaultCode;
    return [t.schema, [...new Set([own, ...t.recommended.filter(on)].filter(Boolean))]];
  }));
}

/** The types an information code is paired with, in the order of the type list. */
export function typesOfCode(map: Pairing, code: string): string[] {
  return [...map].filter(([, codes]) => codes.includes(code)).map(([schema]) => schema);
}

export type TypeChoice =
  /** exactly one type uses this code, or the type already chosen is one of those that do */
  | { kind: 'type'; schema: string; shared: string[] }
  /** several types use it and none of them is chosen: the author decides */
  | { kind: 'ambiguous'; candidates: string[] }
  /** no type is paired with it: the type stays as it is */
  | { kind: 'unpaired' };

/** The type that goes with information code `code`, when `current` ('' = none) is chosen now. */
export function typeForCode(map: Pairing, code: string, current: string): TypeChoice {
  const candidates = typesOfCode(map, code);
  if (!candidates.length) return { kind: 'unpaired' };
  // a chosen type S1000D pairs with no code (SCO content) takes the code the author picks for it
  if (map.get(current)?.length === 0) return { kind: 'type', schema: current, shared: candidates };
  if (candidates.includes(current)) return { kind: 'type', schema: current, shared: candidates.filter((s) => s !== current) };
  if (candidates.length === 1) return { kind: 'type', schema: candidates[0], shared: [] };
  return { kind: 'ambiguous', candidates };
}

/**
 * The information code a type starts with: the one already chosen when the type is paired with it, else the type's confirmed default,
 * else the only code it is paired with. '' = the author has to choose (several codes and no confirmed default).
 */
export function codeForType(map: Pairing, type: PairedType, current: string): string {
  const codes = map.get(type.schema) ?? [];
  if (codes.includes(current)) return current;
  if (!type.unresolved && type.defaultCode) return type.defaultCode;
  return codes.length === 1 ? codes[0] : '';
}
