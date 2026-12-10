/* Klantpagina: paklijst afvinken (alleen op dit apparaat) en vlucht doorgeven. */
(function () {
  var pak = document.querySelector("[data-paklijst]");
  if (pak) {
    var sleutel = "tr-pak-" + pak.getAttribute("data-paklijst");
    var bewaard = {};
    try { bewaard = JSON.parse(localStorage.getItem(sleutel) || "{}"); } catch (e) {}
    pak.querySelectorAll("input[type=checkbox]").forEach(function (cb) {
      cb.checked = !!bewaard[cb.dataset.i];
      cb.addEventListener("change", function () {
        bewaard[cb.dataset.i] = cb.checked;
        try { localStorage.setItem(sleutel, JSON.stringify(bewaard)); } catch (e) {}
      });
    });
  }

  // Betaalgegevens kopiëren
  document.querySelectorAll("[data-kopieer]").forEach(function (knop) {
    knop.addEventListener("click", function () {
      var klaar = function () { var oud = knop.textContent; knop.textContent = "Gekopieerd"; setTimeout(function () { knop.textContent = oud; }, 1500); };
      if (navigator.clipboard) navigator.clipboard.writeText(knop.getAttribute("data-kopieer")).then(klaar, function () {});
    });
  });

  // Factuur op bedrijf of op eigen naam: alleen de velden tonen die nodig zijn.
  document.querySelectorAll("[data-factuurform]").forEach(function (form) {
    function wissel() {
      var soort = form.querySelector("input[name=soort]:checked").value;
      form.querySelectorAll("[data-alleen]").forEach(function (el) { el.hidden = el.getAttribute("data-alleen") !== soort; });
      form.bedrijf.required = soort === "bedrijf";
      form.tav.required = soort === "particulier";
    }
    form.querySelectorAll("input[name=soort]").forEach(function (r) { r.addEventListener("change", wissel); });
    wissel();
  });

  document.querySelectorAll("[data-vlucht]").forEach(function (form) {
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var melding = form.querySelector("[data-melding]");
      var knop = form.querySelector("button[type=submit], button:not([type])");
      var klaar = function (tekst) { knop.disabled = false; melding.textContent = tekst; };
      knop.disabled = true;
      melding.textContent = "Even geduld...";
      var stop = window.AbortController ? new AbortController() : null;
      var wekker = setTimeout(function () { if (stop) stop.abort(); }, 15000);
      var data = {};
      new FormData(form).forEach(function (w, k) { data[k] = w; });
      fetch(location.pathname, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
        signal: stop ? stop.signal : undefined,
      }).then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (d) {
          clearTimeout(wekker);
          if (r.ok && d.ok) { melding.textContent = "Opgeslagen."; location.reload(); return; }
          klaar(d.fout || "Dat lukte niet. Probeer het opnieuw of mail het me.");
        });
      }).catch(function () {
        clearTimeout(wekker);
        klaar("Geen verbinding of het duurde te lang. Probeer het opnieuw.");
      });
    });
  });

  // Kalender: één maand tegelijk, met pijlen. Gekozen periode oplichten.
  document.querySelectorAll("[data-kalender]").forEach(function (kal) {
    var maanden = kal.querySelectorAll("[data-maand]");
    var form = kal.closest("form");
    var gekozen = kal.querySelector(".is-gekozen");
    var nu = gekozen ? Number(gekozen.closest("[data-maand]").dataset.maand) : 0;
    kal.classList.add("is-js");
    function toon(i) {
      nu = Math.max(0, Math.min(maanden.length - 1, i));
      maanden.forEach(function (m, j) { m.hidden = j !== nu; });
      maanden[nu].querySelector("[data-vorige]").disabled = nu === 0;
      maanden[nu].querySelector("[data-volgende]").disabled = nu === maanden.length - 1;
    }
    kal.querySelectorAll("[data-vorige]").forEach(function (b) { b.addEventListener("click", function () { toon(nu - 1); }); });
    kal.querySelectorAll("[data-volgende]").forEach(function (b) { b.addEventListener("click", function () { toon(nu + 1); }); });
    function licht() {
      var r = form.querySelector("input[name=periode]:checked");
      kal.querySelectorAll("[data-p]").forEach(function (d) { d.classList.toggle("is-gekozen", !!r && d.dataset.p === r.value); });
    }
    form.querySelectorAll("input[name=periode]").forEach(function (r) {
      r.addEventListener("change", function () {
        licht();
        var dag = kal.querySelector('[data-p="' + r.value + '"]');
        if (dag) toon(Number(dag.closest("[data-maand]").dataset.maand));
      });
    });
    toon(nu);
  });

  // Tekenteller bij de motivatie
  document.querySelectorAll("[data-teller]").forEach(function (veld) {
    var stand = veld.parentNode.querySelector("[data-tellerstand]");
    function tel() { stand.textContent = veld.value.length + " / " + veld.maxLength; }
    veld.addEventListener("input", tel); tel();
  });
})();
