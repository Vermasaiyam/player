import {
  CITY_ARTISTS, COUNTRY_ARTISTS, DEVOTIONAL_ARTISTS, GURBANI_ARTISTS, IN_STATE_ARTISTS, QAWWALI_ARTISTS,
} from '@/lib/regionData';

/**
 * A COUNTRY WITH NO ARTIST LIST OF ITS OWN still gets its neighbourhood's: every
 * other country is placed in a world region here, so nowhere on earth is empty.
 */
const NEIGHBOURHOODS: { codes: string; artists: string[] }[] = [
  { codes: 'SA AE KW QA BH OM YE JO SY IQ LB PS LY SD DJ KM MR SO EH', artists: ['Amr Diab', 'Nancy Ajram', 'Kadim Al Sahir', 'Elissa'] },
  { codes: 'MX GT SV HN NI CR PA PY BO EC UY CL CO VE PE AR BR CU DO PR BZ GY SR', artists: ['Bad Bunny', 'KAROL G', 'J Balvin', 'Peso Pluma'] },
  { codes: 'JM TT BB HT BS LC VC GD AG DM KN CW AW TC KY BM', artists: ['Bob Marley', 'Sean Paul', 'Shaggy', 'Popcaan'] },
  { codes: 'NG GH ZA KE TZ UG RW ET SN CD CI ML CM AO MZ ZW ZM BW NA MG MU BF BJ BI CF CG GA GM GN GQ GW LR LS MW NE SL SS SZ TD TG', artists: ['Burna Boy', 'Wizkid', 'Davido', 'Tems'] },
  { codes: 'KZ UZ KG TJ TM MN AF AM AZ GE', artists: ['Dimash Kudaibergen', 'Ninety One', 'The Hu'] },
  { codes: 'NP BT MV LK BD MM LA KH BN TL', artists: ['Arijit Singh', 'Atif Aslam', 'Shreya Ghoshal'] },
  { codes: 'AU NZ FJ PG WS TO VU SB PF NC GU', artists: ['Lorde', 'The Kid LAROI', 'Tame Impala', 'Sia'] },
  { codes: 'SI SK LU MT LI MC SM AD EE LV LT BY MD AL MK ME XK BA CY IS FO GI', artists: ['Ed Sheeran', 'Coldplay', 'Dua Lipa', 'David Guetta'] },
];

/** Every country code the admin can aim a notification at. */
export const COUNTRY_CODES: string[] = [
  ...new Set([...Object.keys(COUNTRY_ARTISTS), 'IN', ...NEIGHBOURHOODS.flatMap((n) => n.codes.split(' '))]),
].sort();

/** ISO 3166-2:IN state codes → the chart language that is local there. */
export const STATE_LANGUAGE: Record<string, string> = {
  PB: 'punjabi', TN: 'tamil', KL: 'malayalam', KA: 'kannada', TG: 'telugu', AP: 'telugu',
  MH: 'marathi', GJ: 'gujarati', WB: 'bengali', OD: 'odia', OR: 'odia', AS: 'assamese',
  BR: 'bhojpuri', JH: 'bhojpuri', RJ: 'rajasthani', HR: 'haryanvi',
};

/**
 * WITHIN A STATE the music changes too. Western Uttar Pradesh (the Delhi–Meerut
 * belt, Braj and Rohilkhand) listens to Haryanvi; the east (Purvanchal) to
 * Bhojpuri; the middle, Awadhi country, to Hindi. In Bihar the Maithili belt
 * listens to Hindi where the west and south listen to Bhojpuri. Cities are the
 * finest place an IP gives us, so the split is by city.
 */
const WEST_UP = set(
  'meerut,muzaffarnagar,saharanpur,ghaziabad,noida,greater noida,bulandshahr,khurja,aligarh,hapur,baghpat,shamli,bijnor,moradabad,rampur,amroha,sambhal,hathras,mathura,vrindavan,agra,firozabad,etah,mainpuri,modinagar,loni,deoband,kairana,sikandrabad,dadri,jewar,pilkhuwa,gajraula,shikohabad,bareilly,budaun,badaun,pilibhit,shahjahanpur,kasganj,nagina,najibabad,dhampur,thana bhawan,sardhana,barnawa,muradnagar',
);
const EAST_UP = set(
  'varanasi,gorakhpur,azamgarh,ballia,ghazipur,jaunpur,mirzapur,deoria,kushinagar,padrauna,basti,mau,chandauli,sonbhadra,bhadohi,maharajganj,siddharthnagar,sant kabir nagar,khalilabad,ghosi,mohammadabad,bansgaon,salempur,rudrapur deoria,robertsganj,duddhi,mughalsarai,pt. deen dayal upadhyaya nagar,ballia',
);
const MAITHILI_BIHAR = set(
  'darbhanga,madhubani,samastipur,supaul,saharsa,madhepura,purnia,araria,kishanganj,katihar,sitamarhi,jhanjharpur,begusarai,khagaria,bhagalpur,munger,jamui',
);

