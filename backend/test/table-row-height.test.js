'use strict';
// A row height the author set (<?agastya-row-height 12mm?> in the row) reaches the PDF's fo:table-row (xsltproc only, no server, no FOP).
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

const row = (pi, text) => `<row>${pi}<entry>${text}</entry></row>`;
const BODY = `<description><levelledPara><title>Sizes</title>
  <table frame="all"><title>Checks</title><tgroup cols="1"><colspec colname="c1" colwidth="1*"/><tbody>
  ${row('<?agastya-row-height 12.5mm?>', 'ROWSET')}${row('', 'ROWAUTO')}${row('<?agastya-row-height 900mm?>', 'ROWHUGE')}${row('<?agastya-row-height big?>', 'ROWBAD')}
  </tbody></tgroup></table></levelledPara></description>`;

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

test('a set row height is put on the FO row; other rows and bad values are left alone', { skip: SKIP }, () => {
  const out = render({});
  const heights = (out.match(/<fo:table-row[^>]*>/g) || []).map((r) => (r.match(/ height="([^"]*)"/) || [])[1]).filter(Boolean);
  assert.deepEqual(heights, ['12.5mm'], 'only the one good value, on one row');
});
