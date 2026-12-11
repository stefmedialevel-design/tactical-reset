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
// Langere tekst met alinea's (motivatie, samenvatting): regeleinden blijven, de rest wordt opgeschoond.
const langeTekst = (v, max = 1000) => String(v ?? "").replace(/\r\n?/g, "\n").replace(/[^\S\n]+/g, " ").replace(/\n{3,}/g, "\n\n").trim().slice(0, max);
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


/* ---------- Onderdelen per klant (aan/uit in beheer) ---------- */
// Volgorde = volgorde op de pagina van de klant. Klanten van vóór deze schakelaars houden wat ze al zagen.
const ONDERDELEN = {
  gegevens: { naam: "Jouw gegevens", uitleg: "Naam, e-mail en telefoon, die de klant zelf kan controleren en aanpassen.", standaard: true },
  intake: { naam: "Intake", uitleg: "Je intakevragen met de antwoorden. De klant ziet ze zodra je ze deelt.", standaard: true },
  periode: { naam: "Periode kiezen", uitleg: "De klant kiest zelf een van je periodes. Aankomst en vertrek worden dan automatisch ingevuld.", standaard: false },
  sportkeuring: { naam: "Sportkeuring", uitleg: "De klant downloadt je brief, mailt je het advies en meldt dat in zijn portaal. Jij zet hem op akkoord.", standaard: false },
  paklijst: { naam: "Paklijst", uitleg: "Afvinklijst op de pagina, ook te downloaden als PDF.", standaard: true },
  factuur: { naam: "Factuur", uitleg: "Factuurgegevens invullen, online betalen en de PDF downloaden.", standaard: true },
  vlucht: { naam: "Vluchtgegevens", uitleg: "De klant vult zelf zijn heen- en terugvlucht in. Jij ziet ze hier en in je klantenlijst.", standaard: true },
  nazorg: { naam: "Nazorgsessies", uitleg: "De 3 sessies na de reset, zodra je ze hebt ingepland.", standaard: true },
};
function onderdelen(k) {
  const o = (k && k.onderdelen) || {};
  return Object.fromEntries(Object.entries(ONDERDELEN).map(([n, d]) => [n, typeof o[n] === "boolean" ? o[n] : d.standaard]));
}

/* ---------- Periodes (inschrijfmodule) ---------- */
// periodes  JSON-lijst [{id, start, eind, plekken, notitie}]
// De periodes van 2027. Zolang Stephen in beheer niets opslaat, gelden deze.
const STANDAARD_PERIODES = [
  ["2027-03-01", "2027-03-09"], ["2027-03-31", "2027-04-08"], ["2027-04-15", "2027-04-23"], ["2027-05-19", "2027-05-27"],
  ["2027-09-10", "2027-09-18"], ["2027-10-15", "2027-10-23"], ["2027-11-08", "2027-11-16"], ["2027-11-18", "2027-11-26"],
].map(([start, eind], i) => ({ id: "a027000" + (i + 1), start, eind, plekken: 0, notitie: "" }));
async function leesPeriodes() {
  const s = await redis("GET", "periodes");
  if (s == null) return STANDAARD_PERIODES.map((p) => ({ ...p }));
  try { return (JSON.parse(s || "[]") || []).filter((p) => p && p.id); } catch { return []; }
}
function schonePeriodes(lijst) {
  return (Array.isArray(lijst) ? lijst : []).slice(0, 60).map((p) => ({
    id: /^[a-f0-9]{8}$/.test(p.id || "") ? p.id : crypto.randomBytes(4).toString("hex"),
    start: geldigeDatum(p.start) ? p.start : "",
    eind: geldigeDatum(p.eind) ? p.eind : "",
    plekken: Math.max(0, Math.min(99, parseInt(p.plekken, 10) || 0)),
    notitie: tekst(p.notitie, 80),
  })).filter((p) => p.start && p.eind && p.eind >= p.start).sort((a, b) => a.start.localeCompare(b.start));
}
// Hoeveel klanten per periode hebben gekozen (optioneel zonder één klant, voor wie zelf wisselt)
function bezetting(klanten, behalve) {
  const tel = {};
  klanten.forEach((k) => { if (k.id !== behalve && k.periode?.id) tel[k.periode.id] = (tel[k.periode.id] || 0) + 1; });
  return tel;
}
async function alleKlanten() {
  const ids = (await redis("SMEMBERS", "klanten")) || [];
  return (await Promise.all(ids.map(klantOpId))).filter(Boolean);
}

