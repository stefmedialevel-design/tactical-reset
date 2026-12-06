/*
  Maakt de factuur als PDF uit de klantgegevens, in de stijl van het factuursjabloon.
  Vaste gegevens (adres, IBAN) staan hieronder in VAST.
*/
const path = require("path");
const PDFDocument = require("pdfkit");

const MAP = path.join(__dirname, "factuur");
const VAST = {
  bedrijf: "JobDefense BV",
  handelsnaam: "h.o.d.n. The Tactical RESET",
  straat: process.env.FACTUUR_STRAAT || "Nimrodstraat 13",
  postcode: process.env.FACTUUR_POSTCODE || "5042 WX",
  plaats: "Tilburg",
  kvk: "92637388",
  btw: "NL866124147B01",
  email: "stephen@tacticalreset.nl",
  web: "tacticalreset.nl",
  iban: process.env.FACTUUR_IBAN || "NL15 ABNA 0130 3834 22",
  termijn: 14,
};
const PRIJS_STANDAARD = 5450;

const C = { ink: "#0c0b09", sand: "#c8b68f", sandDark: "#6f6040", paper: "#f5f2ea", text: "#1d1b17", muted: "#5f5a4f", line: "#dcdad6", band2: "#bdb5a3" };
const mm = (v) => v * 2.8346;

