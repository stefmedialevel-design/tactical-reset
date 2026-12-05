/*
  Bevestigingsmail voor de klant na een aanmelding.
  Draait als Vercel-serverfunctie op /api/bevestiging en verstuurt via Resend.

  Instellen in Vercel → Settings → Environment Variables:
    RESEND_API_KEY  (verplicht)  je API-sleutel uit Resend
    MAIL_FROM       (optioneel)  afzender, standaard "Stephen Franzen | The Tactical RESET <stephen@tacticalreset.nl>"
    MAIL_REPLY_TO   (optioneel)  antwoordadres, standaard stephen@tacticalreset.nl

  Zonder RESEND_API_KEY doet deze functie niets; de aanmelding via Formspree werkt altijd gewoon door.
*/

const FROM = process.env.MAIL_FROM || "Stephen Franzen | The Tactical RESET <stephen@tacticalreset.nl>";
const REPLY_TO = process.env.MAIL_REPLY_TO || "stephen@tacticalreset.nl";
const SUBJECT = "Je aanmelding voor The Tactical RESET is binnen";

// Eenvoudige rem tegen misbruik: max 3 mails per IP per 10 minuten (per serverinstantie).
const hits = new Map();
function limited(ip) {
  const now = Date.now();
  const list = (hits.get(ip) || []).filter((t) => now - t < 10 * 60 * 1000);
  list.push(now);
  hits.set(ip, list);
  return list.length > 3;
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function sameSite(req) {
  const origin = req.headers.origin || req.headers.referer || "";
  try { return new URL(origin).host === req.headers.host; } catch { return false; }
}

function textMail(naam) {
  return `Hoi ${naam},

Je aanmelding voor The Tactical RESET is binnen. Dank je voor je eerlijke antwoorden.

Wat gebeurt er nu?
01. Ik lees je aanmelding persoonlijk.

Eerlijk is eerlijk: niet iedere aanmelding leidt tot een plek. The Tactical RESET is een intensief, persoonlijk traject met maximaal twee deelnemers tegelijk. Daarom kijk ik zorgvuldig of het programma op dit moment bij je past en of ik je echt verder kan helpen.

Past het, dan neem ik persoonlijk contact met je op voor de volgende stap.

Heb je in de tussentijd een vraag? Beantwoord dan gewoon deze mail.

Stephen Franzen
Ex special forces · The Tactical RESET
stephen@tacticalreset.nl · tacticalreset.nl

JobDefense BV, Tilburg · KvK 92637388`;
}

function htmlMail(naam) {
  const n = esc(naam);
  const step = (nr, t) => `
          <tr>
            <td width="36" valign="top" style="padding:0 0 14px;font:700 15px/1.4 Arial,sans-serif;color:#c9a14a;">${nr}</td>
            <td valign="top" style="padding:0 0 14px;font:15px/1.5 Arial,sans-serif;color:#e9e4d8;">${t}</td>
          </tr>`;
  return `<!DOCTYPE html>
<html lang="nl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${SUBJECT}</title></head>
<body style="margin:0;padding:0;background:#0c0b09;">
  <div style="display:none;max-height:0;overflow:hidden;">Je aanmelding is binnen. Dit is wat er nu gebeurt.</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#0c0b09;">
    <tr><td align="center" style="padding:32px 16px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#14120f;border:1px solid #2b261d;">
        <tr><td style="padding:28px 32px;border-bottom:2px solid #c9a14a;font:800 20px/1 Arial,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#ffffff;">
          Tactical <span style="color:#c9a14a;">Reset</span>
        </td></tr>
        <tr><td style="padding:32px 32px 8px;">
          <p style="margin:0 0 6px;font:700 12px/1.4 Arial,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#c9a14a;">Aanmelding ontvangen</p>
          <h1 style="margin:0 0 20px;font:800 28px/1.15 Arial,sans-serif;text-transform:uppercase;color:#ffffff;">Je eerste stap is gezet.</h1>
          <p style="margin:0 0 16px;font:15px/1.6 Arial,sans-serif;color:#e9e4d8;">Hoi ${n},</p>
          <p style="margin:0 0 24px;font:15px/1.6 Arial,sans-serif;color:#e9e4d8;">Je aanmelding voor The Tactical RESET is binnen. Dank je voor je eerlijke antwoorden.</p>
          <p style="margin:0 0 14px;font:700 13px/1.4 Arial,sans-serif;letter-spacing:1.5px;text-transform:uppercase;color:#ffffff;">Wat gebeurt er nu?</p>
          <table role="presentation" cellpadding="0" cellspacing="0">${step("01", "Ik lees je aanmelding persoonlijk.")}
          </table>
          <p style="margin:12px 0 16px;font:15px/1.6 Arial,sans-serif;color:#e9e4d8;">Eerlijk is eerlijk: niet iedere aanmelding leidt tot een plek. The Tactical RESET is een intensief, persoonlijk traject met maximaal twee deelnemers tegelijk. Daarom kijk ik zorgvuldig of het programma op dit moment bij je past en of ik je echt verder kan helpen.</p>
          <p style="margin:0 0 16px;font:15px/1.6 Arial,sans-serif;color:#e9e4d8;">Past het, dan neem ik persoonlijk contact met je op voor de volgende stap.</p>
          <p style="margin:0 0 28px;font:15px/1.6 Arial,sans-serif;color:#e9e4d8;">Heb je in de tussentijd een vraag? Beantwoord dan gewoon deze mail.</p>
          <p style="margin:0 0 4px;font:700 15px/1.4 Arial,sans-serif;color:#ffffff;">Stephen Franzen</p>
          <p style="margin:0 0 32px;font:13px/1.4 Arial,sans-serif;color:#c9a14a;">Ex special forces · The Tactical RESET</p>
        </td></tr>
        <tr><td style="padding:18px 32px;border-top:1px solid #2b261d;font:12px/1.6 Arial,sans-serif;color:#8a8273;">
          <a href="mailto:stephen@tacticalreset.nl" style="color:#8a8273;">stephen@tacticalreset.nl</a> · <a href="https://tacticalreset.nl" style="color:#8a8273;">tacticalreset.nl</a><br>
          JobDefense BV, Tilburg · KvK 92637388
        </td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`;
}

module.exports = async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ ok: false });
  if (!sameSite(req)) return res.status(403).json({ ok: false });

  const body = typeof req.body === "string" ? safeJson(req.body) : req.body || {};
  if (body._gotcha) return res.status(200).json({ ok: true });

  const email = String(body.email || "").trim();
  const naam = String(body.voornaam || "").trim().replace(/\s+/g, " ").slice(0, 60) || "daar";
  if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email) || email.length > 254) {
    return res.status(400).json({ ok: false });
  }

  const ip = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "onbekend";
  if (limited(ip)) return res.status(429).json({ ok: false });

  if (!process.env.RESEND_API_KEY) return res.status(200).json({ ok: true, sent: false });

  try {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: FROM, to: [email], reply_to: REPLY_TO, subject: SUBJECT, html: htmlMail(naam), text: textMail(naam) }),
    });
    if (!r.ok) {
      console.error("Resend", r.status, await r.text());
      return res.status(502).json({ ok: false });
    }
    return res.status(200).json({ ok: true, sent: true });
  } catch (e) {
    console.error(e);
    return res.status(502).json({ ok: false });
  }
};

function safeJson(s) { try { return JSON.parse(s); } catch { return {}; } }
