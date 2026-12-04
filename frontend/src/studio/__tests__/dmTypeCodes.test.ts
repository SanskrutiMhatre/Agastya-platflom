import { describe, expect, it } from 'vitest';
import { codeForType, pairing, typeForCode, typesOfCode, type PairedType } from '../core/dmTypeCodes';

const types: PairedType[] = [
  { schema: 'descript', defaultCode: '040', recommended: ['040', '000', '018'] },
  { schema: 'proced', defaultCode: '520', recommended: ['520', '720', '131'] },
  { schema: 'crew', defaultCode: '131', recommended: ['111', '131'] },
  { schema: 'schedul', defaultCode: '000', recommended: ['000', '916'] },
  { schema: 'wrngdata', defaultCode: '000', recommended: ['031', '056'], unresolved: 'several codes' },
  { schema: 'scocontent', defaultCode: '000', recommended: [], unresolved: 'no code' },
];

describe('module type <-> information code', () => {
  const map = pairing(types);
  it('lists the codes of a type, the confirmed default first; a placeholder default pairs nothing', () => {
    expect(map.get('proced')).toEqual(['520', '720', '131']);
    expect(map.get('wrngdata')).toEqual(['031', '056']);
    expect(map.get('scocontent')).toEqual([]);
  });
  it('narrows to the codes the project enables, keeping the type’s own default', () => {
    expect(pairing(types, new Set(['720'])).get('proced')).toEqual(['520', '720']);
  });
  it('a code of one type determines it', () => {
    expect(typeForCode(map, '720', 'descript')).toEqual({ kind: 'type', schema: 'proced', shared: [] });
    expect(typeForCode(map, '916', '')).toEqual({ kind: 'type', schema: 'schedul', shared: [] });
  });
  it('a code of several types keeps the chosen one, and otherwise chooses nothing', () => {
    expect(typeForCode(map, '131', 'crew')).toEqual({ kind: 'type', schema: 'crew', shared: ['proced'] });
    expect(typeForCode(map, '131', 'descript')).toEqual({ kind: 'ambiguous', candidates: ['proced', 'crew'] });
    expect(typesOfCode(map, '000')).toEqual(['descript', 'schedul']);
  });
  it('a type paired with no code keeps the code picked for it', () => {
    expect(typeForCode(map, '000', 'scocontent')).toEqual({ kind: 'type', schema: 'scocontent', shared: ['descript', 'schedul'] });
  });
  it('a code no type is paired with leaves the type alone', () => {
    expect(typeForCode(map, 'Z99', 'descript')).toEqual({ kind: 'unpaired' });
  });
  it('a newly chosen type keeps a fitting code, else takes its default, else leaves the choice to the author', () => {
    const by = (s: string) => types.find((t) => t.schema === s)!;
    expect(codeForType(map, by('crew'), '131')).toBe('131');
    expect(codeForType(map, by('proced'), '040')).toBe('520');
    expect(codeForType(map, by('wrngdata'), '040')).toBe('');
    expect(codeForType(map, by('scocontent'), '040')).toBe('');
  });
});
