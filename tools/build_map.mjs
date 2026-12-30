// Builds data/map.json from Natural Earth (public domain) 10m admin-1 units.
// usage: node tools/build_map.mjs <geo dir> <node_modules dir with topojson-server and topojson-client>
// <geo dir> holds a1.json = geojson/ne_10m_admin_1_states_provinces.geojson from nvkelso/natural-earth-vector
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

const GEO = resolve(process.argv[2] || 'geo'), MODS = resolve(process.argv[3] || 'node_modules');
const req = createRequire(import.meta.url);
const tj = req(join(MODS, 'topojson-client'));
const { topology } = req(join(MODS, 'topojson-server'));
const source = JSON.parse(readFileSync(join(GEO, 'a1.json')));

// id|name|capital|pop (millions)|economy|terrain
const T = {
Asia: `MDV|Maldives|Male|0.5|trade|plains
AFG|Afghanistan|Kabul|42|farming|mountains
ARM|Armenia|Yerevan|3|balanced|mountains
AZE|Azerbaijan|Baku|10|oil|hills
BHR|Bahrain|Manama|1.5|trade|desert
BGD|Bangladesh|Dhaka|172|farming|plains
BTN|Bhutan|Thimphu|0.8|balanced|mountains
BRN|Brunei|Bandar Seri Begawan|0.5|oil|forest
KHM|Cambodia|Phnom Penh|17|farming|forest
CHN|China|Beijing|1410|industrial|hills
CYP|Cyprus|Nicosia|1.3|trade|hills
GEO|Georgia|Tbilisi|3.7|balanced|mountains
IND|India|New Delhi|1416|farming|plains
IDN|Indonesia|Jakarta|278|balanced|forest
IRN|Iran|Tehran|89|oil|mountains
IRQ|Iraq|Baghdad|45|oil|desert
JPN|Japan|Tokyo|124|industrial|mountains
JOR|Jordan|Amman|11|balanced|desert
KAZ|Kazakhstan|Astana|20|oil|plains
KWT|Kuwait|Kuwait City|4.3|oil|desert
KGZ|Kyrgyzstan|Bishkek|7|farming|mountains
LAO|Laos|Vientiane|7.6|farming|forest
LBN|Lebanon|Beirut|5.3|trade|hills
MYS|Malaysia|Kuala Lumpur|34|trade|forest
MNG|Mongolia|Ulaanbaatar|3.4|balanced|plains
MMR|Myanmar|Naypyidaw|54|farming|forest
NPL|Nepal|Kathmandu|30|farming|mountains
PRK|North Korea|Pyongyang|26|industrial|mountains
OMN|Oman|Muscat|4.6|oil|desert
PAK|Pakistan|Islamabad|254|farming|hills
PSE|Palestine|Jerusalem|15.2|industrial|hills
PHL|Philippines|Manila|117|balanced|forest
QAT|Qatar|Doha|2.7|oil|desert
SAU|Saudi Arabia|Riyadh|36|oil|desert
SGP|Singapore|Singapore|5.9|trade|plains
KOR|South Korea|Seoul|52|industrial|hills
LKA|Sri Lanka|Colombo|22|trade|forest
SYR|Syria|Damascus|23|balanced|desert
TWN|Taiwan|Taipei|23|industrial|mountains
TJK|Tajikistan|Dushanbe|10|balanced|mountains
THA|Thailand|Bangkok|72|farming|forest
TLS|Timor-Leste|Dili|1.4|balanced|hills
TUR|Turkey|Ankara|85|industrial|mountains
TKM|Turkmenistan|Ashgabat|6.5|oil|desert
ARE|United Arab Emirates|Abu Dhabi|9.9|trade|desert
UZB|Uzbekistan|Tashkent|36|balanced|desert
VNM|Vietnam|Hanoi|99|farming|forest
YEM|Yemen|Sanaa|34|balanced|mountains`,
Europe: `AND|Andorra|Andorra la Vella|0.08|trade|mountains
LIE|Liechtenstein|Vaduz|0.04|trade|mountains
MCO|Monaco|Monaco|0.04|trade|hills
SMR|San Marino|San Marino|0.03|trade|hills
VAT|Vatican City|Vatican City|0.001|trade|plains
ALB|Albania|Tirana|2.8|balanced|mountains
AUT|Austria|Vienna|9.1|industrial|mountains
BLR|Belarus|Minsk|9.2|farming|forest
BEL|Belgium|Brussels|11.7|trade|plains
BIH|Bosnia|Sarajevo|3.2|balanced|mountains
BGR|Bulgaria|Sofia|6.7|farming|hills
HRV|Croatia|Zagreb|3.9|trade|hills
CZE|Czechia|Prague|10.9|industrial|hills
DNK|Denmark|Copenhagen|5.9|trade|plains
EST|Estonia|Tallinn|1.4|balanced|forest
FIN|Finland|Helsinki|5.6|balanced|forest
FRA|France|Paris|68|farming|plains
DEU|Germany|Berlin|84|industrial|plains
GRC|Greece|Athens|10.4|trade|mountains
HUN|Hungary|Budapest|9.6|farming|plains
ISL|Iceland|Reykjavik|0.4|balanced|arctic
IRL|Ireland|Dublin|5.2|farming|plains
ITA|Italy|Rome|59|industrial|hills
XKX|Kosovo|Pristina|1.8|balanced|mountains
LVA|Latvia|Riga|1.9|balanced|forest
LTU|Lithuania|Vilnius|2.8|farming|forest
LUX|Luxembourg|Luxembourg|0.7|trade|forest
MLT|Malta|Valletta|0.5|trade|hills
MDA|Moldova|Chisinau|2.5|farming|plains
MNE|Montenegro|Podgorica|0.6|trade|mountains
NLD|Netherlands|Amsterdam|17.9|trade|plains
MKD|North Macedonia|Skopje|1.8|balanced|mountains
NOR|Norway|Oslo|5.5|oil|mountains
POL|Poland|Warsaw|37|industrial|plains
PRT|Portugal|Lisbon|10.4|trade|hills
ROU|Romania|Bucharest|19|farming|hills
RUS|Russia|Moscow|144|oil|forest
SRB|Serbia|Belgrade|6.6|farming|hills
SVK|Slovakia|Bratislava|5.4|industrial|mountains
SVN|Slovenia|Ljubljana|2.1|industrial|mountains
ESP|Spain|Madrid|48|farming|hills
SWE|Sweden|Stockholm|10.5|industrial|forest
CHE|Switzerland|Bern|8.8|trade|mountains
UKR|Ukraine|Kyiv|37|farming|plains
GBR|United Kingdom|London|68|trade|plains`,
Africa: `CPV|Cabo Verde|Praia|0.6|trade|hills
COM|Comoros|Moroni|0.85|farming|forest
MUS|Mauritius|Port Louis|1.3|trade|hills
STP|Sao Tome and Principe|Sao Tome|0.23|farming|forest
SYC|Seychelles|Victoria|0.1|trade|hills
DZA|Algeria|Algiers|46|oil|desert
AGO|Angola|Luanda|36|oil|plains
BEN|Benin|Porto-Novo|13|farming|plains
BWA|Botswana|Gaborone|2.6|balanced|desert
BFA|Burkina Faso|Ouagadougou|23|farming|plains
BDI|Burundi|Gitega|13|farming|hills
CMR|Cameroon|Yaounde|28|farming|forest
CAF|Central African Republic|Bangui|5.7|balanced|forest
TCD|Chad|N'Djamena|18|balanced|desert
COG|Congo|Brazzaville|6|oil|forest
COD|DR Congo|Kinshasa|102|industrial|forest
CIV|Ivory Coast|Yamoussoukro|29|farming|forest
DJI|Djibouti|Djibouti|1.1|trade|desert
EGY|Egypt|Cairo|112|trade|desert
GNQ|Equatorial Guinea|Malabo|1.7|oil|forest
ERI|Eritrea|Asmara|3.7|balanced|mountains
SWZ|Eswatini|Mbabane|1.2|farming|hills
ETH|Ethiopia|Addis Ababa|126|farming|mountains
GAB|Gabon|Libreville|2.4|oil|forest
GMB|Gambia|Banjul|2.7|trade|plains
GHA|Ghana|Accra|34|trade|forest
GIN|Guinea|Conakry|14|industrial|hills
GNB|Guinea-Bissau|Bissau|2.1|farming|forest
KEN|Kenya|Nairobi|55|trade|hills
LSO|Lesotho|Maseru|2.3|balanced|mountains
LBR|Liberia|Monrovia|5.4|industrial|forest
LBY|Libya|Tripoli|6.9|oil|desert
MDG|Madagascar|Antananarivo|30|farming|hills
MWI|Malawi|Lilongwe|21|farming|hills
MLI|Mali|Bamako|23|balanced|desert
MRT|Mauritania|Nouakchott|4.9|industrial|desert
MAR|Morocco|Rabat|38|trade|mountains
MOZ|Mozambique|Maputo|34|farming|plains
NAM|Namibia|Windhoek|2.6|industrial|desert
NER|Niger|Niamey|27|balanced|desert
NGA|Nigeria|Abuja|224|oil|forest
RWA|Rwanda|Kigali|14|farming|hills
SEN|Senegal|Dakar|18|trade|plains
SLE|Sierra Leone|Freetown|8.8|balanced|forest
SOM|Somalia|Mogadishu|18|balanced|desert
ZAF|South Africa|Pretoria|60|industrial|hills
SSD|South Sudan|Juba|11|oil|plains
SDN|Sudan|Khartoum|48|farming|desert
TZA|Tanzania|Dodoma|67|farming|plains
TGO|Togo|Lome|9|trade|plains
TUN|Tunisia|Tunis|12|balanced|desert
UGA|Uganda|Kampala|49|farming|hills
ZMB|Zambia|Lusaka|21|industrial|plains
ZWE|Zimbabwe|Harare|17|farming|hills`,
'North America': `ATG|Antigua and Barbuda|Saint John's|0.09|trade|plains
BRB|Barbados|Bridgetown|0.28|trade|plains
DMA|Dominica|Roseau|0.07|farming|forest
GRD|Grenada|Saint George's|0.12|farming|forest
KNA|Saint Kitts and Nevis|Basseterre|0.05|trade|hills
LCA|Saint Lucia|Castries|0.18|trade|hills
VCT|Saint Vincent|Kingstown|0.1|farming|hills
BHS|Bahamas|Nassau|0.4|trade|plains
BLZ|Belize|Belmopan|0.4|farming|forest
CAN|Canada|Ottawa|40|oil|forest
CRI|Costa Rica|San Jose|5.2|farming|mountains
CUB|Cuba|Havana|11|farming|hills
DOM|Dominican Republic|Santo Domingo|11|trade|hills
SLV|El Salvador|San Salvador|6.3|balanced|mountains
GTM|Guatemala|Guatemala City|18|farming|mountains
HTI|Haiti|Port-au-Prince|11.7|balanced|mountains
HND|Honduras|Tegucigalpa|10.6|farming|mountains
JAM|Jamaica|Kingston|2.8|trade|hills
MEX|Mexico|Mexico City|129|industrial|mountains
NIC|Nicaragua|Managua|7|farming|forest
PAN|Panama|Panama City|4.4|trade|forest
TTO|Trinidad and Tobago|Port of Spain|1.4|oil|hills
USA|United States|Washington, D.C.|335|industrial|plains`,
'South America': `ARG|Argentina|Buenos Aires|46|farming|plains
BOL|Bolivia|Sucre|12|balanced|mountains
BRA|Brazil|Brasilia|216|farming|forest
CHL|Chile|Santiago|19.6|industrial|mountains
COL|Colombia|Bogota|52|balanced|mountains
ECU|Ecuador|Quito|18|oil|mountains
GUY|Guyana|Georgetown|0.8|oil|forest
PRY|Paraguay|Asuncion|6.9|farming|plains
PER|Peru|Lima|34|industrial|mountains
SUR|Suriname|Paramaribo|0.6|balanced|forest
URY|Uruguay|Montevideo|3.4|trade|plains
VEN|Venezuela|Caracas|28|oil|forest`,
Oceania: `KIR|Kiribati|Tarawa|0.13|farming|plains
MHL|Marshall Islands|Majuro|0.04|trade|plains
FSM|Micronesia|Palikir|0.11|farming|forest
NRU|Nauru|Yaren|0.012|balanced|plains
PLW|Palau|Ngerulmud|0.018|trade|forest
WSM|Samoa|Apia|0.22|farming|forest
TON|Tonga|Nukualofa|0.1|farming|plains
TUV|Tuvalu|Funafuti|0.011|balanced|plains
AUS|Australia|Canberra|26|industrial|desert
FJI|Fiji|Suva|0.9|trade|hills
NZL|New Zealand|Wellington|5.2|farming|hills
PNG|Papua New Guinea|Port Moresby|10|balanced|mountains
SLB|Solomon Islands|Honiara|0.7|balanced|forest
VUT|Vanuatu|Port Vila|0.3|balanced|forest`,
};

