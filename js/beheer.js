/* Beheer van de klantpagina's. Praat alleen met /api/beheer. */
(function () {
  var $ = function (s, el) { return (el || document).querySelector(s); };
  var schermen = document.querySelectorAll("[data-scherm]");
  var form = $("[data-form]");
  var huidig = null;        // de klant die open staat
  var standaardPak = "", volgendNummer = "";

  function toon(naam) {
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
      var ul = $("[data-lijst]");
      ul.innerHTML = d.klanten.length ? "" : '<li><span class="kp-sub">Nog geen klanten.</span></li>';
      d.klanten.forEach(function (k) {
        var li = document.createElement("li");
        li.innerHTML = '<div><strong>' + esc(k.voornaam + " " + (k.achternaam || "")) + '</strong><span class="bh-fase">' + FASE[k.fase] + '</span>' +
          '<span class="kp-sub">' + (k.aankomst ? datum(k.aankomst) + " tot " + datum(k.vertrek) : "Nog geen data") +
          " · " + (k.vlucht && k.vlucht.heenNr ? "vlucht " + esc(k.vlucht.heenNr) + " landt " + esc(k.vlucht.heenTijd) : "vlucht nog niet doorgegeven") +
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
  $("[data-terug]").addEventListener("click", laadLijst);

  function kopieer(tekst, knop) {
    navigator.clipboard.writeText(tekst).then(function () {
      var oud = knop.textContent; knop.textContent = "Gekopieerd"; setTimeout(function () { knop.textContent = oud; }, 1600);
    });
  }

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
    Array.prototype.forEach.call(form.elements, function (el) {
      if (!el.name) return;
      var v = k ? waarde(k, el.name) : undefined;
      if (el.type === "checkbox") el.checked = !!v;
      else if (el.tagName === "SELECT") { if (v != null && v !== "") el.value = v; }
      else el.value = v == null ? "" : v;
    });
    if (!k || !k.paklijst) veld("paklijst").value = standaardPak;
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
      ? "Uitgegeven als " + fs.nummer + " op " + datum(fs.datum) + (fs.door === "klant" ? ", met gegevens van de klant" : "") + ". Pas je nu klantgegevens of het bedrag aan, dan verandert de PDF mee onder hetzelfde nummer. Is hij al betaald of geboekt, maak dan in je boekhouding een creditfactuur en vul hier een nieuw nummer in."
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
    var k = { id: huidig && huidig.id, vluchtOrigineel: (huidig && huidig.vlucht) || {}, gegevensOrigineel: (huidig && huidig.factuur) || {} };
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
