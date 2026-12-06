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

  var form = document.querySelector("[data-vlucht]");
  if (form) {
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var melding = form.querySelector("[data-melding]");
      var knop = form.querySelector("button");
      knop.disabled = true;
      melding.textContent = "";
      fetch(location.pathname, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ heen: form.heen.value, terug: form.terug.value }),
      }).then(function (r) {
        if (!r.ok) throw new Error();
        location.reload();
      }).catch(function () {
        knop.disabled = false;
        melding.textContent = "Dat lukte niet. Probeer het opnieuw of mail het me.";
      });
    });
  }
})();