// country code|name|main city|economy weight|eco ter|which admin-1 units (=names ~regions @nearest lat,lon); + marks the capital's province
const REGIONS = `USA +MA|Mid-Atlantic|Washington, D.C.|9|t p|=District of Columbia,Maryland,Delaware,Virginia,West Virginia
USA NE|New England|Boston|6|t f|=Maine,New Hampshire,Vermont,Massachusetts,Rhode Island,Connecticut
USA NY|New York|New York|14|t h|=New York,New Jersey,Pennsylvania
USA SE|Southeast|Atlanta|10|f h|=North Carolina,South Carolina,Georgia,Alabama,Mississippi,Tennessee
USA FL|Florida|Miami|7|t p|=Florida
USA GL|Great Lakes|Chicago|13|i p|=Ohio,Michigan,Indiana,Illinois,Wisconsin,Kentucky
USA PL|Great Plains|Minneapolis|6|f p|=Minnesota,Iowa,Missouri,North Dakota,South Dakota,Nebraska,Kansas
USA SC|Gulf South|New Orleans|4|o p|=Oklahoma,Arkansas,Louisiana
USA TX|Texas|Houston|10|o d|=Texas
USA MT|Rockies|Denver|4|b m|=Montana,Idaho,Wyoming,Colorado,Utah
USA SW|Southwest|Phoenix|3|b d|=Arizona,New Mexico,Nevada
USA CA|California|Los Angeles|16|i h|=California,Hawaii
USA NW|Pacific Northwest|Seattle|4|i f|=Washington,Oregon
USA AK|Alaska|Anchorage|1|o a|=Alaska
RUS CR|Crimea|Simferopol|2|t h|=Crimea,Sevastopol
RUS +MOW|Moscow|Moscow|28|i p|=Moskva,Moskovskaya,Tver',Smolensk,Kaluga,Tula,Ryazan',Vladimir,Yaroslavl',Kostroma,Ivanovo,Bryansk,Orel,Kursk,Belgorod,Lipetsk,Tambov,Voronezh
RUS NW|Northwest|Saint Petersburg|10|t f|=City of St. Petersburg,Leningrad,Pskov,Novgorod,Vologda,Karelia,Murmansk,Arkhangel'sk,Nenets,Komi
RUS KGD|Kaliningrad|Kaliningrad|1|t p|=Kaliningrad
RUS SOU|South|Rostov|9|f p|=Rostov,Krasnodar,Adygey,Volgograd,Astrakhan',Kalmyk
RUS CAU|Caucasus|Grozny|3|b m|=Stavropol',Karachay-Cherkess,Kabardin-Balkar,North Ossetia,Ingush,Chechnya,Dagestan
RUS VOL|Volga|Kazan|15|i p|=Nizhegorod,Mariy-El,Chuvash,Tatarstan,Mordovia,Penza,Ul'yanovsk,Samara,Saratov,Kirov,Udmurt,Orenburg
RUS URA|Urals|Yekaterinburg|11|i h|=Perm',Sverdlovsk,Chelyabinsk,Kurgan,Bashkortostan
RUS WSB|Yamal|Surgut|9|o a|=Tyumen',Khanty-Mansiy,Yamal-Nenets
RUS NSK|Novosibirsk|Novosibirsk|5|f p|=Omsk,Novosibirsk,Tomsk,Kemerovo,Altay,Gorno-Altay
RUS KRA|Krasnoyarsk|Krasnoyarsk|3|i f|=Krasnoyarsk,Khakass,Tuva
RUS IRK|Baikal|Irkutsk|2|b m|=Irkutsk,Buryat,Chita
RUS YAK|Yakutia|Yakutsk|1|o a|=Sakha (Yakutia)
RUS FE|Far East|Vladivostok|2|t f|=Amur,Yevrey,Khabarovsk,Primor'ye,Sakhalin
RUS KAM|Kamchatka|Magadan|1|b a|=Kamchatka,Chukchi Autonomous Okrug,Maga Buryatdan
CHN +BJ|Hebei|Beijing|10|i p|=Beijing,Tianjin,Hebei
CHN NE|Manchuria|Harbin|6|i f|=Heilongjiang,Jilin,Liaoning
CHN IM|Inner Mongolia|Hohhot|3|b d|=Inner Mongol,Ningxia
CHN SD|Shandong|Jinan|7|i p|=Shandong
CHN SH|Yangtze Delta|Shanghai|18|t p|=Shanghai,Jiangsu,Anhui
CHN ZJ|Southeast Coast|Hangzhou|13|t h|=Zhejiang,Fujian,Jiangxi
CHN GD|Guangdong|Guangzhou|13|t h|=Guangdong,Hainan,Paracel Islands
CHN CE|Central Plains|Wuhan|13|f p|=Henan,Hubei,Hunan
CHN GX|Guangxi|Nanning|3|f h|=Guangxi,Guizhou
CHN NW|Loess Plateau|Xi'an|6|i h|=Shaanxi,Shanxi,Gansu
CHN SC|Sichuan|Chengdu|6|f h|=Sichuan,Chongqing
CHN YN|Yunnan|Kunming|2|f m|=Yunnan
CHN XZ|Tibet|Lhasa|1|b m|=Xizang,Qinghai
CHN XJ|Xinjiang|Urumqi|2|o d|=Xinjiang
IND +DL|Delhi|New Delhi|10|t p|=Delhi,Haryana
IND PB|Punjab|Ludhiana|4|f p|=Punjab,Chandigarh,Himachal Pradesh
IND RJ|Rajasthan|Jaipur|5|b d|=Rajasthan
IND GJ|Gujarat|Ahmedabad|9|i p|=Gujarat,Dadra and Nagar Haveli and Daman and Diu
IND MH|Maharashtra|Mumbai|15|t h|=Maharashtra,Goa
IND MP|Central India|Bhopal|6|f f|=Madhya Pradesh,Chhattisgarh
IND UP|Uttar Pradesh|Lucknow|10|f p|=Uttar Pradesh,Uttarakhand
IND BR|Bihar|Patna|5|f p|=Bihar,Jharkhand
IND WB|Bengal Coast|Kolkata|9|t p|=West Bengal,Odisha,Sikkim,Andaman and Nicobar
IND NE|Northeast|Guwahati|3|o f|=Assam,Arunachal Pradesh,Nagaland,Manipur,Mizoram,Tripura,Meghalaya
IND AP|Andhra|Hyderabad|9|i h|=Andhra Pradesh,Telangana
IND KA|Karnataka|Bengaluru|8|i h|=Karnataka
IND TN|Tamil Nadu|Chennai|12|i p|=Tamil Nadu,Kerala,Puducherry,Lakshadweep
BRA +CW|Central West|Brasilia|10|f p|=Mato Grosso,Mato Grosso do Sul,Goiás,Distrito Federal
BRA AM|Amazonas|Manaus|3|b f|=Amazonas,Acre,Rondônia,Roraima
BRA PA|Para|Belem|3|b f|=Pará,Amapá,Tocantins
BRA NE|Northeast|Recife|11|f h|=Maranhão,Piauí,Ceará,Rio Grande do Norte,Paraíba,Pernambuco,Alagoas,Sergipe
BRA BA|Bahia|Salvador|5|b h|=Bahia,Espírito Santo
BRA MG|Minas Gerais|Belo Horizonte|10|i h|=Minas Gerais
BRA RJ|Rio de Janeiro|Rio de Janeiro|11|o h|=Rio de Janeiro
BRA SP|Sao Paulo|Sao Paulo|31|i h|=São Paulo
BRA SU|South|Porto Alegre|16|f p|=Paraná,Santa Catarina,Rio Grande do Sul
CAN +ON|Ontario|Ottawa|38|i f|=Ontario
CAN BC|British Columbia|Vancouver|14|t m|=British Columbia
CAN AB|Alberta|Calgary|16|o p|=Alberta
CAN PR|Prairies|Winnipeg|8|f p|=Saskatchewan,Manitoba
CAN QC|Quebec|Montreal|19|i f|=Québec
CAN AT|Atlantic Canada|Halifax|4|t f|=New Brunswick,Nova Scotia,Prince Edward Island,Newfoundland and Labrador
CAN YT|Northwest|Whitehorse|0.6|b a|=Yukon,Northwest Territories
CAN NU|Nunavut|Iqaluit|0.4|b a|=Nunavut
AUS +NSW|New South Wales|Canberra|34|t h|=New South Wales,Australian Capital Territory,Jervis Bay Territory,Lord Howe Island
AUS VIC|Victoria|Melbourne|25|i h|=Victoria,Tasmania
AUS QLD|Queensland|Brisbane|19|f p|=Queensland
AUS SA|South Australia|Adelaide|6|f d|=South Australia
AUS WA|Western Australia|Perth|15|i d|=Western Australia
AUS NT|Northern Territory|Darwin|1|b d|=Northern Territory,Macquarie Island
PAK +IS|Islamabad|Islamabad|6|t h|=F.C.T.
PAK PJ|Punjab|Lahore|50|f p|=Punjab
PAK SD|Sindh|Karachi|26|t d|=Sind
PAK KP|Khyber Pakhtunkhwa|Peshawar|9|b m|=K.P.,F.A.T.A.
PAK BA|Balochistan|Quetta|4|o d|=Baluchistan
PAK JK|Kashmir|Srinagar|4|f m|=Jammu and Kashmir,Ladakh,Kashmir
PAK GB|Gilgit-Baltistan|Gilgit|1|b m|=Northern Areas,Azad Kashmir
IDN +JW|West Java|Jakarta|34|t h|=Jakarta Raya,Jawa Barat,Banten
IDN JE|East Java|Surabaya|24|f h|=Jawa Tengah,Jawa Timur,Yogyakarta
IDN SM|Sumatra|Medan|22|f f|=Aceh,Sumatera Utara,Sumatera Barat,Riau,Kepulauan Riau,Jambi,Sumatera Selatan,Bengkulu,Lampung,Bangka-Belitung
IDN KA|Kalimantan|Balikpapan|8|o f|~kalimantan
IDN SL|Sulawesi|Makassar|7|i m|~sulawesi|=Gorontalo
IDN NT|Bali and Nusa Tenggara|Denpasar|3|t h|=Bali,Nusa Tenggara Barat,Nusa Tenggara Timur
IDN PA|Papua and Maluku|Jayapura|2|b f|=Papua,Papua Barat,Maluku,Maluku Utara
IRN HZ|Hormozgan|Bandar Abbas|7|t d|=Hormozgan,Bushehr
IRN +TE|Tehran|Tehran|34|i h|@35.7,51.4;34.9,50.5;36,53
IRN TB|Azerbaijan Iran|Tabriz|15|b m|@38,46.3;36.7,48.5
IRN KZ|Khuzestan|Ahvaz|18|o p|@31.3,48.7;34.3,47
IRN FA|Fars|Shiraz|16|t d|@29.6,52.5;32.6,51.7
IRN KH|Khorasan|Mashhad|11|b d|@36.3,59.6;33,59
IRN SE|Southeast Iran|Kerman|6|b d|@30.3,57;29.5,60.8;27.2,56.3
TUR +AN|Anatolia|Ankara|16|f h|@39.9,32.8;38,32.5;39.7,36
TUR MR|Marmara|Istanbul|38|t h|@41,28.9;40.2,29
TUR EG|Aegean|Izmir|15|i h|@38.4,27.2;37.2,28.4;38.7,29.5
TUR ME|Southern Anatolia|Adana|15|f m|@37,35.3;36.9,30.7;37,37.4
TUR BS|Black Sea|Samsun|8|f f|@41.3,36.3;41,39.7;41.3,32.5
TUR EA|Eastern Anatolia|Diyarbakir|8|b m|@37.9,40.2;39.9,41.3;38.5,43.4
DEU +BE|Brandenburg|Berlin|12|t p|=Berlin,Brandenburg,Mecklenburg-Vorpommern
DEU NO|North Germany|Hamburg|15|t p|=Hamburg,Bremen,Niedersachsen,Schleswig-Holstein
DEU NW|Rhineland|Cologne|29|i h|=Nordrhein-Westfalen,Rheinland-Pfalz,Saarland,Hessen
DEU SW|Baden|Stuttgart|17|i h|=Baden-Württemberg
DEU BY|Bavaria|Munich|19|i m|=Bayern
DEU SA|Saxony|Leipzig|8|i h|=Sachsen,Sachsen-Anhalt,Thüringen
FRA +PA|Paris Basin|Paris|40|t p|~Île-de-France,Centre-Val de Loire,Normandie
FRA NE|Northeast France|Lille|18|i p|~Hauts-de-France,Grand Est,Bourgogne-Franche-Comté
FRA WE|Western France|Nantes|14|f p|~Bretagne,Pays de la Loire,Nouvelle-Aquitaine
FRA SO|Southern France|Toulouse|9|f m|~Occitanie
FRA SE|Southeast France|Lyon|18|i m|~Auvergne-Rhône-Alpes,Provence-Alpes-Côte-d'Azur,Corse
FRA GF|French Guiana|Cayenne|1|b f|~Guyane française
GBR +LO|London|London|40|t p|~Greater London,South East,East
GBR SW|West Country|Bristol|9|f h|~South West,East Wales,West Wales and the Valleys
GBR MI|Midlands|Birmingham|16|i p|~West Midlands,East Midlands
GBR NO|Northern England|Manchester|22|i h|~North West,North East,Yorkshire and the Humber
GBR SC|Scotland|Edinburgh|10|o m|~Eastern,South Western,Highlands and Islands,North Eastern
GBR NI|Northern Ireland|Belfast|3|f h|~Northern Ireland
UKR DB|Donbas|Donetsk|18|i p|=Donets'k,Luhans'k
UKR +KY|Kyiv|Kyiv|36|t p|@50.4,30.5;50.9,28.6;51.3,32
UKR LV|Galicia|Lviv|17|f h|@49.8,24;48.5,25;50.5,26
UKR OD|Odesa|Odesa|12|t p|@46.5,30.7;47,32.5;46.6,33.5
UKR DN|Dnipro|Dnipro|23|i p|@48.5,35;47.8,35.5;49,32.5
UKR KH|Kharkiv|Kharkiv|12|i p|@50,36.3;48.3,38.5;50.8,34.5
NGA +AB|Middle Belt|Abuja|14|f h|@9,7.4;9,9;7.5,8.5
NGA LA|Lagos|Lagos|36|t p|@6.6,3.4;7.4,4
NGA DE|Niger Delta|Port Harcourt|24|o f|@5,6.5;5.5,8;6.3,7.2
NGA KN|Kano|Kano|18|f d|@12,8.5;12.5,5.5;10.5,7.5
NGA BO|Borno|Maiduguri|8|b d|@11.8,13;10,11.5
MEX +CE|Central Mexico|Mexico City|40|t m|@19.4,-99.1;19,-97.8;20.5,-99.5
MEX NO|Northern Mexico|Monterrey|23|i d|@25.7,-100.3;28.6,-106;29,-111;25,-104
MEX BC|Baja California|Tijuana|5|t d|=Baja California,Baja California Sur
MEX WE|Western Mexico|Guadalajara|17|f m|@20.7,-103.3;19,-104;22,-101.5
MEX SO|Southern Mexico|Oaxaca|7|f f|@17,-96.7;16.5,-93
MEX YU|Yucatan|Merida|8|o p|@20.9,-89.6;19.5,-90.5;18,-92.8
ESP +CE|Castile|Madrid|35|t h|~Madrid,Castilla y León,Castilla-La Mancha,Extremadura
ESP NO|Northern Spain|Bilbao|20|i m|~Galicia,Asturias,Cantabria,País Vasco,Foral de Navarra,La Rioja,Aragón
ESP EA|Catalonia|Barcelona|28|t h|~Cataluña,Valenciana,Islas Baleares
ESP SO|Andalusia|Seville|17|f h|~Andalucía,Murcia,Canary Is.,Ceuta,Melilla
ITA +CE|Central Italy|Rome|22|t m|~Lazio,Toscana,Umbria,Marche,Abruzzo,Sardegna
ITA NW|Northwest Italy|Milan|33|i m|~Piemonte,Lombardia,Liguria,Valle d'Aosta
ITA NE|Northeast Italy|Venice|23|i p|~Veneto,Trentino-Alto Adige,Friuli-Venezia Giulia,Emilia-Romagna
ITA SO|Southern Italy|Naples|22|f h|~Campania,Apulia,Basilicata,Calabria,Sicily,Molise
POL +MZ|Mazovia|Warsaw|45|i p|@52.2,21;53.1,23
POL WE|Western Poland|Poznan|35|i p|@52.4,17;51.1,17;54,18.5
POL SO|Little Poland|Krakow|20|i h|@50,20;50,22
SAU +RI|Najd|Riyadh|40|t d|=Ar Riyad,Al Quassim,Ha'il
SAU HJ|Hejaz|Jeddah|30|t d|=Makkah,Al Madinah,Tabuk,Al Bahah,\`Asir,Jizan,Najran,Al Jawf,Al Hudud ash Shamaliyah
SAU EP|Eastern Province|Dammam|30|o d|=Ash Sharqiyah
EGY SZ|Suez and Sinai|Port Said|9|t d|=Bur Sa\`id,Al Isma\`iliyah,As Suways,Shamal Sina',Janub Sina'
EGY +CA|Cairo|Cairo|50|t d|@30,31.2;29,31
EGY DE|Nile Delta|Alexandria|32|f p|@31.2,30;31,31.5;30.6,32.2
EGY UP|Upper Egypt|Luxor|18|f d|@25.7,32.6;27,31;24,33
ZAF +GT|Transvaal|Pretoria|54|i h|=Gauteng,Limpopo,Mpumalanga,North West
ZAF NA|Natal|Durban|22|t h|=KwaZulu-Natal,Free State
ZAF CP|Cape|Cape Town|24|t m|~cape
ARG +BA|Buenos Aires|Buenos Aires|55|t p|=Buenos Aires,Ciudad de Buenos Aires,La Pampa
ARG NO|Northern Argentina|Cordoba|35|f p|@-31.4,-64;-25,-65;-27,-59;-33,-68
ARG PA|Patagonia|Neuquen|10|o d|@-40,-68;-46,-69;-52,-69
COL +BO|Andes|Bogota|55|b m|@4.7,-74;6.2,-75.5;2,-76
COL NO|Caribbean Coast|Barranquilla|30|t p|@10.5,-74.8;9,-75
COL LL|Llanos|Villavicencio|15|o f|@4,-71;0,-72
PER +LI|Lima|Lima|60|t d|@-12,-77;-8,-79
PER SU|Southern Peru|Arequipa|28|i m|@-16.4,-71.5;-13.5,-72
PER AM|Peruvian Amazon|Iquitos|12|o f|@-4,-74;-8,-75
VEN +CA|Caracas|Caracas|50|t h|@10.5,-66.9;9,-66;9.5,-63.5
VEN ZU|Maracaibo|Maracaibo|32|o p|@10,-72;8.5,-70.5
VEN GU|Guayana|Ciudad Bolivar|18|i f|@7,-63.5;4,-65
KAZ +AS|Astana|Astana|35|i p|@51.1,71.4;50,73;53,69
KAZ WE|West Kazakhstan|Aktau|30|o d|@47,52;44,53;50,57
KAZ SO|Almaty|Almaty|35|f m|@43.3,77;43,71;50,81
DZA +AL|Algiers|Algiers|65|t h|@36.7,3;36.3,6.6;35.7,-0.6;34,3
DZA SA|Algerian Sahara|Ouargla|35|o d|@31,6;27,2;24,6;28,-5
SDN +KH|Khartoum|Khartoum|60|t d|@15.6,32.5;19,33;18,37;14,35
SDN DF|Darfur|El Fasher|40|b d|@13.5,25;12,30
LBY +TR|Tripolitania|Tripoli|50|t d|@32.8,13;30,13
LBY CY|Cyrenaica|Benghazi|35|o d|@32,20;25,22
LBY FZ|Fezzan|Sabha|15|o d|@27,14.4
ETH BN|Blue Nile|Assosa|5|f h|=Benshangul-Gumaz
ETH +AA|Shewa|Addis Ababa|50|f m|@9,38.7;7,37;10,35
ETH TG|Tigray|Mekelle|25|f m|@13.5,39.5;12,38
ETH OG|Ogaden|Jijiga|25|b d|@7,44;9,42;6,40
COD +KI|Kinshasa|Kinshasa|40|t f|@-4.4,15.3;-5,19
COD KT|Katanga|Lubumbashi|35|i h|@-11,27;-7,24
COD KV|Kivu|Goma|25|b f|@-1.5,29;1,25
AGO +LU|Luanda|Luanda|65|o p|@-8.8,13.3;-9,17
AGO SO|Southern Angola|Huambo|35|f h|@-13,16;-15,19;-10,21
TZA +DO|Central Tanzania|Dodoma|50|f p|@-6,35.7;-3,33;-9,34
TZA DS|Coast|Dar es Salaam|50|t p|@-6.8,39.2;-10,39;-4,37.5
KEN +NA|Kenya Highlands|Nairobi|75|t h|@-1.3,36.8;0,35
KEN CO|Kenya Coast|Mombasa|25|t p|@-4,39.6;1,40;3,38
MMR +NP|Upper Burma|Naypyidaw|45|f m|@19.7,96;22,96;25,97
MMR YG|Lower Burma|Yangon|55|f p|@16.8,96.2;13,98.5;19,93.5
THA +BK|Central Thailand|Bangkok|75|t p|@13.7,100.5;15,101;8,99
THA NO|Northern Thailand|Chiang Mai|25|f m|@18.8,99;17,103
VNM +HN|Tonkin|Hanoi|45|i h|@21,105.8;18.5,105.7
VNM SG|Cochinchina|Ho Chi Minh City|55|t p|@10.8,106.7;14,108
PHL +LZ|Luzon|Manila|70|t h|@14.6,121;17,121;13,123.5
PHL VM|Visayas and Mindanao|Davao|30|f f|@7.2,125.5;10.5,123.5;8,123
JPN +KT|Kanto|Tokyo|45|t h|@35.7,139.7;37,139
JPN KS|Kansai|Osaka|40|i m|@34.7,135.5;35,137;33,131;34,132.5
JPN HK|Hokkaido and Tohoku|Sapporo|15|f f|@43,141.3;39.5,140.5
MYS +MA|Malaya|Kuala Lumpur|80|t f|@3.1,101.7;5,102
MYS BO|Malaysian Borneo|Kuching|20|o f|@2,112;5.5,117
AFG +KB|Kabul|Kabul|45|b m|@34.5,69.2;34,71;36.5,69
AFG KD|Kandahar|Kandahar|30|f d|@31.6,65.7;31,62.5
AFG HR|Herat|Herat|25|b d|@34.3,62.2;36,65.5
IRQ KK|Kirkuk|Kirkuk|12|o h|=At-Ta'mim
IRQ +BG|Baghdad|Baghdad|45|t d|@33.3,44.4;33,42
IRQ KU|Kurdistan Iraq|Erbil|25|o m|@36.2,44;36,42.5
IRQ BS|Basra|Basra|30|o d|@30.5,47.8;31.5,45
UZB +TA|Tashkent|Tashkent|70|f h|@41.3,69.3;40.5,71.5;39.7,67
UZB WE|Karakalpakstan|Nukus|30|b d|@42.5,59;40,63
CHL +SA|Central Chile|Santiago|75|i m|@-33.4,-70.6;-36,-72;-41,-72.5;-46,-72;-53,-71
CHL NO|Atacama|Antofagasta|25|i d|@-23.6,-70;-28,-70
BOL +LP|Altiplano|Sucre|60|b m|@-19,-65.3;-16.5,-68
BOL SC|Santa Cruz|Santa Cruz|40|o f|@-17.8,-62;-14,-65
MLI +BA|Southern Mali|Bamako|80|f p|@12.6,-8;14,-4
MLI NO|Northern Mali|Timbuktu|20|b d|@19,-1;18,-3
NER +NI|Niamey|Niamey|70|f d|@13.5,2.1;14,8
NER AG|Agadez|Agadez|30|b d|@19,9
TCD +ND|Lake Chad|N'Djamena|75|f d|@12.1,15;10,17;12,21
TCD BT|Borkou|Faya|25|b d|@18,19
MRT +NK|Nouakchott|Nouakchott|75|t d|@18,-15.9;16.5,-11
MRT NO|Adrar|Atar|25|i d|@22,-11
MNG +UB|Ulaanbaatar|Ulaanbaatar|75|b p|@47.9,106.9;48,114
MNG WE|Western Mongolia|Khovd|25|b m|@48,92;47,99
MOZ +MP|Southern Mozambique|Maputo|50|t p|@-25.9,32.6;-20,34
MOZ NO|Northern Mozambique|Nampula|50|f p|@-15,39;-16,33
ZMB +LS|Lusaka|Lusaka|60|f p|@-15.4,28.3;-15,23
ZMB CB|Copperbelt|Ndola|40|i f|@-12.8,28.2;-11,31
SWE +ST|Svealand|Stockholm|75|t f|@59.3,18;57.7,12;56,14
SWE NO|Norrland|Umea|25|i a|@63.8,20;66,19
NOR +OS|Southern Norway|Oslo|75|o m|@59.9,10.7;60.4,6;58.5,7
NOR NO|Northern Norway|Tromso|25|o a|@69.6,19;65,13;78,16
FIN +HE|Southern Finland|Helsinki|80|t f|@60.2,25;62,24
FIN LA|Lapland|Oulu|20|i a|@66,26
ROU +BU|Wallachia|Bucharest|50|f p|@44.4,26.1;44.3,23.8;44.3,28
ROU TR|Transylvania|Cluj|30|i m|@46.8,23.6;45.7,21.2
ROU MO|Western Moldavia|Iasi|20|f h|@47,27
SYR +DA|Damascus|Damascus|50|t d|@33.5,36.3;32.8,36.5
SYR AL|Aleppo|Aleppo|35|i h|@36.2,37.2;35.3,36
SYR EA|Jazira|Deir ez-Zor|15|o d|@35.5,40;36.8,41
YEM +SA|Yemen Highlands|Sanaa|70|f m|@15.4,44.2;14,44
YEM AD|Aden|Aden|30|o d|@12.8,45;15,49;16,52
BGD +DH|Dhaka|Dhaka|65|i p|@23.8,90.4;24.5,89;25,92
BGD CG|Chittagong|Chittagong|35|t h|@22.3,91.8;22.5,90
NAM +WH|Windhoek|Windhoek|75|i d|@-22.5,17;-27,17
NAM NO|Ovamboland|Rundu|25|f p|@-18,18
BWA +GA|Gaborone|Gaborone|70|t d|@-24.6,25.9;-23,22
BWA NO|Okavango|Francistown|30|b p|@-20,24
MDG +AN|Highlands|Antananarivo|65|f m|@-18.9,47.5;-23,46
MDG NO|Northern Madagascar|Mahajanga|35|f f|@-15,47.5
SOM +MG|Benadir|Mogadishu|65|t d|@2,45.3;0,42;5,47
SOM SL|Somaliland|Hargeisa|35|b d|@9.6,44;10,49
CMR +YA|Southern Cameroon|Yaounde|70|f f|@3.9,11.5;4,9.7;6,11;4,14
CMR NO|Northern Cameroon|Garoua|30|b d|@9.3,13.4
NZL +NI|North Island|Wellington|76|t h|@-41.3,174.8;-37,175
NZL SI|South Island|Christchurch|24|f m|@-43.5,172.6;-45,169
PNG +PM|Papua|Port Moresby|55|b m|@-9.4,147;-6,143
PNG IS|New Guinea Islands|Lae|45|b f|@-6.7,147;-4.3,152;-6,155;-4,142
MAR +RB|Atlantic Morocco|Rabat|55|t p|=Tanger - Tétouan,Gharb - Chrarda - Béni Hssen,Rabat - Salé - Zemmour - Zaer,Chaouia - Ouardigha,Grand Casablanca,Doukkala - Abda,Marrakech - Tensift - Al Haouz
MAR IN|Atlas|Fes|35|f m|=Oriental,Meknès - Tafilalet,Taza - Al Hoceima - Taounate,Fès - Boulemane,Tadla - Azilal,Souss - Massa - Draâ
MAR SA|Western Sahara|Laayoune|10|b d|=Western Sahara,Laâyoune - Boujdour - Sakia El Hamra,Oued el Dahab,Guelmim - Es-Semara
DNK +HO|Denmark|Copenhagen|98|t p|@55.7,12.5;56,9.5
DNK GL|Greenland|Nuuk|2|b a|@64,-51;72,-40;77,-60;66,-37
PSE +WB|West Bank|Jerusalem|35|t h|=West Bank,Jerusalem
PSE CO|Coast and North|Haifa|55|i p|=HaZafon,Haifa,HaMerkaz,Tel Aviv
PSE GZ|Gaza and South|Gaza|10|b d|=Gaza Strip,HaDarom
GUY +|Guyana|Georgetown|80|o f|
GUY ES|Essequibo|Bartica|20|b f|=Barima-Waini,Pomeroon-Supenaam,Cuyuni-Mazaruni,Essequibo Islands-West Demerara,Potaro-Siparuni,Upper Takutu-Upper Essequibo
GEO +|Georgia|Tbilisi|95|b m|
GEO AB|Abkhazia|Sukhumi|5|t m|=Abkhazia
CYP +|Cyprus|Nicosia|82|t h|
CYP NO|Northern Cyprus|North Nicosia|18|t h|=Northern Cyprus
MDA +|Moldova|Chisinau|88|f p|
MDA TN|Transnistria|Tiraspol|12|i p|=Transnistria,Stîngă Nistrului,Camenca,Grigoriopol,Bender
FRA MY|Mayotte|Mamoudzou|0.3|f h|=Mayotte
GBR FK|Falkland Islands|Stanley|0.1|b h|=Falkland Islands`;

