/*
  Anonieme websitestatistieken. Ontvangt kleine meldingen van js/meten.js en telt ze op in Upstash.

  Privacy (AVG):
  - Er worden alleen tellers per dag bewaard, zoals "aanmelden bekeken: 12". Geen losse bezoeken,
    geen IP-adres, geen browser-gegevens, geen cookies, geen bezoekers-ID.
  - Herkomst wordt alleen als domeinnaam opgeslagen (bijv. "linkedin"), het land alleen als landcode.
  - Tellers worden na 400 dagen automatisch gewist.
  Bekijken: /beheer → Statistieken.
*/
const K = require("./_lib/kern");

const BEWAAR_SECONDEN = 400 * 24 * 3600;
const MAX_PER_DAG = 60000; // beschermt het gratis Upstash-tegoed tegen spam
const PAGINAS = new Set(["/", "/aanmelden", "/privacy"]);
const LIVE_MS = 5 * 60 * 1000; // "nu op de site" = actief in de laatste 5 minuten
const BOTS = /bot|crawl|spider|slurp|headless|lighthouse|pingdom|uptime|monitor|preview|facebookexternalhit|whatsapp|curl|wget|python|node-fetch|axios|go-http|java\//i;

// Telt alle velden in één keer op en werkt de live-lijst bij (één Upstash-opdracht per melding).
// Live: een lijst "wie is er nu", met per open pagina een willekeurige code die alleen in het geheugen
// van die pagina bestaat (niet in een cookie of opslag) en na 5 minuten stilte vanzelf verdwijnt.
// ARGV: 1 bewaartijd, 2 max per dag, 3 nu (ms), 4 live-code|pagina, 5 live-actie (+ of -), 6.. velden
const SCRIPT = `
local n = redis.call('HINCRBY', KEYS[1], '_meldingen', 1)
if n == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
if n > tonumber(ARGV[2]) then return 0 end
local nu = tonumber(ARGV[3])
if ARGV[4] ~= '' then
  if ARGV[5] == '-' then redis.call('ZREM', KEYS[2], ARGV[4]) else redis.call('ZADD', KEYS[2], nu, ARGV[4]) end
  redis.call('ZREMRANGEBYSCORE', KEYS[2], 0, nu - ${LIVE_MS})
  redis.call('EXPIRE', KEYS[2], 900)
end
for i = 6, #ARGV do redis.call('HINCRBY', KEYS[1], ARGV[i], 1) end
return 1`;

const woord = (v, max = 30) => (/^[a-z0-9-]{1,40}$/.test(String(v || "")) ? String(v).slice(0, max) : "");