/** The chart languages this place lists first, most local first. Empty means Hindi/English only. */
export function areaLanguages(r: Where): string[] {
  if (!r || r.country !== 'IN') return [];
  const city = (r.city ?? '').trim().toLowerCase();
  if (r.region === 'UP') {
    if (WEST_UP.has(city)) return ['haryanvi'];
    if (EAST_UP.has(city)) return ['bhojpuri'];
    return [];
  }
  if (r.region === 'BR' && MAITHILI_BIHAR.has(city)) return [];
  const st = STATE_LANGUAGE[r.region];
  return st ? [st] : [];
}

export type Theme = { title: string; seeds: string[] };
type Where = { country: string; region: string; city?: string } | null;

function set(names: string): Set<string> {
  return new Set(names.split(',').map((n) => n.trim()));
}

/**
 * Pilgrimage places in India, where devotional music is what the area plays —
 * the shrines AND the towns an IP actually resolves to on the way (the Char Dham
 * gateways, the Vaishno Devi base, the Sabarimala approaches…). Lower case.
 */
const PILGRIM_CITIES = set(
  [
    // Uttarakhand — Char Dham and the road to it
    'kedarnath,badrinath,gangotri,yamunotri,haridwar,rishikesh,joshimath,guptkashi,sonprayag,rudraprayag,uttarkashi,karnaprayag,devprayag,chamoli,srinagar garhwal,jageshwar,kainchi dham,neelkanth',
    // Uttar Pradesh and the Hindi belt
    'varanasi,kashi,banaras,benares,prayagraj,allahabad,ayodhya,mathura,vrindavan,govardhan,barsana,gokul,naimisharanya,chitrakoot,gorakhpur,sarnath,kurukshetra,gaya,bodh gaya,deoghar,patna',
    // Madhya Pradesh, Rajasthan, Gujarat
    'ujjain,omkareshwar,maihar,orchha,amarkantak,pushkar,nathdwara,khatu,salasar,mount abu,chittorgarh,dwarka,somnath,nageshwar,palitana,ambaji,pavagadh,dakor,girnar,junagadh,bet dwarka',
    // Maharashtra, Goa, Karnataka
    'shirdi,nashik,trimbak,trimbakeshwar,pandharpur,tuljapur,kolhapur,aurangabad,shani shingnapur,alandi,dehu,old goa,udupi,dharmasthala,kukke subramanya,sringeri,gokarna,mookambika,kollur,sravanabelagola,hampi',
    // Andhra, Telangana, Tamil Nadu, Kerala
    'tirupati,tirumala,srisailam,srikalahasti,vijayawada,simhachalam,annavaram,bhadrachalam,yadadri,rameswaram,madurai,kanyakumari,kanchipuram,srirangam,tiruchirappalli,thanjavur,chidambaram,kumbakonam,palani,tiruvannamalai,swamimalai,thiruchendur,velankanni,guruvayur,sabarimala,pathanamthitta,padmanabhaswamy,thiruvananthapuram,sree padmanabha',
    // East and North-east
    'puri,konark,bhubaneswar,kamakhya,guwahati,tarapith,dakshineswar,belur,nabadwip,mayapur,gangasagar',
    // Jammu, Himachal
    'katra,vaishno devi,jammu,amarnath,pahalgam,baltal,chintpurni,jwalamukhi,jawalamukhi,naina devi,mandi,manikaran,bhuntar,dharamshala,mcleodganj',
  ].join(','),
);

/** Sikh gurdwaras and Takhts — shabad and kirtan. */
const GURBANI_CITIES = set(
  'amritsar,anandpur sahib,tarn taran,kiratpur sahib,patiala,talwandi sabo,nanded,patna sahib,hemkund sahib,paonta sahib,nankana sahib,fatehgarh sahib,goindwal sahib,kartarpur',
);

