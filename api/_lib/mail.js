/*
  Mails in de huisstijl van The Tactical RESET, verstuurd via Resend.
  Zelfde opmaak als de bevestigingsmail na een aanmelding (api/bevestiging.js).

  Vercel → Environment Variables:
    RESEND_API_KEY  (verplicht)  zonder sleutel verstuurt deze module niets
    MAIL_FROM       (optioneel)  afzender
    MAIL_REPLY_TO   (optioneel)  antwoordadres, krijgt ook een kopie (BCC) van mails uit beheer
*/

const FROM = process.env.MAIL_FROM || "Stephen Franzen | The Tactical RESET <stephen@tacticalreset.nl>";
const REPLY_TO = process.env.MAIL_REPLY_TO || "stephen@tacticalreset.nl";

const aan = () => !!process.env.RESEND_API_KEY;
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// Kleuren: lichte mail, goed leesbaar in elke mailbox (ook Outlook en donkere modus).
const C = { achter: "#f4f1ea", kaart: "#ffffff", tekst: "#2b2722", kop: "#14120f", goud: "#9c844f", lijn: "#e4ddcf", zacht: "#7a7266", blok: "#faf7f0" };
const LOGO = "https://www.tacticalreset.nl/img/mail/beeldmerk.png";

// Platte tekst van Stephen → alinea's. Een lege regel begint een nieuwe alinea, een enkele enter blijft een regelafbreking.
function alineas(tekst) {
  return String(tekst || "").replace(/\r/g, "").split(/\n\s*\n/).map((a) => a.trim()).filter(Boolean)
    .map((a) => `<p style="margin:0 0 16px;font:15px/1.6 Arial,Helvetica,sans-serif;color:${C.tekst};">${esc(a).replace(/\n/g, "<br>")}</p>`).join("");
}

// Een blok met gegevens, zoals datum, tijd en plek van de intake
function kader(rijen) {
  const r = rijen.filter(([, w]) => w).map(([k, w]) => `
            <tr>
              <td valign="top" width="70" style="padding:0 12px 8px 0;font:700 11px/1.9 Arial,Helvetica,sans-serif;letter-spacing:1.5px;text-transform:uppercase;color:${C.goud};">${esc(k)}</td>
              <td valign="top" style="padding:0 0 8px;font:700 15px/1.6 Arial,Helvetica,sans-serif;color:${C.kop};">${esc(w)}</td>
            </tr>`).join("");
  return r ? `
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 24px;background:${C.blok};border-left:3px solid ${C.goud};">
            <tr><td style="padding:16px 20px 8px;"><table role="presentation" cellpadding="0" cellspacing="0">${r}
            </table></td></tr>
          </table>` : "";
}

function opmaak({ onderwerp, eyebrow, kop, voorvertoning, naam, inhoud }) {
  return `<!DOCTYPE html>
<html lang="nl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>${esc(onderwerp)}</title></head>
<body style="margin:0;padding:0;background:${C.achter};">
  <div style="display:none;max-height:0;overflow:hidden;">${esc(voorvertoning || "")}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.achter};">
    <tr><td align="center" style="padding:32px 16px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:${C.kaart};border:1px solid ${C.lijn};">
        <tr><td style="padding:24px 32px;border-bottom:3px solid ${C.goud};">
          <table role="presentation" cellpadding="0" cellspacing="0"><tr>
            <td valign="middle" style="padding-right:12px;"><img src="${LOGO}" width="36" height="36" alt="" style="display:block;border:0;"></td>
            <td valign="middle" style="font:800 18px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:${C.kop};">Tactical <span style="color:${C.goud};">Reset</span></td>
          </tr></table>
        </td></tr>
        <tr><td style="padding:32px 32px 8px;">
          ${eyebrow ? `<p style="margin:0 0 6px;font:700 12px/1.4 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:${C.goud};">${esc(eyebrow)}</p>` : ""}
          ${kop ? `<h1 style="margin:0 0 22px;font:800 26px/1.2 Arial,Helvetica,sans-serif;text-transform:uppercase;color:${C.kop};">${esc(kop)}</h1>` : ""}
          <p style="margin:0 0 16px;font:15px/1.6 Arial,Helvetica,sans-serif;color:${C.tekst};">Hoi ${esc(naam || "daar")},</p>
          ${inhoud}
          <p style="margin:12px 0 2px;font:700 15px/1.4 Arial,Helvetica,sans-serif;color:${C.kop};">Stephen Franzen</p>
          <p style="margin:0 0 32px;font:13px/1.4 Arial,Helvetica,sans-serif;color:${C.goud};">Ex special forces · The Tactical RESET</p>
        </td></tr>
        <tr><td style="padding:18px 32px;border-top:1px solid ${C.lijn};background:${C.blok};font:12px/1.6 Arial,Helvetica,sans-serif;color:${C.zacht};">
          <a href="mailto:stephen@tacticalreset.nl" style="color:${C.zacht};">stephen@tacticalreset.nl</a> · <a href="https://www.tacticalreset.nl" style="color:${C.zacht};">tacticalreset.nl</a><br>
          JobDefense BV, Tilburg · KvK 92637388
        </td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`;
}