function pagina(p) {
  let s = String(p || "/").toLowerCase().split(/[?#]/)[0].replace(/\.html$/, "").replace(/\/index$/, "/");
  if (s.length > 1) s = s.replace(/\/+$/, "");
  return PAGINAS.has(s) ? s : "/overig";
}

// Alleen de naam van de bron, nooit het volledige adres.
function bron(ref) {
  let host = "";
  try { host = new URL(String(ref || "")).hostname.toLowerCase(); } catch { return ""; }
  host = host.replace(/^(www|m|l|lm|mobile)\./, "");
  if (!host || /(^|\.)tacticalreset\.nl$/.test(host)) return "";
  if (/(^|\.)google\.[a-z.]+$/.test(host) || host === "com.google.android.googlequicksearchbox") return "google";
  if (/(^|\.)bing\.com$/.test(host)) return "bing";
  if (/(^|\.)duckduckgo\.com$/.test(host)) return "duckduckgo";
  if (/(^|\.)(linkedin\.com|lnkd\.in)$/.test(host) || host === "com.linkedin.android") return "linkedin";
  if (/(^|\.)instagram\.com$/.test(host)) return "instagram";
  if (/(^|\.)(facebook\.com|fb\.com|fb\.me)$/.test(host)) return "facebook";
  if (/(^|\.)(t\.co|x\.com|twitter\.com)$/.test(host)) return "x";
  if (host === "com.google.android.gm" || host === "mail.google.com") return "gmail";
  if (/(^|\.)(outlook\.(live|office)\.com|outlook\.com)$/.test(host)) return "outlook";
  if (/(^|\.)chatgpt\.com$/.test(host) || /(^|\.)openai\.com$/.test(host)) return "chatgpt";
  return /^[a-z0-9.-]{3,60}$/.test(host) ? host : "overig";
}

function velden(b, req) {
  const p = pagina(b.p);
  const uit = [];
  if (b.t === "puls") return uit; // alleen live bijwerken
  if (b.t === "start") {
    const uur = K.uurNu();
    uit.push("pv", `pv|${p}`, `uurpv|${uur}`);
    const br = bron(b.ref);
    if (b.nieuw || br) {
      // Binnenkomst van buiten de site = een bezoek.
      uit.push("bezoek", `uur|${uur}`, `binnen|${p}`, `bron|${br || "direct"}`);
      const campagne = String(b.utm || "").toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 40);
      if (campagne) uit.push(`utm|${campagne}`);
      const land = String(req.headers["x-vercel-ip-country"] || "");
      uit.push(`land|${/^[A-Z]{2}$/.test(land) ? land : "??"}`);
      uit.push(`apparaat|${{ m: "mobiel", t: "tablet", d: "computer" }[b.a] || "onbekend"}`);
    }
    return uit;
  }
  // Wat er op de pagina gebeurde
  for (const n of [25, 50, 75, 100]) if (Array.isArray(b.scroll) && b.scroll.includes(n)) uit.push(`scroll|${p}|${n}`);
  for (const s of (Array.isArray(b.sec) ? b.sec : []).slice(0, 20)) { const w = woord(s); if (w) uit.push(`sectie|${p}|${w}`); }
  for (const k of (Array.isArray(b.klik) ? b.klik : []).slice(0, 10)) {
    const [doel, plek] = String(k).split("@");
    const d = woord(doel, 20), pl = woord(plek, 30) || "pagina";
    if (d) uit.push(`klik|${d}|${pl}|${p}`);
  }
  if (b.door) uit.push(`door|${p}`);
  const f = b.form || {};
  if (f.gezien) uit.push("form|gezien");
  if (f.gestart) uit.push("form|gestart");
  for (const n of [1, 2, 3, 4, 5]) if (Array.isArray(f.stap) && f.stap.includes(n)) uit.push(`form|stap|${n}`);
  for (const n of [1, 2, 3, 4, 5]) if (Array.isArray(f.vast) && f.vast.includes(n)) uit.push(`form|vast|${n}`);
  if (f.verstuurd) uit.push("form|verstuurd");
  if (f.fout) uit.push("form|fout");
  return uit;
}

// Meldingen die de browser stuurt terwijl een pagina sluit, hebben soms geen Origin/Referer.
// Daarom: weigeren als de browser zegt dat het van een andere site komt, anders accepteren.
function vanEigenSite(req) {
  const sfs = req.headers["sec-fetch-site"];
  if (sfs) return sfs === "same-origin";
  const herkomst = req.headers.origin && req.headers.origin !== "null" ? req.headers.origin : req.headers.referer || "";
  if (!herkomst) return true;
  try { return new URL(herkomst).host === req.headers.host; } catch { return false; }
}

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).end();
  try {
    // Alleen echte bezoeken op de live site, vanaf onze eigen pagina's, geen bots.
    if (process.env.VERCEL_ENV !== "production" && !process.env.METEN_OVERAL) return res.status(204).end();
    if (!vanEigenSite(req) || BOTS.test(String(req.headers["user-agent"] || ""))) return res.status(204).end();
    const raw = typeof req.body === "string" ? req.body : JSON.stringify(req.body || {});
    if (raw.length > 4000) return res.status(413).end();
    const b = K.leesBody({ body: raw });
    const lijst = velden(b, req);
    const code = /^[a-f0-9]{12}$/.test(String(b.id || "")) ? `${b.id}|${pagina(b.p)}` : "";
    if (lijst.length || code) {
      await K.redis("EVAL", SCRIPT, 2, `stat:${K.vandaag()}`, "live", BEWAAR_SECONDEN, MAX_PER_DAG, Date.now(),
        code, b.weg ? "-" : "+", ...lijst.slice(0, 60));
    }
    return res.status(204).end();
  } catch (e) {
    console.error(e);
    return res.status(204).end();
  }
};

module.exports.velden = velden; // voor tests
module.exports.LIVE_MS = LIVE_MS;
