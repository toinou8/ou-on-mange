// Interface : charge places.json, applique les filtres, propose un lieu au hasard.

const $ = (sel) => document.querySelector(sel);
const STORE_KEY = "ou-on-mange:filters:v2";

// ---------- Référentiels ----------

const CATEGORIES = [
  { id: "restaurant", label: "Restaurant", match: (t) => t.some((x) => x === "restaurant" || x.endsWith("_restaurant") || x === "meal_takeaway" || x === "bistro") },
  { id: "bar", label: "Bar", match: (t) => t.some((x) => ["bar", "pub", "wine_bar", "cocktail_bar", "lounge_bar", "night_club", "bar_and_grill", "brewery"].includes(x)) },
  { id: "cafe", label: "Café", match: (t) => t.some((x) => ["cafe", "coffee_shop", "coffee_stand", "coffee_roastery", "tea_house"].includes(x)) },
  { id: "sweet", label: "Sucré", match: (t) => t.some((x) => ["bakery", "dessert_shop", "ice_cream_shop", "pastry_shop", "chocolate_shop", "confectionery"].includes(x)) },
];

const GROUPS = ["France", "Europe", "Asie", "Méditerranée & Orient", "Amériques", "Afrique", "Autres"];

// type Google -> [libellé, groupe]
const CUISINES = {
  french_restaurant: ["Française", "France"],
  bistro: ["Bistrot", "France"],
  brasserie: ["Brasserie", "France"],
  creperie: ["Crêperie", "France"],
  italian_restaurant: ["Italienne", "Europe"],
  pizza_restaurant: ["Pizza", "Europe"],
  spanish_restaurant: ["Espagnole", "Europe"],
  tapas_restaurant: ["Tapas", "Europe"],
  portuguese_restaurant: ["Portugaise", "Europe"],
  german_restaurant: ["Allemande", "Europe"],
  british_restaurant: ["Britannique", "Europe"],
  japanese_restaurant: ["Japonaise", "Asie"],
  sushi_restaurant: ["Sushi", "Asie"],
  ramen_restaurant: ["Ramen", "Asie"],
  japanese_izakaya_restaurant: ["Izakaya", "Asie"],
  chinese_restaurant: ["Chinoise", "Asie"],
  cantonese_restaurant: ["Cantonaise", "Asie"],
  dim_sum_restaurant: ["Dim sum", "Asie"],
  hot_pot_restaurant: ["Hot pot", "Asie"],
  chinese_noodle_restaurant: ["Nouilles", "Asie"],
  noodle_shop: ["Nouilles", "Asie"],
  taiwanese_restaurant: ["Taïwanaise", "Asie"],
  korean_restaurant: ["Coréenne", "Asie"],
  korean_barbecue_restaurant: ["Barbecue coréen", "Asie"],
  thai_restaurant: ["Thaïe", "Asie"],
  vietnamese_restaurant: ["Vietnamienne", "Asie"],
  cambodian_restaurant: ["Cambodgienne", "Asie"],
  indian_restaurant: ["Indienne", "Asie"],
  pakistani_restaurant: ["Pakistanaise", "Asie"],
  tibetan_restaurant: ["Tibétaine", "Asie"],
  nepalese_restaurant: ["Népalaise", "Asie"],
  indonesian_restaurant: ["Indonésienne", "Asie"],
  filipino_restaurant: ["Philippine", "Asie"],
  asian_restaurant: ["Asiatique", "Asie"],
  asian_fusion_restaurant: ["Fusion asiatique", "Asie"],
  mediterranean_restaurant: ["Méditerranéenne", "Méditerranée & Orient"],
  greek_restaurant: ["Grecque", "Méditerranée & Orient"],
  lebanese_restaurant: ["Libanaise", "Méditerranée & Orient"],
  turkish_restaurant: ["Turque", "Méditerranée & Orient"],
  middle_eastern_restaurant: ["Moyen-Orient", "Méditerranée & Orient"],
  israeli_restaurant: ["Israélienne", "Méditerranée & Orient"],
  persian_restaurant: ["Persane", "Méditerranée & Orient"],
  kebab_shop: ["Kebab", "Méditerranée & Orient"],
  falafel_restaurant: ["Falafel", "Méditerranée & Orient"],
  american_restaurant: ["Américaine", "Amériques"],
  hamburger_restaurant: ["Burgers", "Amériques"],
  mexican_restaurant: ["Mexicaine", "Amériques"],
  taco_restaurant: ["Tacos", "Amériques"],
  latin_american_restaurant: ["Latino", "Amériques"],
  brazilian_restaurant: ["Brésilienne", "Amériques"],
  peruvian_restaurant: ["Péruvienne", "Amériques"],
  african_restaurant: ["Africaine", "Afrique"],
  moroccan_restaurant: ["Marocaine", "Afrique"],
  ethiopian_restaurant: ["Éthiopienne", "Afrique"],
  seafood_restaurant: ["Fruits de mer", "Autres"],
  steak_house: ["Viande / grill", "Autres"],
  barbecue_restaurant: ["Barbecue", "Autres"],
  fusion_restaurant: ["Fusion", "Autres"],
  australian_restaurant: ["Australienne", "Autres"],
  sandwich_shop: ["Sandwichs", "Autres"],
  fast_food_restaurant: ["Fast-food", "Autres"],
  brunch_restaurant: ["Brunch", "Autres"],
  dessert_restaurant: ["Desserts", "Autres"],
};
// Types trop vagues pour être une cuisine
const NOT_CUISINE = new Set(["restaurant", "european_restaurant", "family_restaurant", "fine_dining_restaurant", "breakfast_restaurant", "vegetarian_restaurant", "vegan_restaurant", "halal_restaurant"]);

