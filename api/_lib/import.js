/*
  Oude aanmeldingen overzetten naar beheer: uit een geplakte Formspree-mail
  of uit een CSV-export van Formspree. Geeft lijsten van [veldnaam, waarde] terug,
  in dezelfde vorm als het aanmeldformulier ze naar /api/aanmelding stuurt.
*/

// Veldnamen zoals ze in het formulier op /aanmelden staan
const VELDEN = [
  "Voornaam", "Achternaam", "email", "Telefoon", "Functie", "Bedrijf", "Leeftijd",
  "01. Waarom nu", "02. Regie verliezen", "02. Anders, namelijk", "03. Zelf geprobeerd", "03. Anders, namelijk",
  "04. Wat moet er veranderd zijn", "05. Beweeg- en sportroutine", "06. Sportkeuring", "07. Aandachtspunten",
  "08. Spreekt aan", "09. Persoonlijke uitdaging", "10. Investering", "11. Wanneer", "12. Gehoord via", "12. Anders, namelijk",
];
const sleutel = (s) => String(s || "").toLowerCase().replace(/^\s*\d{1,2}\s*[.)]\s*/, "").replace(/[^a-z0-9]+/g, " ").trim();
// "e-mail", "E-mailadres", "email" → email
const ALIAS = { "e mail": "email", "e mailadres": "email", "emailadres": "email", "email address": "email", "telefoonnummer": "Telefoon", "phone": "Telefoon" };

// Bij dubbele namen (zoals "Anders, namelijk") telt het nummer mee
function herken(label) {
  const ruw = String(label || "").trim().replace(/:$/, "").trim();
  if (!ruw) return null;
  const exact = VELDEN.find((v) => v.toLowerCase() === ruw.toLowerCase());
  if (exact) return exact;
  const k = sleutel(ruw);
  if (ALIAS[k]) return ALIAS[k];
  const nr = (ruw.match(/^\s*(\d{1,2})\s*[.)]/) || [])[1];
  const kandidaten = VELDEN.filter((v) => sleutel(v) === k);
  if (kandidaten.length === 1) return kandidaten[0];
  if (nr) return kandidaten.find((v) => v.startsWith(nr.padStart(2, "0") + ".")) || null;
  return null;
}

// Regels die we in een geplakte mail negeren (kop en voet van Formspree of de webmail)
const RUIS = /formspree|mark as spam|markeer als spam|unsubscribe|view (this )?submission|bekijk inzending|^submitted|^new submission|nieuwe inzending|^you received|^reply$|^beantwoorden$/i;

// Eén geplakte mail → één aanmelding
function uitMail(tekst) {
  const regels = String(tekst || "").replace(/\r/g, "").split("\n");
  const paren = [];
  let huidig = null;
  for (const regel of regels) {
    const r = regel.trim();
    if (!r) { if (huidig && huidig[1]) huidig[1] += "\n"; continue; }
    if (RUIS.test(r)) { huidig = null; continue; }
    // "Label: waarde", "Label<tab>waarde" of alleen "Label" (waarde op de volgende regel)
    const m = r.match(/^(.{1,60}?)\s*(?::|\t)\s*(.*)$/);
    const veld = herken(m ? m[1] : r) || (m ? null : null);
    if (veld) { huidig = [veld, m ? m[2] : ""]; paren.push(huidig); continue; }
    if (!m && herken(r)) { huidig = [herken(r), ""]; paren.push(huidig); continue; }
    if (huidig) huidig[1] += (huidig[1] && !huidig[1].endsWith("\n") ? "\n" : "") + r;
  }
  return paren.map(([k, v]) => [k, v.replace(/\n{2,}/g, "\n").trim()]).filter(([, v]) => v);
}

// CSV met kopregel (Formspree-export). Komma, puntkomma of tab.
function csvRijen(tekst) {
  const eerste = tekst.split("\n")[0];
  const sep = [",", ";", "\t"].sort((a, b) => eerste.split(b).length - eerste.split(a).length)[0];
  const rijen = []; let rij = [], veld = "", q = false;
  for (let i = 0; i < tekst.length; i++) {
    const c = tekst[i];
    if (q) { if (c === '"' && tekst[i + 1] === '"') { veld += '"'; i++; } else if (c === '"') q = false; else veld += c; }
    else if (c === '"') q = true;
    else if (c === sep) { rij.push(veld); veld = ""; }
    else if (c === "\n") { rij.push(veld); rijen.push(rij); rij = []; veld = ""; }
    else if (c !== "\r") veld += c;
  }
  if (veld || rij.length) { rij.push(veld); rijen.push(rij); }
  return rijen.filter((r) => r.some((x) => x.trim()));
}
function uitCsv(tekst) {
  const rijen = csvRijen(tekst);
  const kop = rijen.shift() || [];
  const velden = kop.map(herken);
  const datumKol = kop.findIndex((k) => /^_?(date|datum|submitted|created|received|tijd)/i.test(k.trim()));
  return rijen.map((r) => ({
    paren: velden.map((v, i) => [v, (r[i] || "").trim()]).filter(([v, w]) => v && w),
    ontvangen: datumKol >= 0 && !isNaN(Date.parse(r[datumKol])) ? new Date(r[datumKol]).toISOString() : "",
  }));
}

const lijktCsv = (t) => { const kop = t.split("\n")[0].toLowerCase(); return kop.includes("email") && /[,;\t]/.test(kop) && t.trim().split("\n").length > 1 && !/^email\s*[:\t]/i.test(kop.trim()); };

// → [{ paren, ontvangen }]
function lees(tekst) {
  const t = String(tekst || "").replace(/^﻿/, "").replace(/\r/g, "").trim();
  if (!t) return [];
  if (lijktCsv(t)) return uitCsv(t);
  return [{ paren: uitMail(t), ontvangen: "" }];
}

module.exports = { lees, herken };
