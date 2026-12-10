/*
  Online betalen met Mollie. Werkt alleen als MOLLIE_API_KEY in Vercel staat
  (test_... voor testbetalingen, live_... voor echt). Zonder sleutel blijft alleen overmaken/betaallink over.
*/
const SLEUTEL = (process.env.MOLLIE_API_KEY || "").trim(); // spaties of een regeleinde bij het plakken negeren
const API = process.env.MOLLIE_API_URL || "https://api.mollie.com/v2";
const aan = () => /^(test|live)_\w{20,}$/.test(SLEUTEL);
const testmodus = () => SLEUTEL.startsWith("test_");

async function mollie(pad, body) {
  const r = await fetch(API + pad, {
    method: body ? "POST" : "GET",
    headers: { Authorization: `Bearer ${SLEUTEL}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`Mollie ${r.status}: ${d.detail || d.title || ""}`);
  return d;
}

// Nieuwe betaling voor het factuurbedrag; geeft de betaalpagina van Mollie terug.
async function maakBetaling({ bedrag, omschrijving, terug, webhook, klantId, factuur }) {
  const d = await mollie("/payments", {
    amount: { currency: "EUR", value: Number(bedrag).toFixed(2) },
    description: omschrijving.slice(0, 255),
    redirectUrl: terug,
    webhookUrl: webhook,
    metadata: { klant: klantId, factuur },
  });
  return { id: d.id, checkout: d._links && d._links.checkout && d._links.checkout.href };
}
const haalBetaling = (id) => mollie(`/payments/${encodeURIComponent(id)}`);

module.exports = { aan, testmodus, maakBetaling, haalBetaling };
