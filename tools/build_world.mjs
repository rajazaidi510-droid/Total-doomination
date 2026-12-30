// Builds data/world.json. Facts checked late December 2026; see the notes beside each table.
// usage: node tools/build_world.mjs <dir holding node_modules/world-countries, gdp.csv, pop.csv>
//   npm i world-countries; gdp.csv, pop.csv: github.com/datasets/{gdp,population} (World Bank series)
// Province ids in disputes and separatism are looked up in data/map.json: rerun after the map changes.
// Map decisions: Kashmir starts as Pakistan's; PSE covers the whole territory. 196 nations.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve, join } from 'node:path';

const SRC = resolve(process.argv[2] || 'geo');
const HERE = new URL('..', import.meta.url);
const WC = JSON.parse(readFileSync(join(SRC, 'node_modules/world-countries/countries.json')));
const words = s => s.trim().split(/\s+/);
const lines = s => s.trim().split('\n');
const fix = c => c === 'UNK' ? 'XKX' : c;

function series(file) {
  const last = {};
  for (const line of readFileSync(join(SRC, file), 'utf8').trim().split('\n').slice(1)) {
    const a = line.split(','), v = +a.pop(), y = +a.pop(), c = a.pop();
    if (!last[c] || y > last[c][0]) last[c] = [y, v];
  }
  return c => last[c]?.[1];
}
const wbGdp = series('gdp.csv'), wbPop = series('pop.csv');

// IMF WEO October 2026 nominal GDP (bn USD), top 60. IND, PAK and PSE follow this map (see above).
const IMF = 'USA 32642 CHN 21546 DEU 5471 JPN 4342 GBR 4268 IND 4030 FRA 3554 RUS 2861 ITA 2702 BRA 2655 CAN 2490 KOR 2246 MEX 2176 AUS 2111 ESP 2085 TUR 1818 IDN 1480 NLD 1424 SAU 1343 CHE 1136 POL 1133 TWN 1020 BEL 773 ARG 768 PSE 764 SWE 745 IRL 710 SGP 668 ARE 661 NOR 652 AUT 617 THA 599 COL 573 MYS 547 VNM 542 BGD 506 PHL 502 DNK 499 ZAF 489 PAK 480 ROU 470 EGY 443 CZE 428 CHL 402 PER 400 KAZ 398 NGA 387 PRT 375 FIN 339 DZA 332 IRN 312 GRC 305 NZL 273 HUN 266 IRQ 245 UKR 229 QAT 203 MAR 196 UZB 178';
// hand estimates where the series is missing, stale or distorted by exchange rates (uncertain)
const EST = 'PRK 30 CUB 25 SYR 25 YEM 19 AFG 18 SSD 6 ERI 2.5 VAT 0.02';
const table = s => { const t = words(s), o = {}; for (let i = 0; i < t.length; i += 2) o[t[i]] = +t[i + 1]; return o; };
const GDP = { ...table(IMF), ...table(EST) };
const POP = { TWN: 23.3, VAT: 0.001, PRK: 26.6, IND: 1450, PAK: 269, PSE: 15.5 };

// ISO gov stab army(thousands) mil exports imports flagLayout colours emblem
// gov: d democracy, h hybrid, a autocracy, m monarchy, j junta. res: f food, s steel(metals), o oil(and gas), - none
// colours: r red w white b blue g green y yellow k black o orange s sky m maroon n navy t teal
const N = lines(`
AFG a 25 170 14 - fo v3 krg emblem
ALB d 66 7 7 s fo plain rk eagle
DZA h 62 130 36 o fs v2 gwr crescent
AND d 90 0 0 - fo v3 byr emblem
AGO h 48 107 17 o fs h2 rky emblem
ATG d 75 0.2 0 - fos triangle rkbw sun
ARG d 58 108 33 f o h3 sws sun
ARM d 60 45 13 s fo h3 rbo none
AUS d 84 59 52 fso - canton nrw stars
AUT d 86 22 16 s fo h3 rwr none
AZE a 68 70 27 o fs h3 srg crescent
BHS d 75 1.5 1 - fos triangle tyk none
BHR m 68 9 9 o f v2 wr none
BGD d 50 163 25 - fos plain gr disc
BRB d 82 0.6 0 - fos v3 byb emblem
BLR a 64 63 20 f o h2 rgw none
BEL d 80 24 24 s fo v3 kyr none
BLZ d 68 2 1 f o plain brw emblem
BEN h 58 12 6 f os v2 gyr none
BTN m 80 8 3 - fos diag yow emblem
BOL d 45 40 9 o f h3 ryg emblem
BIH h 48 9 5 s fo diag byw stars
BWA d 74 9 6 s fo h3 skw none
BRA d 58 376 48 fso - plain gyb diamond
BRN m 84 7 4 o f diag ykw emblem
BGR d 58 37 16 s fo h3 wgr none
BFA j 22 15 7 s fo h2 rgy star
BDI h 30 30 6 f os saltire rgw stars
KHM h 62 124 13 f os h3 brw emblem
CMR a 38 38 11 of s v3 gry star
CAN d 84 64 43 ofs - v3 rwr leaf
CPV d 76 1 0 - fos h3 bwr stars
CAF h 18 15 3 - fos cross bwgyr star
TCD h 30 38 10 o fs v3 byr none
CHL d 74 80 25 sf o canton rwb star
CHN a 72 2035 92 s fo plain ry stars
COL d 46 260 26 of s h2 ybr none
COM h 45 0.6 0 - fos triangle ywrbg crescent
COG a 45 10 4 o f diag gyr none
CRI d 76 0.1 0 f os h3 brw emblem
HRV d 78 17 13 - fso h3 rwb emblem
CUB a 24 50 14 f o triangle bwr star
CYP d 76 15 8 - fos plain wog leaf
CZE d 80 26 18 s fo triangle wrb none
COD h 22 150 14 s fo diag syr star
DNK d 87 17 25 fo s nordic rw none
DJI a 55 10 4 - fos triangle swgr star
DMA d 72 0.2 0 f os cross gykw emblem
DOM d 66 60 9 f o cross bwr emblem
ECU d 34 41 12 of s h3 ybr emblem
EGY a 52 438 45 o fs h3 rwk eagle
SLV h 68 25 7 f os h3 bwb emblem
GNQ a 45 1.5 2 o f triangle gwrb emblem
ERI a 40 150 13 s fo triangle grb leaf
EST d 82 8 10 f os h3 bkw none
SWZ m 48 3 2 f o h3 byr emblem
ETH h 26 300 27 f os h3 gyr star
FJI d 66 4 2 f o canton snwr emblem
FIN d 87 24 28 s fo nordic wb none
FRA d 66 264 72 fs o v3 bwr none
GAB h 55 7 3 o f h3 gyb none
GMB h 55 4 1 - fos h3 rbgw none
GEO h 52 37 10 s fo cross wr cross
DEU d 76 184 62 s fo h3 kry none
GHA d 68 15 8 f os h3 ryg star
GRC d 72 143 40 f o canton bw cross
GRD d 76 0.3 0 f os border rygk star
GTM d 48 21 7 f os v3 sws emblem
GIN h 40 12 5 s fo v3 ryg none
GNB j 28 4 2 f os h2 ygr star
GUY d 62 4 2 ofs - triangle gryk none
HTI h 8 6 1 - fos h2 brw emblem
HND d 42 25 6 f o h3 bwb stars
HUN d 66 36 17 f o h3 rwg none
ISL d 90 0.2 1 f os nordic brw none
IND d 66 1431 84 fs o h3 owg wheel
IDN d 66 405 46 ofs - h2 rw none
IRN a 28 580 44 o fs h3 gwr emblem
IRQ h 42 193 21 o fs h3 rwk emblem
IRL d 88 8 5 f os v3 gwo none
ITA d 74 166 56 fs o v3 gwr none
CIV h 56 25 9 f os v3 owg none
JAM d 64 4 2 sf o saltire gyk none
JPN d 80 247 68 s fo plain wr disc
JOR m 60 100 20 f os triangle kwgr star
KAZ a 64 110 22 osf - plain sy sun
KEN h 48 30 14 f os h3 krgw emblem
KIR d 70 0 0 f os h2 rbyw sun
PRK a 58 1200 46 s fo h3 brw star
KOR d 72 450 70 s fo plain wrbk wheel
XKX d 56 4 3 s fo plain byw stars
KWT m 70 17 14 o fs triangle gwrk none
KGZ h 50 20 6 s fo plain ry sun
LAO a 55 30 7 s o h3 rbw disc
LVA d 76 9 8 f os h3 mwm none
LBN h 20 80 10 - fos h3 rwg leaf
LSO h 45 2 1 - fos h3 bwg emblem
LBR d 46 2 1 s fo canton rwn star
LBY h 18 40 11 o fs h3 rkg crescent
LIE m 92 0 0 - fos h2 br emblem
LTU d 78 23 12 f os h3 ygr none
LUX d 90 1.2 2 s fo h3 rws none
MDG j 35 13 4 f os canton rgw none
MWI d 40 10 3 f os h3 krg sun
MYS d 66 113 25 of s canton rwny crescent
MDV d 58 3 1 f os border rgw crescent
MLI j 16 35 9 s fo v3 gyr none
MLT d 78 2 1 - fos v2 wr cross
MHL d 64 0 0 - fos diag bow star
MRT h 46 32 6 sf o border gry crescent
MUS d 78 0.5 1 f os h3 rby none
MEX d 48 262 30 of s v3 gwr eagle
FSM d 68 0 0 f os plain sw stars
MDA d 54 7 3 f os v3 byr eagle
MCO m 90 0 0 - fos h2 rw none
MNG d 62 35 9 s fo v3 rbr emblem
MNE d 62 2 2 s fo border yr eagle
MAR m 62 200 31 sf o plain rg star
MOZ h 24 12 4 of s triangle gkyw star
MMR j 10 230 18 of s h3 ygrw star
NAM d 60 12 4 sf o diag brgw sun
NRU d 58 0 0 s fo h2 byw star
NPL d 50 95 9 - fos triangle rbw sun
NLD d 82 44 35 f s h3 rwb none
NZL d 87 10 14 f os canton nrw stars
NIC a 45 12 4 f os h3 bwb emblem
NER j 20 35 8 s fo h3 owg disc
NGA h 30 230 24 o f v3 gwg none
MKD d 58 8 4 s fo plain ry sun
NOR d 90 33 30 os f nordic rbw none
OMN m 76 43 14 o f h3 wrg emblem
PAK h 40 660 62 f os hoist wg crescent
PLW d 78 0 0 f os plain sy disc
PSE h 45 170 55 - fo triangle kwgr none
PAN d 62 0.1 0 f os canton rwb stars
PNG d 38 4 2 osf - diag rkwy stars
PRY d 58 14 5 f o h3 rwb emblem
PER d 42 120 24 sf o v3 rwr emblem
PHL d 56 160 25 f os triangle brwy sun
POL d 78 216 46 sf o h2 wr none
PRT d 82 27 18 f os v2 gry emblem
QAT m 82 22 16 o f v2 wm none
ROU d 60 70 23 f s v3 byr none
RUS a 58 1320 86 osf - h3 wbr none
RWA a 70 33 9 f os h3 sygy sun
KNA d 76 0.3 0 - fos diag grky stars
LCA d 74 0 0 - fos triangle skyw none
VCT d 72 0 0 f os v3 byg diamond
WSM d 76 0 0 f os canton rnw stars
SMR d 92 0 0 - fos h2 ws emblem
STP d 58 0.5 0 f os triangle gyrk stars
SAU m 72 250 52 o fs plain gw emblem
SEN d 58 20 8 f os v3 gyr star
SRB h 48 28 16 sf o h3 rbw eagle
SYC d 76 0.4 0 f os diag byrwg none
SLE d 40 9 3 s fo h3 gwb none
SGP h 90 51 35 s fo h2 rw crescent
SVK d 62 18 12 s fo h3 wbr emblem
SVN d 80 7 7 s fo h3 wbr emblem
SLB d 48 0 0 f os diag bgyw stars
SOM h 12 30 6 f os plain sw star
ZAF d 48 70 22 sf o triangle gkywrb none
SSD a 10 185 7 o f triangle kwrgb star
ESP d 70 122 46 f o h3 ryr emblem
LKA d 50 250 15 f os v2 myg emblem
SDN j 6 250 17 f os triangle rwkg none
SUR d 52 2.5 1 os f h3 gwr star
SWE d 85 24 33 s o nordic by none
CHE d 92 23 20 s fo plain rw cross
SYR h 24 100 9 - fso h3 gwkr stars
TWN d 72 215 44 s fo canton rbw sun
TJK a 52 30 7 s fo h3 rwg emblem
TZA h 48 27 10 f os diag gbky none
THA h 54 360 34 f o h3 rwb none
TLS d 54 2 1 o f triangle rkyw star
TGO h 45 14 4 sf o canton gyrw star
TON m 70 0.5 0 f os canton rw cross
TTO d 66 5 2 o f diag rkw none
TUN a 38 36 12 f os plain rw crescent
TUR h 52 481 68 sf o plain rw crescent
TKM a 62 36 10 o f plain gwr crescent
TUV d 66 0 0 f os canton snw stars
UGA a 46 45 11 f os h3 kyr emblem
UKR d 36 900 58 sf o h2 by none
ARE m 82 65 42 o fs v2 gwkr none
GBR d 70 141 70 - fs saltire nwr cross
USA d 62 1333 100 fso - canton rwn stars
URY d 76 22 7 f os h3 wbwy sun
UZB a 62 120 22 sf o h3 swg crescent
VUT d 54 0 0 f os triangle rgky leaf
VAT a 90 0 0 - fos v2 yw emblem
VEN h 24 109 14 o f h3 ybr stars
VNM a 72 450 42 fos - plain ry star
YEM h 8 66 10 o fs h3 rwk none
ZMB d 48 16 5 s fo plain gork eagle
ZWE a 34 30 8 sf o triangle gyrkw emblem
`).map(words);

