/*
  De persoonlijke klantpagina. Bereikbaar via /k/<geheime-link> (zie vercel.json).
    GET               → de pagina
    GET  &factuur=1   → de factuur als PDF
    GET  &paklijst=1  → de paklijst als PDF
    POST {formulier:"gegevens", voornaam, achternaam, email, telefoon}               → eigen gegevens aanpassen
    POST {formulier:"betalen"}  (gewoon formulier)                                    → naar de betaalpagina van Mollie
    GET  &betaling=1  → terug van Mollie: status direct controleren
    POST {formulier:"periode", periode:<id>}                                         → periode kiezen
    POST {soort:"vlucht", heenNr, heenDatum, heenTijd, terugNr, terugDatum, terugTijd} → vluchten doorgeven
    POST {soort:"factuur", bedrijf|tav, straat, postcode, ...}                      → factuurgegevens invullen
  Geen wachtwoord: de link zelf is de sleutel (192 bits, niet te raden).
*/
const K = require("./_lib/kern");
const F = require("./_lib/factuur");
const M = require("./_lib/mollie");
const { esc } = K;
// Ophogen bij elke wijziging in css/klant.css of js/klant.js, zodat browsers de nieuwe versie laden.
const VERSIE = "9";

module.exports = async function handler(req, res) {
  K.priveHeaders(res);
  const token = String(req.query.t || "");
  let klant = null;
  try { klant = await K.klantOpToken(token); } catch (e) { console.error(e); return fout(res, 503, "De pagina is even niet bereikbaar. Probeer het later opnieuw."); }
  if (!klant) return fout(res, 404, "Deze link werkt niet (meer). Neem contact op met Stephen voor een nieuwe link.");

  if (req.method === "POST") {
    // Werkt met JavaScript (JSON) en zonder (gewoon formulier): dan sturen we terug naar de pagina.
    const viaJs = String(req.headers["content-type"] || "").includes("application/json");
    const meld = (status, tekst) => viaJs ? res.status(status).json({ ok: false, fout: tekst }) : fout(res, status, tekst, token);
    if (!K.zelfdeSite(req)) return meld(403, "Dit verzoek is geweigerd. Ververs de pagina en probeer het opnieuw.");
    const b = K.leesBody(req);
    if (b.formulier === "betalen") {
      const fac = klant.factuur || {};
      if (!M.aan() || !K.onderdelen(klant).factuur || !F.compleet(fac)) return meld(400, "Online betalen kan nu niet. Maak het bedrag over met de gegevens op je pagina.");
      if (fac.betaald) return meld(409, "Je factuur is al betaald. Dank je.");
      try {
        const host = `https://${req.headers.host}`;
        const p = await M.maakBetaling({
          bedrag: F.bedragen(fac).totaal, omschrijving: `Factuur ${fac.nummer} The Tactical RESET`,
          terug: `${host}/k/${token}?betaling=1`, webhook: `${host}/api/mollie`, klantId: klant.id, factuur: fac.nummer,
        });
        if (!p.checkout) throw new Error("Geen betaalpagina");
        klant.factuur.mollieId = p.id;
        await K.bewaarKlant(klant);
        res.setHeader("Location", p.checkout);
        return res.status(303).end();
      } catch (e) {
        console.error("Mollie:", e);
        return meld(503, "De betaalpagina is even niet bereikbaar. Probeer het zo opnieuw, of maak het bedrag over.");
      }
    }
    try {
      if (b.formulier === "gegevens") {
        if (!K.onderdelen(klant).gegevens) return meld(403, "Dit onderdeel staat niet open.");
        const voornaam = K.tekst(b.voornaam, 60), email = K.tekst(b.email, 254);
        if (!voornaam) return meld(400, "Vul je voornaam in.");
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return meld(400, "Vul een geldig e-mailadres in.");
        const motivatie = K.langeTekst(b.motivatie, 1000);
        if (!motivatie) return meld(400, "Vul je motivatie in (maximaal 1000 tekens).");
        Object.assign(klant, { voornaam, achternaam: K.tekst(b.achternaam, 80), email, telefoon: K.schoonTelefoon(b.telefoon), motivatie, gegevensDoorKlant: new Date().toISOString() });
      } else if (b.formulier === "periode") {
        if (!K.onderdelen(klant).periode) return meld(403, "Inschrijven staat voor jou nog niet open.");
        if (klant.periode?.bevestigd) return meld(409, "Je periode staat vast. Wil je toch wisselen? Mail of bel me even.");
        const periodes = await K.leesPeriodes();
        const p = aangeboden(klant, periodes).find((x) => x.id === String(b.periode || ""));
        if (!p || p.start <= K.vandaag()) return meld(400, "Kies een van de periodes.");
        const bezet = K.bezetting(await K.alleKlanten(), klant.id)[p.id] || 0;
        if (p.plekken && bezet >= p.plekken) return meld(409, "Deze periode is net vol geraakt. Kies een andere, of mail me.");
        klant.periode = { id: p.id, start: p.start, eind: p.eind, gekozen: new Date().toISOString(), bevestigd: false };
        klant.aankomst = p.start;
        klant.vertrek = p.eind;
      } else if (b.formulier === "factuur") {
        if (!K.onderdelen(klant).factuur) return meld(403, "De factuur staat nog niet voor je klaar.");
        // Na uitgifte staat de factuur vast; wijzigen gaat dan via Stephen.
        if (F.compleet(klant.factuur) || klant.factuur?.heeftPdf) return meld(409, "Je factuur is al aangemaakt. Klopt er iets niet? Mail het me, dan pas ik het aan.");
        const g = F.schoneGegevens(b, K);
        if (!F.gegevensCompleet(g)) return meld(400, g.soort === "particulier" ? "Vul je naam, straat en huisnummer, en postcode en plaats in." : "Vul de bedrijfsnaam, straat en huisnummer, en postcode en plaats in.");
        klant.factuur = { ...(klant.factuur || {}), ...g, door: "klant" };
        await F.geefUit(klant, K);
      } else {
        if (!K.onderdelen(klant).vlucht) return meld(403, "Vluchtgegevens doorgeven staat nog niet open.");
        const v = K.schoneVlucht(b, "klant");
        if (!K.vluchtCompleet(v)) return meld(400, "Vul het vluchtnummer, de datum en de landingstijd van je heenvlucht in.");
        klant.vlucht = v;
      }
      await K.bewaarKlant(klant);
    } catch (e) {
      console.error("Opslaan klantpagina mislukt:", e);
      return meld(503, "Opslaan lukte even niet. Probeer het over een minuut opnieuw, of mail het me.");
    }
    if (viaJs) return res.status(200).json({ ok: true });
    res.setHeader("Location", `/k/${token}`);
    return res.status(303).end();
  }

  if (req.method !== "GET") return res.status(405).end();

  if (req.query.paklijst) {
    if (!K.onderdelen(klant).paklijst) return fout(res, 404, "Er staat nog geen paklijst klaar.", token);
    const pdf = await maakPaklijstPdf(klant);
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="Paklijst-TacticalReset.pdf"`);
    return res.status(200).send(pdf);
  }

  if (req.query.factuur) {
    if (!K.onderdelen(klant).factuur) return fout(res, 404, "Er staat nog geen factuur klaar.", token);
    // Eigen geüploade PDF gaat voor; anders maken we hem uit de gegevens.
    const geupload = klant.factuur?.heeftPdf ? await K.redis("GET", `klant:${klant.id}:factuur`) : null;
    let pdf;
    if (geupload) pdf = Buffer.from(geupload, "base64");
    else if (F.compleet(klant.factuur)) pdf = await F.maakFactuurPdf(klant);
    else return fout(res, 404, "Er staat nog geen factuur klaar.");
    const naam = `Factuur-${(klant.factuur && klant.factuur.nummer) || "TacticalReset"}.pdf`.replace(/[^A-Za-z0-9._-]/g, "-");
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="${naam}"`);
    return res.status(200).send(pdf);
  }

  let betaalMelding = "";
  if (req.query.betaling && klant.factuur?.mollieId && !klant.factuur.betaald && M.aan()) {
    try {
      await require("./mollie").verwerk(klant.factuur.mollieId);
      klant = await K.klantOpToken(token);
    } catch (e) { console.error(e); }
    betaalMelding = klant.factuur?.betaald ? "" : "Je betaling is nog niet afgerond. Lukte het niet? Probeer het opnieuw of maak het bedrag over.";
  }
  if (req.query.betaling && klant.factuur?.betaald) betaalMelding = "Betaling ontvangen. Dank je.";

  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Content-Security-Policy", CSP);
  let periodes = [], bezet = {};
  if (K.onderdelen(klant).periode && !klant.periode?.bevestigd) {
    try { periodes = await K.leesPeriodes(); bezet = K.bezetting(await K.alleKlanten(), klant.id); } catch (e) { console.error(e); }
  }
  return res.status(200).send(pagina(klant, token, periodes, bezet, betaalMelding));
};