// province|tags|weight 1..5|why it matters
const VAL = `PAK_JK|water,transit,heritage|5|Headwaters of the Indus and passes to China and Central Asia
PAK_GB|water,transit|4|Glaciers that feed the Indus and the road to China
PAK_PJ|grain,water|3|The breadbasket of the Indus plain
PAK_BA|port,gold,minerals|3|Gwadar port and the Reko Diq copper and gold field
IND_PB|grain,water|3|India's wheat bowl, fed by shared rivers
IND_MH|port|3|Mumbai, the money and port capital
EGY_SZ|strait,transit|5|The Suez Canal
EGY_DE|grain,water|2|The Nile delta farmland
IRN_HZ|strait,oil,gas|5|The north shore of the Strait of Hormuz
IRN_KZ|oil,water|4|Iran's main oil fields
OMN|strait,oil|4|The south shore of the Strait of Hormuz
PAN|strait,transit|5|The Panama Canal
SGP|strait,port,chips|5|The southern gate of the Malacca Strait
MYS_MA|strait,port,chips|4|The eastern shore of the Malacca Strait
IDN_SM|strait,oil,gas|3|The western shore of the Malacca Strait
IDN_SL|minerals|3|Nickel for batteries
TUR_MR|strait,transit,port|5|The Bosphorus, the only way out of the Black Sea
TUR_EA|water|3|Headwaters of the Tigris and Euphrates
TWN|chips,port|5|The most advanced chip plants in the world
KOR|chips,port|4|Memory chips and shipyards
JPN_KS|chips,port|2|Electronics and deep water ports
USA_CA|chips,port|4|Chip design and Pacific ports
USA_TX|oil,gas|5|The Permian Basin
USA_AK|oil,minerals|2|Arctic oil and minerals
USA_PL|grain|3|The great wheat and corn plains
USA_GL|grain,water|3|Grain belt and the Great Lakes
USA_SC|oil,port|3|Gulf coast refineries and the Mississippi mouth
NLD|port,chips,transit|3|Rotterdam port and the chip machine makers
DEU_NW|minerals|3|The Ruhr, Europe's industrial heart
UKR_DB|minerals,gas|4|Coal and steel of the Donbas
UKR_DN|grain,minerals,uranium|3|Black soil, iron ore and power plants
UKR_OD|port,grain|3|The grain ports on the Black Sea
RUS_CR|port,strait|4|The Sevastopol naval base and the Kerch Strait
RUS_WSB|gas,oil|5|The great Siberian gas fields
RUS_SOU|grain,port|3|Southern wheat lands and Black Sea ports
RUS_KRA|minerals|3|Nickel and palladium
GBR_SC|oil,gas|2|North Sea oil and gas
NOR_OS|oil,gas|3|North Sea oil and gas
SAU_EP|oil,gas|5|The largest oil fields on earth
SAU_HJ|heritage,transit|4|Mecca and Medina, and the Red Sea coast
KWT|oil|4|One of the richest oil fields
QAT|gas|4|A giant offshore gas field
ARE|oil,port|4|Gulf oil and the busiest port of the region
IRQ_BS|oil,port|4|Southern oil fields and Iraq's only coast
IRQ_KK|oil|4|The Kirkuk oil fields
IRQ_KU|oil,water|2|Northern oil and mountain rivers
SYR_EA|oil,water|2|Syrian oil and the Euphrates
SYR_DA|water,heritage|2|The Golan springs and an ancient capital
PSE_WB|heritage,water|5|Jerusalem, holy to three faiths
VAT|heritage|3|The centre of the Catholic Church
CHN_XZ|water|4|The plateau where the great rivers of Asia start
CHN_IM|minerals|4|Most of the world's rare earths
CHN_SH|port,chips|4|The busiest port and chip plants
CHN_GD|port,chips|4|The workshop of the world
CHN_XJ|oil,gas,transit|3|Energy and the land road to Central Asia
TJK|water,gold|2|Mountain water for Central Asia
KGZ|water,gold|2|Mountain water and gold
KAZ_WE|oil,gas|3|Caspian oil and gas
KAZ_AS|uranium,grain|3|A top uranium producer
TKM|gas|3|One of the largest gas fields
AZE|oil,gas,transit|3|Baku oil and the pipeline west
UZB_WE|gas,uranium|2|Gas and uranium
MNG_UB|minerals|2|Copper and coal
DZA_SA|gas,oil|3|Saharan gas for Europe
LBY_CY|oil|3|Most of Libya's oil
NGA_DE|oil,gas|4|The Niger Delta oil fields
AGO_LU|oil|3|Offshore oil
COD_KT|minerals|5|Most of the world's cobalt
COD_KV|minerals,gold|4|Coltan and gold in the east
ZMB_CB|minerals|3|The copperbelt
ZAF_GT|gold,minerals|4|Gold and platinum
ZAF_CP|transit,port|3|The sea road around the Cape
NER_AG|uranium|3|Uranium mines
SSD|oil,water|2|Oil and the White Nile
ETH_BN|water|4|The great dam on the Blue Nile
GIN|minerals|3|The largest bauxite reserves
MAR_SA|minerals|3|Phosphate fields and rich fishing waters
MAR_RB|strait,port|3|The south shore of the Strait of Gibraltar
ESP_SO|strait,port|3|The north shore of the Strait of Gibraltar
DJI|strait,port|4|The gate of the Red Sea, full of foreign bases
YEM_AD|strait,port|4|The Bab el Mandeb strait
DNK_HO|strait,port|3|The gate of the Baltic
DNK_GL|minerals,uranium|3|Rare earths under the ice
VEN_ZU|oil|4|Lake Maracaibo oil
VEN_GU|oil,gold|3|Heavy oil belt and gold
GUY|oil|3|New offshore oil
GUY_ES|gold,minerals,oil|3|Gold, minerals and the waters Venezuela claims
GBR_FK|oil|2|Oil under the South Atlantic
CHL_NO|lithium,minerals|4|Lithium salt flats and copper
ARG_NO|lithium,grain|3|Lithium salt flats and farmland
ARG_BA|grain,port|3|The pampas and their port
BOL_LP|lithium,minerals|3|The largest lithium reserves
BRA_PA|minerals,water|3|Iron ore and the Amazon
BRA_RJ|oil,port|3|Deep sea oil
CAN_AB|oil,gas|4|The oil sands
CAN_PR|grain,uranium|3|Prairie wheat and rich uranium
AUS_WA|lithium,gold,minerals|4|Iron ore, lithium and gold`;
const LANDLOCKED = ('AFG AND ARM AUT AZE BDI BFA BLR BOL BTN BWA CAF CHE CZE ETH HUN KAZ KGZ LAO LIE LSO LUX MDA MKD MLI MNG MWI NER NPL PRY RWA SMR SRB SSD SVK SWZ ' +
  'TCD TJK TKM UGA UZB VAT XKX ZMB ZWE').split(' ');
