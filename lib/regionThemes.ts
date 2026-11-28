import {
  CITY_ARTISTS, COUNTRY_ARTISTS, DEVOTIONAL_ARTISTS, GURBANI_ARTISTS, IN_STATE_ARTISTS,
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

export type Theme = { title: string; seeds: string[] };
type Where = { country: string; region: string; city?: string } | null;

/** Pilgrimage towns in India, where devotional music is what the area plays. */
const PILGRIM_CITIES = new Set([
  'varanasi', 'haridwar', 'rishikesh', 'mathura', 'vrindavan', 'ayodhya', 'ujjain', 'tirupati',
  'shirdi', 'puri', 'dwarka', 'katra', 'nashik', 'pushkar', 'somnath', 'rameswaram', 'madurai',
]);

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
  if (r.country === 'IN' && key === 'amritsar' && GURBANI_ARTISTS.length) {
    out.push({ title: 'Gurbani & shabad in Amritsar', seeds: GURBANI_ARTISTS });
  } else if (r.country === 'IN' && PILGRIM_CITIES.has(key) && DEVOTIONAL_ARTISTS.length) {
    out.push({ title: `Devotional in ${city}`, seeds: DEVOTIONAL_ARTISTS });
  } else if (CITY_ARTISTS[key]) {
    out.push({ title: `Sounds of ${title(key)}`, seeds: CITY_ARTISTS[key] });
  }
  if (r.country === 'IN') {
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
