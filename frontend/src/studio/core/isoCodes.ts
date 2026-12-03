// The ISO 639-1 language codes and ISO 3166-1 alpha-2 country codes, so a data module's language and country are chosen, never typed.
// Names come from the browser's own tables (Intl.DisplayNames works offline). The Administrator's own entries are listed first.

const LANGUAGES = 'aa ab ae af ak am an ar as av ay az ba be bg bh bi bm bn bo br bs ca ce ch co cr cs cu cv cy da de dv dz ee el en eo es et eu fa ff fi fj fo fr fy ga gd gl gn gu gv ha he hi ho hr ht hu hy hz ia id ie ig ii ik io is it iu ja jv ka kg ki kj kk kl km kn ko kr ks ku kv kw ky la lb lg li ln lo lt lu lv mg mh mi mk ml mn mr ms mt my na nb nd ne ng nl nn no nr nv ny oc oj om or os pa pi pl ps pt qu rm rn ro ru rw sa sc sd se sg si sk sl sm sn so sq sr ss st su sv sw ta te tg th ti tk tl tn to tr ts tt tw ty ug uk ur uz ve vi vo wa wo xh yi yo za zh zu'.split(' ');
const COUNTRIES = 'AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW'.split(' ');

export interface CodeName { code: string; name: string }

function names(type: 'language' | 'region', codes: string[]): CodeName[] {
  let of: (c: string) => string | undefined = () => undefined;
  try { const d = new Intl.DisplayNames(['en'], { type }); of = (c) => d.of(c); } catch { /* an old browser shows the codes */ }
  return codes.map((code) => ({ code, name: of(code) ?? code })).sort((a, b) => a.name.localeCompare(b.name));
}

/** `own` (the Administrator's entries) first, then every other ISO code; `current` is kept even when it is in neither. */
function merged(all: CodeName[], own: CodeName[] | undefined, current: string): CodeName[] {
  const first = own ?? [];
  const seen = new Set(first.map((x) => x.code));
  const out = [...first, ...all.filter((x) => !seen.has(x.code))];
  return current && !out.some((x) => x.code === current) ? [{ code: current, name: current }, ...out] : out;
}

export const languageList = (own?: CodeName[], current = ''): CodeName[] => merged(names('language', LANGUAGES), own, current);
export const countryList = (own?: CodeName[], current = ''): CodeName[] => merged(names('region', COUNTRIES), own, current);