const CSP = "default-src 'self'; script-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self' https://*.mollie.com"; // Mollie: "Betaal nu" stuurt door naar de betaalpagina

function kop(titel) {
  return `<!DOCTYPE html>
<html lang="nl">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<meta name="referrer" content="no-referrer">
<title>${esc(titel)} | The Tactical RESET</title>
<link rel="icon" href="/img/favicon.png" type="image/png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@600;700;800&family=Inter:wght@400;500;600&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/css/klant.css?v=${VERSIE}">
</head>
<body>
<header class="kp-top"><div class="kp-wrap"><span class="kp-brand"><img src="/img/beeldmerk.png" alt="" width="32" height="32">Tactical <span>Reset</span></span></div></header>`;
}
const voet = `<footer class="kp-voet"><div class="kp-wrap">Deze pagina is alleen voor jou. Deel de link niet. · <a href="/privacy">Privacy</a><br>The Tactical RESET · JobDefense BV, Tilburg</div></footer>`;

function fout(res, status, bericht, terug) {
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Content-Security-Policy", CSP);
  return res.status(status).send(`${kop("Link")}
<main class="kp-wrap kp-main"><section class="kp-held"><p class="kp-eyebrow">The Tactical RESET</p><h1>${terug ? "Nog niet gelukt." : "Even niet."}</h1><p class="kp-lead">${esc(bericht)}</p>
<p>${terug ? `<a class="kp-knop" href="/k/${esc(terug)}">Terug naar je pagina</a>` : `<a class="kp-link" href="mailto:${esc(K.CONTACT.email)}">${esc(K.CONTACT.email)}</a>`}</p></section></main>${voet}</body></html>`);
}


