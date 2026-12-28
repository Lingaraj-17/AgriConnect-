const axios = require('axios');

// Canonical [lat, lng] coordinates for Karnataka districts/towns and Indian agricultural hubs
const PLACE_COORDS = {
  // Karnataka districts & towns
  chikkamagaluru: [13.3161, 75.7720],
  shivamogga: [13.9299, 75.5681],
  mandya: [12.5244, 76.8958],
  mysuru: [12.2958, 76.6394],
  hubballi: [15.3647, 75.1240],
  dharwad: [15.4589, 75.0078],
  belagavi: [15.8497, 74.4977],
  bengaluru: [12.9716, 77.5946],
  hassan: [13.0033, 76.1004],
  tumakuru: [13.3379, 77.1173],
  davanagere: [14.4644, 75.9218],
  chitradurga: [14.2251, 76.3980],
  ballari: [15.1394, 76.9214],
  vijayanagara: [15.2689, 76.3909],
  mangaluru: [12.9141, 74.8560],
  udupi: [13.3409, 74.7421],
  kodagu: [12.4244, 75.7382],
  chamarajanagar: [11.9261, 76.9437],
  ramanagara: [12.7150, 77.2813],
  kolar: [13.1362, 78.1291],
  chikkaballapur: [13.4355, 77.7315],
  karwar: [14.8136, 74.1297],
  haveri: [14.7951, 75.3991],
  gadag: [15.4315, 75.6355],
  bagalkot: [16.1691, 75.6615],
  vijayapura: [16.8302, 75.7100],
  kalaburagi: [17.3297, 76.8343],
  bidar: [17.9104, 77.5199],
  raichur: [16.2120, 77.3439],
  koppal: [15.3505, 76.1548],
  yadgir: [16.7702, 77.1376],
  sagar: [14.1670, 75.0290],
  bhadravati: [13.8485, 75.7050],
  tarikere: [13.7091, 75.8141],
  kadur: [13.5535, 76.0124],
  mudigere: [13.1367, 75.6406],
  sringeri: [13.4198, 75.2567],
  koppa: [13.5356, 75.3586],
  belur: [13.1656, 75.8656],
  sakleshpur: [12.9442, 75.7866],
  maddur: [12.5842, 77.0439],
  pandavapura: [12.4950, 76.6680],
  srirangapatna: [12.4237, 76.6829],
  nanjangud: [12.1200, 76.6800],
  hunsur: [12.3065, 76.2869],
  tiptur: [13.2564, 76.4783],
  ranebennur: [14.6203, 75.6221],
  sirsi: [14.6196, 74.8354],
  gokak: [16.1695, 74.8239],

  // Other major Indian cities & agricultural hubs
  pune: [18.5204, 73.8567],
  nashik: [19.9975, 73.7898],
  ludhiana: [30.9010, 75.8573],
  indore: [22.7196, 75.8577],
  mumbai: [19.0760, 72.8777],
  ahmedabad: [23.0225, 72.5714],
  delhi: [28.6139, 77.2090],
  kolkata: [22.5726, 88.3639],
  hyderabad: [17.3850, 78.4867],
  jaipur: [26.9124, 75.7873],
  amritsar: [31.6340, 74.8723],
  nagpur: [21.1458, 79.0882],
  surat: [21.1702, 72.8311],
  chennai: [13.0827, 80.2707],
  patna: [25.5941, 85.1376],
  lucknow: [26.8467, 80.9462],
  chandigarh: [30.7333, 76.7794],
  bhopal: [23.2599, 77.4126],
  coimbatore: [11.0168, 76.9558],
  kochi: [9.9312, 76.2673],
  visakhapatnam: [17.6868, 83.2185],
  vijayawada: [16.5062, 80.6480],
  madurai: [9.9252, 78.1198],
  vadodara: [22.3072, 73.1812],
  solapur: [17.6599, 75.9064],
  kolhapur: [16.7050, 74.2433],
};

