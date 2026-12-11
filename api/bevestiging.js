/*
  Bevestigingsmail voor de klant na een aanmelding.
  Draait als Vercel-serverfunctie op /api/bevestiging en verstuurt via Resend.

  Instellen in Vercel → Settings → Environment Variables:
    RESEND_API_KEY  (verplicht)  je API-sleutel uit Resend
    MAIL_FROM       (optioneel)  afzender, standaard "Stephen Franzen | The Tactical RESET <stephen@tacticalreset.nl>"
    MAIL_REPLY_TO   (optioneel)  antwoordadres, standaard stephen@tacticalreset.nl

  Zonder RESEND_API_KEY doet deze functie niets; de aanmelding via Formspree werkt altijd gewoon door.
*/

const Mail = require("./_lib/mail");
const REPLY_TO = process.env.MAIL_REPLY_TO || "stephen@tacticalreset.nl";

// Eenvoudige rem tegen misbruik: max 3 mails per IP per 10 minuten (per serverinstantie).
const hits = new Map();
function limited(ip) {
  const now = Date.now();
  const list = (hits.get(ip) || []).filter((t) => now - t < 10 * 60 * 1000);
  list.push(now);
  hits.set(ip, list);
  return list.length > 3;
}

function sameSite(req) {
  const origin = req.headers.origin || req.headers.referer || "";
  try { return new URL(origin).host === req.headers.host; } catch { return false; }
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

  const m = Mail.bevestiging(naam);
  try {
    const r = await fetch((process.env.RESEND_API_URL || "https://api.resend.com") + "/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: Mail.FROM, to: [email], reply_to: REPLY_TO, subject: m.onderwerp, html: m.html, text: m.text }),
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