/* ---------- Bedragen ---------- */
function getal(t) {
  if (typeof t === "number") return t;
  t = String(t || "").replace(/[^\d,.-]/g, "");
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, "");
  return parseFloat(t) || 0;
}
const geld = (n) => "€ " + n.toLocaleString("nl-NL", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function bedragen(f) {
  const prijs = f.prijs ? getal(f.prijs) : PRIJS_STANDAARD;
  const pct = [21, 9, 0].includes(Number(f.btwPct)) ? Number(f.btwPct) : 21;
  const sub = Math.round(prijs * 100) / 100;
  const btw = Math.round(sub * pct) / 100;
  return { prijs, pct, sub, btw, totaal: Math.round((sub + btw) * 100) / 100 };
}

const datumNL = (d) => (/^\d{4}-\d{2}-\d{2}$/.test(d || "") ? d.split("-").reverse().join("-") : "");
function plusDagen(d, n) {
  const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
}
function vervaldatum(f) {
  if (f.vervaldatum) return f.vervaldatum;
  return f.datum ? plusDagen(f.datum, VAST.termijn) : "";
}
// Is de factuur uitgegeven (nummer en datum) en staan de klantgegevens erop?
const compleet = (f) => !!(f && f.nummer && f.datum && (f.bedrijf || f.tav));

/* ---------- Factuurgegevens van de klant ---------- */
// De klant vult deze zelf in op zijn pagina; Stephen kan ze in het beheer aanpassen.
const KLANT_VELDEN = { bedrijf: 120, tav: 120, straat: 120, postcode: 120, land: 60, kvk: 20, btwnr: 30, referentie: 60 };
function schoneGegevens(b, K) {
  const g = { soort: b?.soort === "particulier" ? "particulier" : "bedrijf" };
  for (const [veld, max] of Object.entries(KLANT_VELDEN)) g[veld] = K.tekst(b?.[veld], max);
  if (g.soort === "particulier") { g.bedrijf = ""; g.kvk = ""; g.btwnr = ""; }
  g.btwnr = g.btwnr.toUpperCase().replace(/\s+/g, "");
  return g;
}
// Genoeg gegevens om de factuur uit te geven?
function gegevensCompleet(f) {
  if (!f) return false;
  const naam = f.soort === "particulier" ? f.tav : f.bedrijf;
  return !!(naam && f.straat && f.postcode);
}

// Volgend factuurnummer: TR-<jaar>-<hoogste nummer van dat jaar + 1>.
// De teller staat los van de klanten, zodat een verwijderde klant zijn nummer niet vrijgeeft.
const nrVan = (nummer, jaar) => Number((String(nummer || "").match(new RegExp(`^TR-${jaar}-(\\d+)$`)) || [])[1] || 0);
function volgendNummer(klanten, jaar, teller = 0) {
  const hoogste = Math.max(Number(teller) || 0, ...klanten.map((k) => nrVan(k?.factuur?.nummer, jaar)));
  return `TR-${jaar}-${String(hoogste + 1).padStart(3, "0")}`;
}
async function teller(K, jaar) { return Number(await K.redis("GET", `factuurteller:${jaar}`)) || 0; }
// Onthoud het hoogste uitgegeven nummer van dat jaar.
async function onthoudNummer(K, nummer) {
  const m = String(nummer || "").match(/^TR-(\d{4})-(\d+)$/);
  if (!m) return;
  if (Number(m[2]) > (await teller(K, m[1]))) await K.redis("SET", `factuurteller:${m[1]}`, Number(m[2]));
}

// Geeft de factuur uit zodra de gegevens compleet zijn: nummer en datum worden dan vastgezet.
// Daarna verandert het nummer nooit meer vanzelf; zo ontstaat er geen verschil met je administratie.
async function geefUit(k, K) {
  const f = (k.factuur = k.factuur || {});
  if (f.nummer && f.datum) { if (!f.uitgegeven) f.uitgegeven = new Date().toISOString(); return false; }
  if (!gegevensCompleet(f)) return false;
  const vandaag = K.vandaag();
  if (!f.nummer) {
    const ids = (await K.redis("SMEMBERS", "klanten")) || [];
    const klanten = (await Promise.all(ids.map(K.klantOpId))).filter((x) => x && x.id !== k.id);
    const jaar = vandaag.slice(0, 4);
    f.nummer = volgendNummer(klanten, jaar, await teller(K, jaar));
  }
  if (!f.datum) f.datum = vandaag;
  f.uitgegeven = new Date().toISOString();
  await onthoudNummer(K, f.nummer);
  return true;
}

/* ---------- PDF ---------- */
function maakFactuurPdf(k) {
  const f = k.factuur || {};
  const b = bedragen(f);
  const doc = new PDFDocument({ size: "A4", margin: 0, info: { Title: `Factuur ${f.nummer}`, Author: "The Tactical RESET" } });
  const fonts = { d6: "BarlowCondensed-600", d7: "BarlowCondensed-700", d8: "BarlowCondensed-800", b4: "Inter-400", b6: "Inter-600" };
  for (const n of Object.values(fonts)) doc.registerFont(n, path.join(MAP, n + ".ttf"));
  const W = doc.page.width, L = mm(16), R = W - mm(16), BR = R - L;
  const T = (font, size, color) => doc.font(fonts[font]).fontSize(size).fillColor(color);
  const caps = (s) => String(s).toUpperCase();

  /* Kop */
  const bandH = mm(34);
  doc.rect(0, 0, W, bandH).fill(C.ink);
  doc.rect(0, bandH - mm(1.4), W, mm(1.4)).fill(C.sand);
  doc.image(path.join(MAP, "logo.png"), L, mm(9.5), { width: mm(15) });
  T("d8", 19, "#ffffff").text("THE TACTICAL", L + mm(20), mm(8.6), { characterSpacing: 0.8, lineBreak: false });
  doc.text("RESET", L + mm(20), mm(8.6) + 18, { characterSpacing: 0.8, lineBreak: false });
  T("d6", 8, C.sand).text(caps("Private high-performance reset"), L + mm(20), mm(8.6) + 42, { characterSpacing: 2 });
  T("d8", 34, C.sand).text("FACTUUR", L, mm(9), { width: BR, align: "right", characterSpacing: 2 });
  T("d6", 8.5, C.band2).text(caps("Costa Blanca · 7 dagen"), L, mm(22.5), { width: BR, align: "right", characterSpacing: 1.8 });

  /* Partijen */
  let y = mm(44);
  const kolom = BR / 2 - mm(5), x2 = L + kolom + mm(10);
  const eyebrow = (t, x, yy) => {
    doc.rect(x, yy + 3, mm(7), mm(0.5)).fill(C.sandDark);
    T("d7", 8, C.sandDark).text(caps(t), x + mm(9.5), yy, { characterSpacing: 1.9 });
  };
  const kv = (rijen, x, yy, labelW = mm(24)) => {
    for (const [a, v] of rijen) {
      T("b4", 8.6, C.muted).text(a, x, yy, { width: labelW });
      T("b4", 8.6, C.text).text(v, x + labelW + mm(3), yy, { width: kolom - labelW - mm(3) });
      yy += 12.5;
    }
    return yy;
  };
  eyebrow("Van", L, y); eyebrow("Factuur aan", x2, y);
  y += mm(7);
  T("d7", 13, C.text).text(caps(VAST.bedrijf), L, y, { width: kolom, characterSpacing: 0.3 });
  T("d7", 13, C.text).text(caps(f.bedrijf || f.tav || ""), x2, y, { width: kolom, characterSpacing: 0.3 });
  const yRegels = y + 18;
  T("b4", 9.4, C.text).text([VAST.handelsnaam, VAST.straat, `${VAST.postcode} ${VAST.plaats}`].join("\n"), L, yRegels, { width: kolom, lineGap: 1.5 });
  const aan = [f.bedrijf && f.tav ? `t.a.v. ${f.tav}` : "", f.straat, f.postcode, f.land || "Nederland"].filter(Boolean);
  T("b4", 9.4, C.text).text(aan.join("\n"), x2, yRegels, { width: kolom, lineGap: 1.5 });
  y = Math.max(yRegels + 4 * 13, doc.y) + mm(2);
  const y1 = kv([["KvK-nummer", VAST.kvk], ["Btw-nummer", VAST.btw], ["E-mail", VAST.email], ["Website", VAST.web]], L, y);
  const klantKv = [["KvK-nummer", f.kvk], ["Btw-nummer", f.btwnr], ["Uw referentie", f.referentie]].filter(([, v]) => v);
  const y2 = kv(klantKv, x2, y);
  y = Math.max(y1, y2) + mm(6);

  /* Meta */
  const metaH = mm(13.5);
  doc.rect(L, y, BR, mm(0.35)).fill(C.ink);
  doc.rect(L, y + metaH, BR, mm(0.35)).fill(C.ink);
  const periode = k.aankomst && k.vertrek ? `${datumNL(k.aankomst).slice(0, 5)} t/m ${datumNL(k.vertrek)}` : "";
  const meta = [["Factuurnummer", f.nummer], ["Factuurdatum", datumNL(f.datum)], ["Vervaldatum", datumNL(vervaldatum(f))], ["Periode RESET", periode]];
  const breedtes = [1, 1, 1, 1.35].map((v) => (v / 4.35) * BR);
  let x = L;
  meta.forEach(([a, v], i) => {
    if (i) doc.rect(x, y + mm(0.35), 0.5, metaH - mm(0.35)).fill(C.line);
    const pad = i ? mm(3.5) : 0;
    T("d7", 7.4, C.sandDark).text(caps(a), x + pad, y + mm(3), { characterSpacing: 1.5 });
    T("b6", 10, C.text).text(v || "", x + pad, y + mm(7.3), { width: breedtes[i] - pad - 4 });
    x += breedtes[i];
  });
  y += metaH + mm(6);

  /* Regel */
  const kol = [{ t: "Omschrijving", w: BR - mm(88) }, { t: "Aantal", w: mm(14) }, { t: "Prijs ex btw", w: mm(26) }, { t: "Btw", w: mm(16) }, { t: "Bedrag ex btw", w: mm(32) }];
  doc.rect(L, y, BR, mm(8.5)).fill(C.ink);
  x = L;
  kol.forEach((c, i) => {
    const pad = mm(i ? 3 : 4);
    T("d7", 7.6, "#ffffff").text(caps(c.t), x + (i ? 0 : pad), y + mm(3), { width: c.w - pad, align: i ? "right" : "left", characterSpacing: 1.3 });
    x += c.w;
  });
  y += mm(8.5) + mm(3.5);
  const btwLabel = b.pct === 0 ? "verlegd" : b.pct + "%";
  T("d7", 12, C.text).text(caps("The Tactical RESET · private 7-daags programma"), L + mm(4), y, { width: kol[0].w - mm(6), characterSpacing: 0.25 });
  const yWaarden = y;
  T("b4", 8.4, C.muted).text(`Costa Blanca, Spanje · deelnemer: ${[k.voornaam, k.achternaam].filter(Boolean).join(" ")}`, L + mm(4), doc.y + mm(1), { width: kol[0].w - mm(6) });
  const items = ["Privé verblijf, eten en drinken", "Persoonlijke begeleiding", "3 persoonlijke 1-op-1 sessies", "Gerichte fysieke inspanning", "Ophalen en terugbrengen, luchthaven Alicante", "3 begeleidingssessies na terugkomst"];
  const yi = doc.y + mm(2);
  const lijstKolom = (lijst, xi, breedte) => {
    let yy = yi;
    for (const it of lijst) {
      doc.rect(xi, yy + mm(1.9), mm(1.4), mm(0.4)).fill(C.sandDark);
      T("b4", 8, C.muted).text(it, xi + mm(3.2), yy, { width: breedte - mm(3.2), lineGap: 0.5 });
      yy = doc.y + 1.5;
    }
    return yy;
  };
  const yEind = Math.max(lijstKolom(items.slice(0, 4), L + mm(4), mm(52)), lijstKolom(items.slice(4), L + mm(60), mm(50)));
  const waarden = ["", "1", geld(b.prijs), btwLabel, geld(b.sub)];
  x = L;
  kol.forEach((c, i) => {
    if (i) T("b4", 9.4, C.text).text(waarden[i], x, yWaarden + 1, { width: c.w - mm(3), align: "right" });
    x += c.w;
  });
  y = yEind + mm(3);
  doc.rect(L, y, BR, 0.5).fill(C.line);
  y += mm(5);

  /* Totalen */
  const tW = mm(78), tX = R - tW, nW = BR - tW - mm(10);
  let yn = y;
  if (b.pct === 0) { T("b6", 8, C.text).text("Btw verlegd.", L, yn, { continued: true }); T("b4", 8, C.muted).text(" De btw wordt verlegd naar de afnemer.", { width: nW }); yn = doc.y + mm(2); }
  T("b4", 8, C.muted).text("De vlucht naar en van Alicante is niet inbegrepen en regelt de deelnemer zelf.", L, yn, { width: nW });
  const regel = (a, v) => {
    T("b4", 9.4, C.text).text(a, tX, y + mm(1.9), { width: tW });
    doc.text(v, tX, y + mm(1.9), { width: tW, align: "right" });
    y += mm(7.6);
    doc.rect(tX, y, tW, 0.5).fill(C.line);
  };
  regel("Subtotaal ex btw", geld(b.sub));
  regel(`Btw ${btwLabel} over ${geld(b.sub)}`, geld(b.btw));
  doc.rect(tX, y, tW, mm(11.5)).fill(C.ink);
  T("d8", 14, "#ffffff").text("TOTAAL", tX + mm(4), y + mm(3.8), { characterSpacing: 0.6 });
  T("d8", 14, C.sand).text(geld(b.totaal), tX, y + mm(3.8), { width: tW - mm(4), align: "right", characterSpacing: 0.3 });
  y += mm(11.5) + mm(6);

  /* Betaling */
  const payH = mm(30);
  doc.rect(L, y, BR, payH).fill(C.paper);
  doc.rect(L, y, mm(1.4), payH).fill(C.sand);
  const pL = L + mm(7.4), pW = (BR - mm(7.4) - mm(6)) * 0.55;
  if (f.betaald) {
    T("d8", 12, C.text).text("BETAALD", pL, y + mm(5), { characterSpacing: 0.5 });
    T("b4", 8.8, C.text).text("Deze factuur is voldaan. Dank je wel.", pL, doc.y + mm(2), { width: pW - mm(4) });
  } else {
    T("d8", 12, C.text).text("BETALING", pL, y + mm(5), { characterSpacing: 0.5 });
    T("b4", 8.8, C.text).text(`Maak het totaalbedrag uiterlijk op de vervaldatum over, onder vermelding van het factuurnummer. Betaling binnen ${VAST.termijn} dagen na factuurdatum.`, pL, doc.y + mm(2), { width: pW - mm(4), lineGap: 1 });
  }
  let yk = y + mm(5);
  const kX = pL + pW + mm(4), kLabel = mm(22);
  for (const [a, v] of [["IBAN", VAST.iban], ["Ten name van", VAST.bedrijf], ["Bedrag", geld(b.totaal)], ["Kenmerk", f.nummer]]) {
    T("b4", 8.6, C.muted).text(a, kX, yk);
    T("b6", 8.6, C.text).text(v, kX + kLabel + mm(3), yk);
    yk += 12.5;
  }
  y += payH + mm(5);

  /* Afsluiting */
  T("b4", 8.8, C.text).text(`Dank voor je vertrouwen. Vragen over deze factuur? Mail naar ${VAST.email}.`, L, y, { width: BR });
  T("d7", 10.5, C.text).text("STEPHEN FRANZEN", L, doc.y + mm(2), { continued: true, characterSpacing: 0.6 });
  T("d6", 8, C.sandDark).text("   OPRICHTER", { characterSpacing: 1.4 });

  /* Voet */
  const yv = doc.page.height - mm(14);
  doc.rect(L, yv, BR, 0.5).fill(C.line);
  T("b6", 7.2, C.ink).text("The Tactical RESET", L, yv + mm(4), { continued: true, lineBreak: false });
  T("b4", 7.2, C.muted).text(" is een handelsnaam van JobDefense BV, Tilburg", { lineBreak: false });
  T("b4", 7.2, C.muted).text(`KvK ${VAST.kvk} · btw ${VAST.btw} · ${VAST.web}`, L, yv + mm(4), { width: BR, align: "right", lineBreak: false });

  return new Promise((resolve, reject) => {
    const delen = [];
    doc.on("data", (d) => delen.push(d));
    doc.on("end", () => resolve(Buffer.concat(delen)));
    doc.on("error", reject);
    doc.end();
  });
}

module.exports = { maakFactuurPdf, bedragen, geld, compleet, vervaldatum, PRIJS_STANDAARD, VAST, KLANT_VELDEN, schoneGegevens, gegevensCompleet, volgendNummer, geefUit, teller, onthoudNummer };
