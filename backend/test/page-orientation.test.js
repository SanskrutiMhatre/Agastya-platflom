'use strict';
// A section, table or figure marked landscape or A3 is set on that sheet in the PDF (xsltproc only).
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

const table = (attr, pi, text) => `<table${attr}>${pi}<title>T</title><tgroup cols="1"><colspec colname="c1"/><tbody><row><entry>${text}</entry></row></tbody></tgroup></table>`;
const BODY = `<description><levelledPara><title>Upright</title><para>PORTRAITTEXT</para></levelledPara>
  <levelledPara><?agastya-page landscape?><title>Wide</title><para>WIDETEXT</para></levelledPara>
  <levelledPara><?agastya-page a3?><title>Sheet</title><para>BIGTEXT</para></levelledPara>
  <levelledPara><title>Tables</title>${table('', '<?agastya-page a3?>', 'BIGTABLE')}${table(' orient="land"', '', 'WIDETABLE')}</levelledPara></description>`;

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

test('each marked block is in a page sequence of its own orientation', { skip: SKIP }, () => {
  const sheets = render({}).replace(/[\u00AD\u200B]|&#173;|&#8203;/g, '').split('<fo:page-sequence ').slice(1);
  const sheet = (text) => /master-reference="([^"]*)"/.exec(sheets.find((s) => s.includes(`>${text}<`)))[1];
  assert.doesNotMatch(sheet('PORTRAITTEXT'), /landscape/);
  assert.match(sheet('WIDETEXT'), /^body-landscape/);
  assert.match(sheet('BIGTEXT'), /a3-landscape/);
  assert.match(sheet('BIGTABLE'), /a3-landscape/);
  assert.match(sheet('WIDETABLE'), /^body-landscape/);
});