function pagina(k, token, periodes = [], bezet = {}, betaalMelding = "") {
  const f = K.fase(k);
  const o = K.onderdelen(k);
  const naam = esc(k.voornaam || "");
  const vlucht = k.vlucht || {};
  const vluchtKlaar = K.vluchtCompleet(vlucht);
  const fac = k.factuur || {};
  const intake = k.intake || {};
  const factuurUrl = `/k/${token}?factuur=1`;
  const heeftFactuur = o.factuur && !!(fac.heeftPdf || F.compleet(fac));
  const totaal = F.compleet(fac) ? F.geld(F.bedragen(fac).totaal) : "";
  const verval = F.vervaldatum(fac);
  const blokken = [];

  /* Kop */
  let held;
  if (f === "nazorg") {
    held = `<p class="kp-eyebrow">Nazorg</p><h1>Hoi ${naam}.<br><span>Je RESET zit erop.</span></h1><p class="kp-lead">Nu begint het echte werk: vasthouden wat je hebt neergezet. Hieronder staan onze drie sessies.</p>`;
  } else if (f === "reset") {
    held = `<p class="kp-eyebrow">Je RESET loopt</p><h1>Hoi ${naam}.<br><span>Je bent er.</span></h1><p class="kp-lead">Je hoeft nu niets te regelen. Alleen aanwezig zijn.</p>`;
  } else {
    held = `<p class="kp-eyebrow">Jouw RESET</p><h1>Hoi ${naam}.</h1><p class="kp-lead">${k.aankomst && k.vertrek ? `${esc(K.datumKort(k.aankomst))} tot en met ${esc(K.datumKort(k.vertrek))}, Costa Blanca. ` : ""}Hier staat alles wat je nodig hebt. Meer is er niet.</p>`;
  }

  if (betaalMelding) held += `<p class="kp-melding kp-melding--rust" role="status">${esc(betaalMelding)}</p>`;

  /* Nazorg-sessies */
  const sessies = (k.sessies || []).slice(0, 3);
  while (sessies.length < 3) sessies.push({});
  const sessieLijst = () => {
    const nu = K.vandaag();
    return `<ol class="kp-sessies">${sessies.map((s, i) => {
      const geweest = K.geldigeDatum(s.datum) && s.datum < nu;
      const wanneer = K.geldigeDatum(s.datum) ? `${esc(K.datumLang(s.datum))}${s.tijd ? `, ${esc(s.tijd)} uur` : ""}` : "Plannen we samen";
      return `<li class="${geweest ? "is-klaar" : ""}"><span class="kp-nr">${i + 1}</span><div><strong>${wanneer}</strong>${s.waar ? `<span class="kp-sub">${esc(s.waar)}</span>` : ""}${geweest ? `<span class="kp-sub">Geweest</span>` : ""}</div></li>`;
    }).join("")}</ol>`;
  };
  const nazorgGepland = sessies.some((s) => K.geldigeDatum(s.datum));
  const voor = f === "voorbereiding";
  const heeftData = K.geldigeDatum(k.aankomst) || K.geldigeDatum(k.vertrek);
  const periodeOpen = o.periode && !k.periode?.bevestigd && voor;
  const stappen = []; // [titel, klaar (true/false/null), inhoud]

  /* 1. Jouw gegevens en motivatie */
  if (o.gegevens && voor) {
    const naamVol = [k.voornaam, k.achternaam].filter(Boolean).join(" ");
    const heeftMotivatie = !!(k.motivatie || "").trim();
    const form = `<form class="kp-vlucht kp-gegevens" data-vlucht action="/k/${token}" method="post"><input type="hidden" name="formulier" value="gegevens">
        <div class="kp-velden">
          <label>Voornaam<input name="voornaam" maxlength="60" value="${esc(k.voornaam)}" autocomplete="given-name" required></label>
          <label>Achternaam<input name="achternaam" maxlength="80" value="${esc(k.achternaam)}" autocomplete="family-name"></label>
          <label>E-mail<input name="email" type="email" maxlength="254" value="${esc(k.email)}" autocomplete="email" required></label>
          <label>Telefoon<input name="telefoon" type="tel" maxlength="30" value="${esc(k.telefoon)}" autocomplete="tel"></label>
          <label class="kp-breed">Je motivatie <small>(verplicht, maximaal 1000 tekens)</small><textarea name="motivatie" rows="6" maxlength="1000" required data-teller placeholder="Waarom doe je mee, en wat wil je na de RESET anders doen?">${esc(k.motivatie || "")}</textarea><small class="kp-teller" data-tellerstand></small></label>
        </div>
        <button class="kp-knop" type="submit">Opslaan</button><p class="kp-melding" data-melding role="status"></p></form>`;
    stappen.push(["Jouw gegevens", heeftMotivatie, heeftMotivatie
      ? `<dl class="kp-data">
      <div><dt>Naam</dt><dd>${esc(naamVol)}</dd></div>
      <div><dt>E-mail</dt><dd>${esc(k.email || "–")}</dd></div>
      <div><dt>Telefoon</dt><dd>${esc(k.telefoon || "–")}</dd></div>
      <div><dt>Motivatie</dt><dd class="kp-motivatie">${esc(k.motivatie)}</dd></div>
    </dl>
    <details class="kp-wijzig"><summary>Wijzigen</summary>${form}</details>`
      : `<p class="kp-sub" style="margin-top:0">Klopt alles? Vertel me daarnaast in een paar zinnen waarom je meedoet. Dat neem ik mee in de voorbereiding.</p>${form}`]);
  }

  /* 2. Intake */
  const samenvatting = (intake.samenvatting || "").trim();
  if (o.intake && voor && (samenvatting || intake.link || intake.ingevuld)) {
    let inhoud = "";
    if (samenvatting) inhoud += `<div class="kp-samenvatting">${esc(samenvatting)}</div><p class="kp-klein">Samenvatting van ons intakegesprek. Klopt er iets niet? Laat het me weten.</p>`;
    if (intake.link && !intake.ingevuld) inhoud += `<p class="kp-sub">Vul ook de intakevragenlijst in. Zo kan ik de week op jou afstemmen.</p><a class="kp-knop kp-knop--rand kp-knop--klein" href="${esc(intake.link)}" target="_blank" rel="noopener noreferrer">Vragenlijst openen</a>`;
    else if (intake.ingevuld && !samenvatting) inhoud += `<p class="kp-sub" style="margin-top:0">Je intakevragenlijst is ontvangen. Dank je.</p>`;
    stappen.push(["Intake", !!samenvatting || !!intake.ingevuld, inhoud]);
  }

  /* 3. Periode */
  if (f !== "nazorg" && (o.periode || heeftData)) {
    const gekozen = k.periode && k.periode.id;
    let inhoud = "";
    if (heeftData) inhoud += `<dl class="kp-data">
      ${k.aankomst ? `<div><dt>Aankomst</dt><dd>${esc(K.datumLang(k.aankomst))}</dd></div>` : ""}
      ${k.vertrek ? `<div><dt>Vertrek</dt><dd>${esc(K.datumLang(k.vertrek))}</dd></div>` : ""}
    </dl>${o.periode && gekozen ? `<p class="kp-klein">${k.periode.bevestigd ? "Je periode staat vast." : "Ik bevestig je periode zo snel mogelijk."}</p>` : ""}`;
    if (periodeOpen) inhoud += gekozen ? `<details class="kp-wijzig"><summary>Andere periode kiezen</summary>${periodeForm(k, token, periodes, bezet)}</details>`
      : `<p class="kp-sub" style="margin-top:0">Welke week past jou? Tik op een dag in de kalender of kies hieronder.</p>${periodeForm(k, token, periodes, bezet)}`;
    stappen.push([gekozen || !o.periode ? "Je periode" : "Kies je periode", heeftData, inhoud]);
  }

  /* 4. Sportkeuring */
  if (o.sportkeuring && voor) {
    const ok = !!k.sportkeuring?.ontvangen;
    stappen.push(["Sportkeuring", ok, ok ? `<p class="kp-sub" style="margin-top:0">Het advies van de sportarts is ontvangen. Dank je.</p>`
      : `<p class="kp-sub" style="margin-top:0">Neem deze brief mee naar een sportarts. Mail me daarna zijn advies (een scan of foto is prima) via <a href="mailto:${esc(K.CONTACT.email)}">${esc(K.CONTACT.email)}</a>. Medische details blijven tussen jou en de arts.</p>
      <a class="kp-knop kp-knop--rand kp-knop--klein" href="/downloads/verzoek-sportmedische-beoordeling.pdf" download>Download brief voor de sportarts (PDF)</a>`]);
  }

  /* 5. Paklijst */
  if (o.paklijst && voor) {
    const items = String(k.paklijst || K.STANDAARD_PAKLIJST).split("\n").map((s) => s.trim()).filter(Boolean).slice(0, 30);
    stappen.push(["Paklijst", null, `<ul class="kp-pak" data-paklijst="${esc(k.id)}">${items.map((it, i) => `<li><label><input type="checkbox" data-i="${i}"><span>${esc(it)}</span></label></li>`).join("")}</ul>
      <p class="kp-klein">Eten, drinken en verblijf zijn geregeld. Twijfel je? Laat het thuis.</p>
      <p><a class="kp-knop kp-knop--rand kp-knop--klein" href="/k/${token}?paklijst=1">Download paklijst (PDF)</a></p>`]);
  }

  /* 6. Factuur */
  if (o.factuur && (heeftFactuur || voor)) {
    if (!heeftFactuur) {
      stappen.push(["Factuur", false, `<p class="kp-sub" style="margin-top:0">Op wiens naam komt de factuur? Daarna staat hij direct voor je klaar en kun je online betalen.</p>${factuurForm(k, token)}`]);
    } else {
      const sub = [totaal, !fac.betaald && verval ? "betalen vóór " + esc(K.datumKort(verval)) : ""].filter(Boolean).join(" · ");
      const kopieer = (label, waarde) => `<div><dt>${label}</dt><dd><span>${esc(waarde)}</span><button type="button" class="kp-kopieer" data-kopieer="${esc(waarde)}">Kopieer</button></dd></div>`;
      const betalen = fac.betaald ? "" : `
      <div class="kp-betalen">
        <p class="kp-betalen__kop">Zo betaal je</p>
        ${M.aan() && F.compleet(fac) ? `<form action="/k/${token}" method="post" class="kp-mollie"><input type="hidden" name="formulier" value="betalen"><button class="kp-knop" type="submit">Betaal nu${totaal ? " " + esc(totaal) : ""}</button></form>
          <p class="kp-klein">Veilig via Mollie met iDEAL, creditcard of Bancontact.${M.testmodus() ? " <strong>Testmodus:</strong> er wordt geen echt geld afgeschreven." : ""}</p><p class="kp-klein">Of maak het bedrag zelf over:</p>`
        : fac.betaallink ? `<a class="kp-knop" href="${esc(fac.betaallink)}" target="_blank" rel="noopener noreferrer">Betaal nu${totaal ? " " + esc(totaal) : ""}</a><p class="kp-klein">Of maak het bedrag zelf over:</p>` : `<p class="kp-klein" style="margin-top:0">Maak het bedrag over naar:</p>`}
        <dl class="kp-bank">
          ${totaal ? kopieer("Bedrag", totaal.replace("€ ", "")) : ""}
          ${kopieer("IBAN", F.VAST.iban)}
          <div><dt>Ten name van</dt><dd><span>${esc(F.VAST.bedrijf)}</span></dd></div>
          ${fac.nummer ? kopieer("Kenmerk", fac.nummer) : ""}
        </dl>
      </div>`;
      stappen.push(["Factuur", !!fac.betaald, `<div class="kp-factuur" id="factuur">
      <div><strong>${fac.nummer ? "Factuur " + esc(fac.nummer) : "Factuur"}</strong>${sub ? `<span class="kp-sub">${sub}</span>` : ""}</div>
      <span class="kp-status ${fac.betaald ? "is-betaald" : ""}">${fac.betaald ? "Betaald" : "Open"}</span>
      <a class="kp-knop kp-knop--rand" href="${factuurUrl}">Download PDF</a></div>${betalen}`]);
    }
  }

  /* 7. Vluchtgegevens en ophalen */
  if (o.vlucht && heeftData && f !== "nazorg") {
    const rijen = [];
    if (vluchtKlaar) rijen.push(["Je vlucht", `${esc(vluchtRegel(vlucht.heenNr, vlucht.heenDatum, "landt", vlucht.heenTijd))}${vlucht.terugNr ? "<br>" + esc(vluchtRegel(vlucht.terugNr, vlucht.terugDatum, "vertrekt", vlucht.terugTijd)) : ""}`]);
    rijen.push(["Ophalen", `${k.ophaaltijd ? esc(k.ophaaltijd) + " uur, " : vluchtKlaar ? `na je landing om ${esc(vlucht.heenTijd)} uur, ` : ""}${esc(k.ophaalplek || "Aankomsthal, luchthaven Alicante-Elche (ALC)")}<span class="kp-sub">Ik sta er als je landt.</span>`]);
    if (k.terugtijd) rijen.push(["Terugbrengen", `Om ${esc(k.terugtijd)} uur naar de luchthaven.`]);
    stappen.push(["Vluchtgegevens", vluchtKlaar, `${vluchtKlaar ? "" : `<p class="kp-sub" style="margin-top:0">Geef je vlucht door, dan weet ik precies wanneer ik je ophaal.</p>`}
      <dl class="kp-data">${rijen.map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join("")}</dl>
      ${vluchtKlaar ? `<details class="kp-wijzig"><summary>Wijzigen</summary>${vluchtForm(k, token, "Opslaan")}</details>` : invullen(vluchtForm(k, token, "Doorgeven"))}`]);
  }

  /* 8. Nazorgsessies (na de reset bovenaan) */
  const nazorgStap = o.nazorg && (f === "nazorg" || nazorgGepland) ? [f === "nazorg" ? "Je 3 sessies" : "Nazorgsessies", null, `${f === "nazorg" ? "" : `<p class="kp-sub" style="margin-top:0">Na de reset houden we drie sessies. Zet ze alvast in je agenda.</p>`}${sessieLijst()}`] : null;
  if (nazorgStap) f === "nazorg" ? stappen.unshift(nazorgStap) : stappen.push(nazorgStap);

  const genummerd = voor && stappen.length > 1;
  stappen.forEach(([titel, klaar, inhoud], i) => blokken.push(stap(genummerd ? i + 1 : 0, titel, klaar, inhoud)));

  /* Contact */
  const tel = K.CONTACT.telefoon;
  const telHref = tel.replace(/[^\d+]/g, "");
  const wa = telHref.replace(/^\+/, "").replace(/^0/, "31");
  blokken.push(blok("Je aanspreekpunt", `<div class="kp-contact kp-contact--groot">
    <img class="kp-contact__foto" src="/img/stephen.webp" alt="" width="96" height="96" loading="lazy">
    <div>
      <p><strong>${esc(K.CONTACT.naam)}</strong><span class="kp-sub">Oprichter en je begeleider tijdens de RESET</span></p>
      <p class="kp-contact__tekst">Van je aanmelding tot de laatste nazorgsessie heb je één aanspreekpunt: mij. Vragen over je periode, je reis, de factuur of de week zelf? Bel, app of mail me gerust.</p>
      <div class="kp-contact__knoppen">
        ${tel ? `<a class="kp-knop kp-knop--rand kp-knop--klein" href="https://wa.me/${esc(wa)}" target="_blank" rel="noopener noreferrer">WhatsApp</a><a class="kp-knop kp-knop--rand kp-knop--klein" href="tel:${esc(telHref)}">Bellen</a>` : ""}
        <a class="kp-knop kp-knop--rand kp-knop--klein" href="mailto:${esc(K.CONTACT.email)}">Mailen</a>
      </div>
      <p class="kp-klein">${tel ? esc(tel) + " · " : ""}${esc(K.CONTACT.email)}</p>
    </div>
  </div>`));

  return `${kop("Jouw RESET")}
<main class="kp-wrap kp-main">
<section class="kp-held">${held}</section>
${blokken.join("\n")}
</main>
${voet}
<script src="/js/klant.js?v=${VERSIE}" defer></script>
</body></html>`;
}

