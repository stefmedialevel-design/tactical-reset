/*
  Backup van alle klantgegevens in Upstash: klanten, links, eigen factuur-PDF's, factuurtellers en periodes.
  Het bestand is versleuteld met AES-256-GCM. De sleutel komt uit de Vercel-variabele BACKUP_SLEUTEL
  (minimaal 24 tekens). Zonder die sleutel is een backup onleesbaar, dus bewaar hem ook in je wachtwoordmanager.
  Andere gegevens in dezelfde database (bijv. inlogpogingen) worden niet meegenomen of aangeraakt.
*/
const crypto = require("crypto");
const zlib = require("zlib");

const SLEUTEL = process.env.BACKUP_SLEUTEL || "";
const FORMAAT = "tactical-reset-backup";
const PATRONEN = ["klant:*", "link:*", "factuurteller:*", "periodes", "aanmelding:*"];
const SETS = ["klanten", "aanmeldingen"];

const ingesteld = () => SLEUTEL.length >= 24;

async function alleSleutels(K, patroon) {
  const uit = new Set();
  let cursor = "0";
  do {
    const [volgende, lijst] = await K.redis("SCAN", cursor, "MATCH", patroon, "COUNT", 500);
    (lijst || []).forEach((s) => uit.add(s));
    cursor = String(volgende);
  } while (cursor !== "0");
  return [...uit];
}

async function maakDump(K) {
  const strings = {};
  for (const p of PATRONEN) {
    const sleutels = await alleSleutels(K, p);
    const waarden = await Promise.all(sleutels.map((s) => K.redis("GET", s)));
    sleutels.forEach((s, i) => { if (waarden[i] != null) strings[s] = waarden[i]; });
  }
  const sets = {};
  for (const s of SETS) sets[s] = (await K.redis("SMEMBERS", s)) || [];
  return { gemaakt: new Date().toISOString(), strings, sets };
}

const afgeleid = (zout) => crypto.scryptSync(SLEUTEL, zout, 32);

function versleutel(dump) {
  if (!ingesteld()) throw new Error("Backup: stel eerst BACKUP_SLEUTEL in (minimaal 24 tekens) in Vercel.");
  const zout = crypto.randomBytes(16), iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", afgeleid(zout), iv);
  const data = Buffer.concat([c.update(zlib.gzipSync(JSON.stringify(dump))), c.final()]);
  return JSON.stringify({
    formaat: FORMAAT, versie: 1, gemaakt: dump.gemaakt, klanten: (dump.sets.klanten || []).length,
    zout: zout.toString("base64"), iv: iv.toString("base64"), tag: c.getAuthTag().toString("base64"), data: data.toString("base64"),
  });
}

function ontsleutel(tekst) {
  if (!ingesteld()) throw new Error("Backup: stel eerst BACKUP_SLEUTEL in (minimaal 24 tekens) in Vercel.");
  let b;
  try { b = typeof tekst === "string" ? JSON.parse(tekst) : tekst; } catch { b = null; }
  if (!b || b.formaat !== FORMAAT || b.versie !== 1) throw new Error("Backup: dit is geen backupbestand van de klantpagina's.");
  try {
    const d = crypto.createDecipheriv("aes-256-gcm", afgeleid(Buffer.from(b.zout, "base64")), Buffer.from(b.iv, "base64"));
    d.setAuthTag(Buffer.from(b.tag, "base64"));
    const plat = Buffer.concat([d.update(Buffer.from(b.data, "base64")), d.final()]);
    const dump = JSON.parse(zlib.gunzipSync(plat).toString());
    if (!dump || typeof dump.strings !== "object" || typeof dump.sets !== "object") throw new Error();
    return dump;
  } catch {
    throw new Error("Backup: openen lukt niet. Is BACKUP_SLEUTEL nog dezelfde als toen de backup is gemaakt?");
  }
}

// Zet de backup volledig terug: huidige klantgegevens worden vervangen door die uit de backup.
async function zetTerug(K, dump) {
  const toegestaan = (s) => /^(klant:[a-f0-9]{16}(:factuur)?|link:[A-Za-z0-9_-]{32}|factuurteller:\d{4}|periodes|aanmelding:[a-f0-9]{16})$/.test(s);
  const nieuw = Object.entries(dump.strings).filter(([s, w]) => toegestaan(s) && typeof w === "string");
  const ids = (dump.sets.klanten || []).filter((i) => /^[a-f0-9]{16}$/.test(i));
  const aids = (dump.sets.aanmeldingen || []).filter((i) => /^[a-f0-9]{16}$/.test(i));
  const oud = [];
  for (const p of PATRONEN) oud.push(...(await alleSleutels(K, p)));
  for (let i = 0; i < oud.length; i += 100) await K.redis("DEL", ...oud.slice(i, i + 100));
  await K.redis("DEL", ...SETS);
  for (let i = 0; i < nieuw.length; i += 20) await Promise.all(nieuw.slice(i, i + 20).map(([s, w]) => K.redis("SET", s, w)));
  if (ids.length) await K.redis("SADD", "klanten", ...ids);
  if (aids.length) await K.redis("SADD", "aanmeldingen", ...aids);
  // Afgewezen aanmeldingen blijven ook na terugzetten maximaal 30 dagen bewaard.
  for (const [s, w] of nieuw) if (s.startsWith("aanmelding:") && /"status":"afgewezen"/.test(w)) await K.redis("EXPIRE", s, K.AANMELDING_DAGEN_AFGEWEZEN * 86400);
  return { klanten: ids.length, gemaakt: dump.gemaakt };
}

const bestandsnaam = (gemaakt) => `tactical-reset-backup-${String(gemaakt).slice(0, 10)}.json`;

module.exports = { ingesteld, maakDump, versleutel, ontsleutel, zetTerug, bestandsnaam, SLEUTEL };