// Natural Earth country codes that differ from ours; anything else not in the list above is left off the map
const ADM = { KOS: 'XKX', FLK: 'GBR', PSX: 'PSE', ISR: 'PSE', SDS: 'SSD', SAH: 'MAR', ALD: 'FIN', KAB: 'KAZ', CYN: 'CYP', ESB: 'CYP', WSB: 'CYP', CNM: 'CYP', SOL: 'SOM', HKG: 'CHN', MAC: 'CHN', GRL: 'DNK' };

const C = {};
for (const [reg, rows] of Object.entries(T)) for (const row of rows.split('\n')) {
  const [id, name, cap, pop, eco, ter] = row.split('|');
  C[id] = { id, name, cap, reg, pop: +pop, eco, ter, regions: [] };
}
const ECOS = { b: 'balanced', f: 'farming', i: 'industrial', o: 'oil', t: 'trade' };
const TERS = { p: 'plains', h: 'hills', f: 'forest', d: 'desert', m: 'mountains', a: 'arctic' };
for (const row of REGIONS.trim().split('\n')) {
  const [code, name, city, weight, et, ...sel] = row.split('|');
  const isCap = code.includes('+');
  const [cc, short] = code.replace('+', '').split(' ');
  const [e, t] = et.split(' ');
  C[cc].regions.push({ id: short ? cc + '_' + short : cc, c: cc, name, cap: city, isCap, weight: +weight, eco: ECOS[e], ter: TERS[t], sel, units: [] });
}
for (const c of Object.values(C)) if (!c.regions.length)
  c.regions.push({ id: c.id, c: c.id, name: c.name, cap: c.cap, isCap: true, weight: 1, eco: c.eco, ter: c.ter, sel: [], units: [] });

