/*
  De persoonlijke klantpagina. Bereikbaar via /k/<geheime-link> (zie vercel.json).
    GET               → de pagina
    GET  &factuur=1   → de factuur als PDF
    POST {soort:"vlucht", heenNr, heenDatum, heenTijd, terugNr, terugDatum, terugTijd} → vluchten doorgeven
    POST {soort:"factuur", bedrijf|tav, straat, postcode, ...}                      → factuurgegevens invullen
  Geen wachtwoord: de link zelf is de sleutel (192 bits, niet te raden).
*/
const K = require("./_lib/kern");
const F = require("./_lib/factuur");
const { esc } = K;
// Ophogen bij elke wijziging in css/klant.css of js/klant.js, zodat browsers de nieuwe versie laden.
const VERSIE = "5";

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
    try {
      if (b.formulier === "factuur") {
        // Na uitgifte staat de factuur vast; wijzigen gaat dan via Stephen.
        if (F.compleet(klant.factuur) || klant.factuur?.heeftPdf) return meld(409, "Je factuur is al aangemaakt. Klopt er iets niet? Mail het me, dan pas ik het aan.");
        const g = F.schoneGegevens(b, K);
        if (!F.gegevensCompleet(g)) return meld(400, g.soort === "particulier" ? "Vul je naam, straat en huisnummer, en postcode en plaats in." : "Vul de bedrijfsnaam, straat en huisnummer, en postcode en plaats in.");
        klant.factuur = { ...(klant.factuur || {}), ...g, door: "klant" };
        await F.geefUit(klant, K);
      } else {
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

  if (req.query.factuur) {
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

  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Content-Security-Policy", CSP);
  return res.status(200).send(pagina(klant, token));
};

const CSP = "default-src 'self'; script-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'";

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


function pagina(k, token) {
  const f = K.fase(k);
  const naam = esc(k.voornaam || "");
  const vlucht = k.vlucht || {};
  const vluchtKlaar = K.vluchtCompleet(vlucht);
  const fac = k.factuur || {};
  const intake = k.intake || {};
  const factuurUrl = `/k/${token}?factuur=1`;
  const heeftFactuur = !!(fac.heeftPdf || F.compleet(fac));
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
  if (f === "nazorg") blokken.push(blok("Je 3 sessies", sessieLijst()));
  const nazorgVooraf = f !== "nazorg" && sessies.some((s) => K.geldigeDatum(s.datum));


  /* Data */
  if (f !== "nazorg") {
    const rijen = [];
    if (k.aankomst) rijen.push(["Aankomst", `${esc(K.datumLang(k.aankomst))}`]);
    rijen.push(["Ophalen", `${k.ophaaltijd ? esc(k.ophaaltijd) + " uur, " : vluchtKlaar ? `na je landing om ${esc(vlucht.heenTijd)} uur, ` : ""}${esc(k.ophaalplek || "Aankomsthal, luchthaven Alicante-Elche (ALC)")}<span class="kp-sub">Ik sta er als je landt.</span>`]);
    if (k.vertrek) rijen.push(["Vertrek", `${esc(K.datumLang(k.vertrek))}${k.terugtijd ? `<span class="kp-sub">Ik breng je om ${esc(k.terugtijd)} uur naar de luchthaven.</span>` : ""}`]);
    if (vluchtKlaar) rijen.push(["Je vlucht", `${esc(vluchtRegel(vlucht.heenNr, vlucht.heenDatum, "landt", vlucht.heenTijd))}${vlucht.terugNr ? "<br>" + esc(vluchtRegel(vlucht.terugNr, vlucht.terugDatum, "vertrekt", vlucht.terugTijd)) : ""}
      <details class="kp-wijzig"><summary>Wijzigen</summary>${vluchtForm(k, token, "Opslaan")}</details>`]);
    blokken.push(blok("Data", `<dl class="kp-data">${rijen.map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join("")}</dl>`));
  }

  /* Nog te doen: maximaal 3 */
  if (f === "voorbereiding") {
    const taken = [];
    taken.push({
      klaar: vluchtKlaar,
      titel: "Vlucht doorgeven",
      uitleg: vluchtKlaar ? "Ontvangen. Dank je." : "Dan weet ik precies wanneer ik je ophaal.",
      extra: vluchtKlaar ? "" : invullen(vluchtForm(k, token, "Doorgeven")),
    });
    // Eén taak voor de factuur, in twee stappen: eerst gegevens, dan betalen.
    if (!heeftFactuur) taken.push({
      klaar: false,
      titel: "Factuurgegevens invullen",
      uitleg: "Op wiens naam komt de factuur? Daarna staat hij direct voor je klaar.",
      extra: invullen(factuurForm(k, token)),
    });
    else taken.push({
      klaar: !!fac.betaald,
      titel: "Factuur betalen",
      uitleg: fac.betaald ? "Betaald. Dank je." : `${totaal ? esc(totaal) + " overmaken" : "Overmaken"}${verval ? ` vóór ${esc(K.datumKort(verval))}` : ""}. <a href="#factuur">Betaalgegevens</a>`,
    });
    if (intake.link || intake.ingevuld) taken.push({
      klaar: !!intake.ingevuld,
      titel: "Intakevragenlijst invullen",
      uitleg: intake.ingevuld ? "Ontvangen. Dank je." : `Zo kan ik de week op jou afstemmen. <a href="${esc(intake.link)}" target="_blank" rel="noopener noreferrer">Vragenlijst openen</a>`,
    });
    const open = taken.filter((t) => !t.klaar).length;
    blokken.push(blok(open ? "Nog te doen" : "Alles is geregeld", `${open ? "" : `<p class="kp-rust">Jij hoeft niets meer te doen. Tot in Alicante.</p>`}
      <ul class="kp-taken">${taken.map((t) => `<li class="${t.klaar ? "is-klaar" : ""}"><span class="kp-vink" aria-hidden="true"></span><div><strong>${t.titel}</strong><span class="kp-sub">${t.uitleg}</span>${t.extra || ""}</div><span class="kp-sr">${t.klaar ? "(gedaan)" : "(open)"}</span></li>`).join("")}</ul>`));
  }

  /* Paklijst */
  if (f === "voorbereiding") {
    const items = String(k.paklijst || K.STANDAARD_PAKLIJST).split("\n").map((s) => s.trim()).filter(Boolean).slice(0, 30);
    blokken.push(blok("Paklijst", `<ul class="kp-pak" data-paklijst="${esc(k.id)}">${items.map((it, i) => `<li><label><input type="checkbox" data-i="${i}"><span>${esc(it)}</span></label></li>`).join("")}</ul>
      <p class="kp-klein">Eten, drinken en verblijf zijn geregeld. Twijfel je? Laat het thuis.</p>`));
  }

  /* Al geplande nazorg: rustig onderaan, zodat de klant de data kan vastzetten */
  if (nazorgVooraf) blokken.push(blok("Na de reset: je 3 sessies", sessieLijst()));

  /* Factuur */
  if (heeftFactuur) {
    const sub = [totaal, !fac.betaald && verval ? "betalen vóór " + esc(K.datumKort(verval)) : ""].filter(Boolean).join(" · ");
    const kopieer = (label, waarde) => `<div><dt>${label}</dt><dd><span>${esc(waarde)}</span><button type="button" class="kp-kopieer" data-kopieer="${esc(waarde)}">Kopieer</button></dd></div>`;
    const betalen = fac.betaald ? "" : `
      <div class="kp-betalen">
        <p class="kp-betalen__kop">Zo betaal je</p>
        ${fac.betaallink ? `<a class="kp-knop" href="${esc(fac.betaallink)}" target="_blank" rel="noopener noreferrer">Betaal nu${totaal ? " " + esc(totaal) : ""}</a><p class="kp-klein">Of maak het bedrag zelf over:</p>` : `<p class="kp-klein" style="margin-top:0">Maak het bedrag over naar:</p>`}
        <dl class="kp-bank">
          ${totaal ? kopieer("Bedrag", totaal.replace("€ ", "")) : ""}
          ${kopieer("IBAN", F.VAST.iban)}
          <div><dt>Ten name van</dt><dd><span>${esc(F.VAST.bedrijf)}</span></dd></div>
          ${fac.nummer ? kopieer("Kenmerk", fac.nummer) : ""}
        </dl>
      </div>`;
    blokken.push(blok("Factuur", `<div class="kp-factuur" id="factuur">
      <div><strong>${fac.nummer ? "Factuur " + esc(fac.nummer) : "Factuur"}</strong>${sub ? `<span class="kp-sub">${sub}</span>` : ""}</div>
      <span class="kp-status ${fac.betaald ? "is-betaald" : ""}">${fac.betaald ? "Betaald" : "Open"}</span>
      <a class="kp-knop kp-knop--rand" href="${factuurUrl}">Download PDF</a></div>${betalen}`));
  }

  /* Contact */
  const tel = K.CONTACT.telefoon;
  const telHref = tel.replace(/[^\d+]/g, "");
  blokken.push(blok("Contact", `<div class="kp-contact">
    <p><strong>${esc(K.CONTACT.naam)}</strong><span class="kp-sub">Je enige aanspreekpunt</span></p>
    <p>${tel ? `<a href="tel:${esc(telHref)}">${esc(tel)}</a><br>` : ""}<a href="mailto:${esc(K.CONTACT.email)}">${esc(K.CONTACT.email)}</a></p>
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

function blok(titel, inhoud) {
  return `<section class="kp-blok"><h2>${esc(titel)}</h2>${inhoud}</section>`;
}
