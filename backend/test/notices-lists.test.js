'use strict';
// Three behaviours the Xignal reference shows, at the stylesheet level (no server, no FOP: xsltproc on a hand-written publication):
//   - the 'band' notice style: a striped band with a white box inset in it, text bold and NOT in capitals, ragged right with the last line centred
//   - acronyms printed "Definition (TERM)" under the Xignal profile, and the engine's own "TERM (Definition)" without it
//   - a note written inside a list item is printed (it used to be dropped), at the list item's text edge
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { spawnSync } = require('node:child_process');
const paths = require('../vendor/engine/paths');

const XSL = path.join(__dirname, '..', 'vendor', 'pipeline', 's1000dtofo', 's1000dtofo.xsl');
const SKIP = fs.existsSync(paths.XSLTPROC) ? false : `xsltproc is not installed at ${paths.XSLTPROC}`;

const BODY = `<description><levelledPara><title>Safety</title>
  <warning><warningAndCautionPara>When operating a electrical equipment, some parts always carry dangerous voltages.</warningAndCautionPara></warning>
  <caution><warningAndCautionPara>Mixing of grades is not recommended.</warningAndCautionPara></caution>
  <para>The <acronym><acronymTerm>SR</acronymTerm><acronymDefinition>Search Radar</acronymDefinition></acronym> is retracted.</para>
  <para>Steps:<randomList listItemPrefix="pf07">
    <listItem><para>Rotate the handwheel to close the roof.</para>
      <note><notePara>In case the system needs to be relocated, retract the outrigger.</notePara></note></listItem>
    <listItem><para>Switch OFF the cooling fan.</para></listItem>
  </randomList></para>
  <table frame="all"><title>Checks</title><tgroup cols="2"><colspec colname="c1" colwidth="1*"/><colspec colname="c2" colwidth="3*"/>
    <thead><row><entry>No</entry><entry>Check</entry></row></thead>
    <tbody><row><entry>1</entry><entry>Voltage is present.</entry></row><row><entry>2</entry><entry>Door is closed.</entry></row></tbody></tgroup></table>
  </levelledPara></description>`;

const PM = `<?xml version="1.0" encoding="UTF-8"?>
<pm xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><identAndStatusSection><pmAddress><pmIdent>
 <pmCode modelIdentCode="TST" pmIssuer="1234Y" pmNumber="00001" pmVolume="00"/><language languageIsoCode="en" countryIsoCode="IN"/><issueInfo issueNumber="001" inWork="01"/></pmIdent>
 <pmAddressItems><issueDate year="2026" month="08" day="17"/><pmTitle>Pub</pmTitle></pmAddressItems></pmAddress>
 <pmStatus><security securityClassification="01"/><responsiblePartnerCompany enterpriseCode="1234Y"><enterpriseName>Acme</enterpriseName></responsiblePartnerCompany></pmStatus></identAndStatusSection>
 <content><pmEntry><pmEntryTitle>Chapter 1</pmEntryTitle>
 <dmodule xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <identAndStatusSection><dmAddress>
    <dmIdent><dmCode modelIdentCode="TST" systemDiffCode="A" systemCode="A00" subSystemCode="0" subSubSystemCode="0" assyCode="00" disassyCode="10" disassyCodeVariant="A" infoCode="040" infoCodeVariant="A" itemLocationCode="D"/>
      <language languageIsoCode="en" countryIsoCode="IN"/><issueInfo issueNumber="001" inWork="00"/></dmIdent>
    <dmAddressItems><issueDate year="2026" month="04" day="17"/><dmTitle><techName>Safety</techName><infoName>Description</infoName></dmTitle></dmAddressItems>
  </dmAddress>
  <dmStatus issueType="new"><security securityClassification="01"/>
    <responsiblePartnerCompany enterpriseCode="1234Y"><enterpriseName>Acme</enterpriseName></responsiblePartnerCompany>
    <originator enterpriseCode="1234Y"><enterpriseName>Acme</enterpriseName></originator>
    <applic><displayText/></applic><qualityAssurance><firstVerification verificationType="tabtop"/></qualityAssurance></dmStatus>
  </identAndStatusSection>
  <content>${BODY}</content></dmodule></pmEntry></content></pm>`;

function render(params) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agastya-notice-'));
  fs.writeFileSync(path.join(dir, 'pm.xml'), PM);
  fs.writeFileSync(path.join(dir, '_image-dims.xml'), '<imageDims/>');
  const args = [];
  for (const [k, v] of Object.entries(params)) args.push('--stringparam', k, v);
  const r = spawnSync(paths.XSLTPROC, [...args, pathToFileURL(XSL).href, path.join(dir, 'pm.xml')], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, cwd: dir });
  fs.rmSync(dir, { recursive: true, force: true });
  assert.equal(r.status, 0, `xsltproc failed: ${(r.stderr || '').slice(0, 600)}`);
  return r.stdout;
}
const flat = (fo) => fo.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const XIGNAL = { 'layout.profile': 'xignal', 'frontmatter.style': 's1000d', 'notice.style': 'band', 'notice.text.caps': '0', 'note.style': 'label', 'note.text.indent': '22.6pt',
  'notice.band.warning.image': 'file:///assets/hazard-band-warning.svg', 'notice.band.caution.image': 'file:///assets/hazard-band-caution.svg', 'inner-type-limit': '56.7pt' };

