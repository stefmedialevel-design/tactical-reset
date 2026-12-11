/*
  Kopie van een aanmelding via het formulier op /aanmelden, zodat Stephen hem in /beheer kan
  afhandelen (afwijzen, intake plannen, klantportaal maken). Formspree blijft daarnaast gewoon mailen.
  POST JSON { velden: [[naam, waarde], ...], _gotcha }
*/
const K = require("./_lib/kern");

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

    const a = K.maakAanmelding(b.velden);
    if (!a) return res.status(400).json({ ok: false });
    await K.bewaarAanmelding(a);
    await K.redis("SADD", "aanmeldingen", a.id);
    return res.status(200).json({ ok: true });
  } catch (e) {
    console.error(e);
    return res.status(500).json({ ok: false });
  }
};