function vluchtRegel(nr, datum, werkwoord, tijd) {
  return [nr, K.datumKort(datum), tijd ? `${werkwoord} ${tijd} uur` : ""].filter(Boolean).join(" · ");
}

function vluchtForm(k, token, knop) {
  const v = k.vlucht || {};
  const w = (veld, standaard = "") => esc(v[veld] || standaard);
  return `<form class="kp-vlucht" data-vlucht action="/k/${token}" method="post">
    <fieldset><legend>Heenvlucht naar Alicante</legend>
      <label>Vluchtnummer<input name="heenNr" maxlength="12" placeholder="KL1683" value="${w("heenNr")}" required autocapitalize="characters"></label>
      <label>Datum<input name="heenDatum" type="date" value="${w("heenDatum", k.aankomst)}" required></label>
      <label>Landt om<input name="heenTijd" type="time" value="${w("heenTijd")}" required></label>
    </fieldset>
    <fieldset><legend>Terugvlucht</legend>
      <label>Vluchtnummer<input name="terugNr" maxlength="12" placeholder="KL1684" value="${w("terugNr")}" autocapitalize="characters"></label>
      <label>Datum<input name="terugDatum" type="date" value="${w("terugDatum", k.vertrek)}"></label>
      <label>Vertrekt om<input name="terugTijd" type="time" value="${w("terugTijd")}"></label>
    </fieldset>
    <button class="kp-knop" type="submit">${knop}</button><p class="kp-melding" data-melding role="status"></p></form>`;
}

