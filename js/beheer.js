/* Beheer van de klantpagina's. Praat alleen met /api/beheer. */
(function () {
  var $ = function (s, el) { return (el || document).querySelector(s); };
  var schermen = document.querySelectorAll("[data-scherm]");
  var form = $("[data-form]");
  var huidig = null;        // de klant die open staat
  var standaardPak = "", volgendNummer = "";
  var DELEN = {}, periodes = [], bezetting = {}, mollie = "";

  function toon(naam) {
    if (naam !== "statistieken") stopVerversen();
    schermen.forEach(function (s) { s.hidden = s.dataset.scherm !== naam; });
    $("[data-uitloggen]").hidden = naam === "inloggen";
    window.scrollTo(0, 0);
  }
  function melding(scherm, tekst) { $('[data-scherm="' + scherm + '"] [data-melding]').textContent = tekst || ""; }

  function api(body) {
    return fetch("/api/beheer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), credentials: "same-origin" })
      .then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (d) {
          if (r.status === 401 && body.actie !== "inloggen") { toon("inloggen"); throw new Error("Log opnieuw in."); }
          if (!r.ok) throw new Error(d.fout || "Er ging iets mis.");
          return d;
        });
      });
  }
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var datum = function (d) { return d ? new Date(d + "T12:00:00").toLocaleDateString("nl-NL", { day: "numeric", month: "short", year: "numeric" }) : "?"; };
  var linkVan = function (k) { return location.origin + "/k/" + k.token; };
  var FASE = { voorbereiding: "Voorbereiding", reset: "Nu bezig", nazorg: "Nazorg" };

  /* ---------- Start ---------- */
  fetch("/api/beheer", { credentials: "same-origin" }).then(function (r) { return r.json(); }).then(function (d) {
    if (!d.ingesteld) { toon("inloggen"); melding("inloggen", "Stel eerst BEHEER_WACHTWOORD in bij Vercel (minimaal 12 tekens)."); return; }
    d.ingelogd ? laadLijst() : toon("inloggen");
  }).catch(function () { toon("inloggen"); melding("inloggen", "Beheer is niet bereikbaar."); });

  $("[data-login]").addEventListener("submit", function (e) {
    e.preventDefault();
    melding("inloggen", "");
    api({ actie: "inloggen", wachtwoord: e.target.wachtwoord.value }).then(function () { e.target.reset(); laadLijst(); })
      .catch(function (err) { melding("inloggen", err.message); });
  });
  $("[data-uitloggen]").addEventListener("click", function () { api({ actie: "uitloggen" }).then(function () { toon("inloggen"); }); });

  /* ---------- Overzicht ---------- */
  function laadLijst() {
    api({ actie: "lijst" }).then(function (d) {
      standaardPak = d.paklijst;
      volgendNummer = d.volgendNummer;
      DELEN = d.onderdelen || {};
      STANDAARDVRAGEN = d.intakevragen || [];
      mollie = d.mollie || "";
      mailAan = d.mail === "aan"; uitnodigingTekst = d.uitnodigingTekst || ""; kopieNaar = d.kopieNaar || "";
      periodes = d.periodes || [];
      bezetting = d.bezetting || {};
      tekenOnderdelen();
      tekenPeriodes();
      laadAanmeldingen();
      var ul = $("[data-lijst]");
      ul.innerHTML = d.klanten.length ? "" : '<li><span class="kp-sub">Nog geen klanten.</span></li>';
      d.klanten.forEach(function (k) {
        var li = document.createElement("li");
        li.innerHTML = '<div><strong>' + esc(k.voornaam + " " + (k.achternaam || "")) + '</strong><span class="bh-fase">' + FASE[k.fase] + '</span>' +
          '<span class="kp-sub">' + (k.aankomst ? datum(k.aankomst) + " tot " + datum(k.vertrek) : "Nog geen data") +
          " · " + (k.vlucht && k.vlucht.heenNr ? "vlucht " + esc(k.vlucht.heenNr) + " landt " + esc(k.vlucht.heenTijd) : "vlucht nog niet doorgegeven") +
          (k.onderdelen && k.onderdelen.periode && !k.periode ? " · kiest nog een periode" : "") +
          (k.onderdelen && k.onderdelen.sportkeuring ? " · sportkeuring " + ({ open: "open", verstuurd: "advies gemaild, nog bekijken", akkoord: "akkoord" }[k.sportkeuring && k.sportkeuring.status] || "open") : "") +
          " · factuur " + (!k.factuur || !k.factuur.nummer ? "wacht op gegevens" : k.factuur.betaald ? esc(k.factuur.nummer) + " betaald" : esc(k.factuur.nummer) + " open") + "</span></div>" +
          '<div class="bh-knoppen"><button class="kp-knop kp-knop--rand" type="button">Kopieer link</button><button class="kp-knop" type="button">Open</button></div>';
        var knoppen = li.querySelectorAll("button");
        knoppen[0].addEventListener("click", function () { kopieer(linkVan(k), knoppen[0]); });
        knoppen[1].addEventListener("click", function () { open(k); });
        ul.appendChild(li);
      });
      toon("lijst");
    }).catch(function (err) { melding("lijst", err.message); });
  }
  $("[data-nieuw]").addEventListener("click", function () { open(null); });
  document.querySelectorAll("[data-terug]").forEach(function (k) { k.addEventListener("click", laadLijst); });

  function kopieer(tekst, knop) {
    navigator.clipboard.writeText(tekst).then(function () {
      var oud = knop.textContent; knop.textContent = "Gekopieerd"; setTimeout(function () { knop.textContent = oud; }, 1600);
    });
  }

  /* ---------- Intakevragen ---------- */
  var STANDAARDVRAGEN = [];
  var vragenBak = $("[data-vragen]");
  function vraagRij(v) {
    var rij = document.createElement("div");
    rij.className = "bh-vraag";
    rij.innerHTML = '<label class="kp-veld">Vraag<input data-v="vraag" maxlength="200"></label>' +
      '<button class="bh-tekstknop" type="button" aria-label="Vraag verwijderen">Verwijderen</button>' +
      '<label class="kp-veld">Antwoord<textarea data-v="antwoord" rows="2" maxlength="2000" placeholder="Antwoord van de klant, in je eigen woorden"></textarea></label>';
    rij.querySelector("[data-v=vraag]").value = (v && v.vraag) || "";
    rij.querySelector("[data-v=antwoord]").value = (v && v.antwoord) || "";
    rij.querySelector("button").addEventListener("click", function () { rij.remove(); hernoem(); });
    vragenBak.appendChild(rij);
    return rij;
  }
  function hernoem() {
    Array.prototype.forEach.call(vragenBak.querySelectorAll(".bh-vraag"), function (rij, i) {
      rij.querySelector("[data-v=vraag]").name = "intake.vragen." + i + ".vraag";
      rij.querySelector("[data-v=antwoord]").name = "intake.vragen." + i + ".antwoord";
    });
  }
  function tekenVragen(lijst) {
    vragenBak.innerHTML = "";
    (lijst || []).forEach(vraagRij);
    hernoem();
  }
  $("[data-vraagerbij]").addEventListener("click", function () { var r = vraagRij(); hernoem(); r.querySelector("input").focus(); });
  $("[data-standaardvragen]").addEventListener("click", function () {
    var al = Array.prototype.map.call(vragenBak.querySelectorAll("[data-v=vraag]"), function (i) { return i.value.trim(); });
    STANDAARDVRAGEN.forEach(function (v) { if (al.indexOf(v) < 0) vraagRij({ vraag: v }); });
    hernoem();
  });

  /* ---------- Klant ---------- */
  function veld(naam) { return form.elements[naam]; }
  function waarde(k, pad) { return pad.split(".").reduce(function (o, p) { return o == null ? undefined : o[p]; }, k); }

  function open(k) {
    huidig = k;
    melding("klant", "");
    vul(k);
    toonKlantDelen();
    toon("klant");
  }

  // Formulier vullen met de gegevens zoals ze opgeslagen zijn
  function vul(k) {
    form.reset();
    tekenVragen(k && k.intake && k.intake.vragen);
    Array.prototype.forEach.call(form.elements, function (el) {
      if (!el.name) return;
      var v = k ? waarde(k, el.name) : undefined;
      if (el.type === "checkbox") el.checked = !!v;
      else if (el.tagName === "SELECT") { if (v != null && v !== "") el.value = v; }
      else el.value = v == null ? "" : v;
    });
    if (!k || !k.paklijst) veld("paklijst").value = standaardPak;
    // Onderdelen: wat de server als geldend teruggeeft, of de standaard voor een nieuwe klant
    Object.keys(DELEN).forEach(function (n) {
      var el = veld("onderdelen." + n);
      if (el) el.checked = k && k.onderdelen ? !!k.onderdelen[n] : !!DELEN[n].standaard;
    });
    vulPeriodeKeuze(k);
    var mot = k && k.aanmelding;
    var eigen = k && k.motivatie; // van vóór december 2026, toen de klant nog een motivatie invulde
    $("[data-motivatieblok]").hidden = !mot && !eigen;
    $("[data-motivatie]").innerHTML = (eigen ? "<div><dt>Motivatie (door de klant ingevuld)</dt><dd>" + esc(k.motivatie) + "</dd></div>" : "") + (mot ? antwoordenHtml(mot) : "");
    var ks = k && k.sportkeuring || {};
    $("[data-keuringstatus]").textContent = ks.status === "verstuurd" && ks.verstuurdOp ? "De klant meldde op " + datum(ks.verstuurdOp.slice(0, 10)) + " dat het advies gemaild is. Bekijk je mail en zet de status op Akkoord." : "";
    var vl = k && k.vlucht || {};
    $("[data-vluchtstatus]").textContent = !vl.heenNr ? "Nog geen vlucht doorgegeven." : vl.door === "klant" ? "Doorgegeven door de klant" + (vl.op ? " op " + datum(vl.op.slice(0, 10)) : "") + "." : "Ingevuld door jou.";
    $("[data-molliestatus]").textContent = {
      test: "Online betalen: Mollie staat aan in testmodus. De knop Betaal nu verschijnt zodra de factuur een nummer heeft.",
      live: "Online betalen: Mollie staat aan (echte betalingen). De knop Betaal nu verschijnt zodra de factuur een nummer heeft.",
      ongeldig: "Online betalen: MOLLIE_API_KEY staat in Vercel, maar klopt niet. Hij moet beginnen met test_ of live_. Plak hem opnieuw en klik op Redeploy.",
      uit: "Online betalen: Mollie staat uit. Zet MOLLIE_API_KEY in Vercel (Production) en klik op Redeploy."
    }[mollie] || "";
    veld("factuur.nummer").placeholder = "Automatisch (" + volgendNummer + ")";
    rekenTotaal();
  }

  function toonKlantDelen() {
    var k = huidig;
    $("[data-titel]").textContent = k ? (k.voornaam + " " + (k.achternaam || "")).trim() : "Nieuwe klant";
    $("[data-linkblok]").hidden = !k;
    $("[data-gevaar]").hidden = !k;
    $("[data-pdf]").closest(".bh-pdf").hidden = !k;
    if (!k) return;
    $("[data-factuurbekijk]").href = linkVan(k) + "?factuur=1";
    var fs = k.factuur || {};
    $("[data-factuurbekijk]").hidden = !(fs.heeftPdf || (fs.nummer && fs.datum));
    $("[data-factuurstatus]").textContent = fs.nummer && fs.datum
      ? (fs.betaald && fs.betaalwijze ? "Betaald via " + fs.betaalwijze + (fs.betaaldOp ? " op " + datum(fs.betaaldOp) : "") + ". " : "") + "Uitgegeven als " + fs.nummer + " op " + datum(fs.datum) + (fs.door === "klant" ? ", met gegevens van de klant" : "") + ". Pas je nu klantgegevens of het bedrag aan, dan verandert de PDF mee onder hetzelfde nummer. Is hij al betaald of geboekt, maak dan in je boekhouding een creditfactuur en vul hier een nieuw nummer in."
      : (fs.door === "klant" ? "De klant heeft gegevens ingevuld." : "Wacht op factuurgegevens van de klant.");
    var link = linkVan(k);
    $("[data-link]").textContent = link;
    $("[data-open]").href = link;
    var onderwerp = "Je persoonlijke pagina voor The Tactical RESET";
    var tekst = "Hoi " + k.voornaam + ",\n\nVanaf nu staat alles voor je RESET op één plek: je data, wat je nog moet regelen, je paklijst en je factuur.\n\n" + link +
      "\n\nDeze link is alleen voor jou. Deel hem niet.\n\nStephen";
    $("[data-mail]").href = "mailto:" + encodeURIComponent(k.email || "") + "?subject=" + encodeURIComponent(onderwerp) + "&body=" + encodeURIComponent(tekst);
    var f = k.factuur || {};
    $("[data-pdfnaam]").textContent = f.heeftPdf ? "Eigen PDF actief: " + (f.bestand || "factuur.pdf") : "";
    $("[data-pdfweg]").hidden = !f.heeftPdf;
  }

  /* Totaal incl. btw live tonen */
  function getal(t) { t = String(t || "").replace(/[^\d,.-]/g, ""); if (t.indexOf(",") > -1) t = t.replace(/\./g, "").replace(",", "."); else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, ""); return parseFloat(t) || 0; }
  var bedrag = function (n) { return n.toLocaleString("nl-NL", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
  var pct = function () { return Number(veld("factuur.btwPct").value); };
  // Prijs ex btw → totaal incl. btw
  function rekenTotaal() {
    var prijs = veld("factuur.prijs").value ? getal(veld("factuur.prijs").value) : 5450;
    $("[data-totaal]").value = "€ " + bedrag(Math.round(prijs * (100 + pct())) / 100);
  }
  // Totaal incl. btw → prijs ex btw (Nederlandse notatie: 6.594,50 of € 6594,50)
  function rekenPrijs() {
    var tot = getal($("[data-totaal]").value);
    if (tot > 0) veld("factuur.prijs").value = bedrag(Math.round(tot / (1 + pct() / 100) * 100) / 100);
  }
  veld("factuur.prijs").addEventListener("input", rekenTotaal);
  veld("factuur.btwPct").addEventListener("change", rekenTotaal);
  $("[data-totaal]").addEventListener("input", rekenPrijs);
  $("[data-totaal]").addEventListener("blur", rekenTotaal);

  $("[data-kopieer]").addEventListener("click", function (e) { kopieer(linkVan(huidig), e.target); });

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    var k = { id: huidig && huidig.id, vluchtOrigineel: (huidig && huidig.vlucht) || {}, gegevensOrigineel: (huidig && huidig.factuur) || {}, keuringOrigineel: (huidig && huidig.sportkeuring && huidig.sportkeuring.status) || "open", origineel: huidig || {} };
    Array.prototype.forEach.call(form.elements, function (el) {
      if (!el.name) return;
      var delen = el.name.split("."), doel = k;
      delen.slice(0, -1).forEach(function (p, i) { doel = doel[p] = doel[p] || (/^\d+$/.test(delen[i + 1]) ? [] : {}); });
      doel[delen[delen.length - 1]] = el.type === "checkbox" ? el.checked : el.value;
    });
    melding("klant", "Opslaan...");
    api({ actie: "opslaan", klant: k }).then(function (d) {
      var nieuw = !huidig;
      huidig = d.klant;
      vul(huidig);
      toonKlantDelen();
      melding("klant", nieuw ? "Opgeslagen. De persoonlijke link staat bovenaan." : "Opgeslagen.");
      if (nieuw) window.scrollTo(0, 0);
    }).catch(function (err) { melding("klant", err.message); });
  });

  $("[data-pdf]").addEventListener("change", function (e) {
    var bestand = e.target.files[0];
    if (!bestand) return;
    if (bestand.size > 3 * 1024 * 1024) { melding("klant", "De PDF is groter dan 3 MB."); return; }
    var lezer = new FileReader();
    lezer.onload = function () {
      melding("klant", "Factuur uploaden...");
      api({ actie: "factuur", id: huidig.id, bestandsnaam: bestand.name, pdf: String(lezer.result).split(",")[1] })
        .then(function (d) { huidig = d.klant; toonKlantDelen(); melding("klant", "Eigen PDF staat op de pagina, in plaats van de automatische factuur."); })
        .catch(function (err) { melding("klant", err.message); });
      e.target.value = "";
    };
    lezer.readAsDataURL(bestand);
  });
  $("[data-pdfweg]").addEventListener("click", function () {
    api({ actie: "factuurWeg", id: huidig.id }).then(function (d) { huidig = d.klant; toonKlantDelen(); melding("klant", "Eigen PDF verwijderd. De automatische factuur staat weer op de pagina."); })
      .catch(function (err) { melding("klant", err.message); });
  });

  $("[data-nieuwelink]").addEventListener("click", function () {
    if (!confirm("Nieuwe link maken? De oude link werkt daarna niet meer.")) return;
    api({ actie: "nieuweLink", id: huidig.id }).then(function (d) { huidig = d.klant; toonKlantDelen(); melding("klant", "Nieuwe link gemaakt. Stuur hem opnieuw naar de klant."); })
      .catch(function (err) { melding("klant", err.message); });
  });
  $("[data-verwijder]").addEventListener("click", function () {
    if (!confirm("Klant " + huidig.voornaam + " en alle gegevens definitief verwijderen?")) return;
    api({ actie: "verwijderen", id: huidig.id }).then(laadLijst).catch(function (err) { melding("klant", err.message); });
  });



  /* ---------- Aanmeldingen ---------- */
  var aanmelding = null, aanmeldDagen = 30;
  var STATUS = { nieuw: "Nieuw", intake: "Intake gepland", afgewezen: "Afgewezen" };
  function antwoordenHtml(a) {
    var r = (a.antwoorden || []).map(function (x) { return "<div><dt>" + esc(x[0]) + "</dt><dd>" + esc(x[1]) + "</dd></div>"; });
    if (a.intake && a.intake.datum) r.unshift("<div><dt>Intake</dt><dd>" + esc(datum(a.intake.datum) + (a.intake.tijd ? ", " + a.intake.tijd : "") + (a.intake.waar ? " · " + a.intake.waar : "")) + "</dd></div>");
    if (a.notitie) r.unshift("<div><dt>Jouw notitie</dt><dd>" + esc(a.notitie) + "</dd></div>");
    if (a.ontvangen) r.unshift("<div><dt>Aangemeld op</dt><dd>" + esc(new Date(a.ontvangen).toLocaleDateString("nl-NL", { day: "numeric", month: "long", year: "numeric" })) + "</dd></div>");
    return r.join("");
  }
  function laadAanmeldingen() {
    api({ actie: "aanmeldingen" }).then(function (d) {
      aanmeldDagen = d.dagen;
      var ul = $("[data-aanmeldlijst]");
      ul.innerHTML = "";
      $("[data-aanmeldblok]").hidden = !d.aanmeldingen.length;
      d.aanmeldingen.forEach(function (a) {
        var v = a.velden || {};
        var li = document.createElement("li");
        if (a.status === "afgewezen") li.className = "is-afgewezen";
        var wanneer = new Date(a.ontvangen).toLocaleDateString("nl-NL", { day: "numeric", month: "short" });
        var extra = a.status === "intake" && a.intake && a.intake.datum ? " · intake " + datum(a.intake.datum) + (a.intake.tijd ? " " + a.intake.tijd : "")
          : a.status === "afgewezen" ? " · wordt " + aanmeldDagen + " dagen na afwijzen gewist" : "";
        li.innerHTML = "<div><strong>" + esc((v.voornaam || "") + " " + (v.achternaam || "")) + '</strong><span class="bh-label bh-label--' + a.status + '">' + STATUS[a.status] + "</span>" +
          '<span class="kp-sub">Aangemeld ' + esc(wanneer) + (v.functie ? " · " + esc(v.functie) : "") + (v.bedrijf ? ", " + esc(v.bedrijf) : "") + esc(extra) + "</span></div>" +
          '<div class="bh-knoppen"><button class="kp-knop" type="button">Bekijk</button></div>';
        li.querySelector("button").addEventListener("click", function () { openAanmelding(a); });
        ul.appendChild(li);
      });
    }).catch(function (err) { melding("lijst", err.message); });
  }
  /* ---------- Oudere aanmeldingen overzetten ---------- */
  function importMelding(t) { $("[data-importmelding]").textContent = t || ""; }
  function importVraag(opslaan) {
    return api({ actie: "aanmeldingImport", tekst: $("[data-importtekst]").value, datum: $("[data-importdatum]").value, opslaan: opslaan });
  }
  function toonImport(d) {
    var r = d.resultaat || [], nieuw = r.filter(function (x) { return !x.fout && !x.dubbel; }).length;
    $("[data-importlijst]").innerHTML = r.map(function (x) {
      if (x.fout) return '<li class="is-fout">Niet gelukt: ' + esc(x.fout) + "</li>";
      return '<li class="' + (x.dubbel ? "is-dubbel" : "") + '"><strong>' + esc(x.naam) + "</strong> · " + esc(x.email) + (x.telefoon ? " · " + esc(x.telefoon) : "") +
        " · " + x.antwoorden + (x.antwoorden === 1 ? " antwoord · " : " antwoorden · ") + esc(new Date(x.ontvangen).toLocaleDateString("nl-NL", { day: "numeric", month: "short", year: "numeric" })) +
        (x.dubbel ? " · staat al in beheer, wordt overgeslagen" : "") + "</li>";
    }).join("");
    return nieuw;
  }
  $("[data-importcheck]").addEventListener("click", function () {
    if (!$("[data-importtekst]").value.trim()) return importMelding("Plak eerst een mail of CSV.");
    importVraag(false).then(function (d) {
      var nieuw = toonImport(d);
      $("[data-importok]").hidden = !nieuw;
      $("[data-importok]").textContent = nieuw === 1 ? "1 aanmelding overzetten" : nieuw + " aanmeldingen overzetten";
      importMelding(!d.resultaat.length ? "Ik herken hier geen aanmelding in. Kopieer vanaf \"Voornaam\" tot en met de laatste vraag." : nieuw ? "Klopt dit? Klik dan op overzetten." : "Niets nieuws om over te zetten.");
    }).catch(function (e) { importMelding(e.message); });
  });
  $("[data-importok]").addEventListener("click", function () {
    importVraag(true).then(function (d) {
      var nieuw = toonImport(d);
      $("[data-importok]").hidden = true;
      $("[data-importtekst]").value = ""; $("[data-importdatum]").value = "";
      importMelding(nieuw + (nieuw === 1 ? " aanmelding staat" : " aanmeldingen staan") + " nu bovenaan bij Aanmeldingen.");
      laadAanmeldingen();
    }).catch(function (e) { importMelding(e.message); });
  });

  var mailAan = false, uitnodigingTekst = "", kopieNaar = "";
  function openAanmelding(a) {
    aanmelding = a;
    var v = a.velden || {};
    $("[data-anaam]").textContent = (v.voornaam || "") + " " + (v.achternaam || "");
    $("[data-astatus]").textContent = STATUS[a.status];
    $("[data-acontact]").innerHTML = [v.email ? '<a href="mailto:' + esc(v.email) + '">' + esc(v.email) + "</a>" : "", v.telefoon ? '<a href="tel:' + esc(v.telefoon.replace(/[^\d+]/g, "")) + '">' + esc(v.telefoon) + "</a>" : "",
      esc([v.functie, v.bedrijf].filter(Boolean).join(", ")), v.leeftijd ? esc(v.leeftijd) + " jaar" : ""].filter(Boolean).join(" · ");
    $("[data-antwoorden]").innerHTML = antwoordenHtml({ antwoorden: a.antwoorden, ontvangen: a.ontvangen });
    $("[data-anotitie]").value = a.notitie || "";
    var i = a.intake || {};
    $("[data-idatum]").value = i.datum || ""; $("[data-itijd]").value = i.tijd || ""; $("[data-iwaar]").value = i.waar || "";
    $("[data-uonderwerp]").value = "Uitnodiging intakegesprek The Tactical RESET";
    $("[data-utekst]").value = uitnodigingTekst;
    $("[data-uvoorbeeldblok]").hidden = true;
    $("[data-umelding]").textContent = "";
    $("[data-intake]").hidden = !mailAan;
    $("[data-ustatus]").textContent = i.uitgenodigd
      ? "Uitnodiging verstuurd op " + new Date(i.uitgenodigd).toLocaleString("nl-NL", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }) + ". Opnieuw versturen kan, bijvoorbeeld na een nieuw tijdstip."
      : mailAan ? "" : "Versturen in huisstijl staat uit: RESEND_API_KEY ontbreekt in Vercel. Gebruik je eigen mailprogramma hieronder.";
    $("[data-afwijzen]").hidden = a.status === "afgewezen";
    $("[data-heropen]").hidden = a.status !== "afgewezen";
    melding("aanmelding", a.status === "afgewezen" ? "Afgewezen. Deze aanmelding wordt " + aanmeldDagen + " dagen na het afwijzen automatisch gewist." : "");
    toon("aanmelding");
  }
  function mailto(aan, onderwerp, tekst) {
    location.href = "mailto:" + encodeURIComponent(aan || "") + "?subject=" + encodeURIComponent(onderwerp) + "&body=" + encodeURIComponent(tekst);
  }
  function zetStatus(status, extra) {
    return api(Object.assign({ actie: "aanmeldingStatus", id: aanmelding.id, status: status, notitie: $("[data-anotitie]").value }, extra || {}))
      .then(function (d) { aanmelding = d.aanmelding; return d; });
  }
  // Meldingen bij de uitnodiging direct onder de knoppen, zodat je ze ziet
  function umelding(t) { var el = $("[data-umelding]"); el.textContent = t || ""; if (t) el.scrollIntoView({ block: "nearest", behavior: "smooth" }); }
  function compleet() {
    var d = $("[data-idatum]"), t = $("[data-itijd]");
    if (d.value && t.value) return true;
    umelding("Vul eerst een datum en tijd in voor de intake.");
    (d.value ? t : d).reportValidity();
    (d.value ? t : d).focus();
    return false;
  }
  function intakeVelden() {
    return { datum: $("[data-idatum]").value, tijd: $("[data-itijd]").value, waar: $("[data-iwaar]").value.trim() };
  }
  function uitnodigingVraag(versturen) {
    return api({ actie: "uitnodiging", id: aanmelding.id, intake: intakeVelden(), onderwerp: $("[data-uonderwerp]").value, tekst: $("[data-utekst]").value, notitie: $("[data-anotitie]").value, versturen: versturen });
  }
  $("[data-uvoorbeeld]").addEventListener("click", function () {
    var i = intakeVelden();
    if (!compleet()) return;
    umelding("");
    uitnodigingVraag(false).then(function (d) {
      $("[data-uaan]").textContent = "Aan: " + (d.aan || "geen e-mailadres") + " · Onderwerp: " + d.onderwerp + (kopieNaar ? " · Kopie naar " + kopieNaar : "");
      $("[data-uframe]").srcdoc = d.html;
      $("[data-uvoorbeeldblok]").hidden = false;
    }).catch(function (e) { umelding(e.message); });
  });
  $("[data-intake]").addEventListener("click", function () {
    var i = intakeVelden();
    if (!compleet()) return;
    var v = aanmelding.velden || {};
    var knop = $("[data-intake]");
    // Twee keer klikken in plaats van een pop-up: die blokkeren sommige browsers stilletjes.
    if (!knop.dataset.zeker) {
      knop.dataset.zeker = "1"; knop.textContent = "Klik nogmaals om te versturen";
      umelding("De uitnodiging gaat naar " + (v.email || "?") + ". Klik nogmaals op de knop om te versturen.");
      setTimeout(function () { delete knop.dataset.zeker; knop.textContent = "Verstuur uitnodiging"; }, 8000);
      return;
    }
    delete knop.dataset.zeker; knop.textContent = "Verstuur uitnodiging";
    knop.disabled = true;
    umelding("Versturen...");
    uitnodigingVraag(true).then(function (d) {
      aanmelding = d.aanmelding;
      openAanmelding(aanmelding);
      umelding("Uitnodiging verstuurd naar " + (v.email || "") + (kopieNaar ? ". Een kopie staat in je mailbox (" + kopieNaar + ")." : "."));
    }).catch(function (e) { umelding(e.message); }).then(function () { knop.disabled = false; });
  });
  $("[data-intakemailto]").addEventListener("click", function () {
    var i = intakeVelden();
    if (!compleet()) return;
    zetStatus("intake", { intake: i }).then(function () {
      var v = aanmelding.velden;
      var wanneer = new Date(i.datum + "T12:00:00").toLocaleDateString("nl-NL", { weekday: "long", day: "numeric", month: "long" }) + " om " + i.tijd + " uur";
      var delen = $("[data-utekst]").value.split(/\n\s*\n/);
      mailto(v.email, $("[data-uonderwerp]").value,
        "Hoi " + v.voornaam + ",\n\n" + [delen[0], "Datum: " + wanneer + (i.waar ? "\nWaar: " + i.waar : "")].concat(delen.slice(1)).join("\n\n") + "\n\nStephen");
      openAanmelding(aanmelding);
      umelding("Intake staat gepland. Je mailprogramma opent met de uitnodiging.");
    }).catch(function (e) { umelding(e.message); });
  });
  $("[data-afwijzen]").addEventListener("click", function () {
    if (!confirm("Aanmelding afwijzen? De gegevens worden na " + aanmeldDagen + " dagen automatisch gewist.")) return;
    zetStatus("afgewezen").then(function () {
      var v = aanmelding.velden;
      mailto(v.email, "Je aanmelding voor The Tactical RESET",
        "Hoi " + v.voornaam + ",\n\nDank je voor je aanmelding en voor je openheid. Ik heb hem zorgvuldig gelezen. Op dit moment is The Tactical RESET niet de juiste stap voor jou, en daarom ga ik niet verder met je aanmelding.\n\n" +
        "Ik wens je veel sterkte en succes met wat er op je pad ligt.\n\nStephen");
      openAanmelding(aanmelding);
    }).catch(function (e) { melding("aanmelding", e.message); });
  });
  $("[data-heropen]").addEventListener("click", function () {
    zetStatus("nieuw").then(function () { openAanmelding(aanmelding); melding("aanmelding", "Weer op Nieuw gezet."); }).catch(function (e) { melding("aanmelding", e.message); });
  });
  $("[data-aweg]").addEventListener("click", function () {
    if (!confirm("Deze aanmelding nu definitief wissen?")) return;
    api({ actie: "aanmeldingWeg", id: aanmelding.id }).then(laadLijst).catch(function (e) { melding("aanmelding", e.message); });
  });
  $("[data-naarklant]").addEventListener("click", function () {
    var notitie = $("[data-anotitie]").value;
    (notitie !== (aanmelding.notitie || "") ? zetStatus(aanmelding.status) : Promise.resolve()).then(function () {
      return api({ actie: "naarKlant", id: aanmelding.id });
    }).then(function (d) {
      open(d.klant);
      melding("klant", "Klantportaal gemaakt. Kies hieronder wat de klant ziet en stuur de link.");
    }).catch(function (e) { melding("aanmelding", e.message); });
  });

  /* ---------- Onderdelen en periodes ---------- */
  var kortDatum = function (d) { return d ? new Date(d + "T12:00:00").toLocaleDateString("nl-NL", { day: "numeric", month: "short" }) : "?"; };
  function tekenOnderdelen() {
    var doos = $("[data-onderdelen]");
    if (doos.childElementCount) return;
    Object.keys(DELEN).forEach(function (n) {
      var l = document.createElement("label");
      l.innerHTML = '<input type="checkbox" name="onderdelen.' + esc(n) + '"><strong>' + esc(DELEN[n].naam) + '</strong><small>' + esc(DELEN[n].uitleg) + "</small>";
      doos.appendChild(l);
    });
  }
  function periodeTekst(p) { return kortDatum(p.start) + " – " + kortDatum(p.eind) + " " + p.start.slice(0, 4) + (p.notitie ? " · " + p.notitie : ""); }
  function vulPeriodeKeuze(k) {
    var sel = $("[data-periodekeuze]");
    sel.innerHTML = '<option value="">Geen periode</option>';
    var gekozen = k && k.periode;
    var lijst = periodes.slice();
    if (gekozen && !lijst.some(function (p) { return p.id === gekozen.id; })) lijst.unshift({ id: gekozen.id, start: gekozen.start, eind: gekozen.eind, notitie: "verwijderde periode" });
    lijst.forEach(function (p) {
      var o = document.createElement("option");
      var bezet = bezetting[p.id] || 0;
      o.value = p.id;
      o.textContent = periodeTekst(p) + (p.plekken ? " (" + bezet + "/" + p.plekken + ")" : "");
      sel.appendChild(o);
    });
    sel.value = gekozen ? gekozen.id : "";
    // Welke periodes deze klant ziet (leeg aanbod = alle)
    var aanbod = (k && k.periodesAanbod) || [];
    var doos = $("[data-aanbod]");
    doos.innerHTML = "";
    periodes.forEach(function (p) {
      var l = document.createElement("label");
      l.className = "bh-vink";
      l.innerHTML = '<input type="checkbox" name="aanbod.' + esc(p.id) + '"' + (!aanbod.length || aanbod.indexOf(p.id) > -1 ? " checked" : "") + "> " + esc(periodeTekst(p)) +
        (p.plekken ? ' <small>(' + (bezetting[p.id] || 0) + "/" + p.plekken + ")</small>" : "");
      doos.appendChild(l);
    });
    veld("periode.bevestigd").checked = !!(gekozen && gekozen.bevestigd);
  }
  function plekOpties(n) {
    var h = '<option value="0">Onbeperkt</option>';
    for (var i = 1; i <= 20; i++) h += '<option value="' + i + '"' + (Number(n) === i ? " selected" : "") + ">" + i + "</option>";
    return h;
  }
  function periodeRij(p) {
    var div = document.createElement("div");
    div.className = "bh-periode";
    div.dataset.id = p.id || "";
    div.innerHTML = '<label class="kp-veld">Van<input type="date" data-v="start" value="' + esc(p.start || "") + '"></label>' +
      '<label class="kp-veld">Tot en met<input type="date" data-v="eind" value="' + esc(p.eind || "") + '"></label>' +
      '<label class="kp-veld">Plekken<select data-v="plekken">' + plekOpties(p.plekken) + '</select></label>' +
      '<label class="kp-veld">Notitie voor de klant<input maxlength="80" data-v="notitie" value="' + esc(p.notitie || "") + '" placeholder="Bijv. Pasen"></label>' +
      '<button class="bh-tekstknop bh-rood" type="button">Weg</button>' +
      (p.id ? '<p class="bh-periode__bezet">' + (bezetting[p.id] || 0) + " klant(en) gekozen" + "</p>" : "");
    div.querySelector("button").addEventListener("click", function () { div.remove(); });
    return div;
  }
  function tekenPeriodes() {
    var doos = $("[data-periodes]");
    doos.innerHTML = periodes.length ? "" : '<p class="kp-klein">Nog geen periodes.</p>';
    periodes.forEach(function (p) { doos.appendChild(periodeRij(p)); });
  }
  $("[data-periodeplus]").addEventListener("click", function () {
    var doos = $("[data-periodes]");
    if (!doos.querySelector(".bh-periode")) doos.innerHTML = "";
    doos.appendChild(periodeRij({}));
  });
  $("[data-periodesopslaan]").addEventListener("click", function () {
    var lijst = Array.prototype.map.call(document.querySelectorAll(".bh-periode"), function (r) {
      var p = { id: r.dataset.id };
      r.querySelectorAll("[data-v]").forEach(function (i) { p[i.dataset.v] = i.value; });
      return p;
    });
    var fout = lijst.filter(function (p) { return !p.start || !p.eind || p.eind < p.start; }).length;
    var meld = function (t) { $("[data-periodemelding]").textContent = t; };
    if (fout) return meld("Vul bij elke periode een begin- en einddatum in (einde na begin).");
    meld("Opslaan...");
    api({ actie: "periodes", periodes: lijst }).then(function (d) {
      periodes = d.periodes; tekenPeriodes(); vulPeriodeKeuze(huidig); meld("Opgeslagen: " + periodes.length + " periode(s).");
    }).catch(function (e) { meld(e.message); });
  });

  /* ---------- Statistieken (zie api/meten.js) ---------- */
  var periode = 30;
  var PAGINA = { "/": "Homepage", "/aanmelden": "Aanmeldpagina", "/privacy": "Privacyverklaring", "/overig": "Overige pagina's" };
  var SECTIE = { top: "Bovenaan (eerste scherm)", interventie: "Je bent succesvol. Maar ben je nog in control?", programma: "Het programma: 7 dagen", selectie: "Selectie: niet voor iedereen", begeleiding: "Begeleiding (Stephen)", traject: "Het traject", investering: "Investering (prijs)", aanmelden: "Klaar om de knop om te zetten?", faq: "Veelgestelde vragen", formulier: "Het formulier" };
  var VOLGORDE = ["top", "interventie", "programma", "selectie", "begeleiding", "traject", "investering", "aanmelden", "faq"];
  var BRON = { direct: "Direct (adres getypt, bladwijzer, QR-code of app)", google: "Google", linkedin: "LinkedIn", instagram: "Instagram", facebook: "Facebook", x: "X (Twitter)", gmail: "Gmail", outlook: "Outlook", bing: "Bing", duckduckgo: "DuckDuckGo", chatgpt: "ChatGPT" };
  var DOEL = { aanmelden: "Aanmelden-knop", mail: "E-mailadres", bellen: "Telefoonnummer", whatsapp: "WhatsApp", linkedin: "LinkedIn", instagram: "Instagram", privacy: "Privacyverklaring", extern: "Link naar andere site", intern: "Link binnen de site" };
  var PLEK = { hero: "bovenaan", menu: "in het menu", sticky: "in de zwevende knop (mobiel)", footer: "onderaan in de footer", slot: "in het slotblok", pagina: "op de pagina" };
  var LAND = { NL: "Nederland", BE: "België", DE: "Duitsland", ES: "Spanje", GB: "Verenigd Koninkrijk", US: "Verenigde Staten", FR: "Frankrijk", "??": "Onbekend" };

  function el(tag, cls, tekst) { var e = document.createElement(tag); if (cls) e.className = cls; if (tekst != null) e.textContent = tekst; return e; }
  var getalNL = function (n) { return Number(n || 0).toLocaleString("nl-NL"); };
  var procent = function (a, b) { return b ? Math.round((a / b) * 100) + "%" : "–"; };

  // Blok met titel, uitleg en inhoud
  function blok(titel, uitleg) {
    var b = el("section", "st-blok");
    b.appendChild(el("h2", null, titel));
    if (uitleg) b.appendChild(el("p", "kp-klein st-uitlegtekst", uitleg));
    return b;
  }
  // Lijst met horizontale balken: [{label, waarde, extra}]
  function balken(rijen, max, leegTekst) {
    var ul = el("ul", "st-balken");
    if (!rijen.length) { ul.appendChild(el("li", "kp-sub", leegTekst || "Nog geen gegevens.")); return ul; }
    max = max || Math.max.apply(null, rijen.map(function (r) { return r.waarde; })) || 1;
    rijen.forEach(function (r) {
      var li = el("li");
      li.appendChild(el("span", "st-label", r.label));
      var spoor = el("span", "st-spoor"), vul = el("span", "st-vul");
      vul.style.width = Math.max(r.waarde ? 1.5 : 0, (r.waarde / max) * 100) + "%";
      spoor.appendChild(vul); li.appendChild(spoor);
      li.appendChild(el("span", "st-getal", getalNL(r.waarde) + (r.extra ? "  ·  " + r.extra : "")));
      ul.appendChild(li);
    });
    return ul;
  }
  // Alle tellers die met een voorvoegsel beginnen, als {rest: aantal}
  function groep(t, voor) {
    var uit = {};
    Object.keys(t).forEach(function (k) { if (k.indexOf(voor) === 0) uit[k.slice(voor.length)] = t[k]; });
    return uit;
  }
  function gesorteerd(obj, naam, maxRijen) {
    var rijen = Object.keys(obj).map(function (k) { return { label: naam(k), waarde: obj[k] }; }).sort(function (a, b) { return b.waarde - a.waarde; });
    if (maxRijen && rijen.length > maxRijen) {
      var rest = rijen.slice(maxRijen).reduce(function (s, r) { return s + r.waarde; }, 0);
      rijen = rijen.slice(0, maxRijen).concat([{ label: "Overige", waarde: rest }]);
    }
    return rijen;
  }

  // Live-teller en (bij "Vandaag") de cijfers vanzelf verversen zolang dit scherm open is
  var liveTimer = null, statsTimer = null;
  function stopVerversen() { clearInterval(liveTimer); clearInterval(statsTimer); liveTimer = statsTimer = null; }
  function zichtbaar() { return document.visibilityState === "visible" && !$('[data-scherm="statistieken"]').hidden; }
  function laadLive() {
    api({ actie: "live" }).then(function (d) {
      $("[data-livegetal]").textContent = d.nu;
      $("[data-liveuitleg]").textContent = (d.nu === 1 ? "open pagina" : "open pagina's") + " in de laatste 5 minuten · bijgewerkt " +
        new Date(d.tijd).toLocaleTimeString("nl-NL", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
      var ul = $("[data-livepaginas]"); ul.innerHTML = "";
      Object.keys(d.perPagina).sort(function (a, b) { return d.perPagina[b] - d.perPagina[a]; }).forEach(function (p) {
        ul.appendChild(el("li", null, (PAGINA[p] || p) + ": " + d.perPagina[p]));
      });
      $("[data-live]").classList.toggle("is-actief", d.nu > 0);
    }).catch(function () { /* volgende keer opnieuw */ });
  }
  document.addEventListener("visibilitychange", function () { if (zichtbaar()) { laadLive(); if (periode === 1) laadStats(true); } });

  function laadStats(stil) {
    if (!stil) melding("statistieken", "Laden...");
    toon("statistieken");
    if (!liveTimer) { laadLive(); liveTimer = setInterval(function () { if (zichtbaar()) laadLive(); }, 15000); }
    clearInterval(statsTimer); statsTimer = null;
    if (periode === 1) statsTimer = setInterval(function () { if (zichtbaar()) laadStats(true); }, 60000);
    document.querySelectorAll("[data-periode]").forEach(function (k) { k.setAttribute("aria-pressed", String(Number(k.dataset.periode) === periode)); });
    var y = window.scrollY;
    api({ actie: "statistieken", dagen: periode }).then(function (d) { melding("statistieken", ""); tekenStats(d); if (stil) window.scrollTo(0, y); })
      .catch(function (err) { melding("statistieken", err.message); });
  }
  $("[data-naarstats]").addEventListener("click", function () { laadStats(); });
  document.querySelectorAll("[data-periode]").forEach(function (k) {
    k.addEventListener("click", function () { periode = Number(k.dataset.periode); laadStats(); });
  });

  function tekenStats(d) {
    var t = d.totaal, doos = $("[data-stats]");
    doos.innerHTML = "";
    var bezoeken = t.bezoek || 0, pv = t.pv || 0, verstuurd = t["form|verstuurd"] || 0;

    if (!pv) {
      doos.appendChild(el("p", "bh-status", d.dagen === 1 ? "Vandaag nog geen bezoeken gemeten." : "Nog geen metingen in deze periode."));
      return;
    }

    /* Kerncijfers */
    var tegels = el("div", "st-tegels");
    [["Bezoeken", getalNL(bezoeken), "keer binnengekomen op de site"],
     ["Paginaweergaven", getalNL(pv), "pagina's bekeken"],
     ["Aanmeldingen", getalNL(verstuurd), "formulieren verstuurd"],
     ["Conversie", procent(verstuurd, bezoeken), "van de bezoeken leidt tot een aanmelding"]].forEach(function (x) {
      var tg = el("div", "st-tegel");
      tg.appendChild(el("span", "st-tegel__naam", x[0]));
      tg.appendChild(el("strong", "st-tegel__getal", x[1]));
      tg.appendChild(el("span", "st-tegel__uitleg", x[2]));
      tegels.appendChild(tg);
    });
    doos.appendChild(tegels);

    /* Per dag, of bij "Vandaag" per uur */
    var b;
    if (d.perUur) { b = tekenUren(d); doos.appendChild(b); }
    else {
    b = blok("Bezoeken per dag", "Elke balk is een dag. Houd je muis op een balk voor de cijfers van die dag.");
    var grafiek = el("div", "st-dagen");
    var maxDag = Math.max.apply(null, d.perDag.map(function (x) { return x.bezoek; })) || 1;
    d.perDag.forEach(function (x) {
      var kolom = el("span", "st-dag");
      var balk = el("span", "st-dag__balk");
      balk.style.height = (x.bezoek ? Math.max(3, (x.bezoek / maxDag) * 100) : 0) + "%";
      kolom.title = new Date(x.datum + "T12:00:00").toLocaleDateString("nl-NL", { weekday: "short", day: "numeric", month: "short" }) +
        ": " + x.bezoek + " bezoeken, " + x.pv + " paginaweergaven" + (x.aanmelding ? ", " + x.aanmelding + " aanmelding(en)" : "");
      kolom.tabIndex = 0;
      kolom.setAttribute("aria-label", kolom.title);
      if (x.aanmelding) kolom.classList.add("st-dag--aanmelding");
      kolom.appendChild(balk);
      grafiek.appendChild(kolom);
    });
    b.appendChild(grafiek);
    var as = el("div", "st-as");
    as.appendChild(el("span", null, datum(d.perDag[0].datum)));
    as.appendChild(el("span", null, "hoogste dag: " + maxDag + " bezoeken"));
    as.appendChild(el("span", null, datum(d.perDag[d.perDag.length - 1].datum)));
    b.appendChild(as);
    if (verstuurd) b.appendChild(el("p", "kp-klein st-uitlegtekst", "Een gouden stip boven een dag = op die dag is er een aanmelding verstuurd."));
    doos.appendChild(b);
    }

    /* Aanmeldformulier: waar haken mensen af? */
    b = blok("Aanmeldformulier: waar haken mensen af?", "Elke regel laat zien hoeveel mensen die stap haalden. Het percentage is ten opzichte van de regel erboven. Een grote daling wijst op de plek waar mensen afhaken.");
    var trechter = [
      ["Aanmeldpagina bekeken", t["pv|/aanmelden"] || 0],
      ["Formulier in beeld", t["form|gezien"] || 0],
      ["Begonnen met invullen", t["form|gestart"] || 0],
      ["Stap 2: Verandering", t["form|stap|2"] || 0],
      ["Stap 3: Fysiek", t["form|stap|3"] || 0],
      ["Stap 4: Aanpak", t["form|stap|4"] || 0],
      ["Stap 5: Gegevens (naam, e-mail)", t["form|stap|5"] || 0],
      ["Aanmelding verstuurd", verstuurd]
    ];
    b.appendChild(balken(trechter.map(function (r, i) {
      return { label: r[0], waarde: r[1], extra: i ? procent(r[1], trechter[i - 1][1]) + " van vorige" : "" };
    }), trechter[0][1] || 1));
    var vast = [1, 2, 3, 4, 5].map(function (n) { return { label: "Stap " + n + ": " + ["Aanleiding", "Verandering", "Fysiek", "Aanpak", "Gegevens"][n - 1], waarde: t["form|vast|" + n] || 0 }; }).filter(function (r) { return r.waarde; });
    if (vast.length) {
      b.appendChild(el("h3", null, "Liepen vast op een stap"));
      b.appendChild(el("p", "kp-klein st-uitlegtekst", "Zoveel keer klikte iemand op Volgende terwijl er nog een verplichte vraag leeg was."));
      b.appendChild(balken(vast));
    }
    if (t["form|fout"]) b.appendChild(el("p", "bh-status", "Let op: " + t["form|fout"] + " keer lukte het versturen niet (bijvoorbeeld geen internet of een storing bij Formspree)."));
    doos.appendChild(b);

    /* Herkomst */
    b = blok("Waar komen bezoekers vandaan?", "Per bezoek: de website waarop iemand op een link naar jouw site klikte.");
    b.appendChild(balken(gesorteerd(groep(t, "bron|"), function (k) { return BRON[k] || k; }, 12)));
    var utm = groep(t, "utm|");
    if (Object.keys(utm).length) {
      b.appendChild(el("h3", null, "Campagnes (links met ?bron=...)"));
      b.appendChild(balken(gesorteerd(utm, function (k) { return k; }, 12)));
    }
    doos.appendChild(b);

    var duo = el("div", "st-duo");
    b = blok("Apparaat");
    b.appendChild(balken(gesorteerd(groep(t, "apparaat|"), function (k) { return k.charAt(0).toUpperCase() + k.slice(1); })));
    duo.appendChild(b);
    b = blok("Land");
    b.appendChild(balken(gesorteerd(groep(t, "land|"), function (k) { return LAND[k] || k; }, 8)));
    duo.appendChild(b);
    doos.appendChild(duo);

    /* Pagina's */
    b = blok("Pagina's", "Weergaven, hoeveel bezoekers hier binnenkwamen, hoe ver ze scrolden, en hoeveel de site daarna verlieten (uitstappagina).");
    var tabel = el("table", "st-tabel");
    var kop = el("tr");
    ["Pagina", "Weergaven", "Binnenkomst", "25% gezien", "50%", "75%", "Tot onderaan", "Site verlaten"].forEach(function (h) { kop.appendChild(el("th", null, h)); });
    var thead = el("thead"); thead.appendChild(kop); tabel.appendChild(thead);
    var tbody = el("tbody");
    Object.keys(PAGINA).forEach(function (p) {
      var w = t["pv|" + p] || 0;
      if (!w) return;
      var tr = el("tr");
      var weg = Math.max(0, w - (t["door|" + p] || 0));
      [PAGINA[p], getalNL(w), getalNL(t["binnen|" + p] || 0),
       procent(t["scroll|" + p + "|25"] || 0, w), procent(t["scroll|" + p + "|50"] || 0, w), procent(t["scroll|" + p + "|75"] || 0, w), procent(t["scroll|" + p + "|100"] || 0, w),
       getalNL(weg) + " (" + procent(weg, w) + ")"].forEach(function (c, i) { tr.appendChild(el(i ? "td" : "th", null, c)); });
      tbody.appendChild(tr);
    });
    tabel.appendChild(tbody);
    var schuif = el("div", "st-schuif"); schuif.appendChild(tabel); b.appendChild(schuif);
    b.appendChild(el("p", "kp-klein st-uitlegtekst", "Site verlaten = weggegaan zonder naar een andere pagina van de site te klikken. Op de aanmeldpagina is dat normaal na het versturen."));
    doos.appendChild(b);

    /* Homepage: tot waar lezen ze? */
    var home = t["pv|/"] || 0;
    if (home) {
      b = blok("Homepage: tot waar lezen bezoekers?", "Van iedereen die de homepage opende: welk deel van de bezoekers kreeg elk onderdeel in beeld. Zakt het hard bij een onderdeel, dan haken daar veel mensen af.");
      b.appendChild(balken(VOLGORDE.map(function (id) {
        var n = t["sectie|/|" + id] || 0;
        return { label: SECTIE[id], waarde: n, extra: procent(n, home) };
      }), home));
      doos.appendChild(b);
    }

    /* Kliks */
    b = blok("Klikken op knoppen en links", "Welke knoppen werken het best? Per knop en de plek waar hij staat.");
    var kliks = {};
    Object.keys(groep(t, "klik|")).forEach(function (k) {
      var delen = k.split("|"), doel = delen[0], plek = delen[1], p = delen[2];
      var naam = (DOEL[doel] || doel) + " " + (PLEK[plek] || ("bij " + (SECTIE[plek] || plek))) + (p !== "/" ? " (" + (PAGINA[p] || p) + ")" : "");
      kliks[naam] = (kliks[naam] || 0) + t["klik|" + k];
    });
    b.appendChild(balken(gesorteerd(kliks, function (k) { return k; }, 15), 0, "Nog geen klikken gemeten."));
    doos.appendChild(b);
  }

  // Vandaag: 24 balken, één per uur (Nederlandse tijd); toekomstige uren blijven leeg
  function tekenUren(d) {
    var b = blok("Bezoeken per uur, vandaag", "Elke balk is een uur. Houd je muis op een balk voor de cijfers. Deze cijfers verversen elke minuut vanzelf.");
    var grafiek = el("div", "st-dagen st-uren");
    var max = Math.max.apply(null, d.perUur.map(function (x) { return x.bezoek; })) || 1;
    d.perUur.forEach(function (x) {
      var kolom = el("span", "st-dag" + (x.uur > d.nuUur ? " st-dag--later" : "") + (x.uur === d.nuUur ? " st-dag--nu" : ""));
      var balk = el("span", "st-dag__balk");
      balk.style.height = (x.bezoek ? Math.max(3, (x.bezoek / max) * 100) : 0) + "%";
      kolom.title = x.uur + ":00 tot " + x.uur + ":59: " + x.bezoek + " bezoeken, " + x.pv + " paginaweergaven";
      kolom.tabIndex = 0;
      kolom.setAttribute("aria-label", kolom.title);
      kolom.appendChild(balk);
      grafiek.appendChild(kolom);
    });
    b.appendChild(grafiek);
    var as = el("div", "st-as");
    ["00:00", "06:00", "12:00", "18:00", "23:00"].forEach(function (t) { as.appendChild(el("span", null, t)); });
    b.appendChild(as);
    return b;
  }

  // Eigen bezoeken niet meetellen (alleen in deze browser)
  var nietMeten = $("[data-nietmeten]");
  try { nietMeten.checked = localStorage.getItem("tr_nietmeten") === "1"; } catch (e) { nietMeten.disabled = true; }
  nietMeten.addEventListener("change", function () {
    try { nietMeten.checked ? localStorage.setItem("tr_nietmeten", "1") : localStorage.removeItem("tr_nietmeten"); } catch (e) { /* stil */ }
  });

  /* ---------- Backups ---------- */
  function bewaarBestand(naam, inhoud) {
    var url = URL.createObjectURL(new Blob([inhoud], { type: "application/json" }));
    var a = document.createElement("a"); a.href = url; a.download = naam; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
  }
  function backupMelding(t) { $("[data-backupmelding]").textContent = t || ""; }
  function downloadBackup() {
    return api({ actie: "backup" }).then(function (d) { bewaarBestand(d.bestand, d.inhoud); return d; });
  }
  $("[data-backup]").addEventListener("click", function () {
    backupMelding("Backup maken...");
    downloadBackup().then(function (d) { backupMelding("Gedownload: " + d.bestand + " (" + d.klanten + " klanten). Versleuteld, alleen te openen met je BACKUP_SLEUTEL."); })
      .catch(function (e) { backupMelding(e.message); });
  });
  $("[data-terugzetten]").addEventListener("click", function () {
    var bestand = $("[data-terugbestand]").files[0];
    var bevestig = $("[data-terugbevestig]").value.trim();
    if (!bestand) return backupMelding("Kies eerst een backupbestand.");
    if (bevestig !== "TERUGZETTEN") return backupMelding("Typ TERUGZETTEN om te bevestigen.");
    var knop = $("[data-terugzetten]"); knop.disabled = true;
    backupMelding("Eerst een backup van de huidige stand...");
    bestand.text().then(function (inhoud) {
      return downloadBackup().then(function () {
        backupMelding("Terugzetten...");
        return api({ actie: "terugzetten", inhoud: inhoud, bevestiging: bevestig });
      });
    }).then(function (d) {
      backupMelding("Teruggezet: " + d.klanten + " klanten uit de backup van " + new Date(d.gemaakt).toLocaleString("nl-NL") + ".");
      $("[data-terugbevestig]").value = ""; $("[data-terugbestand]").value = "";
      laadLijst();
    }).catch(function (e) { backupMelding(e.message); })
      .then(function () { knop.disabled = false; });
  });
})();
