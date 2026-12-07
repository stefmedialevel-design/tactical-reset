/* ==========================================================
   The Tactical RESET — meten.js
   Anonieme statistieken, zonder cookies en zonder iets op te slaan
   in de browser van de bezoeker. Er gaat geen persoonsgegeven mee:
   alleen de pagina, de bron (bijv. "linkedin"), het type scherm,
   hoe ver er gescrold is en welke knoppen gebruikt zijn.
   De tellers staan in /beheer → Statistieken.
   ========================================================== */
(function () {
  "use strict";
  var ADRES = "/api/meten";
  var leeg = function () {};
  window.trMeten = leeg;
  try {
    // Eigen bezoeken van Stephen niet meetellen (aan te zetten in /beheer).
    if (localStorage.getItem("tr_nietmeten") === "1") return;
  } catch (e) { /* geen toegang tot opslag: gewoon meten */ }
  if (navigator.webdriver || !navigator.sendBeacon || /^(localhost|127\.)/.test(location.hostname)) return;

  var pagina = location.pathname;
  var verstuurd = {};          // wat al gemeld is, zodat niets dubbel telt
  var nu = { scroll: [], sec: [], klik: [], door: false, form: { stap: [], vast: [] } };

  // Live-teller: een willekeurige code voor alleen deze open pagina. Staat nergens opgeslagen
  // en verdwijnt zodra de pagina sluit; de server vergeet hem na 5 minuten stilte.
  var id = "";
  try { var r = new Uint8Array(6); crypto.getRandomValues(r); id = Array.prototype.map.call(r, function (x) { return ("0" + x.toString(16)).slice(-2); }).join(""); } catch (e) { /* geen live-meting */ }
  var gestart = Date.now();

  function stuur(data) {
    data.p = pagina;
    data.id = id;
    try { navigator.sendBeacon(ADRES, JSON.stringify(data)); } catch (e) { /* stil */ }
  }

  /* 1. Paginaweergave, met de bron als de bezoeker van buiten komt */
  var ref = document.referrer || "";
  var vanBuiten = true;
  try { vanBuiten = !ref || new URL(ref).host !== location.host; } catch (e) { /* ref ongeldig */ }
  var w = Math.min(window.screen.width || 0, window.innerWidth || 9999);
  var utm = "";
  try { var q = new URLSearchParams(location.search); utm = q.get("utm_source") || q.get("bron") || ""; } catch (e) { /* oud */ }
  stuur({ t: "start", nieuw: vanBuiten, ref: vanBuiten ? ref : "", utm: vanBuiten ? utm : "", a: w < 700 ? "m" : w < 1100 ? "t" : "d" });

  /* 2. Scrolldiepte: 25, 50, 75 en 100 procent */
  function meetScroll() {
    var doc = document.documentElement;
    var hoog = Math.max(doc.scrollHeight - window.innerHeight, 1);
    var pct = Math.min(100, Math.round((window.scrollY / hoog) * 100));
    [25, 50, 75, 100].forEach(function (n) { if (pct >= n - 2 && nu.scroll.indexOf(n) < 0) nu.scroll.push(n); });
  }
  window.addEventListener("scroll", meetScroll, { passive: true });
  window.addEventListener("load", meetScroll);

  /* 3. Welke onderdelen van de pagina in beeld zijn geweest */
  if ("IntersectionObserver" in window) {
    var io = new IntersectionObserver(function (items) {
      items.forEach(function (it) {
        if (!it.isIntersecting) return;
        var id = it.target.id;
        if (id && nu.sec.indexOf(id) < 0) nu.sec.push(id);
        io.unobserve(it.target);
      });
    }, { threshold: 0.3 });
    document.querySelectorAll("main section[id]").forEach(function (s) { io.observe(s); });
  }

  /* 4. Klikken op knoppen en links */
  function plekVan(el) {
    if (el.closest(".sticky-cta")) return "sticky";
    if (el.closest(".site-nav, [data-header]")) return "menu";
    if (el.closest("footer")) return "footer";
    var s = el.closest("section[id]");
    if (s) return s.id === "top" ? "hero" : s.id;
    var s2 = el.closest("section");
    return s2 && s2.classList.contains("cta") ? "slot" : "pagina";
  }
  document.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest("a[href]");
    if (!a) return;
    var href = a.getAttribute("href") || "";
    var doel = "";
    if (/^mailto:/i.test(href)) doel = "mail";
    else if (/^tel:/i.test(href)) doel = "bellen";
    else if (/wa\.me|whatsapp/i.test(href)) doel = "whatsapp";
    else if (/linkedin\./i.test(href)) doel = "linkedin";
    else if (/instagram\./i.test(href)) doel = "instagram";
    else if (/aanmeld/i.test(href)) doel = "aanmelden";
    else if (/privacy/i.test(href)) doel = "privacy";
    else if (href.charAt(0) === "#") doel = "";
    else if (a.host && a.host !== location.host) doel = "extern";
    else doel = "intern";
    if (doel) {
      var k = doel + "@" + plekVan(a);
      if (nu.klik.indexOf(k) < 0) nu.klik.push(k);
    }
    // Doorgeklikt naar een andere pagina van de site (dan is dit niet de uitstappagina)
    if (a.host === location.host && a.pathname !== location.pathname && a.target !== "_blank") nu.door = true;
  }, true);

  /* 5. Het aanmeldformulier meldt zich via trMeten("gezien" | "gestart" | "stap", n | "vast", n | "verstuurd" | "fout") */
  window.trMeten = function (soort, n) {
    var f = nu.form;
    if (soort === "stap" || soort === "vast") { if (f[soort].indexOf(n) < 0) f[soort].push(n); }
    else f[soort] = true;
    if (soort === "verstuurd" || soort === "fout") melden();
  };

  /* 6. Versturen zodra de bezoeker weggaat of de tab wisselt; alleen wat nieuw is */
  function melden() {
    var uit = { t: "eind", scroll: [], sec: [], klik: [], door: false, form: { stap: [], vast: [] } };
    var iets = false;
    function nieuw(sleutel, lijst, doel) {
      lijst.forEach(function (x) { var s = sleutel + x; if (!verstuurd[s]) { verstuurd[s] = 1; doel.push(x); iets = true; } });
    }
    nieuw("scroll", nu.scroll, uit.scroll);
    nieuw("sec", nu.sec, uit.sec);
    nieuw("klik", nu.klik, uit.klik);
    nieuw("stap", nu.form.stap, uit.form.stap);
    nieuw("vast", nu.form.vast, uit.form.vast);
    ["gezien", "gestart", "verstuurd", "fout"].forEach(function (s) {
      if (nu.form[s] && !verstuurd["f" + s]) { verstuurd["f" + s] = 1; uit.form[s] = true; iets = true; }
    });
    if (nu.door && !verstuurd.door) { verstuurd.door = 1; uit.door = true; iets = true; }
    if (iets) stuur(uit);
  }
  var isWeg = false;
  function weg() {
    melden();
    if (!isWeg) { isWeg = true; stuur({ t: "puls", weg: true }); }
  }
  // Zolang de pagina zichtbaar is, elke minuut een teken van leven (maximaal 30 minuten)
  function puls() {
    if (document.visibilityState === "visible" && Date.now() - gestart < 30 * 60 * 1000) stuur({ t: "puls" });
  }
  setInterval(puls, 60 * 1000);
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "hidden") weg(); else { isWeg = false; puls(); }
  });
  window.addEventListener("pagehide", weg);
})();