// Formulier pas tonen als de klant erop klikt: rustiger beeld.
const invullen = (form) => `<details class="kp-invullen"><summary class="kp-knop kp-knop--rand">Invullen</summary>${form}</details>`;

function factuurForm(k, token) {
  const f = k.factuur || {};
  const w = (veld, standaard = "") => esc(f[veld] || standaard);
  const naam = [k.voornaam, k.achternaam].filter(Boolean).join(" ");
  const particulier = f.soort === "particulier";
  return `<form class="kp-vlucht kp-gegevens" data-vlucht data-factuurform action="/k/${token}" method="post">
    <input type="hidden" name="formulier" value="factuur">
    <div class="kp-keuze" role="radiogroup" aria-label="Factuur op naam van">
      <label><input type="radio" name="soort" value="bedrijf" ${particulier ? "" : "checked"}><span>Op mijn bedrijf</span></label>
      <label><input type="radio" name="soort" value="particulier" ${particulier ? "checked" : ""}><span>Op mijn naam</span></label>
    </div>
    <div class="kp-velden">
      <label data-alleen="bedrijf">Bedrijfsnaam<input name="bedrijf" maxlength="120" value="${w("bedrijf")}" autocomplete="organization" ${particulier ? "" : "required"}></label>
      <label><span data-alleen="bedrijf">T.a.v.</span><span data-alleen="particulier">Voor- en achternaam</span><input name="tav" maxlength="120" value="${w("tav", naam)}" autocomplete="name"></label>
      <label class="kp-breed">Straat en huisnummer<input name="straat" maxlength="120" value="${w("straat")}" autocomplete="street-address" required></label>
      <label>Postcode en plaats<input name="postcode" maxlength="120" value="${w("postcode")}" placeholder="5042 WX Tilburg" required></label>
      <label>Land<input name="land" maxlength="60" value="${w("land", "Nederland")}" autocomplete="country-name"></label>
      <label data-alleen="bedrijf">KvK-nummer<input name="kvk" maxlength="20" value="${w("kvk")}" inputmode="numeric"></label>
      <label data-alleen="bedrijf">Btw-nummer <small>(optioneel)</small><input name="btwnr" maxlength="30" value="${w("btwnr")}"></label>
      <label class="kp-breed">Referentie of inkoopnummer <small>(optioneel)</small><input name="referentie" maxlength="60" value="${w("referentie")}"></label>
    </div>
    <p class="kp-klein">Na het opslaan maak ik je factuur direct aan. Klopt er daarna iets niet, mail het me, dan pas ik het aan.</p>
    <button class="kp-knop" type="submit">Factuur aanmaken</button><p class="kp-melding" data-melding role="status"></p></form>`;
}