// air and navy 0..100 for notable forces (hand judgement); others are derived from mil
const AIRNAVY = 'USA 100 100 CHN 85 90 RUS 78 62 IND 70 62 GBR 62 68 FRA 64 66 DEU 55 40 JPN 66 70 KOR 68 58 ITA 52 56 TUR 58 55 BRA 36 38 PAK 58 36 PSE 66 24 IRN 26 30 AUS 52 45 EGY 48 40 SAU 62 30 ARE 50 24 POL 40 20 UKR 30 14 PRK 24 30 TWN 46 42 ESP 42 40 CAN 36 30 IDN 28 40 GRC 46 44 SWE 40 30 NLD 36 32 NOR 34 32 DNK 26 24 FIN 34 22 SGP 40 30 VNM 28 30 THA 30 28 DZA 40 30 MEX 14 26 ZAF 18 20 NGA 14 14';
const NUKE = { USA: 3, RUS: 3, CHN: 3, GBR: 2, FRA: 2, IND: 2, PAK: 2, PRK: 1 }; // SIPRI Yearbook 2026
const TIER = {
  super: 'USA CHN', great: 'RUS IND GBR FRA DEU JPN',
  regional: 'BRA TUR SAU IRN PSE PAK KOR ITA IDN EGY ZAF NGA POL UKR CAN AUS MEX ESP ARE ETH DZA PRK',
};
const TITLE = {
  'Prime Minister': 'ALB ATG AUS BHS BRB BLZ CAN HRV CZE DNK EST ETH FJI FIN DEU GRC GRD HUN IND IRQ IRL ITA JAM JPN XKX LVA MYS MUS MNE NPL NLD NZL MKD NOR PNG KNA LCA VCT WSM SVK SVN SLB ESP SWE TTO TUV GBR VUT SGP BGD ARM GEO POL PRT MDA THA KHM BGR BEL LUX MLT LSO',
  'Supreme Leader': 'IRN PRK AFG', King: 'BHR BTN SWZ JOR SAU TON MAR', Emir: 'KWT QAT', Sultan: 'BRN OMN', Prince: 'LIE MCO', Pope: 'VAT',
  'Federal President': 'ARE', 'General Secretary': 'CHN VNM LAO', 'Captain Regent': 'SMR', 'Co-Prince': 'AND', 'Federal Council Chair': 'CHE',
};
const NAMES = { COD: 'DR Congo', COG: 'Republic of the Congo', CIV: 'Ivory Coast', CZE: 'Czechia', TUR: 'Turkey', VAT: 'Vatican City', SWZ: 'Eswatini', PSE: 'Palestine', TWN: 'Taiwan', PRK: 'North Korea', KOR: 'South Korea', CPV: 'Cape Verde', TLS: 'Timor-Leste', MKD: 'North Macedonia', FSM: 'Micronesia', GMB: 'Gambia', BHS: 'Bahamas', STP: 'Sao Tome and Principe' };
const SHORT = { USA: 'USA', GBR: 'UK', ARE: 'UAE', CAF: 'CAR', BIH: 'Bosnia', DOM: 'Dominican Rep.', PNG: 'PNG', COG: 'Congo', VCT: 'St Vincent', KNA: 'St Kitts', LCA: 'St Lucia', ATG: 'Antigua', TTO: 'Trinidad', STP: 'Sao Tome', GNQ: 'Eq. Guinea', SLB: 'Solomons', MHL: 'Marshalls' };
const ADJ = { COD: 'Congolese', COG: 'Congolese', CAF: 'Central African', VAT: 'Vatican', ARE: 'Emirati', GBR: 'British', USA: 'American', NLD: 'Dutch', XKX: 'Kosovar', PRK: 'North Korean', KOR: 'South Korean', TLS: 'Timorese', CIV: 'Ivorian', BIH: 'Bosnian' };
const COLOR = { USA: '#2f5fa8', CHN: '#c0392b', RUS: '#5d7a3e', IND: '#e08a2e', GBR: '#8e3f8a', FRA: '#3b4cc0', DEU: '#6b6b6b', JPN: '#d8627a', BRA: '#3f9b4f', PAK: '#1f7a55', IRN: '#4f8f7a', PSE: '#8a5a44', TUR: '#b5533c', SAU: '#7aa33a', UKR: '#d9b522', CAN: '#b23a52', AUS: '#c98a3d' };

// blocs: id|name|type|lead|flags(M mutual defence, F free trade, S joint sanctions, R region open, U unanimous)|members
const BLOCS = lines(`
nato|NATO|defence|USA|MU|ALB BEL BGR CAN HRV CZE DNK EST FIN FRA DEU GRC HUN ISL ITA LVA LTU LUX MNE NLD MKD NOR POL PRT ROU SVK SVN ESP SWE TUR GBR USA
eu|European Union|economic|DEU|FSRU|AUT BEL BGR HRV CYP CZE DNK EST FIN FRA DEU GRC HUN IRL ITA LVA LTU LUX MLT NLD POL PRT ROU SVK SVN ESP SWE
asean|ASEAN|economic|IDN|FRU|BRN KHM IDN LAO MYS MMR PHL SGP THA VNM TLS
saarc|SAARC|forum|IND|RU|AFG BGD BTN IND MDV NPL PAK LKA
gcc|Gulf Cooperation Council|defence|SAU|MFRU|BHR KWT OMN QAT SAU ARE
arab|Arab League|forum|EGY|R|DZA BHR COM DJI EGY IRQ JOR KWT LBN LBY MRT MAR OMN PSE QAT SAU SOM SDN SYR TUN ARE YEM
au|African Union|forum|ZAF|R|DZA AGO BEN BWA BFA BDI CPV CMR CAF TCD COM COD COG CIV DJI EGY GNQ ERI SWZ ETH GAB GMB GHA GIN GNB KEN LSO LBR LBY MDG MWI MLI MRT MUS MAR MOZ NAM NER NGA RWA STP SEN SYC SLE SOM ZAF SSD SDN TZA TGO TUN UGA ZMB ZWE
ecowas|ECOWAS|economic|NGA|FSR|BEN CPV CIV GMB GHA GIN GNB LBR NGA SEN SLE TGO
sadc|SADC|economic|ZAF|FR|AGO BWA COM COD SWZ LSO MDG MWI MUS MOZ NAM SYC ZAF TZA ZMB ZWE
eac|East African Community|economic|KEN|FRU|BDI COD KEN RWA SOM SSD TZA UGA
csto|CSTO|defence|RUS|MU|RUS BLR KAZ KGZ TJK
eaeu|Eurasian Economic Union|economic|RUS|FU|ARM BLR KAZ KGZ RUS
sco|Shanghai Cooperation Organisation|forum|CHN|U|CHN RUS KAZ KGZ TJK UZB IND PAK IRN BLR
brics|BRICS|forum|CHN|U|BRA RUS IND CHN ZAF EGY ETH IRN ARE IDN
mercosur|Mercosur|economic|BRA|FRU|ARG BOL BRA PRY URY
caricom|CARICOM|economic|JAM|FR|ATG BHS BRB BLZ DMA GRD GUY HTI JAM KNA LCA VCT SUR TTO
pif|Pacific Islands Forum|forum|AUS|R|AUS FJI KIR MHL FSM NRU NZL PLW PNG WSM SLB TON TUV VUT
oic|Organisation of Islamic Cooperation|forum|SAU|-|AFG ALB DZA AZE BHR BGD BEN BRN BFA CMR TCD COM CIV DJI EGY GAB GMB GIN GNB GUY IDN IRN IRQ JOR KAZ KWT KGZ LBN LBY MYS MDV MLI MRT MAR MOZ NER NGA OMN PAK PSE QAT SAU SEN SLE SOM SDN SUR SYR TJK TGO TUN TUR TKM UGA ARE UZB YEM
usmca|USMCA|economic|USA|FU|USA CAN MEX
cptpp|CPTPP|economic|JPN|FU|AUS BRN CAN CHL JPN MYS MEX NZL PER SGP VNM GBR
aukus|AUKUS|defence|USA|U|AUS GBR USA
quad|Quad|forum|USA|U|USA IND JPN AUS
aes|Alliance of Sahel States|defence|MLI|MFSU|MLI BFA NER
usjpn|US-Japan Security Treaty|defence|USA|MU|USA JPN
uskor|US-South Korea Alliance|defence|USA|MU|USA KOR
mecca|Makkah Defence Agreement|defence|SAU|MU|SAU PAK TUR
chnprk|China-North Korea Treaty|defence|CHN|MU|CHN PRK
rusprk|Russia-North Korea Partnership|defence|RUS|MU|RUS PRK
`).map(l => {
  const [id, name, type, lead, f, m] = l.split('|');
  return { id, name, type, members: words(m), lead, rules: { mutualDefence: f.includes('M'), freeTrade: f.includes('F'), jointSanctions: f.includes('S'), openTo: f.includes('R') ? 'region' : 'invite', vote: f.includes('U') ? 'unanimous' : 'majority' } };
});

