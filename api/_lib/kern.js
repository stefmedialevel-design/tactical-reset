/*
  Gedeelde hulpfuncties voor de klantpagina (/k/...) en het beheer (/beheer).
  Bestanden in api/_lib worden door Vercel niet als losse URL gepubliceerd.

  Opslag: Upstash Redis, gratis plan, regio Frankfurt (console.upstash.com).
  In Vercel: UPSTASH_REDIS_REST_URL en UPSTASH_REDIS_REST_TOKEN (KV_REST_API_* werkt ook).
*/
const crypto = require("crypto");

const REDIS_URL = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || "";
const REDIS_TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || "";

async function redis(...cmd) {
  if (!REDIS_URL || !REDIS_TOKEN) throw new Error("Opslag niet ingesteld (KV_REST_API_URL / KV_REST_API_TOKEN ontbreken)");
  const r = await fetch(REDIS_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${REDIS_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify(cmd.map(String)),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok || data.error) throw new Error("Opslag: " + (data.error || r.status));
  return data.result;
}

/* ---------- Klantgegevens ---------- */
// klant:<id>            JSON met alle gegevens
// klant:<id>:factuur    de factuur-PDF (base64)
// link:<token>          id van de klant bij deze geheime link
// klanten               set met alle klant-id's

const nieuwToken = () => crypto.randomBytes(24).toString("base64url"); // 192 bits, niet te raden
const nieuwId = () => crypto.randomBytes(8).toString("hex");
const geldigToken = (t) => typeof t === "string" && /^[A-Za-z0-9_-]{32}$/.test(t);

async function klantOpId(id) {
  if (!/^[a-f0-9]{16}$/.test(String(id))) return null;
  const s = await redis("GET", `klant:${id}`);
  return s ? JSON.parse(s) : null;
}
async function klantOpToken(token) {
  if (!geldigToken(token)) return null;
  const id = await redis("GET", `link:${token}`);
  return id ? klantOpId(id) : null;
}
async function bewaarKlant(k) {
  k.gewijzigd = new Date().toISOString();
  await redis("SET", `klant:${k.id}`, JSON.stringify(k));
}

const STANDAARD_PAKLIJST = [
  "Paspoort of ID-kaart",
  "Sportkleding voor elke dag",
  "Hardloop- of sportschoenen",
  "Stevige wandelschoenen",
  "Zwemkleding",
  "Warme laag voor de vroege ochtend",
  "Laptop en oplader",
  "Pet en zonnebrand",
  "Waterfles",
  "Medicijnen die je gebruikt",
].join("\n");

/* ---------- Datums (Spaanse en Nederlandse tijd zijn gelijk) ---------- */
const TZ = "Europe/Madrid";
function vandaag() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}
// Uur van nu in Nederlandse/Spaanse tijd, als "00" t/m "23"
function uurNu() {
  return new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", hourCycle: "h23" }).format(new Date()).slice(0, 2);
}
const geldigeDatum = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d || "");
function datumLang(d) {
  if (!geldigeDatum(d)) return "";
  return new Intl.DateTimeFormat("nl-NL", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date(d + "T12:00:00Z"));
}
function datumKort(d) {
  if (!geldigeDatum(d)) return "";
  return new Intl.DateTimeFormat("nl-NL", { timeZone: "UTC", day: "numeric", month: "long" }).format(new Date(d + "T12:00:00Z"));
}
// voorbereiding → reset → nazorg, automatisch op basis van de data
function fase(k) {
  const nu = vandaag();
  if (geldigeDatum(k.vertrek) && nu > k.vertrek) return "nazorg";
  if (geldigeDatum(k.aankomst) && nu >= k.aankomst) return "reset";
  return "voorbereiding";
}

/* ---------- Beheer: inloggen ---------- */
const WACHTWOORD = process.env.BEHEER_WACHTWOORD || "";
const SESSIE_UREN = 12;