// Periodes die deze klant mag kiezen (leeg aanbod = alle)
function aangeboden(k, periodes) {
  const aanbod = Array.isArray(k.periodesAanbod) ? k.periodesAanbod : [];
  return aanbod.length ? periodes.filter((p) => aanbod.includes(p.id)) : periodes;
}

// Maandkalender: dagen van een periode zijn labels van de bijbehorende keuze, dus klikken kiest de periode (ook zonder JavaScript).
function kalender(open, bezet, gekozenId) {
  const MAAND = ["januari", "februari", "maart", "april", "mei", "juni", "juli", "augustus", "september", "oktober", "november", "december"];
  const maanden = [];
  open.forEach((p) => {
    for (let d = new Date(p.start.slice(0, 7) + "-01T12:00:00Z"); d.toISOString().slice(0, 7) <= p.eind.slice(0, 7); d.setUTCMonth(d.getUTCMonth() + 1)) {
      const m = d.toISOString().slice(0, 7);
      if (!maanden.includes(m)) maanden.push(m);
    }
  });
  maanden.sort();
  const dagIn = (dag) => open.find((p) => dag >= p.start && dag <= p.eind);
  return `<div class="kp-kalender" data-kalender>${maanden.map((m, mi) => {
    const [j, mm] = m.split("-").map(Number);
    const eerste = new Date(Date.UTC(j, mm - 1, 1, 12));
    const leeg = (eerste.getUTCDay() + 6) % 7; // maandag eerst
    const dagen = new Date(Date.UTC(j, mm, 0, 12)).getUTCDate();
    let cellen = "<span></span>".repeat(leeg);
    for (let d = 1; d <= dagen; d++) {
      const dag = `${m}-${String(d).padStart(2, "0")}`;
      const p = dagIn(dag);
      if (!p) { cellen += `<span>${d}</span>`; continue; }
      const vol = p.plekken && (bezet[p.id] || 0) >= p.plekken && p.id !== gekozenId;
      const kl = ["is-periode", vol ? "is-vol" : "", p.id === gekozenId ? "is-gekozen" : "", dag === p.start ? "is-begin" : "", dag === p.eind ? "is-eind" : ""].filter(Boolean).join(" ");
      cellen += vol ? `<span class="${kl}" title="Vol">${d}</span>` : `<label class="${kl}" for="periode-${esc(p.id)}" data-p="${esc(p.id)}">${d}</label>`;
    }
    return `<div class="kp-maand" data-maand="${mi}"><div class="kp-maand__kop"><button type="button" class="kp-maand__pijl" data-vorige aria-label="Vorige maand">‹</button><strong>${MAAND[mm - 1]} ${j}</strong><button type="button" class="kp-maand__pijl" data-volgende aria-label="Volgende maand">›</button></div>
      <div class="kp-maand__dagen"><span>ma</span><span>di</span><span>wo</span><span>do</span><span>vr</span><span>za</span><span>zo</span>${cellen}</div></div>`;
  }).join("")}</div>`;
}