// who a seeded bloc would ever take in besides its members: by region, or by the kind of country it gathers.
// A bloc not listed takes nobody new.
const EUROPE = 'ALB AND AUT BEL BIH BGR HRV CYP CZE DNK EST FIN FRA DEU GRC HUN ISL IRL ITA XKX LVA LIE LTU LUX MLT MDA MCO MNE NLD MKD NOR POL PRT ROU SMR SRB SVK SVN ESP SWE CHE UKR GBR GEO ARM';
const AFRICA = 'DZA AGO BEN BWA BFA BDI CPV CMR CAF TCD COM COD COG CIV DJI EGY GNQ ERI SWZ ETH GAB GMB GHA GIN GNB KEN LSO LBR LBY MDG MWI MLI MRT MUS MAR MOZ NAM NER NGA RWA STP SEN SYC SLE SOM ZAF SSD SDN TZA TGO TUN UGA ZMB ZWE';
const SOVIET = 'ARM AZE BLR GEO KAZ KGZ MDA RUS TJK TKM UZB';
const OPEN = {
  eu: EUROPE, nato: `${EUROPE} USA CAN`, asean: 'PNG', saarc: 'IRN MMR', gcc: 'IRQ JOR YEM', arab: 'ERI', au: AFRICA,
  ecowas: 'BFA MLI MRT NER', sadc: `${AFRICA.split(' ').filter(c => 'BDI CPV RWA UGA KEN ETH SSD GAB COG'.includes(c)).join(' ')}`, eac: 'ETH DJI ERI',
  csto: SOVIET, eaeu: SOVIET, sco: 'AFG MNG TKM ARM AZE NPL LKA KHM MMR TUR SAU QAT EGY ARE KWT BHR MDV',
  brics: 'SAU MYS THA VNM NGA DZA BLR BOL CUB KAZ UZB UGA TUR PAK VEN BGD', mercosur: 'CHL COL ECU GUY PER SUR VEN', caricom: 'CUB DOM',
  pif: 'PNG', cptpp: 'KOR IDN PHL THA COL CRI ECU URY CHN TWN', aukus: 'NZL CAN JPN', quad: 'KOR NZL', aes: 'TCD GIN TGO',
  // Muslim-majority or already an observer
  oic: 'BIH XKX CAF RUS THA', mecca: 'QAT ARE KWT BHR OMN JOR EGY AZE',
};
for (const b of BLOCS) b.open = [...new Set([...b.members, ...(OPEN[b.id] || '').split(' ').filter(Boolean)])];

