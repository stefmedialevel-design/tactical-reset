/*
  De persoonlijke klantpagina. Bereikbaar via /k/<geheime-link> (zie vercel.json).
    GET               → de pagina
    GET  &factuur=1   → de factuur als PDF
    POST {heen,terug} → klant geeft zijn vluchtgegevens door
  Geen wachtwoord: de link zelf is de sleutel (192 bits, niet te raden).
*/
const K = require("./_lib/kern");
const { esc } = K;

module.exports = async function handler(req, res) {
  K.priveHeaders(res);
  const token = String(req.query.t || "");
  let klant = null;
  try { klant = await K.klantOpToken(token); } catch (e) { console.error(e); return fout(res, 503, "De pagina is even niet bereikbaar. Probeer het later opnieuw."); }
  if (!klant) return fout(res, 404, "Deze link werkt niet (meer). Neem contact op met Stephen voor een nieuwe link.");

  if (req.method === "POST") {
    if (!K.zelfdeSite(req)) return res.status(403).json({ ok: false });
    const b = K.leesBody(req);
    klant.vlucht = { heen: K.tekst(b.heen, 80), terug: K.tekst(b.terug, 80), door: "klant" };
    await K.bewaarKlant(klant);
    return res.status(200).json({ ok: true });
  }
  if (req.method !== "GET") return res.status(405).end();

  if (req.query.factuur) {
    const pdf = await K.redis("GET", `klant:${klant.id}:factuur`);
    if (!pdf) return fout(res, 404, "Er staat nog geen factuur klaar.");
    const naam = `Factuur-${(klant.factuur && klant.factuur.nummer) || "TacticalReset"}.pdf`.replace(/[^A-Za-z0-9._-]/g, "-");
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="${naam}"`);
    return res.status(200).send(Buffer.from(pdf, "base64"));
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
<link rel="stylesheet" href="/css/klant.css?v=1">
</head>
<body>
<header class="kp-top"><div class="kp-wrap"><span class="kp-brand"><img src="/img/beeldmerk.png" alt="" width="32" height="32">Tactical <span>Reset</span></span></div></header>`;
}
const voet = `<footer class="kp-voet"><div class="kp-wrap">Deze pagina is alleen voor jou. Deel de link niet. · <a href="/privacy">Privacy</a><br>The Tactical RESET · JobDefense BV, Tilburg</div></footer>`;

function fout(res, status, bericht) {
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Content-Security-Policy", CSP);
  return res.status(status).send(`${kop("Link")}
<main class="kp-wrap kp-main"><section class="kp-held"><p class="kp-eyebrow">The Tactical RESET</p><h1>Even niet.</h1><p class="kp-lead">${esc(bericht)}</p>
<p><a class="kp-link" href="mailto:${esc(K.CONTACT.email)}">${esc(K.CONTACT.email)}</a></p></section></main>${voet}</body></html>`);
}

const euro = (b) => (b ? "€ " + esc(b) : "");

function pagina(k, token) {
  const f = K.fase(k);
  const naam = esc(k.voornaam || "");
  const vlucht = k.vlucht || {};
  const fac = k.factuur || {};
  const intake = k.intake || {};
  const factuurUrl = `/k/${token}?factuur=1`;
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
  if (f === "nazorg") {
    const sessies = (k.sessies || []).slice(0, 3);
    while (sessies.length < 3) sessies.push({});
    const nu = K.vandaag();
    blokken.push(blok("Je 3 sessies", `<ol class="kp-sessies">${sessies.map((s, i) => {
      const geweest = K.geldigeDatum(s.datum) && s.datum < nu;
      const wanneer = K.geldigeDatum(s.datum) ? `${esc(K.datumLang(s.datum))}${s.tijd ? `, ${esc(s.tijd)} uur` : ""}` : "Plannen we samen";
      return `<li class="${geweest ? "is-klaar" : ""}"><span class="kp-nr">${i + 1}</span><div><strong>${wanneer}</strong>${s.waar ? `<span class="kp-sub">${esc(s.waar)}</span>` : ""}${geweest ? `<span class="kp-sub">Geweest</span>` : ""}</div></li>`;
    }).join("")}</ol>`));
  }

  /* Data */
  if (f !== "nazorg") {
    const rijen = [];
    if (k.aankomst) rijen.push(["Aankomst", `${esc(K.datumLang(k.aankomst))}`]);
    rijen.push(["Ophalen", `${k.ophaaltijd ? esc(k.ophaaltijd) + " uur, " : ""}${esc(k.ophaalplek || "Aankomsthal, luchthaven Alicante-Elche (ALC)")}<span class="kp-sub">Ik sta er als je landt.</span>`]);
    if (k.vertrek) rijen.push(["Vertrek", `${esc(K.datumLang(k.vertrek))}${k.terugtijd ? `<span class="kp-sub">Ik breng je om ${esc(k.terugtijd)} uur naar de luchthaven.</span>` : ""}`]);
    if (vlucht.heen || vlucht.terug) rijen.push(["Je vlucht", `${vlucht.heen ? "Heen: " + esc(vlucht.heen) : ""}${vlucht.heen && vlucht.terug ? "<br>" : ""}${vlucht.terug ? "Terug: " + esc(vlucht.terug) : ""}`]);
    blokken.push(blok("Data", `<dl class="kp-data">${rijen.map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join("")}</dl>`));
  }

  /* Nog te doen: maximaal 3 */
  if (f === "voorbereiding") {
    const taken = [];
    taken.push({
      klaar: !!vlucht.heen,
      titel: "Vlucht doorgeven",
      uitleg: vlucht.heen ? "Ontvangen. Dank je." : "Dan weet ik precies wanneer ik je ophaal.",
      extra: vlucht.heen ? "" : `<form class="kp-vlucht" data-vlucht action="/k/${token}" method="post">
        <label>Heenvlucht<input name="heen" maxlength="80" placeholder="Bijv. KL1683, landt 13:40" required></label>
        <label>Terugvlucht<input name="terug" maxlength="80" placeholder="Bijv. KL1684, vertrekt 14:25"></label>
        <button class="kp-knop" type="submit">Doorgeven</button><p class="kp-melding" data-melding role="status"></p></form>`,
    });
    if (fac.heeftPdf || fac.nummer) taken.push({
      klaar: !!fac.betaald,
      titel: "Factuur betalen",
      uitleg: fac.betaald ? "Betaald. Dank je." : `${fac.vervaldatum ? `Graag vóór ${esc(K.datumKort(fac.vervaldatum))}. ` : ""}<a href="#factuur">Naar de factuur</a>`,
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

  /* Factuur */
  if (fac.heeftPdf || fac.nummer) {
    blokken.push(blok("Factuur", `<div class="kp-factuur" id="factuur">
      <div><strong>${fac.nummer ? "Factuur " + esc(fac.nummer) : "Factuur"}</strong><span class="kp-sub">${euro(fac.bedrag)}${fac.bedrag && !fac.betaald && fac.vervaldatum ? " · " : ""}${!fac.betaald && fac.vervaldatum ? "betalen vóór " + esc(K.datumKort(fac.vervaldatum)) : ""}</span></div>
      <span class="kp-status ${fac.betaald ? "is-betaald" : ""}">${fac.betaald ? "Betaald" : "Open"}</span>
      ${fac.heeftPdf ? `<a class="kp-knop kp-knop--rand" href="${factuurUrl}">Download PDF</a>` : ""}</div>`, ));
  }

  /* Contact */
  const tel = K.CONTACT.telefoon;
  const telHref = tel.replace(/[^\d+]/g, "");
  blokken.push(blok("Contact", `<div class="kp-contact">
    <p><strong>${esc(K.CONTACT.naam)}</strong><span class="kp-sub">Je enige aanspreekpunt</span></p>
    <p>${tel ? `<a href="tel:${esc(telHref)}">${esc(tel)}</a><br>` : ""}<a href="mailto:${esc(K.CONTACT.email)}">${esc(K.CONTACT.email)}</a></p>
    ${tel && f !== "nazorg" ? `<p class="kp-nood"><strong>Noodgeval?</strong> Bel me direct, dag en nacht: <a href="tel:${esc(telHref)}">${esc(tel)}</a>. Bij acuut gevaar in Spanje: <a href="tel:112">112</a>.</p>` : ""}
  </div>`));

  return `${kop("Jouw RESET")}
<main class="kp-wrap kp-main">
<section class="kp-held">${held}</section>
${blokken.join("\n")}
</main>
${voet}
<script src="/js/klant.js?v=1" defer></script>
</body></html>`;
}

function blok(titel, inhoud) {
  return `<section class="kp-blok"><h2>${esc(titel)}</h2>${inhoud}</section>`;
}