const ALIASES = {
  chikamagaluru: 'chikkamagaluru',
  chikmagalur: 'chikkamagaluru',
  chikkamagalur: 'chikkamagaluru',
  ckikkamagalur: 'chikkamagaluru',
  chikkamagalurn: 'chikkamagaluru',
  shimoga: 'shivamogga',
  shimogga: 'shivamogga',
  manday: 'mandya',
  mysore: 'mysuru',
  mysure: 'mysuru',
  hubli: 'hubballi',
  huballi: 'hubballi',
  belgaum: 'belagavi',
  belgam: 'belagavi',
  bangalore: 'bengaluru',
  bengalooru: 'bengaluru',
  tumkur: 'tumakuru',
  bellary: 'ballari',
  hospet: 'vijayanagara',
  hosapete: 'vijayanagara',
  mangalore: 'mangaluru',
  dakshinakannada: 'mangaluru',
  madikeri: 'kodagu',
  coorg: 'kodagu',
  chikkaballapura: 'chikkaballapur',
  uttarakannada: 'karwar',
  bagalkote: 'bagalkot',
  bijapur: 'vijayapura',
  gulbarga: 'kalaburagi',
  davanagere: 'davanagere',
  davangere: 'davanagere',
};

const STATE_CENTERS = {
  karnataka: [14.5204, 75.7224],
  maharashtra: [19.7515, 75.7139],
  punjab: [31.1471, 75.3412],
  madhyapradesh: [22.9734, 78.6569],
  tamilnadu: [11.1271, 78.6569],
  kerala: [10.8505, 76.2711],
  andhrapradesh: [15.9129, 79.7400],
  telangana: [18.1124, 79.0193],
  gujarat: [22.2587, 71.1924],
  rajasthan: [27.0238, 74.2179],
};

const geocodeCache = new Map();

function cleanKey(str) {
  return String(str || '')
    .toLowerCase()
    .split(',')[0]
    .replace(/[^a-z]/g, '');
}

function editDistance(a, b) {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      dp[i][j] = a[i - 1] === b[j - 1]
        ? dp[i - 1][j - 1]
        : 1 + Math.min(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1]);
    }
  }
  return dp[a.length][b.length];
}

/**
 * Synchronously resolve [lat, lng] for a city/state from local lookup and typo-tolerant matching.
 */
function resolveLocalCoords(city, state = '') {
  const key = cleanKey(city);
  if (key) {
    const canonical = ALIASES[key] || key;
    if (PLACE_COORDS[canonical]) return PLACE_COORDS[canonical];

    // Tolerate minor spelling typos (e.g. "chikkamagalurn")
    if (key.length >= 5) {
      const candidates = [...Object.keys(PLACE_COORDS), ...Object.keys(ALIASES)];
      let bestMatch = null;
      let bestDist = 3;
      for (const cand of candidates) {
        if (Math.abs(cand.length - key.length) > 2) continue;
        const d = editDistance(key, cand);
        if (d < bestDist) {
          bestDist = d;
          bestMatch = ALIASES[cand] || cand;
        }
      }
      if (bestMatch && PLACE_COORDS[bestMatch]) return PLACE_COORDS[bestMatch];
    }
  }

  const stateKey = cleanKey(state);
  if (stateKey && STATE_CENTERS[stateKey]) return STATE_CENTERS[stateKey];

  return null;
}

/**
 * Resolve [lat, lng] using local lookup first, then Nominatim geocoding for unlisted cities.
 */
async function resolveCityCoords(city, state = '') {
  const local = resolveLocalCoords(city, state);
  if (local) return local;

  const query = [city, state, 'India'].filter(Boolean).join(', ').trim();
  if (!query) return [14.5204, 75.7224];

  if (geocodeCache.has(query.toLowerCase())) {
    return geocodeCache.get(query.toLowerCase());
  }

  try {
    const { data } = await axios.get('https://nominatim.openstreetmap.org/search', {
      params: { q: query, format: 'json', limit: 1, countrycodes: 'in' },
      headers: { 'User-Agent': 'AgriConnect-Platform/1.0' },
      timeout: 2500,
    });
    if (Array.isArray(data) && data[0]?.lat && data[0]?.lon) {
      const coords = [parseFloat(data[0].lat), parseFloat(data[0].lon)];
      geocodeCache.set(query.toLowerCase(), coords);
      return coords;
    }
  } catch {
    // Offline or rate-limited: fall back to state/regional center
  }

  return STATE_CENTERS[cleanKey(state)] || [14.5204, 75.7224];
}

function isPlaceholderPune(coords, city) {
  if (!Array.isArray(coords) || coords.length < 2) return true;
  const isDefaultPune = Math.abs(coords[0] - 73.8567) < 0.0005 && Math.abs(coords[1] - 18.5204) < 0.0005;
  return isDefaultPune && cleanKey(city) !== 'pune';
}

module.exports = {
  PLACE_COORDS,
  resolveLocalCoords,
  resolveCityCoords,
  isPlaceholderPune,
};