// pairs: A-B score reason. These override everything generated below.
const PAIRS = lines(`
USA-CHN -35 Trade truce, deep strategic rivalry
USA-RUS -30 Rivals, talking over Ukraine
USA-IND 35 Interim trade deal after tariff disputes
USA-GBR 80 Close allies
USA-FRA 40 Allies with trade and policy rifts
USA-DEU 40 Allies with trade and troop disputes
USA-JPN 75 Treaty allies
USA-KOR 65 Treaty allies
USA-IRN -90 War in 2026, blockade continues
USA-PRK -75 Nuclear standoff
USA-CUB -80 Fuel blockade and sanctions pressure
USA-VEN 25 Oil deals since the 2026 change of power
USA-CAN 15 Trade war strains an old alliance
USA-MEX 15 Trade partners, border and cartel disputes
USA-BRA -5 Tariff and political frictions
USA-COL 50 Renewed security partnership
USA-ARG 60 Political and financial backing
USA-DNK 20 Repairing ties after the Greenland dispute
USA-SAU 55 Security and investment partners
USA-QAT 55 Security guarantee and air base
USA-ARE 60 Security and technology partners
USA-TUR 30 Allies with policy differences
USA-PAK 30 Improved ties
USA-AUS 75 Treaty allies
USA-NZL 50 Close partners
USA-PHL 70 Treaty allies
USA-THA 40 Old treaty partners
USA-TWN 45 Arms supplier, no formal alliance
USA-UKR 20 Support with conditions
USA-POL 60 Close allies with US troops
USA-ITA 45 Allies
USA-ESP 15 Allies split over defence and the Iran war
USA-NLD 45 Allies
USA-NOR 50 Allies
USA-EGY 35 Aid and security ties
USA-JOR 55 Aid and basing ties
USA-IRQ 10 Troop drawdown, militia frictions
USA-SYR 35 New partnership, sanctions lifted
USA-LBN 15 Aid to the state army
USA-PSE 0 Limited ties
USA-ZAF -40 Diplomatic rift and tariffs
USA-NIC -45 Sanctions and hostility
USA-BLR -20 Cautious thaw after long sanctions
USA-MMR -30 Sanctions on the military government
USA-AFG -55 No recognition of the Taliban government
USA-SLV 55 Security and migration cooperation
USA-HND 40 Warmer since the new government
USA-CHL 35 Trade partners
USA-PER 30 Trade partners
USA-ECU 50 Security cooperation
USA-PAN 25 Canal tensions eased
USA-MAR 50 Old partners
USA-KEN 40 Security partners
USA-NGA 10 Strikes on militants, religious freedom dispute
USA-SOM 5 Counterterrorism strikes
USA-RWA 15 Mediator in the Congo peace deal
USA-COD 25 Minerals for security talks
USA-IDN 25 Trade and security talks
USA-VNM 25 Growing trade partners
USA-KAZ 25 Minerals partnership
USA-HUN 25 Trade and defence ties
USA-SWE 40 Allies
USA-FIN 45 Allies
USA-ARM 30 Backer of the transit route and peace text
USA-AZE 30 Backer of the transit route and peace text
USA-GRC 55 Allies with US bases
USA-BHR 55 Fleet headquarters
USA-KWT 55 US forces stationed
USA-OMN 30 Quiet partners and mediators
USA-SGP 45 Security partners
USA-MHL 65 Free association compact
USA-FSM 65 Free association compact
USA-PLW 70 Free association compact
CHN-RUS 65 Strategic partnership
CHN-IND -20 Border dispute, cautious thaw
CHN-PAK 80 All-weather partners
CHN-PRK 55 Treaty ally and lifeline trade
CHN-JPN -55 Deep rift over Taiwan remarks
CHN-TWN -75 China claims Taiwan
CHN-PHL -55 South China Sea standoffs
CHN-VNM 10 Partners with sea disputes
CHN-KOR 15 Trade partners, warmer lately
CHN-AUS -10 Trade restored, security rivalry
CHN-GBR -10 Trade with security concerns
CHN-DEU -5 Big trade, industrial rivalry
CHN-FRA 5 Trade talks and disputes
CHN-LTU -30 Past dispute over Taiwan ties
CHN-IRN 40 Oil buyer and political backer
CHN-SAU 30 Oil and investment partner
CHN-ARE 35 Trade and investment partner
CHN-BRA 50 Top trade partner
CHN-ZAF 45 BRICS partners
CHN-KHM 70 Close partner and investor
CHN-LAO 60 Close partner and lender
CHN-MMR 35 Arms and influence
CHN-THA 35 Trade and mediation
CHN-MYS 25 Trade partners, sea claims
CHN-IDN 20 Investment partners
CHN-SGP 25 Economic partners
CHN-BGD 35 Lender and arms supplier
CHN-LKA 30 Lender and port investor
CHN-NPL 30 Investment partner
CHN-KAZ 40 Pipelines and trade
CHN-UZB 40 Trade and rail projects
CHN-KGZ 40 Trade and loans
CHN-TJK 40 Loans and security help
CHN-TKM 35 Gas buyer
CHN-MNG 20 Main market, wary neighbour
CHN-SRB 55 Ironclad friends
CHN-HUN 25 Investment ties
CHN-BLR 45 Close partners
CHN-VEN 15 Lender losing ground
CHN-CUB 40 Political and economic support
CHN-CAN 10 Trade deal after a long freeze
CHN-NLD -15 Chip export curbs
CHN-PAN -10 Dispute over canal ports
CHN-SLB 40 Security agreement
CHN-KIR 30 Aid and policing
CHN-ETH 35 Investor and lender
CHN-KEN 30 Infrastructure loans
CHN-AGO 30 Oil and loans
CHN-DJI 30 Hosts a Chinese base
CHN-ZWE 40 Investor and backer
CHN-NGA 30 Infrastructure partner
CHN-EGY 35 Trade and arms talks
CHN-DZA 35 Old partners
CHN-CHL 30 Copper and lithium buyer
CHN-PER 30 Port investment
RUS-IND 55 Old arms and oil partner
RUS-UKR -100 War since 2022
RUS-BLR 85 Union state and treaty ally
RUS-PRK 75 Mutual defence partnership
RUS-IRN 50 Strategic partnership
RUS-GBR -80 Hostile: Ukraine, sabotage claims
RUS-FRA -55 Opposed over Ukraine
RUS-DEU -60 Opposed over Ukraine
RUS-JPN -35 Sanctions and island dispute
RUS-POL -80 Deeply hostile
RUS-LTU -75 Hostile neighbours
RUS-LVA -75 Hostile neighbours
RUS-EST -75 Hostile neighbours
RUS-FIN -55 Closed border
RUS-SWE -55 Baltic security tension
RUS-NOR -40 Arctic security tension
RUS-CZE -50 Opposed over Ukraine
RUS-ROU -50 Black Sea incidents
RUS-NLD -55 Opposed over Ukraine
RUS-ITA -35 Sanctions
RUS-ESP -30 Sanctions
RUS-CAN -55 Sanctions and Arctic rivalry
RUS-AUS -45 Sanctions
RUS-KOR -25 Sanctions, ties with the North
RUS-GEO -40 Occupied regions, trade continues
RUS-MDA -55 Troops in Transnistria, interference claims
RUS-ARM -10 Cooling former ally
RUS-AZE 0 Wary partners
RUS-KAZ 40 Allies with some unease
RUS-KGZ 55 Allies
RUS-TJK 55 Allies with a Russian base
RUS-UZB 35 Economic partners
RUS-TKM 25 Cautious partners
RUS-MNG 35 Energy and history
RUS-TUR 15 Trade partners, rival interests
RUS-SRB 45 Energy and political ties
RUS-HUN 0 Energy ties under a new government
RUS-SVK 10 Energy ties
RUS-SYR 10 Rebuilding ties after 2024
RUS-EGY 30 Arms and nuclear power
RUS-SAU 25 Oil coordination
RUS-ARE 30 Trade and finance ties
RUS-CUB 45 Political and fuel support
RUS-VEN 15 Influence reduced
RUS-NIC 45 Political allies
RUS-MLI 60 Security forces deployed
RUS-BFA 50 Security support
RUS-NER 45 Security support
RUS-CAF 55 Security forces deployed
RUS-LBY 20 Forces in the east
RUS-ERI 30 Political ties
RUS-SDN 15 Port talks
RUS-ZAF 30 BRICS partners
RUS-BRA 25 BRICS partners
RUS-DZA 40 Arms customer
RUS-MMR 45 Arms supplier
RUS-VNM 35 Old partners
RUS-AFG 20 Recognised the Taliban government
RUS-PAK 15 Growing contacts
IND-PAK -85 Kashmir, water treaty held, 2025 clash
IND-JPN 60 Strategic partners
IND-FRA 60 Defence partners
IND-GBR 40 New trade agreement
IND-DEU 35 Trade partners
IND-AUS 50 Quad partners
IND-ARE 55 Trade and energy partners
IND-SAU 30 Energy partners
IND-IRN 20 Port and energy ties
IND-AFG 20 Humanitarian and diplomatic contacts
IND-BGD -15 Strained since 2024, slowly mending
IND-BTN 75 Close treaty partners
IND-NPL 30 Close but with border disputes
IND-LKA 40 Aid and trade
IND-MDV 30 Repaired ties
IND-MMR 10 Border cooperation
IND-CAN 25 Trade talks after a diplomatic rift
IND-TUR -30 Turkey sides with Pakistan
IND-AZE -25 Azerbaijan sides with Pakistan
IND-ARM 40 Arms supplier
IND-MUS 60 Very close partners
IND-VNM 40 Defence partners
IND-PHL 35 Arms buyer
IND-IDN 30 Regional partners
IND-SGP 40 Economic partners
GBR-FRA 60 Allies with a nuclear pact
GBR-DEU 60 Allies with a friendship treaty
GBR-JPN 55 Security and fighter programme
GBR-UKR 75 Strong backer
GBR-AUS 75 AUKUS partners
GBR-CAN 70 Close partners
GBR-NZL 70 Close partners
GBR-IRN -55 Hostile
GBR-ARG -20 Falklands claim
GBR-ESP 25 Gibraltar issue mostly settled
GBR-IRL 55 Close neighbours
GBR-SAU 35 Arms and air defence
GBR-PRK -55 Sanctions
FRA-DEU 70 Core European partnership
FRA-ITA 45 Partners with rivalries
FRA-ESP 55 Allies
FRA-GRC 70 Mutual defence agreement
FRA-UKR 60 Strong backer
FRA-TUR 0 Allies with sharp disputes
FRA-DZA -30 History and diplomatic rows
FRA-MAR 45 Repaired ties
FRA-MLI -55 Forces expelled, ties broken
FRA-BFA -50 Forces expelled
FRA-NER -55 Forces expelled
FRA-ARE 60 Defence agreement
FRA-CIV 40 Old partners
FRA-SEN 25 Partners, forces withdrawn
FRA-ARM 40 Arms and political support
FRA-AZE -35 Accusations of interference
FRA-LBN 45 Old ties and support
FRA-COM -5 Mayotte claim
FRA-MDG 10 Island dispute
DEU-POL 40 Allies with historical grievances
DEU-UKR 65 Main European backer
DEU-TUR 25 Trade and diaspora ties
JPN-KOR 40 Cooperation despite history
JPN-PRK -70 Missiles and abductions
JPN-TWN 45 Informal but close
JPN-AUS 70 Security partners
JPN-PHL 65 Security partners
JPN-VNM 40 Investment partners
JPN-IDN 40 Investment partners
KOR-PRK -85 Divided peninsula, hostile
KOR-POL 45 Major arms supplier
PAK-AFG -80 Cross-border strikes and open clashes
PAK-SAU 75 Mutual defence agreement
PAK-TUR 75 Defence partners
PAK-IRN 15 Border tensions, mediation role
PAK-ARE 30 Lender and labour ties
PAK-QAT 40 Gas supplier
PAK-BGD 25 Ties warming
PAK-AZE 65 Close friends
PSE-JOR 20 Close ties across the river
PSE-EGY 20 Neighbours and partners
PSE-QAT 35 Aid and political support
PSE-TUR 30 Political support
PSE-SAU 25 Political support
PSE-IRN -10 Guarded relations
PSE-LBN 10 Neighbours
PSE-SYR 5 Neighbours
IRN-SAU -55 Iranian attacks during the 2026 war
IRN-ARE -65 Attacks in the Gulf, island dispute
IRN-QAT -30 Attacks on gas traffic, still talking
IRN-KWT -50 Attacked in 2026
IRN-BHR -65 Attacked in 2026
IRN-OMN 25 Mediator and strait neighbour
IRN-IRQ 25 Political and militia ties
IRN-SYR -35 Ties broke after 2024
IRN-LBN -20 Disputes over armed groups
IRN-YEM -30 Backs the Houthis against the government
IRN-TUR 0 Careful neighbours
IRN-AZE -30 Suspicion on both sides
IRN-ARM 30 Trade route partners
TUR-GRC -35 Aegean disputes, talks continue
TUR-CYP -60 Divided island
TUR-ARM -15 Border still shut, talks under way
TUR-AZE 85 Allies
TUR-SYR 65 Closest backer of the new government
TUR-QAT 70 Defence partners
TUR-SAU 40 Defence partners
TUR-EGY 30 Ties repaired
TUR-LBY 40 Backs the western government
TUR-SOM 60 Base and security support
TUR-UKR 35 Arms supplier and mediator
TUR-IRQ 15 Water and PKK issues
SAU-ARE -15 Rivals over Yemen and Sudan
SAU-YEM 45 Backs the government against the Houthis
SAU-QAT 30 Repaired ties
SAU-SYR 45 Investor and new defence partner
SAU-EGY 35 Lender and partner
SAU-SDN 30 Backs the army side
EGY-ETH -55 Nile dam dispute
EGY-SDN 45 Backs the army side
EGY-LBY 15 Backs the eastern side
EGY-ERI 35 Partners against Ethiopia
EGY-GRC 40 Maritime agreement
ETH-ERI -70 Ties broken, fear of war
ETH-SDN -55 Accused of backing each other's rebels
ETH-SOM -10 Sovereignty rows, managed
ETH-ARE 45 Backer and supplier
SDN-ARE -70 Sudan accuses the UAE of arming rebels
SDN-SSD -15 Oil, border and Abyei disputes
SDN-TCD -45 Accused of supplying rebels
SDN-LBY -20 Supply routes to rebels
DZA-MAR -75 Western Sahara, closed border
DZA-MLI -40 Airspace and drone rows
DZA-TUN 35 Close neighbours
DZA-ESP 10 Ties restored
MAR-ESP 40 Migration and trade partners
MLI-BFA 70 Sahel alliance
MLI-NER 70 Sahel alliance
BFA-NER 70 Sahel alliance
MLI-CIV -30 Mutual accusations
NER-BEN -35 Border closure dispute
NER-NGA -5 Repairing ties
MLI-MRT -15 Border incidents
NGA-BEN 30 Helped stop a coup
RWA-COD -75 Congo accuses Rwanda of backing rebels
RWA-BDI -60 Closed border, mutual accusations
COD-BDI 45 Burundian troops support Congo
COD-UGA 10 Joint operations, mistrust
RWA-UGA 10 Uneasy neighbours
SSD-UGA 30 Military support
SOM-KEN 10 Maritime and security issues
SOM-ARE -35 Dispute over regional ties
VEN-GUY -45 Venezuela claims Essequibo
VEN-COL 0 Border cooperation and frictions
GUY-USA 55 Security partner and oil investor
BLZ-GTM -20 Territorial claim before the court
BOL-CHL -5 Sea access grievance, warming
CHL-PER 20 Old disputes, working ties
CRI-NIC -30 River border and refugees
DOM-HTI -35 Closed border and migration
MEX-ECU -45 Embassy raid rift
SRB-XKX -65 Serbia does not recognise Kosovo
SRB-HRV -20 War legacy
SRB-BIH -5 War legacy, Serb entity ties
XKX-ALB 70 Very close kin
XKX-USA 55 Main backer
GRC-CYP 85 Closest partners
GRC-ALB 5 Maritime dispute heading to arbitration
GRC-MKD 15 Name deal holds, some friction
BGR-MKD -15 History and EU veto dispute
HUN-ROU 10 Minority issues
HUN-UKR -10 Minority disputes, easing
POL-BLR -70 Border pressure
LTU-BLR -65 Border incidents
LVA-BLR -55 Border pressure
UKR-BLR -65 Hosts Russian forces
UKR-POL 45 Allies with historical rows
UKR-PRK -80 North Korean troops fought for Russia
MDA-ROU 70 Kin and close partner
ARM-AZE -30 Peace text initialled, not signed
THA-KHM -40 2025 border fighting, ceasefire holds
THA-MMR 0 Border spillover
BGD-MMR -35 Rohingya refugees
MYS-PHL -10 Sabah claim
MYS-SGP 35 Close with water and sea disputes
IDN-AUS 40 New security treaty
IDN-TLS 45 Reconciled neighbours
AUS-PNG 70 Mutual defence treaty
AUS-FJI 60 Mutual defence treaty of 2026
AUS-TUV 65 Security and migration pact
AUS-NZL 90 Closest allies
AUS-SLB 30 Aid and security rival to China
AUS-VUT 30 Aid and security talks
CYP-EGY 45 Energy partners
CUB-VEN 25 Old allies, oil flow curtailed
CUB-MEX 30 Aid and sympathy
SYR-LBN 5 Resetting a hard relationship
AFG-IRN -5 Water and refugee disputes
AFG-TJK -35 Border violence
AFG-UZB 10 Trade and canal talks
KGZ-TJK 30 Border deal signed in 2025
MNG-JPN 40 Aid and third-neighbour ties
VAT-ITA 70 Treaty partners
`).map(l => { const [p, v, ...r] = l.split(' '); return [...p.split('-'), +v, r.join(' ')]; });

const bar = s => s.split('|');
// by on over (claims are claims, not findings). "on" may be a province hint, see place()
const CLAIMS = bar(`CHN TWN Taiwan|CHN IND Arunachal Pradesh|CHN PHL South China Sea reefs|CHN JPN Senkaku/Diaoyu Islands|CHN BTN border valleys|TWN CHN mainland sovereignty (formal)|IND PAK:PAK_JK Kashmir|IND CHN Aksai Chin|RUS UKR annexed eastern and southern regions|UKR RUS Crimea and occupied regions|JPN RUS southern Kuril Islands|JPN KOR Dokdo/Takeshima|VEN GUY Essequibo|GTM BLZ southern Belize|ARG GBR Falkland Islands|PRK KOR the whole peninsula|KOR PRK the whole peninsula|SRB XKX Kosovo|ARE IRN Abu Musa and Tunbs|ESP GBR Gibraltar|MAR ESP Ceuta and Melilla|CYP TUR north of the island|GEO RUS Abkhazia and South Ossetia|MDA RUS Transnistria|EGY SDN Halaib Triangle|SDN EGY Halaib Triangle|SSD SDN Abyei|SDN SSD Abyei|PHL MYS Sabah|COM FRA Mayotte|MDG FRA Scattered Islands|MUS FRA Tromelin|MUS GBR Chagos Islands|BOL CHL sea access|KHM THA border temple areas|THA KHM border temple areas|MWI TZA Lake Malawi boundary|NPL IND Kalapani|GRC TUR Aegean waters|TUR GRC Aegean islets and waters|VNM CHN Paracel Islands`)
  .map(s => { const [by, on, ...o] = s.split(' '); return { by, on, over: o.join(' ') }; });