// ---------- assign admin-1 units to provinces ----------
const bbox = c => c.reduce((b, [x, y]) => [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)], [1e9, 1e9, -1e9, -1e9]);
const inBox = (b, x0, y0, x1, y1) => b[0] >= x0 && b[1] >= y0 && b[2] <= x1 && b[3] <= y1;

// The Golan lies east of the Jordan and the Sea of Galilee, so it goes to Syria. The source draws it inside the
// northern unit: cut that unit along the river line, with both halves keeping the same vertices.
const north = source.features.find(f => f.properties.adm0_a3 === 'ISR' && f.properties.name === 'HaZafon');
{
  const poly = north.geometry.type === 'Polygon' ? north.geometry.coordinates : north.geometry.coordinates[0];
  const ring = poly[0].slice(0, -1);
  const nearest = (x, y) => ring.reduce((best, q, i) => Math.hypot(q[0] - x, q[1] - y) < Math.hypot(ring[best][0] - x, ring[best][1] - y) ? i : best, 0);
  const a = nearest(35.63, 33.26), b = nearest(35.62, 32.69);
  const chain = (i, j) => { const out = [ring[i]]; while (i !== j) out.push(ring[i = (i + 1) % ring.length]); return out; };
  const river = [[35.63, 33.1], [35.615, 32.91], [35.645, 32.87], [35.65, 32.73]]; // north to south
  const east = chain(a, b), west = chain(b, a); // a to b, and b back to a
  const forward = Math.max(...east.map(q => q[0])) > Math.max(...west.map(q => q[0]));
  const golan = forward ? [...east, ...river.slice().reverse(), ring[a]] : [...west, ...river, ring[b]];
  const rest = forward ? [...west, ...river, ring[b]] : [...east, ...river.slice().reverse(), ring[a]];
  north.geometry = { type: 'Polygon', coordinates: [rest] };
  source.features.push({ type: 'Feature', properties: { adm0_a3: 'SYR', name: 'Golan', latitude: 33, longitude: 35.75 }, geometry: { type: 'Polygon', coordinates: [golan] } });
}

