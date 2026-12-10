/*
  Kopie van een aanmelding via het formulier op /aanmelden, zodat Stephen hem in /beheer kan
  afhandelen (afwijzen, intake plannen, klantportaal maken). Formspree blijft daarnaast gewoon mailen.
  POST JSON { velden: [[naam, waarde], ...], _gotcha }
*/
const K = require("./_lib/kern");

// Velden die we los bewaren; de rest zijn de antwoorden op de vragen.
const LOS = { Voornaam: "voornaam", Achternaam: "achternaam", email: "email", Telefoon: "telefoon", Functie: "functie", Bedrijf: "bedrijf", Leeftijd: "leeftijd" };
const NEGEER = new Set(["_gotcha", "_subject", "Privacy akkoord"]);

module.exports = async function handler(req, res) {
  K.priveHeaders(res);
  try {
    if (req.method !== "POST") return res.status(405).end();
    if (!K.zelfdeSite(req)) return res.status(403).json({ ok: false });
    const b = K.leesBody(req);
    if (b._gotcha) return res.status(200).json({ ok: true }); // spam: stil negeren
    const sleutel = `pogingen:aanmelding:${K.ip(req)}`;
    const n = await K.redis("INCR", sleutel);
    if (n === 1) await K.redis("EXPIRE", sleutel, 3600);
    if (n > 5) return res.status(429).json({ ok: false });

    const velden = {}, antwoorden = [];
    for (const paar of (Array.isArray(b.velden) ? b.velden : []).slice(0, 80)) {
      if (!Array.isArray(paar)) continue;
      const naam = K.tekst(paar[0], 80), waarde = String(paar[1] ?? "").trim().slice(0, 2000);
      if (!naam || !waarde || NEGEER.has(naam)) continue;
      if (LOS[naam]) { velden[LOS[naam]] = K.tekst(waarde, naam === "email" ? 254 : 120); continue; }
      // Meerdere vinkjes bij dezelfde vraag samenvoegen
      const vraag = naam.replace(/^\d+\.\s*/, "");
      const bestaand = antwoorden.find((a) => a[0] === vraag);
      if (bestaand) bestaand[1] += "\n" + waarde; else antwoorden.push([vraag, waarde]);
    }
    if (!velden.voornaam || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(velden.email || "")) return res.status(400).json({ ok: false });
    velden.telefoon = K.schoonTelefoon(velden.telefoon);
    const a = { id: K.nieuwId(), ontvangen: new Date().toISOString(), status: "nieuw", velden, antwoorden: antwoorden.slice(0, 40) };
    await K.bewaarAanmelding(a);
    await K.redis("SADD", "aanmeldingen", a.id);
    return res.status(200).json({ ok: true });
  } catch (e) {
    console.error(e);
    return res.status(500).json({ ok: false });
  }
};
