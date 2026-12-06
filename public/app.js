// Interface : charge places.json, applique les filtres, propose un lieu au hasard.

const $ = (sel) => document.querySelector(sel);
const STORE_KEY = "ou-on-mange:filters";

const CATEGORIES = [
  { id: "restaurant", label: "Restaurant", match: (t) => t.some((x) => x === "restaurant" || x.endsWith("_restaurant") || x === "meal_takeaway") },
  { id: "bar", label: "Bar", match: (t) => t.some((x) => ["bar", "pub", "wine_bar", "cocktail_bar", "night_club", "bar_and_grill", "brewery"].includes(x)) },
  { id: "cafe", label: "Café", match: (t) => t.some((x) => ["cafe", "coffee_shop", "tea_house"].includes(x)) },
  { id: "sweet", label: "Sucré", match: (t) => t.some((x) => ["bakery", "dessert_shop", "ice_cream_shop", "pastry_shop", "chocolate_shop", "confectionery"].includes(x)) },
];

// Types génériques qui ne disent rien de la cuisine
const GENERIC = new Set(["restaurant", "bar", "cafe", "food", "point_of_interest", "establishment", "store", "meal_takeaway", "meal_delivery", "bar_and_grill"]);

const state = {
  status: "all",
  q: "",
  categories: new Set(),
  cuisine: "",
  prices: new Set(),
  openNow: false,
  near: false,
  radius: 3,
};
let places = [];
let position = null;

// ---------- Préparation des données ----------

function categoryOf(p) {
  const types = [p.primaryType, ...(p.types || [])].filter(Boolean);
  return CATEGORIES.find((c) => c.match(types))?.id ?? "other";
}

function cuisineOf(p) {
  if (p.primaryType && !GENERIC.has(p.primaryType) && p.typeLabel) return p.typeLabel;
  return null;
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

function filtered() {
  const q = normalize(state.q);
  let out = places.filter((p) => {
    if (p.closed) return false;
    if (state.status !== "all" && p.status !== state.status) return false;
    if (q && !normalize(`${p.name} ${p.address} ${p.cuisine ?? ""} ${p.note ?? ""}`).includes(q)) return false;
    if (state.categories.size && !state.categories.has(p.category)) return false;
    if (state.cuisine && p.cuisine !== state.cuisine) return false;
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
  el.querySelector(".sub").textContent = [p.cuisine ?? cat, p.address].filter(Boolean).join(" — ");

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

  el.querySelector(".note").textContent = p.note ?? "";
  const link = el.querySelector(".go");
  if (p.mapsUrl) link.href = p.mapsUrl;
  else link.href = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${p.name} ${p.address ?? ""}`)}`;
  return el;
}

function render() {
  const list = filtered();
  const ul = $("#list");
  ul.replaceChildren(...list.map(card));
  $("#count").textContent = `${list.length} lieu${list.length > 1 ? "x" : ""} sur ${places.length}`;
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
  const current = $("#pick").dataset.id;
  const pool = list.length > 1 ? list.filter((p) => p.id !== current) : list;
  const p = pool[Math.floor(Math.random() * pool.length)];
  const box = $("#pick");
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

// ---------- Contrôles ----------

function setPressed(container, predicate) {
  container.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(predicate(b.dataset.v))));
}

function syncControls() {
  setPressed($("#status"), (v) => v === state.status);
  setPressed($("#categories"), (v) => state.categories.has(v));
  setPressed($("#prices"), (v) => state.prices.has(v));
  $("#search").value = state.q;
  $("#cuisine").value = state.cuisine;
  $("#openNow").checked = state.openNow;
  $("#radius").value = state.radius;
  $("#radiusOut").textContent = `${String(state.radius).replace(".", ",")} km`;
  $("#locate").setAttribute("aria-pressed", String(state.near && !!position));
  $("#rangeWrap").hidden = !(state.near && position);
}

function toggleIn(set, v) {
  set.has(v) ? set.delete(v) : set.add(v);
}

function save() {
  const { near, ...rest } = state;
  localStorage.setItem(STORE_KEY, JSON.stringify({ ...rest, categories: [...state.categories], prices: [...state.prices] }));
}

function restore() {
  try {
    const s = JSON.parse(localStorage.getItem(STORE_KEY));
    if (!s) return;
    Object.assign(state, s, { categories: new Set(s.categories), prices: new Set(s.prices), near: false });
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

function bind() {
  $("#status").addEventListener("click", (e) => {
    const v = e.target.closest("button")?.dataset.v;
    if (v) { state.status = v; syncControls(); render(); }
  });
  $("#categories").addEventListener("click", (e) => {
    const v = e.target.closest("button")?.dataset.v;
    if (v) { toggleIn(state.categories, v); syncControls(); render(); }
  });
  $("#prices").addEventListener("click", (e) => {
    const v = e.target.closest("button")?.dataset.v;
    if (v) { toggleIn(state.prices, v); syncControls(); render(); }
  });
  $("#search").addEventListener("input", (e) => { state.q = e.target.value; render(); });
  $("#cuisine").addEventListener("change", (e) => { state.cuisine = e.target.value; render(); });
  $("#openNow").addEventListener("change", (e) => { state.openNow = e.target.checked; render(); });
  $("#radius").addEventListener("input", (e) => { state.radius = Number(e.target.value); syncControls(); render(); });
  $("#locate").addEventListener("click", locate);
  $("#surprise").addEventListener("click", pickRandom);
  $("#reset").addEventListener("click", () => {
    Object.assign(state, { status: "all", q: "", categories: new Set(), cuisine: "", prices: new Set(), openNow: false, near: false, radius: 3 });
    syncControls();
    render();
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

  places = data.places.map((p) => ({ ...p, category: categoryOf(p), cuisine: cuisineOf(p), distance: null }));

  if (data.generatedAt) {
    const d = new Date(data.generatedAt);
    $("#meta").textContent = `${places.length} lieux · ${data.demo ? "données d'exemple" : `mis à jour le ${d.toLocaleDateString("fr-FR", { day: "numeric", month: "long" })} à ${d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}`}`;
  }

  const present = new Set(places.map((p) => p.category));
  $("#categories").replaceChildren(
    ...CATEGORIES.filter((c) => present.has(c.id)).map((c) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "chip";
      b.dataset.v = c.id;
      b.textContent = c.label;
      return b;
    })
  );

  const cuisines = [...new Set(places.map((p) => p.cuisine).filter(Boolean))].sort((a, b) => a.localeCompare(b, "fr"));
  for (const c of cuisines) $("#cuisine").append(new Option(c, c));

  restore();
  if (state.cuisine && !cuisines.includes(state.cuisine)) state.cuisine = "";
  bind();
  syncControls();
  render();
}

init();
