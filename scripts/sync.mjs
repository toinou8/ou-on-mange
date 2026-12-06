// Synchronise les listes Google Maps partagées et enrichit chaque lieu via l'API Google Places.
//
//   node scripts/sync.mjs           -> synchro normale
//   node scripts/sync.mjs --debug   -> sauvegarde aussi les réponses brutes dans data/debug/
//
// Les listes à suivre sont déclarées dans lists.json.
// La clé API est lue dans la variable d'environnement GOOGLE_PLACES_API_KEY (ou dans le fichier .env).

import { readFile, writeFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { randomBytes } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const LISTS_FILE = path.join(ROOT, "lists.json");
const CACHE_FILE = path.join(ROOT, "data", "places-cache.json");
const OUTPUT_FILE = path.join(ROOT, "public", "places.json");
const DEBUG = process.argv.includes("--debug");

if (existsSync(path.join(ROOT, ".env"))) process.loadEnvFile(path.join(ROOT, ".env"));
const API_KEY = process.env.GOOGLE_PLACES_API_KEY;

const SHORTLINK_UA = "Mozilla/5.0"; // un UA complet fait renvoyer une page JS au lieu d'une redirection
const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

// ---------------------------------------------------------------------------
// 1. Lecture d'une liste Google Maps partagée (endpoint non officiel)
// ---------------------------------------------------------------------------

async function resolveListId(url) {
  let finalUrl = url;
  if (!/placelists\/list\/|!2s/.test(url)) {
    const res = await fetch(url, { headers: { "User-Agent": SHORTLINK_UA }, redirect: "follow" });
    finalUrl = res.url;
  }
  const decoded = decodeURIComponent(finalUrl);
  const id =
    decoded.match(/\/placelists\/list\/(-?[\w-]+)/)?.[1] ?? decoded.match(/!2s(-?[\w-]+)!/)?.[1];
  const token = decoded.match(/[?&]token=([\w-]+)/)?.[1];
  if (!id) throw new Error(`Impossible de trouver l'identifiant de liste dans ${finalUrl}`);
  return { id, token };
}

async function fetchList(url) {
  const { id, token } = await resolveListId(url);
  let listPage = `https://www.google.com/maps/placelists/list/${id}`;
  if (token) listPage += `?token=${token}`;
  const session = randomBytes(12).toString("base64url");
  const pb =
    `!2e2!3e2!4i500!6m3!1s${session}!15i204459!28e2` +
    `!13s${encodeURIComponent(listPage)}!16b1`;
  const apiUrl = `https://www.google.com/maps/preview/entitylist/getlist?authuser=0&hl=fr&gl=fr&pb=${pb}`;

  const res = await fetch(apiUrl, { headers: { "User-Agent": BROWSER_UA } });
  if (!res.ok) throw new Error(`Google a répondu ${res.status} pour la liste ${id}`);
  let text = await res.text();
  if (text.startsWith(")]}'")) text = text.slice(4);

  if (DEBUG) {
    await mkdir(path.join(ROOT, "data", "debug"), { recursive: true });
    await writeFile(path.join(ROOT, "data", "debug", `list-${id}.json`), text);
  }

  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error(
      `Réponse illisible pour la liste ${id}. La liste est-elle bien partagée par lien ("Toute personne disposant du lien") ?`
    );
  }
  const title = data?.[0]?.[4] ?? null;
  const rawPlaces = data?.[0]?.[8] ?? [];
  return { id, title, places: rawPlaces.map(parsePlace).filter((p) => p.name) };
}

function parsePlace(p) {
  const info = p?.[1] ?? [];
  const latlng = info[5];
  const cid = Array.isArray(info[6]) ? info[6] : null;
  return {
    name: p?.[2] ?? null,
    address: info[4] ?? null,
    lat: Array.isArray(latlng) ? latlng[2] : null,
    lng: Array.isArray(latlng) ? latlng[3] : null,
    cid: cid ? `${cid[0]}:${cid[1]}` : null,
    note: typeof p?.[3] === "string" && p[3].trim() ? p[3].trim() : null,
  };
}

