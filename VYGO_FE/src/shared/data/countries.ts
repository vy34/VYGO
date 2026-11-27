// ISO 3166-1 alpha-2 lookup keys. Display names come from the browser's locale data.
const countryCodes = `AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ
BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ
CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ
DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR
GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY
HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP
KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY
MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ
NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY
QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ
TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ
VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW`.split(/\s+/)

// Market groupings used by the onboarding region selector; users can adjust the suggestion.
const regionCountries = {
  europe:
    'AD AL AT AX BA BE BG BY CH CY CZ DE DK EE ES FI FO FR GB GG GI GR HR HU IE IM IS IT JE LI LT LU LV MC MD ME MK MT NL NO PL PT RO RS RU SE SI SJ SK SM UA VA',
  'north-america': 'BM CA GL PM US',
  asia: 'AF AM AZ BD BT BN CC CN CX GE HK ID IN JP KG KH KP KR KZ LA LK MM MN MO MV MY NP PK PH SG TH TJ TL TM TW UZ VN',
  'middle-east': 'AE BH IL IQ IR JO KW LB OM PS QA SA SY TR YE',
  oceania: 'AS AU CK FJ FM GU KI MH MP NC NF NR NU NZ PF PG PN PW SB TK TO TV VU WF WS',
  africa:
    'AO BF BI BJ BW CD CF CG CI CM CV DJ DZ EG EH ER ET GA GH GM GN GQ GW IO KE KM LR LS LY MA MG ML MR MU MW MZ NA NE NG RE RW SC SD SH SL SN SO SS ST SZ TD TG TN TZ UG YT ZA ZM ZW',
  'latin-america':
    'AG AI AR AW BB BL BO BQ BR BS BZ CL CO CR CU CW DM DO EC FK GD GF GP GT GY HN HT JM KN KY LC MF MQ MS MX NI PA PE PR PY SR SV SX TC TT UY VC VE VG VI',
  other: 'AQ BV GS HM TF UM',
}
const regionByCountry = new Map(
  Object.entries(regionCountries).flatMap(([region, codes]) => codes.split(' ').map((code) => [code, region] as const)),
)

const names = {
  vi: new Intl.DisplayNames(['vi'], { type: 'region' }),
  en: new Intl.DisplayNames(['en'], { type: 'region' }),
}
export const countries = countryCodes.map((code) => ({
  code,
  vi: names.vi.of(code) ?? code,
  en: names.en.of(code) ?? code,
}))
export type Country = (typeof countries)[number]

export const normalizeCountrySearch = (value: string) =>
  value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/[đĐ]/g, 'd')
    .trim()
    .toLowerCase()

export function findCountry(value: string): Country | undefined {
  const query = normalizeCountrySearch(value)
  return query
    ? countries.find((country) =>
        [country.code, country.vi, country.en].some((name) => normalizeCountrySearch(name) === query),
      )
    : undefined
}

export function countryRegion(value: string): string {
  const country = findCountry(value)
  return country ? (regionByCountry.get(country.code) ?? '') : ''
}