function teken(waarde) {
  return crypto.createHmac("sha256", "beheer-sessie:" + WACHTWOORD).update(waarde).digest("base64url");
}
function gelijk(a, b) {
  const x = crypto.createHash("sha256").update(String(a)).digest();
  const y = crypto.createHash("sha256").update(String(b)).digest();
  return crypto.timingSafeEqual(x, y);
}
function maakSessie() {
  const tot = String(Date.now() + SESSIE_UREN * 3600 * 1000);
  return `${tot}.${teken(tot)}`;
}
function cookies(req) {
  const uit = {};
  for (const deel of String(req.headers.cookie || "").split(";")) {
    const i = deel.indexOf("=");
    if (i > 0) uit[deel.slice(0, i).trim()] = decodeURIComponent(deel.slice(i + 1).trim());
  }
  return uit;
}
function ingelogd(req) {
  if (WACHTWOORD.length < 12) return false;
  const s = cookies(req).tr_beheer || "";
  const [tot, sig] = s.split(".");
  if (!tot || !sig || !gelijk(sig, teken(tot))) return false;
  return Number(tot) > Date.now();
}
const SESSIE_COOKIE = (waarde, maxAge) =>
  `tr_beheer=${waarde}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`;

// Alleen verzoeken vanaf onze eigen pagina's. Moderne browsers sturen Sec-Fetch-Site mee;
// let op: door Referrer-Policy no-referrer kan Origin "null" zijn, dus daar vertrouwen we niet op alleen.
function zelfdeSite(req) {
  const sfs = req.headers["sec-fetch-site"];
  if (sfs) return sfs === "same-origin";
  const herkomst = req.headers.origin && req.headers.origin !== "null" ? req.headers.origin : req.headers.referer || "";
  try { return new URL(herkomst).host === req.headers.host; } catch { return false; }
}
const ip = (req) => String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "onbekend";

/* ---------- Diversen ---------- */
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const tekst = (v, max = 200) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const leesBody = (req) => (typeof req.body === "string" ? (() => { try { return JSON.parse(req.body); } catch { return {}; } })() : req.body || {});

function priveHeaders(res) {
  res.setHeader("Cache-Control", "no-store, private");
  res.setHeader("X-Robots-Tag", "noindex, nofollow, noarchive");
}

/* ---------- Vluchtgegevens (vult de klant zelf in) ---------- */
const VLUCHT_VELDEN = ["heenNr", "heenDatum", "heenTijd", "terugNr", "terugDatum", "terugTijd"];
function schoneVlucht(b, door) {
  const v = { door };
  for (const veld of VLUCHT_VELDEN) {
    const w = String(b?.[veld] ?? "").trim();
    if (veld.endsWith("Nr")) v[veld] = tekst(w, 12).toUpperCase();
    else if (veld.endsWith("Datum")) v[veld] = geldigeDatum(w) ? w : "";
    else v[veld] = /^\d{2}:\d{2}$/.test(w) ? w : "";
  }
  return v;
}
const vluchtCompleet = (v) => !!(v && v.heenNr && v.heenDatum && v.heenTijd);

const CONTACT = {
  naam: "Stephen Franzen",
  email: process.env.CONTACT_EMAIL || "stephen@tacticalreset.nl",
  telefoon: process.env.CONTACT_TELEFOON || "+31 6 22 41 30 14",
};

module.exports = {
  redis, nieuwToken, nieuwId, geldigToken, klantOpId, klantOpToken, bewaarKlant, STANDAARD_PAKLIJST,
  vandaag, uurNu, geldigeDatum, datumLang, datumKort, fase,
  WACHTWOORD, gelijk, maakSessie, ingelogd, SESSIE_COOKIE, SESSIE_UREN, zelfdeSite, ip,
  esc, tekst, leesBody, priveHeaders, CONTACT, VLUCHT_VELDEN, schoneVlucht, vluchtCompleet,
};