const has = (p, ...types) => types.some((t) => p.types.includes(t) || p.primaryType === t);
const f = (p, key) => p.features?.[key] === true;

const DIETS = [
  { id: "veggie", label: "🥦 Végétarien", test: (p) => has(p, "vegetarian_restaurant", "vegan_restaurant") || f(p, "servesVegetarianFood") },
  { id: "vegan", label: "🌱 Vegan", test: (p) => has(p, "vegan_restaurant") },
  { id: "halal", label: "Halal", test: (p) => has(p, "halal_restaurant") },
];

const MOMENTS = [
  { id: "breakfast", label: "☕ Petit-déj", test: (p) => has(p, "breakfast_restaurant") || f(p, "servesBreakfast") },
  { id: "brunch", label: "🥞 Brunch", test: (p) => has(p, "brunch_restaurant") || f(p, "servesBrunch") },
  { id: "lunch", label: "Déjeuner", test: (p) => f(p, "servesLunch") },
  { id: "dinner", label: "Dîner", test: (p) => f(p, "servesDinner") },
  { id: "drinks", label: "🍷 Apéro", test: (p) => has(p, "bar", "pub", "wine_bar", "cocktail_bar", "lounge_bar", "brewery") || f(p, "servesCocktails") || f(p, "servesWine") || f(p, "servesBeer") },
  { id: "dessert", label: "🍰 Goûter / dessert", test: (p) => has(p, "dessert_restaurant", "dessert_shop", "bakery", "pastry_shop", "ice_cream_shop", "confectionery", "chocolate_shop") || f(p, "servesDessert") },
];

const OPTIONS = [
  { id: "terrace", label: "☀️ Terrasse", test: (p) => f(p, "outdoorSeating") },
  { id: "booking", label: "Réservable", test: (p) => f(p, "reservable") },
  { id: "groups", label: "👥 Groupes", test: (p) => f(p, "goodForGroups") },
  { id: "kids", label: "Enfants", test: (p) => f(p, "goodForChildren") },
  { id: "takeout", label: "À emporter", test: (p) => has(p, "meal_takeaway") || f(p, "takeout") },
  { id: "delivery", label: "Livraison", test: (p) => has(p, "meal_delivery", "food_delivery") || f(p, "delivery") },
  { id: "dogs", label: "🐕 Chiens acceptés", test: (p) => f(p, "allowsDogs") },
  { id: "music", label: "🎵 Musique live", test: (p) => has(p, "live_music_venue") || f(p, "liveMusic") },
];