/** Dargahs — qawwali. */
const QAWWALI_CITIES = set('ajmer,kaliyar,kalyar,nizamuddin,fatehpur sikri,haji ali,mahim,bahraich,nagore,ajmer sharif');


const STATE_TITLE: Record<string, string> = {
  UK: 'Uttarakhand (Pahadi & Garhwali)', UT: 'Uttarakhand (Pahadi & Garhwali)', HP: 'Himachal (Pahadi)',
  JK: 'Jammu & Kashmir', LA: 'Ladakh', GA: 'Goa', SK: 'Sikkim', AR: 'Arunachal', NL: 'Nagaland',
  MN: 'Manipur', ML: 'Meghalaya', TR: 'Tripura', MZ: 'Mizoram', AS: 'Assam', OD: 'Odisha', OR: 'Odisha',
  WB: 'West Bengal', BR: 'Bihar', JH: 'Jharkhand', CG: 'Chhattisgarh', MP: 'Madhya Pradesh',
  RJ: 'Rajasthan', GJ: 'Gujarat', HR: 'Haryana', DL: 'Delhi', PB: 'Punjab', UP: 'Uttar Pradesh',
  MH: 'Maharashtra', KA: 'Karnataka', KL: 'Kerala', TN: 'Tamil Nadu', TG: 'Telangana', AP: 'Andhra Pradesh',
};

function countryName(code: string): string {
  try {
    return new Intl.DisplayNames(['en'], { type: 'region' }).of(code) ?? code;
  } catch {
    return code;
  }
}

const title = (c: string) => c.replace(/\b\w/g, (m) => m.toUpperCase());

/**
 * WHAT THE AREA PLAYS, anywhere in the world: the city's own flavour first (a
 * pilgrimage town, Amritsar, Nashville, Mecca…), then India's state flavour
 * (the hills, Goa), then the country's own artists. Up to two shelves, each a
 * handful of artists found by searching their names — the catalogue answers an
 * artist's name with their songs, and a genre WORD with song titles that merely
 * contain it, so artists are what the table holds. Used by the website and sent
 * to the app by /api/region, so the two never disagree.
 */
export function localThemes(r: Where): Theme[] {
  if (!r?.country) return [];
  const out: Theme[] = [];
  const city = (r.city ?? '').trim();
  const key = city.toLowerCase();
  if (r.country === 'IN' && GURBANI_CITIES.has(key) && GURBANI_ARTISTS.length) {
    out.push({ title: `Gurbani & shabad in ${title(key)}`, seeds: GURBANI_ARTISTS });
  } else if (r.country === 'IN' && QAWWALI_CITIES.has(key) && QAWWALI_ARTISTS.length) {
    out.push({ title: `Qawwali in ${title(key)}`, seeds: QAWWALI_ARTISTS });
  } else if (r.country === 'IN' && PILGRIM_CITIES.has(key) && DEVOTIONAL_ARTISTS.length) {
    out.push({ title: `Devotional in ${title(key)}`, seeds: DEVOTIONAL_ARTISTS });
  } else if (CITY_ARTISTS[key]) {
    out.push({ title: `Sounds of ${title(key)}`, seeds: CITY_ARTISTS[key] });
  }
  if (r.country === 'IN' && r.region === 'UP') {
    // Uttar Pradesh is two musics: the west is Haryanvi, the east Bhojpuri.
    const lang = areaLanguages(r)[0];
    const seeds = lang === 'haryanvi' ? IN_STATE_ARTISTS.HR : lang === 'bhojpuri' ? IN_STATE_ARTISTS.BR : undefined;
    if (seeds?.length) out.push({ title: `${lang === 'haryanvi' ? 'Haryanvi' : 'Bhojpuri'} hits${city ? ` near ${city}` : ''}`, seeds });
  } else if (r.country === 'IN') {
    const st = IN_STATE_ARTISTS[r.region];
    if (st?.length) out.push({ title: `Popular in ${STATE_TITLE[r.region] ?? 'your state'}`, seeds: st });
  } else if (COUNTRY_ARTISTS[r.country]) {
    out.push({ title: `Popular in ${countryName(r.country)}`, seeds: COUNTRY_ARTISTS[r.country] });
  } else {
    const n = NEIGHBOURHOODS.find((x) => x.codes.split(' ').includes(r.country));
    if (n) out.push({ title: `Popular around ${countryName(r.country)}`, seeds: n.artists });
  }
  return out.slice(0, 2);
}