test('band notices: striped band, inset white box, bold sentence-case text, ragged right with a centred last line', { skip: SKIP }, () => {
  const fo = render(XIGNAL);
  // one band per notice, each painted with its own tile image
  assert.equal(fo.split('hazard-band-warning.svg').length - 1, 1, 'the warning band uses the red/white tile');
  assert.equal(fo.split('hazard-band-caution.svg').length - 1, 1, 'the caution band uses the yellow/black tile');
  assert.match(fo, /background-repeat="repeat"/);
  // measured on the reference: band outline 0.7 pt, stripe margin 14.17, box padding 11.34; the box border is 1 pt (owner's request 2026-12-16,
  // it was the reference's 1.4)
  assert.match(fo, /border="0\.7pt solid #BFBFBF" padding="14\.17pt"/);
  assert.match(fo, /border="1pt solid black" padding="11\.34pt"/);
  // FOP hangs border and padding outside the indent, so the band is indented by what hangs outside it: 0.7 + 14.17, and the box by 1 + 11.34 more
  assert.match(fo, /start-indent="56\.7pt \+ 14\.87pt" end-indent="14\.87pt"/);
  assert.match(fo, /start-indent="inherited-property-value\(start-indent\) \+ 12\.34pt" end-indent="27\.21pt"/);
  // a note is a plain black box, NOTE and its text centred, with no stripes (owner's request 2026-12-17)
  assert.doesNotMatch(fo, /hazard-band-note/);
  assert.match(fo, /border="1pt solid black" padding="4mm"><fo:block text-align="center" font-weight="bold" font-size="12pt"[^>]*>NOTE<\/fo:block><fo:block text-align="center">/);
  assert.match(flat(fo), /NOTE In case the system needs to be relocated/);
  // the text: bold, as written (not folded to capitals), ragged right, last line centred
  assert.doesNotMatch(fo, /text-transform="uppercase"/);
  assert.match(fo, /text-align="start" text-align-last="center"/);
  assert.match(flat(fo), /WARNING When operating a electrical equipment/);
  assert.match(flat(fo), /CAUTION Mixing of grades is not recommended\./);
});

test('without the band style the existing notice styles are unchanged', { skip: SKIP }, () => {
  const fo = render({ 'layout.profile': '', 'notice.style': 'hazard', 'notice.hazard.warning.image': 'file:///assets/w.svg', 'notice.hazard.caution.image': 'file:///assets/c.svg' });
  assert.doesNotMatch(fo, /hazard-band/);
  // the hazard frame since 2026-12-16 (owner's request): one 1 pt black frame painted with the stripes, a white box with a 1 pt black
  // border inset in it, the text centred on the box (the former 3 x 3 table pushed it right of centre)
  assert.doesNotMatch(fo, /#999999/, 'no grey outer line');
  assert.doesNotMatch(fo, /<fo:table-column column-width="4mm"\/>/, 'no 3 x 3 stripe table');
  assert.match(fo, /border="1pt solid black" padding="4mm" background-image="url\('file:\/\/\/assets\/w\.svg'\)"/);
  assert.match(fo, /background-color="white" border="1pt solid black" padding="4mm" start-indent="inherited-property-value\(start-indent\) \+ 1pt \+ 4mm"/);
  assert.match(fo, /text-transform="uppercase"/, 'and its text is still capitals by default');
});

test('acronyms: the Xignal profile prints Definition (TERM); without it the engine prints TERM (Definition)', { skip: SKIP }, () => {
  assert.match(flat(render(XIGNAL)), /The Search Radar \(SR\) is retracted/);
  assert.match(flat(render({ 'layout.profile': '' })), /The SR \(Search Radar\) is retracted/);
});

test('a note written inside a list item is printed, at the list item text edge', { skip: SKIP }, () => {
  for (const params of [XIGNAL, { 'layout.profile': '' }]) {
    const fo = render(params);
    assert.match(flat(fo), /In case the system needs to be relocated, retract the outrigger\./, 'the note text is in the book');
    assert.match(flat(fo), /Switch OFF the cooling fan\./, 'and the item after it is still there');
  }
  // note.style 'label' (a numbered "Note 1") applies outside the striped notice styles; under them a note is boxed
  const labelled = render({ ...XIGNAL, 'notice.style': 'classic' });
  assert.match(flat(labelled), /Note 1 In case the system/, 'the label note is numbered');
  assert.match(labelled, /start-indent="inherited-property-value\(start-indent\) \+ 22\.6pt"/, 'its text is indented from the list item, not from the page');
  const framed = render(XIGNAL);
  assert.doesNotMatch(flat(framed), /Note 1 In case/);
  assert.match(framed, /start-indent="inherited-property-value\(start-indent\) \+ 1pt \+ 4mm"/, 'the framed note stands at the list item text edge, not the page margin');
});

test('the 20mm reserved under a data module belongs to the engine profiles only; the Xignal profile has none', { skip: SKIP }, () => {
  // FOP must fit a module's last paragraph WITH that padding below it, so it carried a two-line final paragraph to a new page with room to spare.
  assert.doesNotMatch(render(XIGNAL), /padding-bottom="20mm"/);
  assert.match(render(XIGNAL), /padding-bottom="0mm"/);
  assert.match(render({ 'layout.profile': '' }), /padding-bottom="20mm"/);
});

test('Xignal tables never split a row across pages: the row keep is given as within-page too (FOP ignores within-column on a row)', { skip: SKIP }, () => {
  const rows = (fo) => fo.match(/<fo:table-row[^>]*keep-together\.within-column[^>]*>/g) || [];
  const x = rows(render(XIGNAL));
  assert.ok(x.length >= 2, 'the data rows are there');
  assert.ok(x.every((r) => /keep-together\.within-page="always"/.test(r)), 'every data row of the Xignal book is kept whole');
  const e = rows(render({ 'layout.profile': '' }));
  assert.ok(e.length >= 2);
  assert.ok(e.every((r) => !/keep-together\.within-page/.test(r)), 'the engine profiles are unchanged');
});