const DEFAULT_STATE = () => ({
  status: "all",
  q: "",
  categories: new Set(),
  cuisines: new Set(),
  diets: new Set(),
  moments: new Set(),
  options: new Set(),
  minRating: 0,
  area: "",
  prices: new Set(),
  openNow: false,
  near: false,
  radius: 3,
});
const SETS = ["categories", "cuisines", "diets", "moments", "options", "prices"];

const state = DEFAULT_STATE();
let places = [];
let position = null;

// ---------- Préparation des données ----------

function categoryOf(p) {
  const types = [p.primaryType, ...(p.types || [])].filter(Boolean);
  return CATEGORIES.find((c) => c.match(types))?.id ?? "other";
}

function pretty(type) {
  const s = type.replace(/_restaurant$/, "").replace(/_/g, " ");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

// Toutes les cuisines d'un lieu (un ramen est à la fois "Ramen" et "Japonaise")
function cuisinesOf(p) {
  const out = new Map();
  for (const t of new Set([p.primaryType, ...p.types].filter(Boolean))) {
    if (NOT_CUISINE.has(t)) continue;
    if (CUISINES[t]) out.set(CUISINES[t][0], CUISINES[t][1]);
    else if (t.endsWith("_restaurant")) out.set(t === p.primaryType && p.typeLabel ? p.typeLabel : pretty(t), "Autres");
  }
  return out; // libellé -> groupe
}

function areaOf(p) {
  const cp = p.postalCode;
  if (cp && /^75\d{3}$/.test(cp)) {
    const n = Number(cp.slice(3));
    if (n >= 1 && n <= 20) return `Paris ${n}${n === 1 ? "er" : "e"}`;
  }
  return p.locality || null;
}

function normalize(s) {
  return (s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
}

// ---------- Horaires ----------

// periods : [{ open: {day, hour, minute}, close?: {day, hour, minute} }], day 0 = dimanche
function isOpenNow(p, date = new Date()) {
  if (!p.hours?.length) return null;
  const WEEK = 7 * 1440;
  const now = date.getDay() * 1440 + date.getHours() * 60 + date.getMinutes();
  for (const { open, close } of p.hours) {
    if (!close) return true; // ouvert 24h/24
    const o = open.day * 1440 + open.hour * 60 + (open.minute || 0);
    let c = close.day * 1440 + close.hour * 60 + (close.minute || 0);
    if (c <= o) c += WEEK;
    if ((now >= o && now < c) || (now + WEEK >= o && now + WEEK < c)) return true;
  }
  return false;
}

// ---------- Distance ----------

function distanceKm(a, b) {
  const R = 6371, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

function formatDistance(km) {
  return km < 1 ? `${Math.round(km * 1000 / 10) * 10} m` : `${km.toFixed(km < 10 ? 1 : 0).replace(".", ",")} km`;
}

// ---------- Filtrage ----------

const everyIn = (set, list, p) => [...set].every((id) => list.find((x) => x.id === id)?.test(p));

function filtered() {
  const q = normalize(state.q);
  let out = places.filter((p) => {
    if (p.closed) return false;
    if (state.status !== "all" && p.status !== state.status) return false;
    if (q && !normalize(`${p.name} ${p.address} ${[...p.cuisines.keys()].join(" ")} ${p.typeLabel ?? ""} ${p.area ?? ""} ${p.note ?? ""}`).includes(q)) return false;
    if (state.categories.size && !state.categories.has(p.category)) return false;
    if (state.cuisines.size && ![...p.cuisines.keys()].some((c) => state.cuisines.has(c))) return false;
    if (!everyIn(state.diets, DIETS, p)) return false;
    if (!everyIn(state.moments, MOMENTS, p)) return false;
    if (!everyIn(state.options, OPTIONS, p)) return false;
    if (state.minRating && !(p.rating >= state.minRating)) return false;
    if (state.area && p.area !== state.area) return false;
    if (state.prices.size && !state.prices.has(String(p.priceLevel))) return false;
    if (state.openNow && isOpenNow(p) === false) return false;
    if (state.near && position) {
      if (p.distance == null || p.distance > state.radius) return false;
    }
    return true;
  });
  if (state.near && position) out.sort((a, b) => a.distance - b.distance);
  else out.sort((a, b) => a.name.localeCompare(b.name, "fr"));
  return out;
}

// ---------- Rendu ----------

function card(p) {
  const el = $("#cardTpl").content.firstElementChild.cloneNode(true);
  el.querySelector(".name").textContent = p.name;
  const badge = el.querySelector(".badge");
  badge.textContent = p.status === "tried" ? "Déjà testé" : "À tester";
  badge.classList.add(p.status);

  const cat = CATEGORIES.find((c) => c.id === p.category)?.label;
  const kind = p.cuisines.size ? [...p.cuisines.keys()].slice(0, 3).join(", ") : p.typeLabel ?? cat;
  el.querySelector(".sub").textContent = [kind, p.area ?? p.address].filter(Boolean).join(" — ");

  const facts = el.querySelector(".facts");
  const add = (text, cls) => {
    const s = document.createElement("span");
    s.textContent = text;
    if (cls) s.className = cls;
    facts.append(s);
  };
  if (p.priceLevel) add("€".repeat(p.priceLevel));
  if (p.rating) add(`★ ${p.rating.toFixed(1).replace(".", ",")}${p.ratingCount ? ` (${p.ratingCount})` : ""}`);
  const open = isOpenNow(p);
  if (open === true) add("Ouvert", "open");
  if (open === false) add("Fermé", "closed");
  if (p.distance != null && position) add(formatDistance(p.distance));
  if (!facts.childElementCount) facts.remove();

  const tags = el.querySelector(".tags");
  for (const x of [...DIETS, ...OPTIONS.slice(0, 3)]) {
    if (x.test(p)) {
      const t = document.createElement("span");
      t.className = "tag";
      t.textContent = x.label;
      tags.append(t);
    }
  }
  if (!tags.childElementCount) tags.remove();

  el.querySelector(".note").textContent = p.note ?? "";
  const link = el.querySelector(".go");
  link.href = p.mapsUrl ?? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${p.name} ${p.address ?? ""}`)}`;
  return el;
}

function render() {
  const list = filtered();
  const ul = $("#list");
  ul.replaceChildren(...list.map(card));
  $("#count").textContent = `${list.length} lieu${list.length > 1 ? "x" : ""} sur ${places.filter((p) => !p.closed).length}`;
  if (!list.length) {
    const li = document.createElement("li");
    li.className = "empty";
    li.textContent = places.length ? "Aucun lieu ne correspond. Élargis les filtres ?" : "Aucun lieu pour l'instant : lance la synchronisation.";
    ul.append(li);
  }
  $("#surprise").disabled = !list.length;
  save();
}

function pickRandom() {
  const list = filtered();
  if (!list.length) return;
  const box = $("#pick");
  const current = box.dataset.id;
  const pool = list.length > 1 ? list.filter((p) => p.id !== current) : list;
  const p = pool[Math.floor(Math.random() * pool.length)];
  box.dataset.id = p.id;
  const head = document.createElement("div");
  head.className = "pick-title";
  head.innerHTML = `<span>🎲 Ce soir, pourquoi pas…</span>`;
  const close = document.createElement("button");
  close.type = "button";
  close.textContent = "Fermer";
  close.onclick = () => { box.hidden = true; delete box.dataset.id; };
  head.append(close);
  box.replaceChildren(head, card(p));
  box.hidden = false;
  box.style.animation = "none";
  void box.offsetWidth;
  box.style.animation = "";
  box.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

// ---------- Construction des filtres ----------

function chip(value, label, count) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "chip";
  b.dataset.v = value;
  b.textContent = label;
  if (count != null) {
    const n = document.createElement("span");
    n.className = "n";
    n.textContent = count;
    b.append(n);
  }
  return b;
}

function buildChips(container, defs) {
  const open = places.filter((p) => !p.closed);
  container.replaceChildren(
    ...defs
      .map((d) => ({ d, n: open.filter(d.test).length }))
      .filter(({ n }) => n > 0)
      .map(({ d, n }) => chip(d.id, d.label, n))
  );
  container.closest(".group").hidden = !container.childElementCount;
}

function buildFilters() {
  const open = places.filter((p) => !p.closed);
  const present = new Set(open.map((p) => p.category));
  $("#categories").replaceChildren(...CATEGORIES.filter((c) => present.has(c.id)).map((c) => chip(c.id, c.label)));

  // Cuisines groupées par région, triées par nombre de lieux
  const counts = new Map(); // libellé -> {group, n}
  for (const p of open) {
    for (const [label, group] of p.cuisines) {
      const c = counts.get(label) ?? { group, n: 0 };
      c.n++;
      counts.set(label, c);
    }
  }
  const box = $("#cuisines");
  box.replaceChildren();
  for (const g of GROUPS) {
    const items = [...counts].filter(([, c]) => c.group === g).sort((a, b) => b[1].n - a[1].n || a[0].localeCompare(b[0], "fr"));
    if (!items.length) continue;
    const div = document.createElement("div");
    div.className = "group";
    const h = document.createElement("h3");
    h.textContent = g;
    const chips = document.createElement("div");
    chips.className = "chips";
    chips.append(...items.map(([label, c]) => chip(label, label, c.n)));
    div.append(h, chips);
    box.append(div);
  }

  buildChips($("#diets"), DIETS);
  buildChips($("#moments"), MOMENTS);
  buildChips($("#options"), OPTIONS);

  const areas = new Map();
  for (const p of open) if (p.area) areas.set(p.area, (areas.get(p.area) ?? 0) + 1);
  const sorted = [...areas].sort((a, b) => {
    const pa = a[0].startsWith("Paris "), pb = b[0].startsWith("Paris ");
    if (pa && pb) return parseInt(a[0].slice(6)) - parseInt(b[0].slice(6));
    return pa ? -1 : pb ? 1 : a[0].localeCompare(b[0], "fr");
  });
  for (const [a, n] of sorted) $("#area").append(new Option(`${a} (${n})`, a));
}

// ---------- Contrôles ----------

function setPressed(container, predicate) {
  container.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(predicate(b.dataset.v))));
}

function setPill(el, n) {
  el.hidden = !n;
  el.textContent = n;
}

function syncControls() {
  setPressed($("#status"), (v) => v === state.status);
  setPressed($("#categories"), (v) => state.categories.has(v));
  setPressed($("#cuisines"), (v) => state.cuisines.has(v));
  setPressed($("#diets"), (v) => state.diets.has(v));
  setPressed($("#moments"), (v) => state.moments.has(v));
  setPressed($("#options"), (v) => state.options.has(v));
  setPressed($("#ratings"), (v) => Number(v) === state.minRating);
  setPressed($("#prices"), (v) => state.prices.has(v));
  $("#search").value = state.q;
  $("#area").value = state.area;
  $("#openNow").checked = state.openNow;
  $("#radius").value = state.radius;
  $("#radiusOut").textContent = `${String(state.radius).replace(".", ",")} km`;
  $("#locate").setAttribute("aria-pressed", String(state.near && !!position));
  $("#rangeWrap").hidden = !(state.near && position);
  setPill($("#cuisineCount"), state.cuisines.size);
  setPill($("#moreCount"), state.diets.size + state.moments.size + state.options.size + (state.minRating ? 1 : 0) + (state.area ? 1 : 0));
}

function save() {
  const out = { ...state };
  delete out.near;
  for (const k of SETS) out[k] = [...state[k]];
  localStorage.setItem(STORE_KEY, JSON.stringify(out));
}

function restore() {
  try {
    const s = JSON.parse(localStorage.getItem(STORE_KEY));
    if (!s) return;
    Object.assign(state, s, { near: false });
    for (const k of SETS) state[k] = new Set(s[k] ?? []);
  } catch {}
}

function locate() {
  if (state.near) {
    state.near = false;
    syncControls();
    return render();
  }
  if (!navigator.geolocation) return alert("La géolocalisation n'est pas disponible sur cet appareil.");
  $("#locate").textContent = "📍 Localisation…";
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      position = { lat: pos.coords.latitude, lng: pos.coords.longitude };
      for (const p of places) p.distance = p.lat != null ? distanceKm(position, p) : null;
      state.near = true;
      $("#locate").textContent = "📍 Près de moi";
      syncControls();
      render();
    },
    (err) => {
      $("#locate").textContent = "📍 Près de moi";
      alert(`Impossible d'obtenir ta position (${err.message}).`);
    },
    { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
  );
}

