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

// Platte tekst van Stephen → alinea's. Een lege regel begint een nieuwe alinea, een enkele enter blijft een regelafbreking.
function alineas(tekst) {
  return String(tekst || "").replace(/\r/g, "").split(/\n\s*\n/).map((a) => a.trim()).filter(Boolean)
    .map((a) => `<p style="margin:0 0 16px;font:15px/1.6 Arial,sans-serif;color:#e9e4d8;">${esc(a).replace(/\n/g, "<br>")}</p>`).join("");
}

// Een blok met gegevens, zoals datum, tijd en plek van de intake
function kader(rijen) {
  const r = rijen.filter(([, w]) => w).map(([k, w]) => `
            <tr>
              <td valign="top" width="80" style="padding:0 12px 10px 0;font:700 12px/1.6 Arial,sans-serif;letter-spacing:1.5px;text-transform:uppercase;color:#c8b68f;">${esc(k)}</td>
              <td valign="top" style="padding:0 0 10px;font:15px/1.6 Arial,sans-serif;color:#ffffff;">${esc(w)}</td>
            </tr>`).join("");
  return r ? `
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 24px;background:#0c0b09;border-left:2px solid #c8b68f;">
            <tr><td style="padding:18px 20px 8px;"><table role="presentation" cellpadding="0" cellspacing="0">${r}
            </table></td></tr>
          </table>` : "";
}

function opmaak({ onderwerp, eyebrow, kop, voorvertoning, naam, inhoud }) {
  return `<!DOCTYPE html>
<html lang="nl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(onderwerp)}</title></head>
<body style="margin:0;padding:0;background:#0c0b09;">
  <div style="display:none;max-height:0;overflow:hidden;">${esc(voorvertoning || "")}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#0c0b09;">
    <tr><td align="center" style="padding:32px 16px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#14120f;border:1px solid #2b261d;">
        <tr><td style="padding:28px 32px;border-bottom:2px solid #c8b68f;font:800 20px/1 Arial,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#ffffff;">
          Tactical <span style="color:#c8b68f;">Reset</span>
        </td></tr>
        <tr><td style="padding:32px 32px 8px;">
          ${eyebrow ? `<p style="margin:0 0 6px;font:700 12px/1.4 Arial,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#c8b68f;">${esc(eyebrow)}</p>` : ""}
          ${kop ? `<h1 style="margin:0 0 20px;font:800 28px/1.15 Arial,sans-serif;text-transform:uppercase;color:#ffffff;">${esc(kop)}</h1>` : ""}
          <p style="margin:0 0 16px;font:15px/1.6 Arial,sans-serif;color:#e9e4d8;">Hoi ${esc(naam || "daar")},</p>
          ${inhoud}
          <p style="margin:12px 0 4px;font:700 15px/1.4 Arial,sans-serif;color:#ffffff;">Stephen Franzen</p>
          <p style="margin:0 0 32px;font:13px/1.4 Arial,sans-serif;color:#c8b68f;">Ex special forces · The Tactical RESET</p>
        </td></tr>
        <tr><td style="padding:18px 32px;border-top:1px solid #2b261d;font:12px/1.6 Arial,sans-serif;color:#8a8273;">
          <a href="mailto:stephen@tacticalreset.nl" style="color:#8a8273;">stephen@tacticalreset.nl</a> · <a href="https://www.tacticalreset.nl" style="color:#8a8273;">tacticalreset.nl</a><br>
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

module.exports = { aan, uitnodiging, verstuur, STANDAARD_UITNODIGING, REPLY_TO };
