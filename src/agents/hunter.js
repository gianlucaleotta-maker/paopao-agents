import 'dotenv/config';
import { db } from '../lib/clients.js';
import { scoreLead } from '../lib/scoring.js';

// ─── HUNTER ──────────────────────────────────────────────────
// Trova locali (pub/bar/bistrot/ristoranti) in una città e li salva come lead.
// Usa Google Places se c'è la chiave, altrimenti OpenStreetMap/Overpass (gratis).

const PLACES_KEY = process.env.GOOGLE_PLACES_API_KEY;

// --- Fonte gratuita: OpenStreetMap via Overpass API ---
async function fromOSM(city, radius) {
  // 1) geocoding città con Nominatim
  const geo = await fetch(
    `https://nominatim.openstreetmap.org/search?city=${encodeURIComponent(city)}&country=Italy&format=json&limit=1`,
    { headers: { 'User-Agent': 'PaoPaoAgents/0.1 (commerciale@paopaokombucha.it)' } }
  ).then(r => r.json());
  if (!geo.length) throw new Error(`Città non trovata: ${city}`);
  const { lat, lon } = geo[0];

  // 2) query Overpass: bar, pub, cafe, restaurant nel raggio
  const q = `[out:json][timeout:25];
    (
      node["amenity"~"bar|pub|cafe|restaurant"](around:${radius},${lat},${lon});
      way["amenity"~"bar|pub|cafe|restaurant"](around:${radius},${lat},${lon});
    );
    out center 60;`;
  const res = await fetch('https://overpass-api.de/api/interpreter', {
    method: 'POST',
    headers: {
      'User-Agent': 'PaoPaoAgents/0.1 (commerciale@paopaokombucha.it)',
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({ data: q }).toString(),
  });
  if (!res.ok) {
    throw new Error(`Overpass HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
  }
  const data = await res.json();

  return (data.elements || []).map(el => ({
    source: 'osm',
    external_id: String(el.id),
    name: el.tags?.name || '(senza nome)',
    category: el.tags?.amenity,
    address: [el.tags?.['addr:street'], el.tags?.['addr:housenumber']].filter(Boolean).join(' ') || null,
    city,
    lat: el.lat || el.center?.lat,
    lng: el.lon || el.center?.lon,
    phone: el.tags?.phone || el.tags?.['contact:phone'] || null,
    website: el.tags?.website || el.tags?.['contact:website'] || null,
    email: el.tags?.email || el.tags?.['contact:email'] || null,
    rating: null,
  })).filter(l => l.name !== '(senza nome)');
}

// --- Fonte a consumo: Google Places (Text Search) ---
async function fromPlaces(city, radius) {
  const out = [];
  for (const kind of ['bar', 'pub', 'bistrot', 'caffetteria bio']) {
    const r = await fetch('https://places.googleapis.com/v1/places:searchText', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': PLACES_KEY,
        'X-Goog-FieldMask':
          'places.id,places.displayName,places.formattedAddress,places.location,places.rating,places.websiteUri,places.nationalPhoneNumber,places.primaryType',
      },
      body: JSON.stringify({ textQuery: `${kind} a ${city}`, maxResultCount: 20 }),
    }).then(r => r.json());
    for (const p of r.places || []) {
      out.push({
        source: 'google_places', external_id: p.id,
        name: p.displayName?.text, category: p.primaryType || kind,
        address: p.formattedAddress, city,
        lat: p.location?.latitude, lng: p.location?.longitude,
        phone: p.nationalPhoneNumber || null, website: p.websiteUri || null,
        email: null, rating: p.rating || null,
      });
    }
  }
  return out;
}

export async function hunt({ city, radius = 5000 }) {
  console.log(`HUNTER: cerco locali a ${city} (raggio ${radius}m)...`);
  const raw = PLACES_KEY ? await fromPlaces(city, radius) : await fromOSM(city, radius);
  console.log(`  trovati ${raw.length} locali grezzi`);

  let saved = 0;
  for (const lead of raw) {
    const { fit_score, fit_reasons } = scoreLead(lead);
    const { error } = await db.from('leads').upsert(
      { ...lead, channel: 'b2b', fit_score, fit_reasons, status: 'new' },
      { onConflict: 'source,external_id', ignoreDuplicates: false }
    );
    if (!error) saved++;
  }
  console.log(`  salvati/aggiornati ${saved} lead in Supabase`);
  return saved;
}

// CLI: npm run hunter -- --city "Milano" --radius 5000
if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const city = args[args.indexOf('--city') + 1] || 'Milano';
  const radius = parseInt(args[args.indexOf('--radius') + 1] || '5000', 10);
  hunt({ city, radius }).then(() => process.exit(0)).catch(e => { console.error(e); process.exit(1); });
}