const RIVALRIES = bar(`IND PAK 3 Kashmir and river water|USA IRN 3 Blockade, strait and nuclear programme|KOR PRK 3 Divided peninsula|RUS UKR 3 War over territory and security|PAK AFG 3 Cross-border militants and strikes|CHN TWN 3 Sovereignty over Taiwan|DZA MAR 2 Western Sahara and regional lead|GRC TUR 2 Sea and air boundaries|ARM AZE 2 Karabakh legacy|ETH ERI 3 Sea access and war legacy|ETH EGY 2 Nile water|ETH SDN 2 Proxy conflict on the border|VEN GUY 2 Essequibo|SRB XKX 2 Recognition and the north|CHN JPN 2 Taiwan, islands and history|CHN IND 2 Himalayan border and Asian lead|CHN USA 2 Trade, technology and the Pacific|RUS USA 2 Global security order|RUS POL 2 Eastern flank|CHN PHL 2 South China Sea|IRN SAU 2 Gulf leadership|SAU ARE 1 Influence in Yemen and Sudan|COD RWA 3 Eastern Congo|BDI RWA 2 Rebel accusations|THA KHM 2 Border temples|USA CUB 2 Blockade and political system|TUR CYP 2 Divided island|IND BGD 1 Migration and water|SDN ARE 2 Arms to rebels claim|GBR RUS 2 Security and espionage`)
  .map(s => { const [a, b, h, ...o] = s.split(' '); return { a, b, heat: +h, about: o.join(' ') }; });

const CONFLICTS = bar(`RUS UKR war Full-scale war since 2022, holiday truces only|PAK AFG war Air strikes and border fighting in 2026|USA IRN frozen 2026 war paused, blockade continues|IND PAK frozen Standoff over Kashmir|IND CHN frozen Disputed Himalayan border|KOR PRK frozen Armistice since 1953|CHN TWN frozen Military pressure across the strait|ARM AZE frozen Peace text not yet signed|THA KHM frozen Ceasefire after 2025 fighting|COD RWA frozen Proxy fighting in the east|ETH ERI frozen Troops massed near the border|ETH SDN frozen Cross-border attacks and accusations|SRB XKX frozen Status unresolved|RUS GEO frozen Occupied regions since 2008|RUS MDA frozen Transnistria|CYP TUR frozen Island divided since 1974|DZA MAR frozen Western Sahara|SDN SSD frozen Abyei and oil routes|IRN ARE frozen Gulf attacks of 2026|IRN SAU frozen Gulf attacks of 2026`)
  .map(s => { const [a, b, kind, ...o] = s.split(' '); return { a, b, kind, about: o.join(' ') }; });

const pairsOf = s => bar(s).flatMap(g => { const [by, ...of] = words(g); return of.map(o => [by, o]); });
// bilateral promises outside the blocs above
const GUARANTEES = pairsOf('USA JPN KOR PHL AUS NZL QAT MHL FSM PLW|RUS BLR PRK|CHN PRK|AUS PNG FJI TUV|FRA GRC ARE DJI MCO AND|TUR AZE QAT|GBR UKR|ITA SMR VAT|CHE LIE').map(([by, of]) => ({ by, of }));
const BASES = pairsOf('USA JPN KOR DEU ITA GBR ESP TUR BHR QAT KWT ARE SAU JOR DJI IRQ CUB DNK POL ROU BGR GRC NOR BEL NLD PRT PHL AUS SGP HND KEN MHL XKX|RUS BLR ARM KAZ KGZ TJK SYR LBY MLI NER BFA CAF GEO MDA|CHN DJI KHM|FRA DJI ARE GAB LBN EST ROU|GBR CYP BHR KEN OMN BRN EST|TUR QAT SOM CYP IRQ SYR LBY AZE|IND BTN|ITA DJI LBN|JPN DJI').map(([by, inn]) => ({ by, in: inn }));
const SANCTIONS = bar(`USA CUB 3|USA IRN 3|USA PRK 3|USA RUS 2|USA BLR 1|USA NIC 1|USA MMR 1|USA CHN 1|CHN USA 1|USA CAN 1|CAN USA 1|USA ZAF 1|eu RUS 3|eu BLR 2|eu IRN 2|eu PRK 3|eu MMR 1|GBR RUS 3|GBR PRK 2|CAN RUS 2|JPN RUS 2|JPN PRK 3|AUS RUS 2|NZL RUS 1|CHE RUS 2|NOR RUS 2|KOR RUS 1|KOR PRK 3|RUS GBR 1|RUS USA 1|UKR RUS 3|RUS UKR 3|CHN JPN 1|CHN TWN 1|IND PAK 2|PAK IND 2|DZA MAR 2`)
  .map(s => { const [by, on, l] = s.split(' '); return { by, on, level: +l }; });

// place(s) below: "ISO:regex" picks that country's provinces whose id or name matches (regex may be an id).
// id;name;provs;holder;claimants;type;heat;backers (nid:friend,friend/...);about
const DISPUTES = lines(`
kashmir;Kashmir;PAK:PAK_JK|Kashmir;PAK;IND;territory;3;PAK:CHN,TUR,AZE/IND:;Pakistan holds it here. India says the region is its own and seeks its return.
indus;Indus waters;PAK:PAK_[JGPS][KBJD];PAK;IND;water;3;PAK:CHN/IND:;India holds the 1960 treaty in abeyance, citing security. Pakistan says it still binds and water is vital.
ukraine_east;Eastern Ukraine;UKR:Donets|Luhan|Donbas|East|Zapor|Kherson|South;UKR;RUS;territory;3;UKR:GBR,FRA,DEU,POL,USA/RUS:BLR,PRK;Russia says it has annexed these regions and holds part of them. Ukraine and most states call them Ukrainian.
crimea;Crimea;RUS:Crimea|UKR:Crimea;RUS;UKR;territory;3;UKR:GBR,POL,DEU/RUS:BLR,PRK;Russia has held it since 2014 and calls it Russian. Ukraine and most states call it Ukrainian.
taiwan;Taiwan Strait;TWN:.;TWN;CHN;recognition;3;TWN:USA,JPN/CHN:RUS,PRK,PAK;China says Taiwan is part of China. Taiwan governs itself and rejects rule from Beijing.
scs;South China Sea;PHL:Palawan|Luzon|.;PHL;CHN;sea;3;PHL:USA,JPN,AUS/CHN:;China claims most of the sea on historic grounds. The Philippines cites sea law and a 2016 ruling.
paracel;Paracel Islands;CHN:Hainan|Guangdong|South;CHN;VNM,TWN;sea;2;CHN:/VNM:IND;China holds the islands. Vietnam and Taiwan say they are theirs.
senkaku;Senkaku / Diaoyu;JPN:JPN_KS;JPN;CHN,TWN;sea;2;JPN:USA/CHN:;Japan administers the islets. China and Taiwan say they were theirs before 1895.
korea;Korean Peninsula;KOR:Seoul|Capital|North|.;KOR;PRK;recognition;3;KOR:USA,JPN/PRK:CHN,RUS;Each state has claimed the whole peninsula. An armistice, not a peace treaty, separates them.
kuril;Southern Kurils;RUS:Kuril|Sakhalin|Far East|East;RUS;JPN;territory;1;RUS:CHN/JPN:USA;Russia has held the islands since 1945. Japan says four of them are its northern territories.
dokdo;Dokdo / Takeshima;KOR:Gyeongsang|South|.;KOR;JPN;sea;1;KOR:/JPN:;South Korea administers the islets. Japan says they belong to Shimane.
aksai;Aksai Chin;CHN:Xinjiang|Tibet;CHN;IND;territory;2;CHN:PAK/IND:;China administers the plateau. India says it is part of Ladakh.
arunachal;Eastern Himalaya;IND:Arunachal|Assam|North ?East;IND;CHN;territory;2;IND:/CHN:PAK;India governs Arunachal Pradesh. China calls it southern Tibet.
kalapani;Kalapani;IND:Uttar|North;IND;NPL;territory;1;IND:/NPL:CHN;India administers the area. Nepal says old treaties place it in Nepal.
durand;Durand Line;PAK:Khyber|PAK_KP;PAK;AFG;territory;3;PAK:CHN/AFG:;Pakistan treats the line as an international border. Afghan governments have not accepted it.
cyprus;Cyprus;CYP:CYP_NO;CYP;TUR;recognition;2;CYP:GRC,FRA/TUR:;The island has been divided since 1974. Turkey backs the northern administration; others recognise one republic.
aegean;Aegean Sea;GRC:Aegean|Crete|Islands|.;GRC;TUR;sea;2;GRC:FRA,CYP/TUR:;Greece cites sea law for its islands. Turkey says shelf and airspace must be shared fairly.
wsahara;Western Sahara;MAR:ESH|Sahara|Laayoune|South;MAR;DZA;territory;2;MAR:USA,FRA,ARE/DZA:ZAF;Morocco says the land is its own and offers autonomy. Algeria backs the Polisario Front's call for a vote.
karabakh;Karabakh;AZE:Karabakh|West|.;AZE;ARM;territory;1;AZE:TUR,PAK/ARM:FRA;Azerbaijan took full control in 2023. Armenia has set the claim aside in a peace text not yet signed.
kosovo;Kosovo;XKX:.;XKX;SRB;recognition;2;XKX:USA,ALB,DEU/SRB:RUS,CHN;Kosovo declared independence in 2008. Serbia says it remains a Serbian province.
essequibo;Essequibo;GUY:GUY_ES;GUY;VEN;territory;2;GUY:GBR,BRA/VEN:;Guyana holds the line set in 1899 and took it to the world court. Venezuela rejects that award.
nile;Nile dam;ETH:ETH_BN;ETH;EGY,SDN;water;2;ETH:/EGY:ERI;Ethiopia says the dam is its right to develop. Egypt and Sudan want binding rules on water flow.
falklands;Falkland Islands;GBR:GBR_FK;GBR;ARG;territory;1;GBR:/ARG:CHN;The United Kingdom says islanders decide. Argentina says the islands were taken from it in 1833.
abkhazia;Abkhazia and South Ossetia;GEO:GEO_AB;GEO;RUS;recognition;2;GEO:USA,DEU/RUS:NIC,VEN,SYR;Russia recognises both as states and keeps troops there. Georgia and most states call them occupied Georgia.
transnistria;Transnistria;MDA:MDA_TN;MDA;RUS;territory;2;MDA:ROU/RUS:;The strip has run itself since 1992 with Russian troops present. Moldova says it is Moldovan.
halaib;Halaib Triangle;EGY:Aswan|Upper|South|Red Sea|.;EGY;SDN;territory;1;EGY:SAU/SDN:;Egypt administers the triangle. Sudan says an older boundary places it in Sudan.
abyei;Abyei;SDN:SDN_DF;SDN;SSD;territory;2;SDN:/SSD:UGA;Both Sudans claim the area. The promised vote on its future has not been held.
gulf_islands;Abu Musa and Tunbs;IRN:Hormozg|South|.;IRN;ARE;sea;2;IRN:/ARE:SAU,BHR;Iran has held the islands since 1971 and calls them Iranian. The UAE says they are its own.
hormuz;Strait of Hormuz;IRN:Hormozg|South|.;IRN;USA;sea;3;IRN:CHN/USA:SAU,ARE,BHR,GBR;Iran says it may close the strait while blockaded. The United States and Gulf states insist on free passage.
ceuta;Ceuta and Melilla;ESP:Andalu|South|.;ESP;MAR;territory;1;ESP:/MAR:;Spain says both cities are Spanish. Morocco considers them occupied.
gibraltar;Gibraltar;GBR:.;GBR;ESP;territory;1;GBR:/ESP:;Gibraltar is British and votes to stay so. Spain maintains a claim while border terms are managed jointly.
sabah;Sabah;MYS:Sabah|Borneo|East;MYS;PHL;territory;1;MYS:/PHL:;Malaysia governs Sabah. The Philippines has a dormant claim from the old Sulu sultanate.
preah;Temple border;THA:Isan|North ?East|.;THA;KHM;territory;2;THA:/KHM:;Both sides read old maps differently around several temples. Fighting broke out in 2025.
belize;Southern Belize;BLZ:.;BLZ;GTM;territory;1;BLZ:GBR/GTM:;Guatemala claims much of Belize. The case is before the world court.
chagos;Chagos Islands;GBR:.;GBR;MUS;sea;1;GBR:USA/MUS:IND;Mauritius says the islands were detached unlawfully. A handover deal with a US base has faced delays.
mayotte;Mayotte;FRA:FRA_MY;FRA;COM;territory;1;FRA:/COM:;Mayotte voted to stay French. The Comoros say it is part of their nation.
atacama;Pacific access;CHL:CHL_NO;CHL;BOL;territory;1;CHL:/BOL:;Chile holds the coast under a 1904 treaty. Bolivia still seeks a route to the sea.
redsea;Red Sea access;ERI:.;ERI;ETH;sea;2;ERI:EGY/ETH:ARE;Ethiopia says it needs a route to the sea. Eritrea says its ports and coast are not up for claim.
arctic;Arctic shelf;RUS:Arkhangel|Murmansk|North|Siberia;RUS;CAN,DNK;sea;1;RUS:CHN/CAN:USA,NOR;Russia, Canada and Denmark file overlapping seabed claims around the North Pole.
`);