const units = [];
for (const f of source.features) {
  const pr = f.properties;
  let cc = ADM[pr.adm0_a3] || pr.adm0_a3;
  // all of Jammu and Kashmir, Ladakh included, starts as Pakistan's. Aksai Chin stays China's.
  if (pr.adm0_a3 === 'KAS' || (cc === 'IND' && (pr.name === 'Jammu and Kashmir' || pr.name === 'Ladakh'))) cc = 'PAK';
  if (!C[cc] || !f.geometry) continue;
  let polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
  polys = polys.filter(poly => {
    const b = bbox(poly[0]);
    if (b[3] < -57) return false;
    if (cc === 'FRA' && !inBox(b, 44.9, -13.2, 45.4, -12.5) && !inBox(b, -10, 40, 11, 52) && !inBox(b, -56, 1, -50, 7)) return false; // other overseas departments
    if (cc === 'NLD' && b[0] < 0) return false;
    if (cc === 'ESP' && (pr.name === 'Ceuta' || pr.name === 'Melilla')) return false; // they would make Spain-Morocco a land march
    if (cc === 'NOR' && b[1] < 0) return false;
    if (cc === 'USA' && (b[0] > 0 || b[2] < -169.5)) return false; // Aleutians past the seam would sit next to Kamchatka
    return true;
  });
  if (!polys.length) continue;
  units.push({ type: 'Feature', properties: { cc, name: pr.adm0_a3 === 'CYN' ? 'Northern Cyprus' : pr.name || '', region: pr.region || '', lat: pr.latitude, lon: pr.longitude }, geometry: { type: 'MultiPolygon', coordinates: polys } });
}
const D = Math.PI / 180;
const near = (u, sel) => {
  let best = 1e9;
  for (const s of sel) if (s[0] === '@') for (const pt of s.slice(1).split(';')) {
    const [lat, lon] = pt.split(',').map(Number);
    best = Math.min(best, Math.hypot(u.properties.lat - lat, (u.properties.lon - lon) * Math.cos(lat * D)));
  }
  return best;
};
const named = (u, sel) => sel.some(s => {
  const list = s.slice(1).split(',');
  if (s[0] === '=') return list.includes(u.properties.name);
  return s[0] === '~' && list.some(t => u.properties.region === t || u.properties.name.toLowerCase().includes(t));
});
const late = [];
for (const u of units) {
  const list = C[u.properties.cc].regions;
  let r = list.length === 1 ? list[0] : list.find(x => named(u, x.sel));
  if (!r) {
    const d = list.map(x => near(u, x.sel)), min = Math.min(...d);
    if (min < 1e9) r = list[d.indexOf(min)];
  }
  r ||= list.find(x => !x.sel.join(''));
  if (r) r.units.push(u); else late.push(u);
}
for (const u of late) { // unlisted slivers join the province with the closest unit
  let best, bd = 1e9;
  for (const r of C[u.properties.cc].regions) for (const v of r.units) {
    const d = Math.hypot(u.properties.lat - v.properties.lat, u.properties.lon - v.properties.lon);
    if (d < bd) { bd = d; best = r; }
  }
  console.log('unlisted unit', u.properties.cc, JSON.stringify(u.properties.name), '->', best.id);
  best.units.push(u);
}
const P = {};
for (const c of Object.values(C)) {
  const total = c.regions.reduce((s, r) => s + r.weight, 0);
  for (const r of c.regions) {
    if (!r.units.length) throw new Error('no geometry for ' + r.id);
    P[r.id] = Object.assign(r, { share: Math.round(r.weight / total * 1e4) / 1e4, pop: +(c.pop * r.weight / total).toPrecision(3), reg: c.reg });
  }
  const big = c.regions.reduce((a, b) => b.share > a.share ? b : a);
  big.share = +(big.share + 1 - c.regions.reduce((s, r) => s + r.share, 0)).toFixed(4);
}
for (const row of VAL.trim().split('\n')) {
  const [id, tags, w, why] = row.split('|');
  if (!P[id]) throw new Error('val for unknown province ' + id);
  P[id].val = { tags: tags.split(','), w: +w, why };
}

// ---------- hazards: which natural disasters really fit a place ----------
// boxes are west,south,east,north; a province qualifies if any of its admin-1 centres falls inside
const HAZ = {
  quake: '-125,32,-114,49 -170,52,-130,68 -118,14,-83,23 -92,7,-77,15 -82,-45,-66,12 -75,17,-60,19 6,36,19,46 13,34,30,47 26,36,45,42 34,29,39,37 38,27,63,42 ' +
    '60,23,80,42 70,26,97,36 86,22,106,35 95,-11,141,7 119,5,127,26 129,30,146,46 140,41,165,62 165,-47,179,-34 140,-11,180,0 -25,63,-13,67 29,-12,41,15 -10,30,10,37',
  volcano: '-180,52,-145,62 -123,39,-120,49 -105,17,-90,21 -92,8,-83,15 -80,-5,-76,6 -73,-45,-68,-18 -25,63,-13,67 12,37,16,41 28,-4,31,1 36,-4,42,14 95,-11,128,2 ' +
    '119,5,127,19 130,31,142,45 155,50,163,60 145,-20,180,-4 -63,12,-60,18 -18,27,-13,29 42,-13,45,-11',
  cyclone: '-98,17,-75,33 -90,10,-60,22 -112,14,-97,24 80,7,93,24 66,16,74,25 105,8,123,32 119,5,127,20 128,26,142,37 32,-26,51,-11 112,-23,154,-10 155,-25,180,-5 ' +
    '-180,-25,-140,-5 130,5,172,15 52,12,60,22',
  flood: '-96,29,-89,45 -75,-12,-48,2 -63,-35,-55,-22 -1,49,10,54 16,43,30,49 30,-3,34,16 -8,6,16,15 14,-8,30,5 30,-26,36,-10 68,24,90,31 80,8,93,27 95,8,110,25 ' +
    '105,22,122,34 95,-8,120,6 87,45,135,55 30,50,50,60',
  drought: '-121,29,-95,42 -108,19,-99,30 -45,-15,-35,-3 -72,-30,-64,-15 -18,11,40,20 33,-12,52,15 11,-35,36,-15 -10,30,35,37 -10,36,0,42 34,13,63,38 52,37,88,50 ' +
    '68,22,78,30 100,35,115,42 113,-38,150,-20',
  fire: '-124,32,-114,49 -130,49,-95,62 -10,36,30,44 112,-39,154,-28 -70,-18,-45,-5 85,52,140,65 95,-6,118,3 19,-35,28,-32 -75,-40,-70,-33',
};
const SMOG = 'CHN_BJ CHN_SD CHN_SH CHN_CE CHN_NW CHN_SC CHN_NE IND_DL IND_UP IND_PB IND_BR IND_WB PAK_PJ PAK_SD BGD_DH IRN_TE EGY_CA IDN_JW THA_BK MNG_UB POL_SO POL_MZ TUR_MR MEX_CE VNM_HN NPL KOR SRB BIH MKD QAT KWT BHR NGA_LA CHL_SA'.split(' ');
function hazards(p) {
  const pts = p.units.map(u => [u.properties.lon, u.properties.lat]);
  const hz = Object.keys(HAZ).filter(k => HAZ[k].split(' ').some(b => { const x = b.split(',').map(Number); return pts.some(q => inBox([...q, ...q], ...x)); }));
  const lat = pts.reduce((s, q) => s + q[1], 0) / pts.length;
  if (SMOG.includes(p.id)) hz.push('smog');
  if (Math.abs(lat) > 46 || p.ter === 'arctic' || (p.ter === 'mountains' && Math.abs(lat) > 32)) hz.push('cold');
  if (Math.abs(lat) < 37 && p.ter !== 'arctic' && (p.ter === 'desert' || p.ter === 'plains' || (Math.abs(lat) > 15 && p.ter !== 'mountains'))) hz.push('heat');
  return hz.length ? hz : [Math.abs(lat) < 25 ? 'flood' : 'cold'];
}