function platteTekst({ naam, tekst, rijen }) {
  const blok = rijen.filter(([, w]) => w).map(([k, w]) => `${k}: ${w}`).join("\n");
  const delen = String(tekst || "").replace(/\r/g, "").split(/\n\s*\n/);
  // Het gegevensblok na de eerste alinea, net als in de HTML-versie
  return `Hoi ${naam || "daar"},\n\n${[delen[0], blok, ...delen.slice(1)].filter((x) => x && x.trim()).map((x) => x.trim()).join("\n\n")}\n\nStephen Franzen\nEx special forces · The Tactical RESET\nstephen@tacticalreset.nl · tacticalreset.nl\n\nJobDefense BV, Tilburg · KvK 92637388`;
}

const STANDAARD_UITNODIGING = `Dank je voor je aanmelding voor The Tactical RESET. Ik heb hem met aandacht gelezen en wil graag kennismaken in een intakegesprek.

In dat gesprek leer ik je beter kennen en kijken we samen of het programma op dit moment bij je past.

Past dit moment niet? Beantwoord dan gewoon deze mail, dan zoeken we een ander moment.`;

// Intake-uitnodiging: { naam, datumTekst, tijd, waar, tekst } → { onderwerp, html, text }
function uitnodiging({ naam, datumTekst, tijd, waar, tekst, onderwerp }) {
  const rijen = [["Datum", datumTekst], ["Tijd", tijd ? tijd + " uur" : ""], ["Waar", waar]];
  const delen = String(tekst || STANDAARD_UITNODIGING).replace(/\r/g, "").split(/\n\s*\n/);
  const inhoud = alineas(delen[0]) + kader(rijen) + alineas(delen.slice(1).join("\n\n"));
  onderwerp = onderwerp || "Uitnodiging intakegesprek The Tactical RESET";
  return {
    onderwerp,
    html: opmaak({ onderwerp, eyebrow: "Intakegesprek", kop: "Laten we kennismaken.", voorvertoning: `Intakegesprek op ${datumTekst}${tijd ? " om " + tijd + " uur" : ""}.`, naam, inhoud }),
    text: platteTekst({ naam, tekst: tekst || STANDAARD_UITNODIGING, rijen }),
  };
}

async function verstuur({ aan: naar, onderwerp, html, text }) {
  if (!aan()) throw new Error("Mail staat uit: RESEND_API_KEY ontbreekt.");
  const r = await fetch((process.env.RESEND_API_URL || "https://api.resend.com") + "/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: FROM, to: [naar], bcc: [REPLY_TO], reply_to: REPLY_TO, subject: onderwerp, html, text }),
  });
  if (!r.ok) {
    const fout = await r.text();
    console.error("Resend", r.status, fout);
    throw new Error("Versturen lukte niet (Resend " + r.status + ").");
  }
  return (await r.json().catch(() => ({}))).id || "";
}

// Bevestiging na een aanmelding (api/bevestiging.js)
function bevestiging(naam) {
  const onderwerp = "Je aanmelding voor The Tactical RESET is binnen";
  const stap = (nr, t) => `
            <tr>
              <td width="36" valign="top" style="padding:0 0 14px;font:700 15px/1.5 Arial,Helvetica,sans-serif;color:${C.goud};">${nr}</td>
              <td valign="top" style="padding:0 0 14px;font:15px/1.5 Arial,Helvetica,sans-serif;color:${C.tekst};">${t}</td>
            </tr>`;
  const stappen = [
    "Ik lees je aanmelding persoonlijk.",
    "Eerlijk is eerlijk: niet iedere aanmelding leidt tot een plek. The Tactical RESET is een persoonlijk traject met maximaal twee deelnemers tegelijk. Daarom kijk ik zorgvuldig of het programma op dit moment bij je past en of ik je echt verder kan helpen.",
    "Past het, dan neem ik persoonlijk contact met je op voor de volgende stap.",
  ];
  const inhoud = alineas("Je aanmelding voor The Tactical RESET is binnen. Dank je voor je eerlijke antwoorden.") +
    `<p style="margin:8px 0 14px;font:700 13px/1.4 Arial,Helvetica,sans-serif;letter-spacing:1.5px;text-transform:uppercase;color:${C.kop};">Wat gebeurt er nu?</p>
          <table role="presentation" cellpadding="0" cellspacing="0">${stappen.map((t, i) => stap("0" + (i + 1), esc(t))).join("")}
          </table>` + alineas("Heb je in de tussentijd een vraag? Beantwoord dan gewoon deze mail.");
  return {
    onderwerp,
    html: opmaak({ onderwerp, eyebrow: "Aanmelding ontvangen", kop: "Je eerste stap is gezet.", voorvertoning: "Je aanmelding is binnen. Dit is wat er nu gebeurt.", naam, inhoud }),
    text: `Hoi ${naam || "daar"},\n\nJe aanmelding voor The Tactical RESET is binnen. Dank je voor je eerlijke antwoorden.\n\nWat gebeurt er nu?\n${stappen.map((t, i) => "0" + (i + 1) + ". " + t).join("\n")}\n\nHeb je in de tussentijd een vraag? Beantwoord dan gewoon deze mail.\n\nStephen Franzen\nEx special forces · The Tactical RESET\nstephen@tacticalreset.nl · tacticalreset.nl\n\nJobDefense BV, Tilburg · KvK 92637388`,
  };
}

module.exports = { aan, uitnodiging, bevestiging, FROM, verstuur, STANDAARD_UITNODIGING, REPLY_TO };