function update() {
  syncControls();
  render();
}

function bindToggle(sel, key) {
  $(sel).addEventListener("click", (e) => {
    const v = e.target.closest("button")?.dataset.v;
    if (!v) return;
    state[key].has(v) ? state[key].delete(v) : state[key].add(v);
    update();
  });
}

function bind() {
  $("#status").addEventListener("click", (e) => {
    const v = e.target.closest("button")?.dataset.v;
    if (v) { state.status = v; update(); }
  });
  bindToggle("#categories", "categories");
  bindToggle("#cuisines", "cuisines");
  bindToggle("#diets", "diets");
  bindToggle("#moments", "moments");
  bindToggle("#options", "options");
  bindToggle("#prices", "prices");
  $("#ratings").addEventListener("click", (e) => {
    const v = e.target.closest("button")?.dataset.v;
    if (v != null) { state.minRating = Number(v); update(); }
  });
  $("#search").addEventListener("input", (e) => { state.q = e.target.value; render(); });
  $("#area").addEventListener("change", (e) => { state.area = e.target.value; update(); });
  $("#openNow").addEventListener("change", (e) => { state.openNow = e.target.checked; render(); });
  $("#radius").addEventListener("input", (e) => { state.radius = Number(e.target.value); update(); });
  $("#locate").addEventListener("click", locate);
  $("#surprise").addEventListener("click", pickRandom);
  $("#reset").addEventListener("click", () => {
    Object.assign(state, DEFAULT_STATE());
    update();
  });
}

// ---------- Démarrage ----------

async function init() {
  let data;
  try {
    const res = await fetch(`places.json?t=${Date.now()}`);
    data = await res.json();
  } catch {
    $("#meta").textContent = "places.json introuvable : lance « npm run sync ».";
    data = { places: [] };
  }

  places = data.places.map((p) => {
    const q = { ...p, types: p.types ?? [], features: p.features ?? {}, distance: null };
    q.category = categoryOf(q);
    q.cuisines = cuisinesOf(q);
    q.area = areaOf(q);
    return q;
  });

  if (data.generatedAt) {
    const d = new Date(data.generatedAt);
    const visible = places.filter((p) => !p.closed).length;
    $("#meta").textContent = `${visible} lieux · ${data.demo ? "données d'exemple" : `mis à jour le ${d.toLocaleDateString("fr-FR", { day: "numeric", month: "long" })} à ${d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}`}`;
  }

  buildFilters();
  restore();
  if (state.area && ![...$("#area").options].some((o) => o.value === state.area)) state.area = "";
  bind();
  update();
}

init();