// Le CID (2e nombre, entier 64 bits signé) donne un lien Maps stable : maps.google.com/?cid=<non signé>
function cidToMapsUrl(cid) {
  try {
    const n = BigInt.asUintN(64, BigInt(cid.split(":")[1]));
    return `https://maps.google.com/?cid=${n.toString(10)}`;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// 2. Enrichissement via l'API Places (New) — Text Search, mis en cache
// ---------------------------------------------------------------------------

// Infos pratiques (booléens) utilisées par les filtres de l'app
const FEATURE_FIELDS = [
  "servesVegetarianFood",
  "servesBreakfast",
  "servesBrunch",
  "servesLunch",
  "servesDinner",
  "servesCocktails",
  "servesWine",
  "servesBeer",
  "servesDessert",
  "servesCoffee",
  "outdoorSeating",
  "reservable",
  "goodForGroups",
  "goodForChildren",
  "takeout",
  "delivery",
  "allowsDogs",
  "liveMusic",
];

// À incrémenter quand on demande de nouveaux champs : les lieux en cache sont alors re-enrichis
const CACHE_VERSION = 2;

const FIELD_MASK = [
  "places.id",
  "places.displayName",
  "places.formattedAddress",
  "places.location",
  "places.types",
  "places.primaryType",
  "places.primaryTypeDisplayName",
  "places.priceLevel",
  "places.priceRange",
  "places.rating",
  "places.userRatingCount",
  "places.googleMapsUri",
  "places.regularOpeningHours",
  "places.businessStatus",
  "places.postalAddress",
  ...FEATURE_FIELDS.map((f) => `places.${f}`),
].join(",");

async function enrich(place) {
  const body = {
    textQuery: [place.name, place.address].filter(Boolean).join(", "),
    languageCode: "fr",
    maxResultCount: 1,
  };
  if (place.lat != null && place.lng != null) {
    body.locationBias = { circle: { center: { latitude: place.lat, longitude: place.lng }, radius: 300 } };
  }
  const res = await fetch("https://places.googleapis.com/v1/places:searchText", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": API_KEY,
      "X-Goog-FieldMask": FIELD_MASK,
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`Places API ${res.status}: ${await res.text()}`);
  const json = await res.json();
  const g = json.places?.[0];
  if (!g) return { notFound: true, v: CACHE_VERSION, fetchedAt: new Date().toISOString() };
  const features = {};
  for (const f of FEATURE_FIELDS) if (typeof g[f] === "boolean") features[f] = g[f];
  return {
    v: CACHE_VERSION,
    formattedAddress: g.formattedAddress ?? null,
    postalCode: g.postalAddress?.postalCode ?? null,
    locality: g.postalAddress?.locality ?? null,
    features,
    placeId: g.id,
    types: g.types ?? [],
    primaryType: g.primaryType ?? null,
    typeLabel: g.primaryTypeDisplayName?.text ?? null,
    priceLevel: priceLevelToNumber(g.priceLevel),
    priceRange: g.priceRange ?? null,
    rating: g.rating ?? null,
    ratingCount: g.userRatingCount ?? null,
    mapsUrl: g.googleMapsUri ?? null,
    hours: g.regularOpeningHours?.periods ?? null,
    weekdayText: g.regularOpeningHours?.weekdayDescriptions ?? null,
    businessStatus: g.businessStatus ?? null,
    lat: g.location?.latitude ?? null,
    lng: g.location?.longitude ?? null,
    fetchedAt: new Date().toISOString(),
  };
}

function priceLevelToNumber(level) {
  return (
    {
      PRICE_LEVEL_FREE: 0,
      PRICE_LEVEL_INEXPENSIVE: 1,
      PRICE_LEVEL_MODERATE: 2,
      PRICE_LEVEL_EXPENSIVE: 3,
      PRICE_LEVEL_VERY_EXPENSIVE: 4,
    }[level] ?? null
  );
}

// ---------------------------------------------------------------------------
// 3. Fusion et écriture
// ---------------------------------------------------------------------------

async function readJson(file, fallback) {
  try {
    return JSON.parse(await readFile(file, "utf8"));
  } catch {
    return fallback;
  }
}

const REFRESH_AFTER_DAYS = 60; // les infos Places (horaires, note) sont rafraîchies tous les 2 mois

async function main() {
  const config = await readJson(LISTS_FILE, null);
  if (config?.lists) config.lists = config.lists.filter((l) => /^https?:\/\//.test(l.url ?? ""));
  if (!config?.lists?.length) {
    console.error("Aucune liste dans lists.json. Ajoute au moins un lien de liste partagée.");
    process.exit(1);
  }
  if (!API_KEY) console.warn("⚠  GOOGLE_PLACES_API_KEY absente : pas d'enrichissement (cuisine, prix, horaires).");

  const cache = await readJson(CACHE_FILE, {});
  const merged = new Map();
  const listSummaries = [];
  let failures = 0;

  for (const list of config.lists) {
    try {
      const result = await fetchList(list.url);
      const name = list.name || result.title || result.id;
      console.log(`✓ ${name} : ${result.places.length} lieux`);
      listSummaries.push({ name, status: list.status, count: result.places.length });
      for (const p of result.places) {
        const key = p.cid ?? `${p.name}|${p.address}`;
        const existing = merged.get(key);
        if (existing) {
          existing.lists.push(name);
          if (list.status === "tried") existing.status = "tried";
          existing.note ??= p.note;
        } else {
          merged.set(key, { key, ...p, status: list.status, lists: [name] });
        }
      }
    } catch (err) {
      failures++;
      console.error(`✗ ${list.name || list.url} : ${err.message}`);
    }
  }

  if (failures === config.lists.length) {
    console.error("Aucune liste n'a pu être lue : places.json n'est pas modifié.");
    process.exit(1);
  }

  let calls = 0;
  let pending = 0;
  let quotaHit = false;
  const now = Date.now();
  // Priorité : jamais enrichis, puis ancienne version du cache, puis infos trop vieilles
  const priority = (c) =>
    !c ? 0 : (c.v ?? 1) < CACHE_VERSION ? 1 : now - Date.parse(c.fetchedAt) > REFRESH_AFTER_DAYS * 86400e3 ? 2 : 3;
  const queue = [...merged.values()]
    .map((place) => ({ place, prio: priority(cache[place.key]) }))
    .filter((x) => x.prio < 3)
    .sort((a, b) => a.prio - b.prio);
  for (const { place } of queue) {
    if (!API_KEY) break;
    if (quotaHit) { pending++; continue; }
    try {
      cache[place.key] = await enrich(place);
      calls++;
    } catch (err) {
      if (err.message.includes(" 429")) {
        quotaHit = true;
        pending++;
      } else {
        console.error(`  Places API a échoué pour « ${place.name} » : ${err.message.slice(0, 200)}`);
      }
    }
  }
  if (calls) console.log(`  ${calls} lieu(x) enrichi(s) via l'API Places`);
  if (quotaHit) console.warn(`  Quota Places atteint : ${pending} lieu(x) restant(s), complétés à la prochaine synchro.`);

  const places = [...merged.values()].map((p) => {
    const e = cache[p.key] ?? {};
    return {
      id: p.key,
      name: p.name,
      address: p.address || e.formattedAddress || null,
      postalCode: e.postalCode ?? p.address?.match(/\b(\d{5})\b/)?.[1] ?? null,
      locality: e.locality ?? p.address?.match(/\d{5}\s+([^,]+)$/)?.[1]?.trim() ?? null,
      note: p.note,
      status: p.status,
      lists: p.lists,
      lat: p.lat ?? e.lat ?? null,
      lng: p.lng ?? e.lng ?? null,
      mapsUrl: e.mapsUrl ?? (p.cid ? cidToMapsUrl(p.cid) : null),
      types: e.types ?? [],
      primaryType: e.primaryType ?? null,
      typeLabel: e.typeLabel ?? null,
      priceLevel: e.priceLevel ?? null,
      priceRange: e.priceRange ?? null,
      rating: e.rating ?? null,
      ratingCount: e.ratingCount ?? null,
      hours: e.hours ?? null,
      weekdayText: e.weekdayText ?? null,
      features: e.features ?? {},
      closed: e.businessStatus === "CLOSED_PERMANENTLY",
    };
  });

  await mkdir(path.dirname(CACHE_FILE), { recursive: true });
  await writeFile(CACHE_FILE, JSON.stringify(cache, null, 2));
  await writeFile(
    OUTPUT_FILE,
    JSON.stringify({ generatedAt: new Date().toISOString(), lists: listSummaries, places }, null, 2)
  );
  console.log(`→ ${places.length} lieux écrits dans public/places.json`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