// separatism: place;name of the possible new state;heat;kin ISO3 or -
const SEPARATISM = lines(`
ESP:Catalon|Catalu;Catalonia;2;-
ESP:ESP_NO;Basque Country;1;-
GBR:Scotland|_SC;Scotland;2;-
GBR:Wales|_WA;Wales;1;-
GBR:Northern Ireland|_NI;Northern Ireland reunion;1;IRL
FRA:Corsic|Provence|South;Corsica;1;-
BEL:.;Flanders;2;NLD
DNK:.;Faroe Islands;1;-
CAN:Quebec|_QC;Quebec;2;-
CAN:Alberta|Prairie;Alberta;2;USA
USA:California|_CA;California;1;-
USA:Texas|_TX;Texas;1;-
USA:.;Hawaii;1;-
CHN:Tibet|Xizang;Tibet;2;-
CHN:Xinjiang;East Turkestan;2;-
CHN:Hong Kong|Guangdong|South;Hong Kong;1;GBR
RUS:Chech|Caucas;Chechnya;2;-
RUS:Tatar|Volga;Tatarstan;1;-
IND:Punjab|IND_PB|North;Khalistan;1;-
IND:Assam|North ?East;Assam and the hill states;2;-
PAK:Baloch;Balochistan;3;-
PAK:Sind;Sindhudesh;1;-
LKA:.;Tamil Eelam;1;IND
IDN:Papua;West Papua;2;PNG
PHL:Mindanao;Bangsamoro;2;-
MMR:Shan|East|North;Shan State;3;-
MMR:Rakhine|West|.;Arakan;3;-
THA:South;Patani;2;MYS
PNG:.;Bougainville;3;SLB
TUR:East|South ?East|Anatolia;Northern Kurdistan;2;-
IRQ:Kurd|North;Kurdistan Region;2;-
IRN:Kurd|West|North ?West;Eastern Kurdistan;2;-
IRN:Azer|North ?West;South Azerbaijan;1;AZE
IRN:Sist|Baloch|South ?East|East;Iranian Balochistan;2;PAK
SYR:SYR_EA;Rojava;2;-
YEM:South|Aden|.;South Arabia;3;-
GEO:GEO_AB;Abkhazia;2;RUS
AZE:.;Talysh;1;IRN
UZB:UZB_WE;Karakalpakstan;1;KAZ
TJK:.;Gorno-Badakhshan;2;-
MDA:.;Gagauzia;1;TUR
BIH:.;Republika Srpska;2;SRB
SRB:Vojvodina|.;Vojvodina;1;HUN
ROU:Transyl|Cent|West;Szekely Land;1;HUN
NGA:South ?East|East;Biafra;2;-
CMR:.;Ambazonia;3;-
ETH:Tigray;Tigray;3;ERI
ETH:Orom;Oromia;2;-
SOM:North|Somaliland|.;Somaliland;3;ETH
SEN:.;Casamance;1;GNB
AGO:Cabinda|North|.;Cabinda;1;COG
MLI:North|.;Azawad;3;DZA
SDN:Darfur|West;Darfur;3;TCD
LBY:East|Cyrenaica|.;Cyrenaica;2;EGY
TZA:TZA_DS;Zanzibar;1;-
MEX:South|Chiapas;Chiapas;1;GTM
BOL:BOL_SC;Santa Cruz;1;-
AUS:Western Australia|_WA;Western Australia;1;-
`);

// ISO rich(food steel oil gold, 0..5) geoRating(1..5) why
// hand scores from USGS / OPEC / EIA style reserve and output rankings plus farmland and water
const RICH = lines(`
AFG 1213 1 Landlocked but a mountain fortress at a crossroads
ALB 2211 3 Adriatic coast and rugged hills
DZA 1242 3 Long Mediterranean coast and deep desert
AND 0000 2 Mountain walls, no coast
AGO 2244 3 Long Atlantic coast and several rivers
ATG 0000 2 Small island, open sea, easy to blockade
ARG 5232 4 Fertile plains, big rivers, Andes to the west
ARM 1212 1 Landlocked among uneasy neighbours
AUS 4535 5 A continent to itself, open oceans on every side
AUT 3112 3 Alpine shield and the Danube
AZE 2142 2 Caspian coast, landlocked from the oceans
BHS 0000 3 Islands beside busy US sea lanes
BHR 0020 3 Gulf port island behind Hormuz
BGD 4010 2 Great rivers, but flat and crowded
BRB 1000 2 Small open Atlantic island
BLR 4120 2 Flat transit land, no coast
BEL 3101 3 Great ports and a European crossroads
BLZ 2010 2 Caribbean coast, small and exposed
BEN 2001 2 Short Atlantic coast
BTN 1101 2 Himalayan walls, landlocked
BOL 2334 1 Landlocked, though the Andes shield it
BIH 2202 2 Mountains, almost no coast
BWA 1205 1 Landlocked and open
BRA 5534 4 Vast land, great rivers, long Atlantic coast
BRN 0030 2 Small coast on the South China Sea
BGR 3212 3 Black Sea coast and mountain passes
BFA 2104 1 Landlocked and exposed
BDI 2102 1 Landlocked highlands
KHM 3101 2 Mekong water, short gulf coast
CMR 3121 3 Atlantic ports serving inland neighbours
CAN 5555 5 Three oceans and only one land neighbour
CPV 0000 2 Remote Atlantic islands
CAF 2103 1 Landlocked, far from any port
TCD 1022 1 Landlocked and open desert
CHL 3513 4 Andes wall and a very long Pacific coast
CHN 5543 4 Great rivers, mountain walls, long coast
COL 4233 4 Coasts on two oceans, rugged interior
COM 1000 2 Islands on the Mozambique Channel
COG 2131 2 Atlantic port and the Congo river
CRI 3001 3 Coasts on two oceans
HRV 2111 3 Long Adriatic coast and islands
CUB 3201 4 Commands the approaches to the Gulf of Mexico
CYP 1001 3 Island base in the eastern Mediterranean
CZE 3201 2 Ringed by hills, no coast
COD 3514 2 Huge rivers and forest, tiny coast
DNK 4020 5 Holds the gate of the Baltic
DJI 0000 5 Sits on the Red Sea gate
DMA 1000 2 Small mountain island
DOM 3102 3 Caribbean island ports
ECU 3032 3 Pacific coast and Andes
EGY 3132 5 Suez Canal and the Nile
SLV 2001 2 Small Pacific coast
GNQ 1030 2 Small Gulf of Guinea state
ERI 1103 4 Long Red Sea coast
EST 2110 3 Baltic coast on a narrow gulf
SWZ 2101 1 Small and landlocked
ETH 4013 3 Highland fortress and the Blue Nile source, no coast
FJI 2002 3 Central Pacific hub islands
FIN 3312 3 Forests and lakes on the Baltic
FRA 5212 5 Three seas, great ports, mountain borders
GAB 2232 3 Atlantic coast, thinly settled
GMB 1000 2 River state with a short coast
GEO 2201 3 Black Sea door to the Caucasus
DEU 4200 4 Central crossroads with big rivers and ports
GHA 3214 3 Atlantic ports and the Volta
GRC 3211 4 Islands across the eastern Mediterranean
GRD 1000 2 Small Caribbean island
GTM 3112 3 Coasts on two oceans
GIN 3503 3 Atlantic coast and river sources
GNB 2000 2 Small river coast
GUY 3243 3 Atlantic coast behind thick forest
HTI 1001 2 Caribbean coast, exposed
HND 2102 3 Coasts on two seas
HUN 4111 2 Flat and landlocked, on the Danube
ISL 1100 4 Remote island watching the North Atlantic
IND 5423 5 Himalayan wall and command of the Indian Ocean
IDN 5434 5 Island chain across the busiest straits
IRN 3452 5 Mountain fortress on the Strait of Hormuz
IRQ 2051 2 Two rivers, almost no coast
IRL 4101 3 Atlantic island, hard to reach
ITA 3111 4 Mid-Mediterranean peninsula behind the Alps
CIV 4133 3 Major Atlantic port
JAM 2201 3 Island on Caribbean sea lanes
JPN 2001 5 Island fortress with great ports
JOR 1101 2 One small port, open desert borders
KAZ 4554 2 Vast steppe, central but landlocked
KEN 3112 4 Main East African port
KIR 0000 2 Scattered atolls
PRK 1402 3 Mountains and two coasts
KOR 2100 4 Great ports on busy sea lanes
XKX 2201 1 Landlocked and contested
KWT 0051 2 Gulf port, flat and open
KGZ 1203 1 Landlocked mountains, river sources
LAO 2212 1 Landlocked, on the Mekong
LVA 3100 3 Baltic ports
LBN 1001 3 Mountain coast on the Mediterranean
LSO 1103 1 Enclosed by one neighbour
LBR 2303 2 Atlantic coast
LBY 0141 3 Long coast facing Europe
LIE 0001 1 Tiny and landlocked
LTU 3110 3 Baltic port and a land corridor
LUX 1201 2 Landlocked financial crossroads
MDG 3213 3 Huge island beside the Cape route
MWI 2101 1 Landlocked lake country
MYS 3243 5 Shores the Strait of Malacca
MDV 0000 3 Islands across Indian Ocean lanes
MLI 2105 1 Landlocked, open Sahel
MLT 0000 4 Harbour in the middle of the Mediterranean
MHL 0000 3 Pacific atolls of military value
MRT 1422 2 Atlantic coast and desert
MUS 1000 3 Indian Ocean island hub
MEX 4234 4 Coasts on two oceans, mountain spine
FSM 0000 2 Scattered Pacific islands
MDA 3000 1 Small and nearly landlocked
MCO 0000 2 Tiny harbour city
MNG 1415 1 Landlocked between two giants
MNE 1201 3 Mountains on the Adriatic
MAR 3402 5 South shore of the Strait of Gibraltar
MOZ 3233 3 Long Indian Ocean coast
MMR 4223 3 Indian Ocean coast and rugged borders
NAM 1304 2 Atlantic port, open desert
NRU 0100 1 Tiny remote island
NPL 3001 2 Himalayan walls, landlocked
NLD 4021 5 Mouth of Europe's great rivers
NZL 4112 4 Remote islands, hard to reach
NIC 3002 3 Coasts on two oceans
NER 1213 1 Landlocked desert
NGA 4251 3 Big Atlantic coast and the Niger
MKD 2201 2 Landlocked mountain route
NOR 2351 5 Fjords, mountains and the northern sea lanes
OMN 1141 5 South shore of Hormuz, open ocean ports
PAK 4223 4 Indus water, mountain wall, Arabian Sea ports
PLW 0000 2 Small Pacific islands
PSE 3111 4 Mediterranean crossroads between continents
PAN 2102 5 Holds the Panama Canal
PNG 3235 3 Jungle highlands, Pacific approaches
PRY 4000 1 Landlocked plain on big rivers
PER 3424 4 Pacific coast and Andes
PHL 3213 4 Island chain on the South China Sea
POL 4312 2 Open plain between powers, Baltic coast
PRT 2201 4 Atlantic gateway
QAT 0050 3 Gulf coast behind Hormuz
ROU 4121 3 Danube, Carpathians and the Black Sea
RUS 4555 4 Vast depth, few warm-water ports
RWA 2202 1 Landlocked hills
KNA 1000 2 Small Caribbean island
LCA 1000 2 Small Caribbean island
VCT 1000 2 Small Caribbean island
WSM 1000 2 Remote Pacific island
SMR 0000 1 Enclosed by one neighbour
STP 1010 2 Gulf of Guinea islands
SAU 1253 5 Coasts on the Red Sea and the Gulf
SEN 2102 4 Westernmost Atlantic port
SRB 4202 2 Landlocked Balkan crossroads
SYC 0000 3 Indian Ocean islands on tanker routes
SLE 2204 2 Atlantic coast
SGP 0000 5 Controls the southern gate of Malacca
SVK 3101 2 Landlocked mountains and the Danube
SVN 2101 3 Alpine passes and a short coast
SLB 2002 3 Islands on Pacific routes
SOM 1100 4 Longest coast in mainland Africa, on the Horn
ZAF 3525 5 Commands the Cape route
SSD 2032 1 Landlocked, on the White Nile
ESP 4212 5 North shore of Gibraltar, two seas
LKA 3101 4 Island on the main Indian Ocean lane
SDN 3123 3 Nile water and a Red Sea coast
SUR 2223 2 Forest and Atlantic coast
SWE 3413 4 Long Baltic coast and mountain border
CHE 2001 3 Alpine fortress, landlocked
SYR 2121 3 Mediterranean coast at a crossroads
TWN 2001 5 Island on the Taiwan Strait
TJK 1203 1 Landlocked mountains
TZA 3214 4 Indian Ocean ports for inland Africa
THA 5111 3 Gulf coast and river plains
TLS 1021 2 Small mountain half island
TGO 2100 2 Narrow coast, one good port
TON 1000 2 Remote Pacific islands
TTO 1031 3 Island off the South American coast
TUN 2111 4 Faces the narrow middle of the Mediterranean
TUR 4312 5 Holds the Bosphorus and Dardanelles
TKM 1051 1 Gas rich but landlocked desert
TUV 0000 1 Low remote atolls
UGA 4022 2 Lake and Nile water, no coast
UKR 5421 3 Black Sea coast, rich plains, few natural defences
ARE 0052 5 Great ports beside Hormuz
GBR 3121 5 Island power on the Channel
USA 5554 5 Two oceans, great rivers, friendly land borders
URY 4000 3 Atlantic coast on the River Plate
UZB 2234 1 Doubly landlocked
VUT 1001 2 Pacific islands
VAT 0000 1 A city within a city
VEN 2353 4 Long Caribbean coast
VNM 4212 4 Long coast beside major sea lanes
YEM 1111 5 Commands the Bab el-Mandeb strait
ZMB 3403 1 Landlocked copper plateau
ZWE 2303 1 Landlocked plateau
`);

