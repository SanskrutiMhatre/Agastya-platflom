// Language and country of a data module as dropdowns (S1000D identification): the Administrator's entries first, then every ISO code.

import { countryList, languageList, type CodeName } from '../studio/core/isoCodes';

export function IsoSelect({ kind, value, own, onChange, className = 'select', disabled, testId, id, ...aria }: {
  kind: 'language' | 'country'; value: string; own?: CodeName[]; onChange: (v: string) => void; className?: string; disabled?: boolean; testId?: string; id?: string;
  'aria-describedby'?: string; 'aria-invalid'?: boolean;
}) {
  const list = kind === 'language' ? languageList(own, value) : countryList(own, value);
  return (
    <select id={id} {...aria} className={className} value={value} disabled={disabled} data-testid={testId} onChange={(e) => onChange(e.target.value)}>
      {list.map((x) => <option key={x.code} value={x.code}>{x.code} – {x.name}</option>)}
    </select>
  );
}
IsoSelect.fieldControl = true;