function periodeForm(k, token, periodes, bezet) {
  const nu = K.vandaag();
  const open = aangeboden(k, periodes).filter((p) => p.start > nu);
  if (!open.length) return `<p class="kp-klein">Er staan nog geen nieuwe periodes open. Ik laat het je weten zodra dat zo is.</p>`;
  const keuzes = open.map((p) => {
    const vol = p.plekken && (bezet[p.id] || 0) >= p.plekken;
    const over = p.plekken ? p.plekken - (bezet[p.id] || 0) : 0;
    const nu = k.periode && k.periode.id === p.id;
    const sub = vol ? "Vol" : p.plekken && over <= 2 ? `Nog ${over} ${over === 1 ? "plek" : "plekken"}` : "";
    return `<label class="${vol ? "is-vol" : ""}"><input type="radio" id="periode-${esc(p.id)}" name="periode" value="${esc(p.id)}" ${nu ? "checked" : ""} ${vol && !nu ? "disabled" : ""} required>
      <span><strong>${esc(K.datumKort(p.start))} – ${esc(K.datumKort(p.eind))} ${esc(p.start.slice(0, 4))}</strong>${p.notitie ? `<small>${esc(p.notitie)}</small>` : ""}${sub ? `<small>${sub}</small>` : ""}</span></label>`;
  }).join("");
  return `<form class="kp-vlucht kp-periodes" data-vlucht action="/k/${token}" method="post">
    <input type="hidden" name="formulier" value="periode">
    ${kalender(open, bezet, k.periode && k.periode.id)}
    <div class="kp-periodelijst" role="radiogroup" aria-label="Periodes">${keuzes}</div>
    <button class="kp-knop" type="submit">Deze periode kiezen</button><p class="kp-melding" data-melding role="status"></p></form>`;
}