// one province per passage: the holder with the stronger claim; other shores are listed for information
// share, oil: rough normal-year fractions of world sea trade and sea-borne oil (approximate)
// Hormuz (Dec 2026): Iran controls passage, requires permission, bars US shipping and is reported to
// charge fees on some ships (Reuters, CNN via qz.com, Dawn). Iran's foreign ministry has denied "tolls".
// The game shows both: a small toll, with the USA barred.
const PASSAGES = [
  ['hormuz', 'Strait of Hormuz', 'IRN:IRN_HZ', ['OMN'], 'Pipelines across Arabia, far less capacity', 0.11, 0.25, 'toll', 5, ['USA']],
  ['suez', 'Suez Canal', 'EGY:EGY_SZ', [], 'The long way round the Cape', 0.1, 0.07, 'toll', 5],
  ['panama', 'Panama Canal', 'PAN:PAN', [], 'Round South America or rail across North America', 0.04, 0.02, 'toll', 5],
  ['malacca', 'Strait of Malacca', 'IDN:IDN_SM', ['MYS_MA', 'SGP'], 'The Sunda and Lombok straits', 0.25, 0.3, 'open'],
  ['mandeb', 'Bab el-Mandeb', 'YEM:YEM_AD', ['DJI', 'ERI'], 'The long way round the Cape', 0.09, 0.06, 'open'],
  ['bosphorus', 'Bosphorus and Dardanelles', 'TUR:TUR_MR', [], 'Pipelines and rail from the Black Sea', 0.03, 0.04, 'open'],
  ['gibraltar', 'Strait of Gibraltar', 'ESP:ESP_SO', ['MAR_RB'], 'The Suez route the other way, or overland', 0.15, 0.1, 'open'],
  ['danish', 'Danish Straits', 'DNK:DNK_HO', ['SWE_ST'], 'The Kiel Canal or pipelines', 0.03, 0.05, 'open'],
  ['dover', 'Dover Strait', 'GBR:GBR_LO', ['FRA_PA'], 'North around Scotland', 0.15, 0.07, 'open'],
  ['taiwan', 'Taiwan Strait', 'TWN:TWN', ['CHN_ZJ'], 'East of Taiwan through the Philippine Sea', 0.2, 0.15, 'open'],
];
// disputes whose own land the map does not have (islets, sea areas, or only part of a larger province)
const PROXY = new Set(words('scs paracel senkaku kuril dokdo aksai arunachal kalapani karabakh aegean abyei gulf_islands hormuz ceuta gibraltar sabah preah chagos halaib redsea arctic'));

// education 0..100: UNDP Education Index 2023 x100 (en.wikipedia.org/wiki/Education_Index), capped at 100.
// Estimates where it has no 2023 figure: PRK TWN XKX MCO SMR VAT NRU TUV SOM COD GUY PSE (whole territory), LIE.
const EDU = 'AFG 38 ALB 74 DZA 68 AND 79 AGO 54 ATG 82 ARG 90 ARM 78 AUS 100 AUT 87 AZE 73 BHS 76 BHR 81 BGD 57 BRB 79 BLR 79 BEL 95 BLZ 63 BEN 40 BTN 56 BOL 77 BIH 73 BWA 67 BRA 72 BRN 69 BGR 81 BFA 32 BDI 39 KHM 48 CMR 52 CAN 91 CPV 52 CAF 34 TCD 31 CHL 85 CHN 70 COL 70 COM 57 COG 55 CRI 75 HRV 86 CUB 74 CYP 87 CZE 90 COD 50 DNK 95 DJI 31 DMA 73 DOM 65 ECU 71 EGY 70 SLV 55 GNQ 62 ERI 37 EST 90 SWZ 71 ETH 34 FJI 73 FIN 98 FRA 84 GAB 67 GMB 41 GEO 89 DEU 96 GHA 55 GRC 96 GRD 77 GTM 49 GIN 37 GNB 42 GUY 62 HTI 48 HND 53 HUN 84 ISL 99 IND 59 IDN 66 IRN 75 IRQ 57 IRL 92 ITA 82 CIV 48 JAM 68 JPN 85 JOR 70 KAZ 81 KEN 61 KIR 63 PRK 70 KOR 88 XKX 74 KWT 70 KGZ 76 LAO 47 LVA 91 LBN 67 LSO 56 LBR 50 LBY 62 LIE 84 LTU 91 LUX 82 MDG 41 MWI 45 MYS 72 MDV 60 MLI 25 MLT 86 MHL 84 MRT 38 MUS 73 MEX 71 FSM 56 MDA 80 MCO 85 MNG 69 MNE 86 MAR 63 MOZ 45 MMR 53 NAM 57 NRU 60 NPL 53 NLD 94 NZL 97 NIC 65 NER 28 NGA 55 MKD 75 NOR 96 OMN 77 PAK 36 PLW 84 PSE 80 PAN 73 PNG 49 PRY 69 PER 75 PHL 69 POL 90 PRT 81 QAT 72 ROU 78 RUS 78 RWA 51 KNA 87 LCA 64 VCT 83 WSM 72 SMR 80 STP 56 SAU 86 SEN 35 SRB 80 SYC 88 SLE 37 SGP 86 SVK 85 SVN 92 SLB 51 SOM 22 ZAF 77 SSD 35 ESP 85 LKA 72 SDN 37 SUR 59 SWE 95 CHE 93 SYR 40 TWN 88 TJK 68 TZA 44 THA 73 TLS 58 TGO 56 TON 86 TTO 75 TUN 66 TUR 85 TKM 74 TUV 60 UGA 53 UKR 74 ARE 87 GBR 94 USA 91 URY 84 UZB 74 VUT 57 VAT 90 VEN 68 VNM 73 YEM 39 ZMB 55 ZWE 61';

