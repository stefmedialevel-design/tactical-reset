/* ==========================================================
   The Tactical RESET — consent.js
   Cookiebanner + Meta Pixel + LinkedIn Insight Tag.
   De pixels laden PAS nadat de bezoeker op "Accepteren" klikt (AVG / Telecommunicatiewet).
   ========================================================== */

/* INSTELLINGEN: vul hier de nummers in (zie LEESMIJ.md, "Advertentie-pixels").
   Zolang een nummer leeg is, wordt die pixel niet geladen. Zijn beide leeg, dan verschijnt er geen banner. */
const META_PIXEL_ID = "";            // bv. "123456789012345" (Meta Events Manager → Gegevensbronnen)
const LINKEDIN_PARTNER_ID = "";      // bv. "1234567" (LinkedIn Campaign Manager → Analyseren → Insight Tag)
const LINKEDIN_CONVERSION_ID = "";   // optioneel: conversie "Aanmelding" in Campaign Manager

(() => {
  const KEY = "tr-consent";
  const VERSION = 1;
  const MAX_AGE = 365 * 24 * 60 * 60 * 1000; // keuze 12 maanden onthouden
  const enabled = Boolean(META_PIXEL_ID || LINKEDIN_PARTNER_ID);
  let loaded = false;

  const read = () => {
    try {
      const c = JSON.parse(localStorage.getItem(KEY));
      if (c && c.v === VERSION && Date.now() - c.t < MAX_AGE) return c.marketing ? "yes" : "no";
    } catch (e) { /* geen of ongeldige keuze */ }
    return null;
  };
  const save = (marketing) => {
    try { localStorage.setItem(KEY, JSON.stringify({ v: VERSION, t: Date.now(), marketing })); } catch (e) {}
  };

  function loadPixels() {
    if (loaded) return;
    loaded = true;
    if (META_PIXEL_ID) {
      /* Meta Pixel (standaardcode van Meta) */
      !function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?
      n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;
      n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;
      t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,
      document,'script','https://connect.facebook.net/en_US/fbevents.js');
      window.fbq("init", META_PIXEL_ID);
      window.fbq("track", "PageView");
    }
    if (LINKEDIN_PARTNER_ID) {
      /* LinkedIn Insight Tag (standaardcode van LinkedIn) */
      window._linkedin_partner_id = LINKEDIN_PARTNER_ID;
      window._linkedin_data_partner_ids = window._linkedin_data_partner_ids || [];
      window._linkedin_data_partner_ids.push(LINKEDIN_PARTNER_ID);
      (function(l){if(!l){window.lintrk=function(a,b){window.lintrk.q.push([a,b])};
      window.lintrk.q=[]}var s=document.getElementsByTagName("script")[0];
      var b=document.createElement("script");b.type="text/javascript";b.async=true;
      b.src="https://snap.licdn.com/li.lms-analytics/insight.min.js";
      s.parentNode.insertBefore(b,s);})(window.lintrk);
    }
  }

  /* Wordt aangeroepen door main.js na een geslaagde aanmelding. Doet niets zonder toestemming. */
  window.trTrackLead = () => {
    if (!loaded) return;
    if (window.fbq) window.fbq("track", "Lead");
    if (window.lintrk && LINKEDIN_CONVERSION_ID) window.lintrk("track", { conversion_id: Number(LINKEDIN_CONVERSION_ID) });
  };

  /* ---------- Banner ---------- */
  let banner = null;
  function buildBanner() {
    banner = document.createElement("section");
    banner.className = "consent";
    banner.setAttribute("role", "dialog");
    banner.setAttribute("aria-live", "polite");
    banner.setAttribute("aria-labelledby", "consent-title");
    banner.innerHTML = `
      <div class="consent__inner">
        <div class="consent__text">
          <h2 id="consent-title">Cookies</h2>
          <p>Ik gebruik cookies van Meta en LinkedIn om te meten welke advertenties werken en om bezoekers later nog eens een advertentie te tonen. Dat doe ik alleen als jij dat goed vindt. De site werkt ook zonder. <a href="privacy.html#cookies">Meer in de privacyverklaring</a>.</p>
        </div>
        <div class="consent__actions">
          <button type="button" class="btn btn--ghost btn--sm" data-consent="no">Alleen noodzakelijk</button>
          <button type="button" class="btn btn--ghost btn--sm" data-consent="yes">Accepteren</button>
        </div>
      </div>`;
    banner.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-consent]");
      if (!btn) return;
      const yes = btn.dataset.consent === "yes";
      save(yes);
      hide();
      if (yes) loadPixels();
      else if (loaded) location.reload(); // toestemming ingetrokken: pagina schoon herladen zonder pixels
    });
    document.body.appendChild(banner);
  }
  function show() {
    if (!banner) buildBanner();
    banner.hidden = false;
    requestAnimationFrame(() => banner.classList.add("is-open"));
    document.documentElement.setAttribute("data-consent-open", "");
  }
  function hide() {
    if (!banner) return;
    banner.classList.remove("is-open");
    banner.hidden = true;
    document.documentElement.removeAttribute("data-consent-open");
  }

  /* "Cookie-instellingen" in de footer opent de banner opnieuw */
  document.addEventListener("click", (e) => {
    const link = e.target.closest("[data-cookie-settings]");
    if (!link || !enabled) return;
    e.preventDefault();
    show();
  });
  if (!enabled) document.querySelectorAll("[data-cookie-wrap]").forEach((el) => (el.hidden = true));

  if (!enabled) return;
  const choice = read();
  if (choice === "yes") loadPixels();
  else if (choice === null) show();
})();
