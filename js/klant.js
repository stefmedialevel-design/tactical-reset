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
      var knop = form.querySelector("button");
      knop.disabled = true;
      melding.textContent = "";
      fetch(location.pathname, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.fromEntries(new FormData(form))),
      }).then(function (r) {
        if (!r.ok) throw new Error();
        location.reload();
      }).catch(function () {
        knop.disabled = false;
        melding.textContent = "Dat lukte niet. Controleer de velden of mail het me.";
      });
    });
  });
})();
