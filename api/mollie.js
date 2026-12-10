/*
  Webhook van Mollie: POST id=tr_xxx. We halen de betaling zelf op bij Mollie (de webhook zelf
  vertrouwen we niet) en zetten de factuur op betaald als Mollie dat bevestigt.
*/
const K = require("./_lib/kern");
const M = require("./_lib/mollie");

async function verwerk(id) {
  const p = await M.haalBetaling(id);
  const klantId = p.metadata && p.metadata.klant;
  const k = klantId ? await K.klantOpId(klantId) : null;
  if (!k || !k.factuur || k.factuur.mollieId !== p.id) return;
  if (p.status === "paid" && !k.factuur.betaald) {
    k.factuur.betaald = true;
    k.factuur.betaaldOp = (p.paidAt || new Date().toISOString()).slice(0, 10);
    k.factuur.betaalwijze = `Mollie${p.mode === "test" ? " (test)" : ""}${p.method ? ", " + p.method : ""}`;
    await K.bewaarKlant(k);
  }
}

module.exports = async function handler(req, res) {
  if (req.method !== "POST" || !M.aan()) return res.status(405).end();
  const b = K.leesBody(req);
  const id = String(b.id || "");
  if (!/^tr_\w+$/.test(id)) return res.status(400).end();
  try { await verwerk(id); } catch (e) { console.error(e); return res.status(500).end(); }
  return res.status(200).end();
};
module.exports.verwerk = verwerk;
