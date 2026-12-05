// The content a project chose for its NEW procedural data modules (server: services/procedTemplate.ts), written as the S1000D
// <procedure> element. The structure is the schema's; a section the project leaves empty says so with the schema's own "none" element.

export interface ProcItem { name: string; partNumber: string; quantity: string }
export interface ProcStep { title: string; text: string; substeps: string[] }
export interface ProcTemplate {
  requiredConditions: string[]; supportEquipment: ProcItem[]; supplies: ProcItem[]; spares: ProcItem[];
  warnings: string[]; cautions: string[]; steps: ProcStep[]; closeConditions: string[];
  /** a whole <procedure> kept from the editor, and the S1000D issue it was written in: used for new modules of the issues it carries over to */
  procedureXml?: string; issue?: string;
}
export const emptyProcTemplate = (): ProcTemplate => ({ requiredConditions: [], supportEquipment: [], supplies: [], spares: [], warnings: [], cautions: [], steps: [], closeConditions: [] });

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const pad = (n: number) => ' '.repeat(n);

const conditions = (list: string[]): string => `<reqCondGroup>
${list.length ? list.map((c) => `  <reqCondNoRef>\n    <reqCond>${esc(c)}</reqCond>\n  </reqCondNoRef>`).join('\n') : '  <noConds/>'}
</reqCondGroup>`;

function equipment(outer: string, group: string, item: string, none: string, list: ProcItem[], manufacturer: string): string {
  if (!list.length) return `<${outer}>\n  <${none}/>\n</${outer}>`;
  const one = (x: ProcItem) => [`    <${item}>`, `      <name>${esc(x.name)}</name>`,
    // the schema wants every item identified: without a part number it says TBD (to be decided), which the author replaces
    '      <identNumber>', `        <manufacturerCode>${esc(manufacturer)}</manufacturerCode>`, '        <partAndSerialNumber>', `          <partNumber>${esc(x.partNumber || 'TBD')}</partNumber>`, '        </partAndSerialNumber>', '      </identNumber>',
    `      <reqQuantity>${esc(x.quantity || '1')}</reqQuantity>`, `    </${item}>`].join('\n');
  return `<${outer}>\n  <${group}>\n${list.map(one).join('\n')}\n  </${group}>\n</${outer}>`;
}

function safety(t: ProcTemplate): string {
  if (!t.warnings.length && !t.cautions.length) return '<reqSafety>\n  <noSafety/>\n</reqSafety>';
  const note = (name: 'warning' | 'caution', s: string) => `    <${name}>\n      <warningAndCautionPara>${esc(s)}</warningAndCautionPara>\n    </${name}>`;
  return `<reqSafety>\n  <safetyRqmts>\n${[...t.warnings.map((s) => note('warning', s)), ...t.cautions.map((s) => note('caution', s))].join('\n')}\n  </safetyRqmts>\n</reqSafety>`;
}

function step(s: ProcStep): string {
  const subs = s.substeps.map((x) => `  <proceduralStep>\n    <para>${esc(x)}</para>\n  </proceduralStep>`);
  return ['<proceduralStep>', ...(s.title ? [`  <title>${esc(s.title)}</title>`] : []), `  <para>${esc(s.text || (s.substeps.length ? 'Do these steps:' : 'Type the step here.'))}</para>`, ...subs, '</proceduralStep>'].join('\n');
}

const indented = (s: string, n: number) => s.split('\n').map((l) => pad(n) + l).join('\n');

/** The issues whose procedure structures are written the same way, so a structure kept in one starts a module of another. */
const SHARED = ['4-2', '5-0', '6', '7'];
const carries = (from: string | undefined, to: string | undefined): boolean => !from || !to || from === to || (SHARED.includes(from) && SHARED.includes(to));

export function procedureBody(t: ProcTemplate, manufacturer: string, issue?: string): string {
  if (t.procedureXml && carries(t.issue, issue)) return t.procedureXml;
  const prelim = [
    conditions(t.requiredConditions),
    equipment('reqSupportEquips', 'supportEquipDescrGroup', 'supportEquipDescr', 'noSupportEquips', t.supportEquipment, manufacturer),
    equipment('reqSupplies', 'supplyDescrGroup', 'supplyDescr', 'noSupplies', t.supplies, manufacturer),
    equipment('reqSpares', 'spareDescrGroup', 'spareDescr', 'noSpares', t.spares, manufacturer),
    safety(t),
  ].join('\n');
  const steps = (t.steps.length ? t.steps : [{ title: '', text: 'Type the first step here.', substeps: [] }]).map(step).join('\n');
  return `<procedure>
  <preliminaryRqmts>
${indented(prelim, 4)}
  </preliminaryRqmts>
  <mainProcedure>
${indented(steps, 4)}
  </mainProcedure>
  <closeRqmts>
${indented(conditions(t.closeConditions), 4)}
  </closeRqmts>
</procedure>`;
}
