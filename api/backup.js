/*
  Versleutelde backup voor de dagelijkse GitHub-actie (.github/workflows/backup.yml).
  Alleen met de header  Authorization: Bearer <BACKUP_SLEUTEL>.  Het antwoord is versleuteld.
*/
const K = require("./_lib/kern");
const B = require("./_lib/backup");

module.exports = async function handler(req, res) {
  K.priveHeaders(res);
  try {
    if (req.method !== "GET") return res.status(405).end();
    if (!B.ingesteld()) return res.status(503).json({ fout: "BACKUP_SLEUTEL ontbreekt" });
    const sleutel = `pogingen:backup:${K.ip(req)}`;
    const gegeven = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
    if (!K.gelijk(gegeven, B.SLEUTEL)) {
      const n = await K.redis("INCR", sleutel);
      if (n === 1) await K.redis("EXPIRE", sleutel, 3600);
      return res.status(n > 10 ? 429 : 401).json({ fout: "Niet toegestaan" });
    }
    const dump = await B.maakDump(K);
    res.setHeader("Content-Type", "application/json");
    res.setHeader("Content-Disposition", `attachment; filename="${B.bestandsnaam(dump.gemaakt)}"`);
    return res.status(200).send(B.versleutel(dump));
  } catch (e) {
    console.error(e);
    return res.status(500).json({ fout: "Backup mislukt" });
  }
};