function maakPaklijstPdf(k) {
  const PDFDocument = require("pdfkit");
  const path = require("path");
  const MAP = path.join(__dirname, "_lib", "factuur");
  const items = String(k.paklijst || K.STANDAARD_PAKLIJST).split("\n").map((s) => s.trim()).filter(Boolean).slice(0, 30);
  const doc = new PDFDocument({ size: "A4", margin: 56, info: { Title: "Paklijst The Tactical RESET", Author: "The Tactical RESET" } });
  ["BarlowCondensed-700", "Inter-400", "Inter-600"].forEach((n) => doc.registerFont(n, path.join(MAP, n + ".ttf")));
  const delen = [];
  doc.on("data", (d) => delen.push(d));
  const klaar = new Promise((r) => doc.on("end", () => r(Buffer.concat(delen))));
  doc.image(path.join(MAP, "logo.png"), 56, 48, { width: 42 });
  doc.font("BarlowCondensed-700").fontSize(30).fillColor("#111111").text("PAKLIJST", 56, 110);
  const periode = k.aankomst && k.vertrek ? `${K.datumKort(k.aankomst)} tot en met ${K.datumKort(k.vertrek)}, Costa Blanca` : "Costa Blanca";
  doc.font("Inter-400").fontSize(11).fillColor("#555555").text(`${k.voornaam ? k.voornaam + " · " : ""}${periode}`, 56, 148);
  let y = 190;
  items.forEach((it) => {
    doc.lineWidth(1).strokeColor("#B9A27A").rect(56, y + 1, 11, 11).stroke();
    doc.font("Inter-400").fontSize(12).fillColor("#111111").text(it, 80, y, { width: 440 });
    y = doc.y + 10;
  });
  doc.font("Inter-400").fontSize(10).fillColor("#555555").text("Eten, drinken en verblijf zijn geregeld. Twijfel je? Laat het thuis.", 56, y + 14, { width: 480 });
  doc.text(`Vragen? ${K.CONTACT.email}`, 56, doc.y + 4);
  doc.end();
  return klaar;
}

// Een stap op de pagina: nummer, titel en (als het af is) een vinkje.
function stap(nr, titel, klaar, inhoud) {
  return `<section class="kp-blok kp-stap ${klaar ? "is-klaar" : ""}"><h2>${nr ? `<span class="kp-stapnr">${nr}</span>` : ""}${esc(titel)}${klaar ? `<span class="kp-afgerond">Klaar</span>` : ""}</h2>${inhoud}</section>`;
}

function blok(titel, inhoud) {
  return `<section class="kp-blok"><h2>${esc(titel)}</h2>${inhoud}</section>`;
}