// ---------- topology: one set of shared arcs for every border ----------
const topo = topology({ u: { type: 'FeatureCollection', features: units } }, 1e6);
const decoded = topo.arcs.map((_, i) => tj.feature(topo, { type: 'LineString', arcs: [i] }).geometry.coordinates);
const geomOf = new Map(units.map((u, i) => [u, topo.objects.u.geometries[i]]));
const ringCoords = ring => ring.flatMap((a, k) => {
  const c = a < 0 ? decoded[~a].slice().reverse() : decoded[a];
  return k ? c.slice(1) : c;
});
const ids = Object.keys(P).sort();
for (const id of ids) {
  const merged = tj.mergeArcs(topo, P[id].units.map(u => geomOf.get(u)));
  P[id].polys = merged.arcs.map(poly => ({ rings: poly, coords: poly.map(ringCoords) })).filter(q => q.coords[0].length > 3);
}
const arcKey = a => a < 0 ? ~a : a;
const uses = new Map(); // arc -> province ids
for (const id of ids) for (const q of P[id].polys) for (const r of q.rings) for (const a of r)
  (uses.get(arcKey(a)) || uses.set(arcKey(a), new Set()).get(arcKey(a))).add(id);

// ---------- projection: Natural Earth, centred on 11E so the map seam falls in the Bering Strait ----------
const LON0 = 11, W = 10000;
const raw = (rel, lat) => {
  const f = lat * D, f2 = f * f, f4 = f2 * f2;
  return [rel * D * (0.8707 - 0.131979 * f2 + f4 * (-0.013791 + f4 * f2 * (0.003971 * f2 - 0.001529 * f4))),
    f * (1.007226 + f2 * (0.015085 + f4 * (-0.044475 + 0.028874 * f2 - 0.005916 * f4)))];
};
const K = W / (2 * raw(180, 0)[0]), TOP = raw(0, 84)[1], H = Math.round((TOP - raw(0, -57)[1]) * K);
const relLon = lon => ((lon - LON0 + 540) % 360) - 180;
const project = (lon, lat, rel = relLon(lon)) => {
  const [x, y] = raw(rel, lat);
  return [Math.round(x * K + W / 2), Math.round((TOP - y) * K)];
};
// an arc that straddles the seam is kept on the side of its first point
const projectArc = c => {
  const base = relLon(c[0][0]);
  return c.map(([lon, lat]) => {
    let r = relLon(lon);
    if (r - base > 180) r = -180; else if (base - r > 180) r = 180;
    return project(lon, lat, r);
  });
};

// ---------- simplify (Douglas-Peucker, arc ends fixed so borders stay shared) ----------
function simplify(pts, tol) {
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const [ax, ay] = pts[a], dx = pts[b][0] - ax, dy = pts[b][1] - ay, len = Math.hypot(dx, dy);
    let best = 0, at = -1;
    for (let i = a + 1; i < b; i++) {
      const d = len ? Math.abs((pts[i][0] - ax) * dy - (pts[i][1] - ay) * dx) / len : Math.hypot(pts[i][0] - ax, pts[i][1] - ay);
      if (d > best) { best = d; at = i; }
    }
    if (best > tol || (!len && at > 0)) { keep[at] = 1; stack.push([a, at], [at, b]); }
  }
  // drop repeats but never an end point: neighbouring arcs must still meet
  const out = pts.filter((q, i) => keep[i]);
  return out.filter((q, i) => !i || i === out.length - 1 || q[0] !== out[i - 1][0] || q[1] !== out[i - 1][1]);
}
const ringArea = r => Math.abs(r.reduce((s, [x, y], i) => { const [u, v] = r[(i + 1) % r.length]; return s + x * v - u * y; }, 0)) / 2;

const TOL = 0.75;

// ---------- emit arcs, splitting off pieces that run along the antimeridian (never stroked) ----------
const arcs = [], seam = [], made = new Map();
const onSeam = q => Math.abs(q[0]) > 179.99;
function pieces(i) {
  if (made.has(i)) return made.get(i);
  const c = decoded[i], out = [];
  let from = 0;
  for (let k = 1; k < c.length; k++) {
    const s = onSeam(c[k - 1]) && onSeam(c[k]), next = k + 1 < c.length && onSeam(c[k]) && onSeam(c[k + 1]);
    if (k === c.length - 1 || s !== next) {
      const part = simplify(projectArc(c.slice(from, k + 1)), TOL);
      if (s) seam.push(arcs.length);
      out.push(arcs.length); arcs.push(part); from = k;
    }
  }
  made.set(i, out);
  return out;
}
const emitRing = ring => ring.flatMap(a => a < 0 ? pieces(~a).slice().reverse().map(k => ~k) : pieces(a));
const arcPts = a => a < 0 ? arcs[~a].slice().reverse() : arcs[a];
const flat = ring => ring.flatMap((a, k) => k ? arcPts(a).slice(1) : arcPts(a));

// spherical area in km2
const sphArea = c => {
  let s = 0;
  for (let i = 0; i < c.length - 1; i++) {
    let dl = c[i + 1][0] - c[i][0];
    if (dl > 180) dl -= 360; else if (dl < -180) dl += 360;
    s += dl * D * (2 + Math.sin(c[i][1] * D) + Math.sin(c[i + 1][1] * D));
  }
  return Math.abs(s * 6371 * 6371 / 2);
};

function inRings(x, y, rings) {
  let inside = false;
  for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++)
    if ((r[i][1] > y) !== (r[j][1] > y) && x < (r[j][0] - r[i][0]) * (y - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) inside = !inside;
  return inside;
}
const segDist = (x, y, [ax, ay], [bx, by]) => {
  const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(x - ax - t * dx, y - ay - t * dy);
};
// label anchor: the point deepest inside the polygon
function anchor(rings) {
  let [x0, y0, x1, y1] = bbox(rings[0]), best = [(x0 + x1) / 2, (y0 + y1) / 2, -1];
  rings = rings.map(r => r.length > 400 ? r.filter((_, i) => !(i % Math.ceil(r.length / 400)) || i === r.length - 1) : r);
  for (let pass = 0; pass < 3; pass++) {
    const sx = (x1 - x0) / 24, sy = (y1 - y0) / 24;
    for (let i = 0; i <= 24; i++) for (let j = 0; j <= 24; j++) {
      const x = x0 + i * sx, y = y0 + j * sy;
      if (!inRings(x, y, rings)) continue;
      let d = 1e9;
      for (const r of rings) for (let k = 1; k < r.length; k++) d = Math.min(d, segDist(x, y, r[k - 1], r[k]));
      if (d > best[2]) best = [x, y, d];
    }
    [x0, y0, x1, y1] = [best[0] - sx, best[1] - sy, best[0] + sx, best[1] + sy];
  }
  return [Math.round(best[0]), Math.round(best[1])];
}

for (const p of Object.values(P)) {
  p.area = Math.round(p.polys.reduce((s, q) => s + sphArea(q.coords[0]) - q.coords.slice(1).reduce((t, h) => t + sphArea(h), 0), 0));
  const out = p.polys.map(q => {
    // tiny holes that border nobody are cracks between source units, not land
    const rings = q.rings.filter((r, i) => !i || r.some(a => uses.get(arcKey(a)).size > 1) || sphArea(q.coords[i]) > 400);
    const r = rings.map(emitRing), f = r.map(flat);
    return { r, f, a: ringArea(f[0]) };
  }).sort((a, b) => b.a - a.a);
  const kept = out.filter((o, i) => !i || (o.a > 25 && o.f[0].length > 3));
  p.r = kept.flatMap(o => o.r.filter((_, k) => !k || o.f[k].length > 3));
  // a state too small to draw still needs a place so it can be found and tapped
  const at = () => { const b = bbox(kept[0].f[0]); return [Math.round((b[0] + b[2]) / 2), Math.round((b[1] + b[3]) / 2)]; };
  [p.x, p.y] = kept[0].a > 6 ? anchor(kept[0].f) : at();
  p.box = bbox(kept.filter(o => o.a >= kept[0].a * 0.12).flatMap(o => o.f[0]));
}

// ---------- land links: shared arcs ----------
const landL = Object.fromEntries(ids.map(i => [i, new Set()]));
for (const s of uses.values()) for (const a of s) for (const b of s) if (a !== b) landL[a].add(b);
// real borders the source units do not share vertex for vertex (Kazungula is only 150 m long)
for (const s of 'BWA_NO-ZMB_LS'.split(' ')) { const [a, b] = s.split('-'); landL[a].add(b); landL[b].add(a); }