/* ---------- Aanmeldingen (kopie van het aanmeldformulier op de website) ---------- */
// aanmelding:<id>   JSON {id, ontvangen, status, velden:{...}, antwoorden:[[vraag, antwoord]], intake:{datum,tijd,waar}}
// aanmeldingen      set met alle id's
const AANMELDING_DAGEN_AFGEWEZEN = 30;
async function aanmeldingOpId(id) {
  if (!/^[a-f0-9]{16}$/.test(String(id))) return null;
  const s = await redis("GET", `aanmelding:${id}`);
  return s ? JSON.parse(s) : null;
}
// Velden die we los bewaren; de rest zijn de antwoorden op de vragen.
const AANMELD_LOS = { Voornaam: "voornaam", Achternaam: "achternaam", email: "email", Telefoon: "telefoon", Functie: "functie", Bedrijf: "bedrijf", Leeftijd: "leeftijd" };
const AANMELD_NEGEER = new Set(["_gotcha", "_subject", "Privacy akkoord"]);
// [[naam, waarde], ...] uit het formulier → aanmelding, of null als voornaam of e-mail ontbreekt
function maakAanmelding(paren, ontvangen) {
  const velden = {}, antwoorden = [];
  for (const paar of (Array.isArray(paren) ? paren : []).slice(0, 80)) {
    if (!Array.isArray(paar)) continue;
    const naam = tekst(paar[0], 80), waarde = String(paar[1] ?? "").trim().slice(0, 2000);
    if (!naam || !waarde || AANMELD_NEGEER.has(naam)) continue;
    if (AANMELD_LOS[naam]) { velden[AANMELD_LOS[naam]] = tekst(waarde, naam === "email" ? 254 : 120); continue; }
    // Meerdere vinkjes bij dezelfde vraag samenvoegen
    const vraag = naam.replace(/^\d+\.\s*/, "");
    const bestaand = antwoorden.find((a) => a[0] === vraag);
    if (bestaand) bestaand[1] += "\n" + waarde; else antwoorden.push([vraag, waarde]);
  }
  if (!velden.voornaam || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(velden.email || "")) return null;
  velden.telefoon = schoonTelefoon(velden.telefoon);
  return { id: nieuwId(), ontvangen: ontvangen || new Date().toISOString(), status: "nieuw", velden, antwoorden: antwoorden.slice(0, 40) };
}
async function bewaarAanmelding(a, ttlDagen) {
  a.gewijzigd = new Date().toISOString();
  if (ttlDagen) await redis("SET", `aanmelding:${a.id}`, JSON.stringify(a), "EX", ttlDagen * 86400);
  else await redis("SET", `aanmelding:${a.id}`, JSON.stringify(a));
}
async function alleAanmeldingen() {
  const ids = (await redis("SMEMBERS", "aanmeldingen")) || [];
  const lijst = await Promise.all(ids.map(aanmeldingOpId));
  const weg = ids.filter((_, i) => !lijst[i]); // verlopen (afgewezen na 30 dagen)
  if (weg.length) await redis("SREM", "aanmeldingen", ...weg);
  return lijst.filter(Boolean).sort((a, b) => String(b.ontvangen).localeCompare(String(a.ontvangen)));
}
const schoonTelefoon = (v) => tekst(v, 30).replace(/[^\d+ ()-]/g, "");

/* ---------- Sportkeuring en intakevragen ---------- */
// Sportkeuring: open → verstuurd (klant meldt dat het advies gemaild is) → akkoord (Stephen)
function keuringStatus(k) {
  const s = k && k.sportkeuring;
  if (!s) return "open";
  if (["open", "verstuurd", "akkoord"].includes(s.status)) return s.status;
  return s.ontvangen ? "akkoord" : "open"; // oud veld
}
const STANDAARD_INTAKEVRAGEN = [
  "Wat is de belangrijkste reden dat je nu meedoet?",
  "Wat moet er na de RESET anders zijn, op het werk en thuis?",
  "Hoe ziet je werkweek eruit (uren, druk, reizen)?",
  "Hoe slaap je, en hoeveel uur gemiddeld?",
  "Hoe beweeg en sport je nu?",
  "Fysieke aandachtspunten waar ik rekening mee moet houden (geen medische details)",
  "Eten, drinken en alcohol op een gewone dag",
  "Wie zijn belangrijk voor je tijdens dit traject?",
  "Wat verwacht je van mij als begeleider?",
  "Doelen en afspraken voor de week",
];
function schoneIntakevragen(lijst) {
  return (Array.isArray(lijst) ? lijst : Object.values(lijst || {})).slice(0, 30)
    .map((v) => ({ vraag: tekst(v && v.vraag, 200), antwoord: langeTekst(v && v.antwoord, 2000) }))
    .filter((v) => v.vraag);
}

module.exports = {
  keuringStatus, STANDAARD_INTAKEVRAGEN, schoneIntakevragen,
  langeTekst,
  aanmeldingOpId, bewaarAanmelding, maakAanmelding, alleAanmeldingen, AANMELDING_DAGEN_AFGEWEZEN, schoonTelefoon,
  ONDERDELEN, onderdelen, leesPeriodes, schonePeriodes, bezetting, alleKlanten,
  redis, nieuwToken, nieuwId, geldigToken, klantOpId, klantOpToken, bewaarKlant, STANDAARD_PAKLIJST,
  vandaag, uurNu, geldigeDatum, datumLang, datumKort, fase,
  WACHTWOORD, gelijk, maakSessie, ingelogd, SESSIE_COOKIE, SESSIE_UREN, zelfdeSite, ip,
  esc, tekst, leesBody, priveHeaders, CONTACT, VLUCHT_VELDEN, schoneVlucht, vluchtCompleet,
};