// ---------- generate ----------
const byCode = Object.fromEntries(WC.map(c => [fix(c.cca3), c]));
const CODES = N.map(r => r[0]);
const is = new Set(CODES);
const HEX = { r: '#c8102e', w: '#f4f4f0', b: '#0b4ea2', g: '#0a7d45', y: '#ffd100', k: '#17171a', o: '#f08a24', s: '#62b0e3', m: '#7a1f3d', n: '#0a2458', t: '#0099a8' };
const RESN = { f: 'food', s: 'steel', o: 'oil' };
const res = s => s === '-' ? [] : [...s].map(c => RESN[c]);
const AN = (() => { const t = words(AIRNAVY), o = {}; for (let i = 0; i < t.length; i += 3) o[t[i]] = [+t[i + 1], +t[i + 2]]; return o; })();
const hsl = (h, s, l) => { const f = n => { const k = (n + h / 30) % 12, a = s * Math.min(l, 1 - l); return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0'); }; return '#' + f(0) + f(8) + f(4); };
const GOV = { d: 'democracy', h: 'hybrid', a: 'autocracy', m: 'monarchy', j: 'junta' };
const round = x => x >= 10 ? Math.round(x) : x >= 0.1 ? Math.round(x * 10) / 10 : Math.round(x * 1000) / 1000;

const nations = {};
N.forEach(([id, g, stab, army, mil, exp, imp, layout, cols, emblem], i) => {
  const c = byCode[id];
  const pop = round(POP[id] ?? wbPop(id) / 1e6);
  const gdp = round(GDP[id] ?? wbGdp(id) / 1e9);
  const name = NAMES[id] || c.name.common;
  const coast = !c.landlocked;
  const [air, navy] = AN[id] || [Math.round(+mil * 0.7), coast ? Math.round(+mil * (c.borders.length ? 0.55 : 0.8)) : 0];
  const tier = Object.keys(TIER).find(t => words(TIER[t]).includes(id))
    || (pop < 0.7 && gdp < 30 ? 'micro' : gdp >= 150 || pop >= 30 || +mil >= 20 ? 'middle' : 'small');
  const title = Object.keys(TITLE).find(t => words(TITLE[t]).includes(id))
    || (g === 'j' ? 'Military Council Chair' : g === 'm' ? 'King' : 'President');
  nations[id] = {
    name, short: SHORT[id] || name, adj: ADJ[id] || c.demonyms?.eng?.m || name,
    gov: GOV[g], pop, gdp, mil: +mil, army: +army, air, navy, nuke: NUKE[id] || 0, tier, stab: +stab,
    exports: res(exp), imports: res(imp),
    color: COLOR[id] || hsl((i * 137.508) % 360, 0.5, [0.45, 0.55, 0.38][i % 3]),
    flag: { layout, colours: [...cols].map(k => HEX[k]), emblem },
    leaderTitle: title,
  };
});
for (const line of RICH) {
  const [id, r, geo, ...why] = line.split(' ');
  const [food, steel, oil, gold] = [...r].map(Number), sum = food + steel + oil + gold;
  Object.assign(nations[id], {
    rich: { food, steel, oil, gold },
    resRating: Math.max(1, Math.min(5, Math.round((sum + 2 * Math.max(food, steel, oil, gold)) / 6))),
    geoRating: +geo, geoWhy: why.join(' '),
  });
}
const edus = table(EDU);
for (const id in nations) nations[id].edu = edus[id];

// the map: ignore it until it has country codes (the new multi-province version)
const mapFile = new URL('data/map.json', HERE);
let P = existsSync(mapFile) ? JSON.parse(readFileSync(mapFile)).p : [];
if (!P.some(p => p.c)) P = [];
// "ISO:regex" -> ids of that country's provinces; no match -> its only or capital province
function place(s) {
  const [c, ...rx] = s.split(':'), own = P.filter(p => p.c === c);
  if (!own.length) return [c];
  for (const alt of rx.join(':').split('|')) {
    if (alt === '.') break;
    const hit = own.filter(p => new RegExp(alt, 'i').test(p.id + ' ' + p.name));
    if (hit.length) return hit.map(p => p.id);
  }
  return [(own.find(p => p.isCap) || own[0]).id];
}
for (const c of CLAIMS) if (c.on.includes(':')) { const [iso, id] = c.on.split(':'); c.on = !P.length || P.some(p => p.id === id) ? id : iso; }

const disputes = DISPUTES.map(l => {
  const [id, name, provs, holder, claim, type, heat, back, about] = l.split(';');
  // "ISO:a|b" lists alternatives; "|XYZ:..." adds another country as a fallback
  const parts = provs.split(/\|(?=[A-Z]{3}:)/);
  const hits = parts.map(place);
  const backers = Object.fromEntries(back.split('/').map(x => x.split(':')).filter(x => x[1]).map(([n, f]) => [n, f.split(',')]));
  return { id, name, provs: [...new Set(hits[0])], holder, claimants: claim.split(','), type, heat: +heat, about, backers, ...(PROXY.has(id) && { proxy: true }) };
});
const separatism = SEPARATISM.map(l => {
  const [at, name, heat, kin] = l.split(';'), [c, rx] = [at.slice(0, 3), at.slice(4)];
  const ids = rx === '.' ? [] : place(at);
  const specific = P.length && ids.length && rx.split('|').some(a => a !== '.' && P.some(p => p.id === ids[0] && new RegExp(a, 'i').test(p.id + ' ' + p.name)));
  return { ...(specific ? { prov: ids[0] } : { country: c }), name, heat: +heat, kin: kin === '-' ? null : kin };
});

const passages = PASSAGES.map(([id, name, at, shores, alt, share, oil, mode, toll = 0, banned = []]) =>
  ({ id, name, prov: place(at), shores, alt, share, oil, start: { mode, toll, banned } }));

const key = (a, b) => a < b ? a + '|' + b : b + '|' + a;
const clamp = v => Math.max(-100, Math.min(100, Math.round(v)));
const hand = new Map(PAIRS.map(([a, b, v, r]) => [key(a, b), [v, r]]));
const rivalry = new Map(RIVALRIES.map(r => [key(r.a, r.b), r]));

// land neighbours: world-countries borders (adjusted to this map), plus the game map when built
const OWNER = { ESH: 'MAR', GUF: 'FRA', GIB: 'GBR', HKG: 'CHN', MAC: 'CHN', GRL: 'DNK', ISR: 'PSE' };
const own = c => OWNER[c] || c;
const near = new Set();
const addNear = (a, b) => { if (a !== b && is.has(a) && is.has(b)) near.add(key(a, b)); };
for (const c of WC) for (const b of c.borders) addNear(own(fix(c.cca3)), own(fix(b)));
if (P.length) { const of = Object.fromEntries(P.map(x => [x.id, own(x.c)])); for (const x of P) for (const y of x.land) addNear(of[x.id], of[y]); }

const DEF = new Set(['nato', 'gcc', 'csto', 'aes', 'usjpn', 'uskor', 'mecca', 'chnprk', 'rusprk']);
const WEIGHT = { eu: 25, nato: 20, gcc: 20, aes: 30, csto: 18, asean: 14, mercosur: 14, caricom: 18, pif: 14, eac: 10, ecowas: 12, sadc: 10, eaeu: 12, brics: 6, sco: 5, saarc: 3, arab: 7, au: 3, oic: 3, cptpp: 6, usmca: 5, aukus: 20, quad: 10 };
const weight = q => WEIGHT[q.id] ?? 30;
const shared = (a, b) => BLOCS.filter(x => x.members.includes(a) && x.members.includes(b)).sort((x, y) => weight(y) - weight(x));
const sub = c => byCode[c].subregion, reg = c => byCode[c].region;

function generated(a, b) {
  const x = nations[a], y = nations[b], bl = shared(a, b), land = near.has(key(a, b));
  let v = Math.min(45, bl.reduce((s, q) => s + weight(q), 0));
  if (x.gov === 'democracy' && y.gov === 'democracy') v += 8;
  else if ((x.gov === 'democracy' || y.gov === 'democracy') && [x.gov, y.gov].includes('autocracy')) v -= 6;
  if (x.gov === 'junta' && y.gov === 'junta') v += 10;
  if (land) v += 8; else if (sub(a) === sub(b)) v += 6;
  const top = bl[0];
  const why = top && weight(top) >= 6 ? (DEF.has(top.id) ? 'Allies in ' : 'Partners in ') + (top.name.length > 30 ? top.id.toUpperCase() : top.name)
    : land ? (v >= 0 ? 'Neighbours with everyday ties' : 'Wary neighbours')
    : sub(a) === sub(b) ? 'Regional partners' : top ? 'Fellow members of ' + top.id.toUpperCase() : v >= 0 ? 'Working relations' : 'Cool relations';
  return [clamp(v), why];
}

const rel = new Map(), count = Object.fromEntries(CODES.map(c => [c, 0]));
function add(a, b) {
  const k = key(a, b);
  if (a === b || rel.has(k) || !is.has(a) || !is.has(b)) return;
  const [v, why] = hand.get(k) || generated(a, b);
  const [p, q] = k.split('|');
  rel.set(k, [p, q, v, why]);
  count[a]++; count[b]++;
}
for (const k of [...hand.keys(), ...near, ...rivalry.keys()]) add(...k.split('|'));
for (const g of GUARANTEES) add(g.by, g.of);
for (const g of BASES) add(g.by, g.in);
for (const g of CLAIMS) add(g.by, g.on.slice(0, 3));
for (const g of CONFLICTS) add(g.a, g.b);
for (const g of SANCTIONS) add(g.by, g.on);
// tight blocs: every pair matters
for (const b of BLOCS) if (['gcc', 'asean', 'csto', 'aes', 'mercosur', 'eaeu', 'aukus', 'quad', 'usmca', 'mecca'].includes(b.id))
  b.members.forEach(a => b.members.forEach(c => add(a, c)));
// each EU and NATO member with the heavyweights
for (const m of BLOCS[1].members) for (const h of ['DEU', 'FRA', 'ITA']) add(m, h);
for (const m of BLOCS[0].members) for (const h of ['USA', 'GBR', 'TUR', 'RUS']) add(m, h);
// every state deals with the two superpowers and with its nearest regional leader
const LEAD = { 'Southern Africa': 'ZAF', 'Western Africa': 'NGA', 'Eastern Africa': 'KEN', 'Middle Africa': 'COD', 'Northern Africa': 'EGY', Caribbean: 'JAM', 'Central America': 'MEX', 'South America': 'BRA', 'South-Eastern Asia': 'IDN', 'Southern Asia': 'IND', 'Western Asia': 'SAU', 'Central Asia': 'KAZ', 'Eastern Asia': 'JPN', 'Australia and New Zealand': 'AUS', Melanesia: 'AUS', Micronesia: 'AUS', Polynesia: 'NZL' };
for (const c of CODES) { add(c, 'CHN'); add(c, 'USA'); if (LEAD[sub(c)]) add(c, LEAD[sub(c)]); }
// then top every country up to six with the closest peers
for (const c of CODES) {
  const peers = CODES.filter(o => o !== c && reg(o) === reg(c))
    .map(o => [o, (sub(o) === sub(c) ? 100 : 0) + shared(c, o).length * 10 + Math.log(nations[o].gdp + 1)])
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
  for (const [o] of peers) { if (count[c] >= 6) break; add(c, o); }
}

const world = {
  asOf: '2026-12-28', nations,
  relations: [...rel.keys()].sort().map(k => rel.get(k)),
  rivalries: RIVALRIES, claims: CLAIMS, guarantees: GUARANTEES, bases: BASES, sanctions: SANCTIONS, conflicts: CONFLICTS, blocs: BLOCS,
  disputes, separatism, passages,
};
const out = JSON.stringify(world);
writeFileSync(new URL('data/world.json', HERE), out);
console.log('nations', CODES.length, 'relations', world.relations.length, 'neighbours', near.size, 'disputes', disputes.length, 'passages', passages.length, 'separatism', separatism.length, 'bytes', Buffer.byteLength(out), P.length ? 'map ids used' : 'map not ready');