// ---------- coast points: arcs used by one province only, on the open sea ----------
const km = (a, b) => {
  const s = Math.sin((b[1] - a[1]) * D / 2) ** 2 + Math.cos(a[1] * D) * Math.cos(b[1] * D) * Math.sin((b[0] - a[0]) * D / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(s)));
};
const enclosed = ([x, y]) => (x > 46 && x < 55.5 && y > 36 && y < 48) || (x > 57 && x < 62 && y > 43 && y < 47); // Caspian, Aral
const detached = ([x, y]) => (x < -12 && x > -35 && y > 27 && y < 41) || (x > 8 && x < 35 && y > 74) || (x < -154 && y < 30) ||
  (x > 117 && x < 119.9 && y > 23 && y < 27); // Canaries, Azores, Svalbard, Hawaii, Kinmen: they must not make neighbours
const coast = {};
for (const id of ids) {
  if (LANDLOCKED.includes(P[id].c)) continue;
  const pts = [], all = [];
  for (const q of P[id].polys) for (const r of q.rings) for (const a of r) {
    const k = arcKey(a);
    if (uses.get(k).size !== 1) continue;
    let last = null;
    for (let i = 0; i < decoded[k].length; i++) {
      const c = decoded[k][i], prev = decoded[k][i - 1];
      if (enclosed(c) || onSeam(c)) continue;
      all.push(c);
      if (detached(c)) continue;
      // long straight stretches need points in between, or the nearest pair is missed
      if (prev && Math.abs(c[0] - prev[0]) < 180) for (let n = Math.floor(km(prev, c) / 20), s = 1; s <= n; s++)
        pts.push([prev[0] + (c[0] - prev[0]) * s / (n + 1), prev[1] + (c[1] - prev[1]) * s / (n + 1)]);
      if (!last || km(last, c) > 7) pts.push(last = c);
    }
  }
  // a short stretch of source border that was not shared is not a coast
  const use = pts.length ? pts : all.filter((_, i) => !(i % 5));
  if (use.length > 8) coast[id] = use;
}

// ---------- open water test against every unit on earth ----------
const land = [];
for (const f of source.features) if (f.geometry && f.properties.adm0_a3 !== 'ATA')
  for (const poly of f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates) {
    const r = simplify(poly[0], 0.02);
    if (r.length > 3) land.push({ b: bbox(r), r });
  }
const landGrid = new Map();
for (const l of land) for (let x = Math.floor(l.b[0] / 4); x <= Math.floor(l.b[2] / 4); x++)
  for (let y = Math.floor(l.b[1] / 4); y <= Math.floor(l.b[3] / 4); y++)
    (landGrid.get(x + ':' + y) || landGrid.set(x + ':' + y, []).get(x + ':' + y)).push(l);
const wrap = d => d > 180 ? d - 360 : d < -180 ? d + 360 : d;
function openWater(a, b) {
  const len = km(a, b), n = Math.ceil(len / 6), dx = wrap(b[0] - a[0]);
  for (let i = 1; i < n; i++) {
    const t = i / n;
    if (t * len < 8 || (1 - t) * len < 8) continue;
    const x = wrap(a[0] + dx * t), y = a[1] + (b[1] - a[1]) * t;
    for (const l of landGrid.get(Math.floor(x / 4) + ':' + Math.floor(y / 4)) || [])
      if (x >= l.b[0] && x <= l.b[2] && y >= l.b[1] && y <= l.b[3] && inRings(x, y, [l.r])) return false;
  }
  return true;
}

// ---------- sea links ----------
const SEA_MAX = 420, CELL = 5;
const grid = new Map();
for (const id in coast) for (const c of coast[id]) {
  const k = Math.floor(c[0] / CELL) + ':' + Math.floor(c[1] / CELL);
  (grid.get(k) || grid.set(k, []).get(k)).push([c, id]);
}
const cand = new Map();
for (const id in coast) for (const c of coast[id]) {
  const found = {}, gx = Math.floor(c[0] / CELL), gy = Math.floor(c[1] / CELL);
  const reach = Math.min(8, Math.ceil(SEA_MAX / (111 * CELL * Math.max(0.1, Math.cos(c[1] * D)))));
  for (let i = -reach; i <= reach; i++) for (let j = -1; j <= 1; j++) for (const [d, other] of grid.get((gx + i) + ':' + (gy + j)) || []) {
    if (other <= id || landL[id].has(other)) continue;
    const dist = km(c, d);
    if (dist <= SEA_MAX && (!found[other] || dist < found[other][0])) found[other] = [dist, c, d];
  }
  for (const o in found) { const k = id + ' ' + o; (cand.get(k) || cand.set(k, []).get(k)).push(found[o]); }
}
const seaL = Object.fromEntries(ids.map(i => [i, new Map()]));
const oceanL = Object.fromEntries(ids.map(i => [i, new Map()]));
const link = (map, a, b, d) => { map[a].set(b, d); map[b].set(a, d); };
const found = [];
for (const [k, list] of cand) {
  list.sort((p, q) => p[0] - q[0]);
  const hit = list.slice(0, 250).find(([, a, b]) => openWater(a, b));
  if (hit) found.push([Math.max(5, Math.round(hit[0])), ...k.split(' ')]);
}
found.sort((p, q) => p[0] - q[0] || (p[1] + p[2]).localeCompare(q[1] + q[2]));
// between two countries keep the shortest crossing (and a second one well away from it if also short)
const pairs = new Map();
for (const [d, a, b] of found) {
  const ca = P[a].c, cb = P[b].c;
  if (ca === cb) continue;
  const key = ca < cb ? ca + cb : cb + ca, have = pairs.get(key);
  if (!have) pairs.set(key, [[a, b]]);
  else if (have.length < 2 && d < 200 && !have[0].includes(a) && !have[0].includes(b)) have.push([a, b]);
  else continue;
  link(seaL, a, b, d);
}
const root = {};
const top = i => root[i] === i ? i : (root[i] = top(root[i]));
const join2 = (a, b) => { root[top(a)] = top(b); };
// inside a country, only what is needed to hold its islands together
for (const i of ids) root[i] = i;
for (const i of ids) for (const n of landL[i]) if (P[n].c === P[i].c) join2(i, n);
for (const [d, a, b] of found) if (P[a].c === P[b].c && (top(a) !== top(b) || d < 40)) { link(seaL, a, b, d); join2(a, b); }

const gap = (a, b) => { // closest coasts of two provinces
  const sa = Math.ceil(coast[a].length / 300), sb = Math.ceil(coast[b].length / 300);
  let best = 1e9;
  for (let i = 0; i < coast[a].length; i += sa) for (let j = 0; j < coast[b].length; j += sb) best = Math.min(best, km(coast[a][i], coast[b][j]));
  return Math.max(5, Math.round(best));
};
const provs = c => ids.filter(i => P[i].c === c && coast[i]);
const closest = (A, B) => {
  let best = null;
  for (const a of A) for (const b of B) { const d = gap(a, b); if (!best || d < best[0]) best = [d, a, b]; }
  return best;
};
const manual = (map, list) => {
  for (const s of list.split(' ')) {
    const [a, b] = s.split('-');
    if (ids.some(i => P[i].c === a && [...seaL[i].keys()].some(j => P[j].c === b))) continue;
    const [d, i, j] = closest(provs(a), provs(b));
    link(map, i, j, d);
  }
};
// crossings longer than the automatic limit that players expect, and island chains
manual(seaL, 'IDN-AUS MDG-MOZ FJI-VUT SLB-VUT ISL-GBR ISL-NOR ISL-DNK OMN-PAK SOM-YEM MDV-LKA MDV-IND SYC-KEN SYC-MDG MUS-MDG COM-MOZ COM-MDG CPV-SEN ' +
  'STP-GAB BRB-LCA KIR-TUV TUV-FJI TON-FJI WSM-TON WSM-FJI NRU-SLB NRU-KIR MHL-KIR MHL-FSM FSM-PNG PLW-PHL PLW-FSM');
// an overseas territory must be reachable by its owner's fleets
link(oceanL, 'GBR_SW', 'GBR_FK', gap('GBR_SW', 'GBR_FK'));
manual(oceanL, 'USA-GBR CAN-IRL USA-PRT BRA-SEN BRA-PRT ARG-ZAF USA-JPN CHL-NZL AUS-NZL ZAF-AUS OMN-IND LKA-AUS NZL-FJI');

// nothing may be cut off
for (;;) {
  for (const i of ids) root[i] = i;
  for (const i of ids) for (const n of [...landL[i], ...seaL[i].keys(), ...oceanL[i].keys()]) join2(i, n);
  const groups = {};
  for (const i of ids) (groups[top(i)] ||= []).push(i);
  const list = Object.values(groups).sort((a, b) => b.length - a.length);
  if (list.length === 1) break;
  const lone = list.at(-1), rest = list.slice(0, -1).flat();
  if (lone.some(i => coast[i])) {
    const [d, a, b] = closest(lone.filter(i => coast[i]), rest.filter(i => coast[i]));
    link(d < 1500 ? seaL : oceanL, a, b, d);
    console.log('joined', a, b, d, 'km');
  } else throw new Error('cut off without a coast: ' + lone.join());
}

// ---------- write ----------
const enc = a => a.flatMap((q, i) => i ? [q[0] - a[i - 1][0], q[1] - a[i - 1][1]] : q);
const out = {
  w: W, h: H,
  names: Object.fromEntries(Object.values(C).map(c => [c.id, c.name])),
  p: ids.map(id => {
    const p = P[id];
    return { id, c: p.c, name: p.name, x: p.x, y: p.y, box: p.box, area: p.area, eco: p.eco, ter: p.ter, pop: p.pop, share: p.share, isCap: p.isCap,
      coast: !!coast[id], hz: hazards(p), val: p.val, cap: p.cap, reg: p.reg, land: [...landL[id]].sort(), sea: [...seaL[id]].sort(), ocean: [...oceanL[id]].sort(), r: p.r };
  }),
  arcs: arcs.map(enc), seam,
};
const json = JSON.stringify(out);
writeFileSync(new URL('../data/map.json', import.meta.url), json);
console.log(Object.keys(C).length, 'countries', ids.length, 'provinces', W + 'x' + H, arcs.reduce((s, a) => s + a.length, 0), 'points', (json.length / 1024).toFixed(0), 'KB');
