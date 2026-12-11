/*
  Beheer van de klantpagina's. Alleen voor Stephen, via /beheer.
  Inloggen met het wachtwoord uit de Vercel-variabele BEHEER_WACHTWOORD (minimaal 12 tekens).
  Na het inloggen staat er 12 uur een beveiligde cookie (HttpOnly, Secure, SameSite=Strict).
*/
const K = require("./_lib/kern");
const F = require("./_lib/factuur");
const B = require("./_lib/backup");
const M = require("./_lib/mollie");
const Mail = require("./_lib/mail");
const Import = require("./_lib/import");

const MAX_PDF = 3 * 1024 * 1024; // 3 MB

module.exports = async function handler(req, res) {
  K.priveHeaders(res);
  try {
    if (req.method === "GET") return res.status(200).json({ ingelogd: K.ingelogd(req), ingesteld: K.WACHTWOORD.length >= 12 });
    if (req.method !== "POST") return res.status(405).end();
    if (!K.zelfdeSite(req)) return res.status(403).json({ fout: "Niet toegestaan" });

    const b = K.leesBody(req);

    if (b.actie === "inloggen") {
      if (K.WACHTWOORD.length < 12) return res.status(503).json({ fout: "Stel eerst BEHEER_WACHTWOORD in (minimaal 12 tekens) in Vercel." });
      const sleutel = `pogingen:${K.ip(req)}`;
      const pogingen = await K.redis("INCR", sleutel);
      if (pogingen === 1) await K.redis("EXPIRE", sleutel, 900);
      if (pogingen > 6) return res.status(429).json({ fout: "Te veel pogingen. Probeer het over een kwartier opnieuw." });
      if (!K.gelijk(String(b.wachtwoord || ""), K.WACHTWOORD)) return res.status(401).json({ fout: "Onjuist wachtwoord." });
      await K.redis("DEL", sleutel);
      res.setHeader("Set-Cookie", K.SESSIE_COOKIE(K.maakSessie(), K.SESSIE_UREN * 3600));
      return res.status(200).json({ ok: true });
    }
    if (b.actie === "uitloggen") {
      res.setHeader("Set-Cookie", K.SESSIE_COOKIE("", 0));
      return res.status(200).json({ ok: true });
    }

    if (!K.ingelogd(req)) return res.status(401).json({ fout: "Log opnieuw in." });

    switch (b.actie) {
      case "lijst": {
        const ids = (await K.redis("SMEMBERS", "klanten")) || [];
        const klanten = (await Promise.all(ids.map(K.klantOpId))).filter(Boolean);
        klanten.forEach((k) => { k.fase = K.fase(k); k.onderdelen = K.onderdelen(k); k.sportkeuring = { ...(k.sportkeuring || {}), status: K.keuringStatus(k) }; });
        klanten.sort((a, c) => String(c.aankomst || "9").localeCompare(String(a.aankomst || "9")));
        const jaar = K.vandaag().slice(0, 4);
        const volgendNummer = F.volgendNummer(klanten, jaar, await F.teller(K, jaar));
        const periodes = await K.leesPeriodes();
        return res.status(200).json({ klanten, paklijst: K.STANDAARD_PAKLIJST, volgendNummer, prijs: F.PRIJS_STANDAARD, periodes, bezetting: K.bezetting(klanten), onderdelen: K.ONDERDELEN, intakevragen: K.STANDAARD_INTAKEVRAGEN,
          mail: Mail.aan() ? "aan" : "uit", uitnodigingTekst: Mail.STANDAARD_UITNODIGING, kopieNaar: Mail.REPLY_TO,
          mollie: M.aan() ? (M.testmodus() ? "test" : "live") : (process.env.MOLLIE_API_KEY ? "ongeldig" : "uit") });
      }
      case "opslaan": {
        const inv = b.klant || {};
        let k = inv.id ? await K.klantOpId(inv.id) : null;
        if (inv.id && !k) return res.status(404).json({ fout: "Klant niet gevonden." });
        if (!K.tekst(inv.voornaam, 60)) return res.status(400).json({ fout: "Vul een voornaam in." });
        const nieuw = !k;
        if (!k) k = { id: K.nieuwId(), token: K.nieuwToken(), aangemaakt: new Date().toISOString() };
        const d = (v) => (K.geldigeDatum(v) ? v : "");
        const t = (v) => (/^\d{2}:\d{2}$/.test(v || "") ? v : "");
        // Wat de klant zelf kan wijzigen, nemen we alleen over als Stephen het in zijn formulier heeft aangepast.
        // Zo overschrijft een beheerscherm dat al even openstaat niets wat de klant intussen heeft gedaan.
        const org = inv.origineel || {}, vooraf = JSON.parse(JSON.stringify(k));
        const pad = (o, p) => p.split(".").reduce((x, s) => (x == null ? undefined : x[s]), o);
        const gewijzigd = (p, norm = (x) => String(x ?? "")) => nieuw || norm(pad(inv, p)) !== norm(pad(org, p));
        Object.assign(k, {
          voornaam: K.tekst(inv.voornaam, 60),
          achternaam: K.tekst(inv.achternaam, 80),
          email: K.tekst(inv.email, 254),
          telefoon: K.schoonTelefoon(inv.telefoon),
          functie: K.tekst(inv.functie, 120),
          bedrijf: K.tekst(inv.bedrijf, 120),
          aankomst: d(inv.aankomst),
          vertrek: d(inv.vertrek),
          ophaaltijd: t(inv.ophaaltijd),
          ophaalplek: K.tekst(inv.ophaalplek, 160),
          terugtijd: t(inv.terugtijd),
          intake: { link: /^https:\/\//.test(inv.intake?.link || "") ? K.tekst(inv.intake.link, 500) : "", ingevuld: !!inv.intake?.ingevuld, samenvatting: K.langeTekst(inv.intake?.samenvatting, 4000),
            vragen: K.schoneIntakevragen(inv.intake?.vragen), gedeeld: !!inv.intake?.gedeeld },
          paklijst: String(inv.paklijst || "").split("\n").map((s) => K.tekst(s, 120)).filter(Boolean).slice(0, 30).join("\n"),
          onderdelen: Object.fromEntries(Object.keys(K.ONDERDELEN).map((n) => [n, !!inv.onderdelen?.[n]])),
          sportkeuring: (() => {
            // Wijzigde Stephen de status niet, dan de huidige houden: de klant kan intussen "gemaild" hebben gemeld.
            const nu = K.keuringStatus(k), gekozen = inv.sportkeuring?.status;
            const st = !["open", "verstuurd", "akkoord"].includes(gekozen) || gekozen === inv.keuringOrigineel ? nu : gekozen;
            return { ...(k.sportkeuring || {}), status: st, ontvangen: st === "akkoord" };
          })(),
          // Welke periodes deze klant mag kiezen. Leeg = alle (ook periodes die je later toevoegt).
          periodesAanbod: await (async () => {
            const alle = (await K.leesPeriodes()).map((x) => x.id);
            const aan = alle.filter((id) => inv.aanbod?.[id] === true);
            return aan.length === alle.length ? [] : aan;
          })(),
          sessies: [0, 1, 2].map((i) => ({ datum: d(inv.sessies?.[i]?.datum), tijd: t(inv.sessies?.[i]?.tijd), waar: K.tekst(inv.sessies?.[i]?.waar, 120) })),
        });
        for (const veld of ["voornaam", "achternaam", "email", "telefoon", "aankomst", "vertrek"]) if (!gewijzigd(veld)) k[veld] = vooraf[veld];
        // Periode: Stephen kan hem kiezen, wissen of bevestigen. Aankomst en vertrek volgen de periode.
        const pid = String(inv.periode?.id || "");
        if (!gewijzigd("periode.id")) { if (k.periode) k.periode.bevestigd = !!inv.periode?.bevestigd; }
        else if (!pid) k.periode = null;
        else {
          const p = (await K.leesPeriodes()).find((x) => x.id === pid);
          if (p && k.periode?.id !== p.id) {
            k.periode = { id: p.id, start: p.start, eind: p.eind, gekozen: new Date().toISOString(), door: "stephen" };
            k.aankomst = p.start; k.vertrek = p.eind;
          }
          if (k.periode) k.periode.bevestigd = !!inv.periode?.bevestigd;
        }
        const f = inv.factuur || {};
        // Factuurgegevens van de klant: alleen overschrijven als Stephen ze in het formulier heeft aangepast,
        // zodat gegevens die de klant intussen zelf heeft ingevuld niet verloren gaan.
        const oud = inv.gegevensOrigineel || {};
        const aangepast = ["soort", ...Object.keys(F.KLANT_VELDEN)].some((v) => (f[v] || "") !== (oud[v] || ""));
        const gegevens = aangepast ? { ...F.schoneGegevens(f, K), door: "stephen" } : {};
        k.factuur = {
          ...(k.factuur || {}),
          ...gegevens,
          // Een eenmaal uitgegeven nummer en datum worden nooit leeggemaakt.
          nummer: K.tekst(f.nummer, 40) || k.factuur?.nummer || "", datum: d(f.datum) || k.factuur?.datum || "", vervaldatum: d(f.vervaldatum), betaald: !!f.betaald,
          betaallink: /^https:\/\/\S+$/.test(String(f.betaallink || "").trim()) ? K.tekst(f.betaallink, 500) : "",
          prijs: K.tekst(f.prijs, 20), btwPct: [21, 9, 0].includes(Number(f.btwPct)) ? Number(f.btwPct) : 21,
        };
        // Hetzelfde factuurnummer mag maar bij één klant staan.
        if (k.factuur.nummer) {
          const ids = (await K.redis("SMEMBERS", "klanten")) || [];
          const anderen = (await Promise.all(ids.filter((i) => i !== k.id).map(K.klantOpId))).filter(Boolean);
          const dubbel = anderen.find((x) => x.factuur?.nummer === k.factuur.nummer);
          if (dubbel) return res.status(409).json({ fout: `Factuurnummer ${k.factuur.nummer} staat al bij ${dubbel.voornaam || "een andere klant"}.` });
        }
        // Betaald (bijv. via Mollie) niet terugzetten met een verouderd scherm.
        if (!gewijzigd("factuur.betaald", (x) => !!x)) {
          for (const veld of ["betaald", "betaaldOp", "betaalwijze", "mollieId"]) if (vooraf.factuur && veld in vooraf.factuur) k.factuur[veld] = vooraf.factuur[veld];
        }
        await F.geefUit(k, K);
        await F.onthoudNummer(K, k.factuur.nummer);
        // Vlucht alleen overschrijven als Stephen hem in het formulier heeft aangepast,
        // zodat een vlucht die de klant intussen heeft doorgegeven niet verloren gaat.
        const v = inv.vlucht || {}, was = inv.vluchtOrigineel || {};
        if (K.VLUCHT_VELDEN.some((f) => (v[f] || "") !== (was[f] || ""))) k.vlucht = K.schoneVlucht(v, "stephen");
        await K.bewaarKlant(k);
        if (nieuw) {
          await K.redis("SET", `link:${k.token}`, k.id);
          await K.redis("SADD", "klanten", k.id);
        }
        return res.status(200).json({ ok: true, klant: { ...k, onderdelen: K.onderdelen(k) } });
      }
      case "aanmeldingen": {
        return res.status(200).json({ aanmeldingen: await K.alleAanmeldingen(), dagen: K.AANMELDING_DAGEN_AFGEWEZEN });
      }
      case "aanmeldingStatus": {
        const a = await K.aanmeldingOpId(b.id);
        if (!a) return res.status(404).json({ fout: "Aanmelding niet gevonden." });
        if (!["nieuw", "intake", "afgewezen"].includes(b.status)) return res.status(400).json({ fout: "Onbekende status." });
        a.status = b.status;
        if (b.status === "intake") {
          const i = b.intake || {};
          a.intake = { datum: K.geldigeDatum(i.datum) ? i.datum : "", tijd: /^\d{2}:\d{2}$/.test(i.tijd || "") ? i.tijd : "", waar: K.tekst(i.waar, 200) };
        }
        a.notitie = K.tekst(b.notitie ?? a.notitie, 1000);
        // Afgewezen: na 30 dagen automatisch gewist (AVG). Terugdraaien haalt die termijn weg.
        await K.bewaarAanmelding(a, b.status === "afgewezen" ? K.AANMELDING_DAGEN_AFGEWEZEN : 0);
        return res.status(200).json({ ok: true, aanmelding: a });
      }
      case "uitnodiging": {
        // Intake-uitnodiging in huisstijl: eerst voorbeeld (versturen=false), dan versturen.
        const a = await K.aanmeldingOpId(b.id);
        if (!a) return res.status(404).json({ fout: "Aanmelding niet gevonden." });
        const v = a.velden || {}, i = b.intake || {};
        if (!K.geldigeDatum(i.datum) || !/^\d{2}:\d{2}$/.test(i.tijd || "")) return res.status(400).json({ fout: "Vul een datum en tijd in." });
        const mail = Mail.uitnodiging({
          naam: K.tekst(v.voornaam, 60), datumTekst: K.datumLang(i.datum), tijd: i.tijd, waar: K.tekst(i.waar, 200),
          tekst: K.langeTekst(b.tekst, 3000) || Mail.STANDAARD_UITNODIGING, onderwerp: K.tekst(b.onderwerp, 150),
        });
        if (!b.versturen) return res.status(200).json({ ok: true, ...mail, aan: v.email || "" });
        if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(v.email || "")) return res.status(400).json({ fout: "Deze aanmelding heeft geen geldig e-mailadres." });
        try { await Mail.verstuur({ aan: v.email, onderwerp: mail.onderwerp, html: mail.html, text: mail.text }); }
        catch (e) { return res.status(502).json({ fout: e.message }); }
        a.status = "intake";
        a.intake = { datum: i.datum, tijd: i.tijd, waar: K.tekst(i.waar, 200), uitgenodigd: new Date().toISOString() };
        a.notitie = K.tekst(b.notitie ?? a.notitie, 1000);
        await K.bewaarAanmelding(a, 0);
        return res.status(200).json({ ok: true, aanmelding: a });
      }
      case "aanmeldingImport": {
        // Oude aanmeldingen uit een Formspree-mail of -export overzetten. Eerst voorbeeld, dan opslaan.
        const gelezen = Import.lees(String(b.tekst || "").slice(0, 500000)).slice(0, 200);
        const datum = K.geldigeDatum(b.datum) ? new Date(b.datum + "T12:00:00Z").toISOString() : "";
        const bekend = new Set([...(await K.alleAanmeldingen()), ...(await K.alleKlanten())]
          .map((x) => String((x.velden ? x.velden.email : x.email) || "").toLowerCase()).filter(Boolean));
        const uitkomst = gelezen.map((g) => {
          const a = K.maakAanmelding(g.paren, g.ontvangen || datum);
          if (!a) return { fout: "Geen voornaam of geldig e-mailadres gevonden.", velden: Object.fromEntries(g.paren.slice(0, 3)) };
          const dubbel = bekend.has(a.velden.email.toLowerCase());
          bekend.add(a.velden.email.toLowerCase());
          return { a, dubbel };
        });
        if (b.opslaan) {
          for (const u of uitkomst) if (u.a && !u.dubbel) { await K.bewaarAanmelding(u.a); await K.redis("SADD", "aanmeldingen", u.a.id); }
        }
        return res.status(200).json({ ok: true, opgeslagen: !!b.opslaan, resultaat: uitkomst.map((u) => u.a
          ? { naam: [u.a.velden.voornaam, u.a.velden.achternaam].filter(Boolean).join(" "), email: u.a.velden.email, telefoon: u.a.velden.telefoon, antwoorden: u.a.antwoorden.length, ontvangen: u.a.ontvangen, dubbel: u.dubbel }
          : { fout: u.fout }) });
      }
      case "aanmeldingWeg": {
        await K.redis("DEL", `aanmelding:${String(b.id).replace(/[^a-f0-9]/g, "")}`);
        await K.redis("SREM", "aanmeldingen", String(b.id));
        return res.status(200).json({ ok: true });
      }
      case "naarKlant": {
        const a = await K.aanmeldingOpId(b.id);
        if (!a) return res.status(404).json({ fout: "Aanmelding niet gevonden." });
        const v = a.velden || {};
        const naam = [v.voornaam, v.achternaam].filter(Boolean).join(" ");
        const k = {
          id: K.nieuwId(), token: K.nieuwToken(), aangemaakt: new Date().toISOString(),
          voornaam: v.voornaam || "", achternaam: v.achternaam || "", email: v.email || "", telefoon: v.telefoon || "",
          functie: v.functie || "", bedrijf: v.bedrijf || "", leeftijd: v.leeftijd || "",
          aanmelding: { ontvangen: a.ontvangen, antwoorden: a.antwoorden || [], intake: a.intake || null, notitie: a.notitie || "" },
          factuur: { soort: v.bedrijf ? "bedrijf" : "particulier", bedrijf: v.bedrijf || "", tav: naam },
          onderdelen: Object.fromEntries(Object.entries(K.ONDERDELEN).map(([n, d]) => [n, n === "periode" ? true : d.standaard])),
        };
        await K.bewaarKlant(k);
        await K.redis("SET", `link:${k.token}`, k.id);
        await K.redis("SADD", "klanten", k.id);
        // De aanmelding zelf is nu overbodig: alles staat bij de klant.
        await K.redis("DEL", `aanmelding:${a.id}`);
        await K.redis("SREM", "aanmeldingen", a.id);
        return res.status(200).json({ ok: true, klant: { ...k, onderdelen: K.onderdelen(k) } });
      }
      case "periodes": {
        const lijst = K.schonePeriodes(b.periodes);
        await K.redis("SET", "periodes", JSON.stringify(lijst));
        // Data van een periode aangepast? Dan schuiven de klanten in die periode mee.
        for (const k of await K.alleKlanten()) {
          const p = k.periode && lijst.find((x) => x.id === k.periode.id);
          if (p && (p.start !== k.periode.start || p.eind !== k.periode.eind)) {
            Object.assign(k.periode, { start: p.start, eind: p.eind });
            k.aankomst = p.start; k.vertrek = p.eind;
            await K.bewaarKlant(k);
          }
        }
        return res.status(200).json({ ok: true, periodes: lijst });
      }
      case "factuur": {
        const k = await K.klantOpId(b.id);
        if (!k) return res.status(404).json({ fout: "Klant niet gevonden." });
        const pdf = String(b.pdf || "");
        const bytes = Buffer.from(pdf, "base64");
        if (bytes.length > MAX_PDF) return res.status(413).json({ fout: "De PDF is groter dan 3 MB." });
        if (bytes.subarray(0, 5).toString() !== "%PDF-") return res.status(400).json({ fout: "Dit is geen PDF." });
        await K.redis("SET", `klant:${k.id}:factuur`, pdf);
        k.factuur = { ...(k.factuur || {}), heeftPdf: true, bestand: K.tekst(b.bestandsnaam, 120) };
        await K.bewaarKlant(k);
        return res.status(200).json({ ok: true, klant: k });
      }
      case "factuurWeg": {
        const k = await K.klantOpId(b.id);
        if (!k) return res.status(404).json({ fout: "Klant niet gevonden." });
        await K.redis("DEL", `klant:${k.id}:factuur`);
        k.factuur = { ...(k.factuur || {}), heeftPdf: false, bestand: "" };
        await K.bewaarKlant(k);
        return res.status(200).json({ ok: true, klant: k });
      }
      case "nieuweLink": {
        const k = await K.klantOpId(b.id);
        if (!k) return res.status(404).json({ fout: "Klant niet gevonden." });
        await K.redis("DEL", `link:${k.token}`);
        k.token = K.nieuwToken();
        await K.redis("SET", `link:${k.token}`, k.id);
        await K.bewaarKlant(k);
        return res.status(200).json({ ok: true, klant: k });
      }
      case "verwijderen": {
        const k = await K.klantOpId(b.id);
        if (!k) return res.status(404).json({ fout: "Klant niet gevonden." });
        await K.redis("DEL", `link:${k.token}`, `klant:${k.id}`, `klant:${k.id}:factuur`);
        await K.redis("SREM", "klanten", k.id);
        return res.status(200).json({ ok: true });
      }
      case "statistieken": {
        // Opgetelde tellers van de laatste N dagen (zie api/meten.js). Eén Upstash-opdracht per dag.
        const n = [1, 7, 30, 90, 365].includes(Number(b.dagen)) ? Number(b.dagen) : 30;
        const eind = new Date(K.vandaag() + "T12:00:00Z");
        const datums = Array.from({ length: n }, (_, i) => new Date(eind - (n - 1 - i) * 864e5).toISOString().slice(0, 10));
        const rijen = await Promise.all(datums.map((d) => K.redis("HGETALL", `stat:${d}`)));
        const totaal = {};
        const perDag = datums.map((datum, i) => {
          const r = rijen[i] || [];
          const dag = { datum, pv: 0, bezoek: 0, aanmelding: 0 };
          for (let j = 0; j + 1 < r.length; j += 2) {
            const veld = r[j], waarde = Number(r[j + 1]) || 0;
            if (veld.startsWith("_")) continue;
            totaal[veld] = (totaal[veld] || 0) + waarde;
            if (veld === "pv") dag.pv = waarde;
            if (veld === "bezoek") dag.bezoek = waarde;
            if (veld === "form|verstuurd") dag.aanmelding = waarde;
          }
          return dag;
        });
        // Bij "Vandaag": bezoeken en weergaven per uur
        const perUur = n === 1 ? Array.from({ length: 24 }, (_, u) => {
          const h = String(u).padStart(2, "0");
          return { uur: h, bezoek: totaal[`uur|${h}`] || 0, pv: totaal[`uurpv|${h}`] || 0 };
        }) : null;
        return res.status(200).json({ ok: true, dagen: n, perDag, perUur, nuUur: K.uurNu(), totaal });
      }
      case "live": {
        // Open pagina's met activiteit in de laatste 5 minuten (zie api/meten.js)
        const nu = Date.now();
        await K.redis("ZREMRANGEBYSCORE", "live", 0, nu - 5 * 60 * 1000);
        const leden = (await K.redis("ZRANGE", "live", 0, -1)) || [];
        const perPagina = {};
        leden.forEach((l) => { const p = String(l).split("|")[1] || "/overig"; perPagina[p] = (perPagina[p] || 0) + 1; });
        return res.status(200).json({ ok: true, nu: leden.length, perPagina, tijd: new Date(nu).toISOString() });
      }
      case "backup": {
        if (!B.ingesteld()) return res.status(503).json({ fout: "Stel eerst BACKUP_SLEUTEL in (minimaal 24 tekens) in Vercel en klik daarna op Redeploy." });
        const dump = await B.maakDump(K);
        return res.status(200).json({ ok: true, bestand: B.bestandsnaam(dump.gemaakt), inhoud: B.versleutel(dump), klanten: dump.sets.klanten.length });
      }
      case "terugzetten": {
        if (b.bevestiging !== "TERUGZETTEN") return res.status(400).json({ fout: "Typ TERUGZETTEN om te bevestigen." });
        const dump = B.ontsleutel(String(b.inhoud || ""));
        const r = await B.zetTerug(K, dump);
        return res.status(200).json({ ok: true, ...r });
      }
      default:
        return res.status(400).json({ fout: "Onbekende actie." });
    }
  } catch (e) {
    console.error(e);
    return res.status(500).json({ fout: /^(Opslag|Backup)/.test(String(e.message || e)) ? e.message : "Er ging iets mis." });
  }
};
