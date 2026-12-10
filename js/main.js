/* ==========================================================
   The Tactical RESET — main.js
   ========================================================== */

/* INSTELLING: plak hier je eigen Formspree-adres (zie LEESMIJ.md).
   Voorbeeld: "https://formspree.io/f/abcdwxyz"                      */
const FORM_ENDPOINT = "https://formspree.io/f/mgayeoob";
// Bevestigingsmail naar de klant (zie api/bevestiging.js). Mag mislukken zonder dat de aanmelding mislukt.
const CONFIRM_ENDPOINT = "/api/bevestiging";

// Kopie voor het beheer (zie api/aanmelding.js). Mag ook mislukken: Formspree heeft hem al.
function saveCopy(form) {
  try {
    const velden = [];
    new FormData(form).forEach((v, k) => { if (typeof v === "string") velden.push([k, v]); });
    fetch("/api/aanmelding", { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ velden }) }).catch(() => {});
  } catch (e) { /* stil negeren */ }
}

function sendConfirmation(form) {
  const f = form.elements;
  try {
    fetch(CONFIRM_ENDPOINT, {
      method: "POST",
      keepalive: true,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ voornaam: f["Voornaam"].value, email: f["email"].value, _gotcha: f["_gotcha"].value }),
    }).catch(() => {});
  } catch (e) { /* stil negeren */ }
}

(() => {
  const root = document.documentElement;
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const hasIO = "IntersectionObserver" in window;

  const year = document.getElementById("year");
  if (year) year.textContent = new Date().getFullYear();

  /* 1. Header: transparant boven de hero, massief zodra je scrolt */
  const header = document.querySelector("[data-header]");
  const solidAlways = header.classList.contains("is-solid");
  const sticky = document.querySelector(".sticky-cta");
  const heroCta = document.querySelector("[data-hero-cta]");
  let heroCtaVisible = !!heroCta && hasIO;
  const onScroll = () => {
    header.classList.toggle("is-solid", solidAlways || window.scrollY > 24);
    // Zwevende knop (mobiel): zichtbaar zodra de aanmeldknop bovenaan uit beeld is, tot het eind van de pagina
    if (sticky) sticky.classList.toggle("hide", heroCta ? heroCtaVisible : window.scrollY < 520);
  };
  onScroll();
  window.addEventListener("scroll", onScroll, { passive: true });

  /* 2. Mobiel menu */
  const toggle = document.querySelector("[data-nav-toggle]");
  const nav = document.getElementById("hoofdmenu");
  const label = document.querySelector("[data-nav-label]");
  const setMenu = (open) => {
    root.toggleAttribute("data-nav-open", open);
    toggle.setAttribute("aria-expanded", String(open));
    if (label) label.textContent = open ? "Menu sluiten" : "Menu openen";
  };
  toggle.addEventListener("click", () => setMenu(!root.hasAttribute("data-nav-open")));
  nav.addEventListener("click", (e) => { if (e.target.closest("a")) setMenu(false); });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && root.hasAttribute("data-nav-open")) { setMenu(false); toggle.focus(); }
  });
  window.matchMedia("(min-width: 64rem)").addEventListener("change", (e) => e.matches && setMenu(false));

  /* 3. Blokken komen rustig binnen tijdens het scrollen (met kleine vertraging per blok) */
  const revealEls = document.querySelectorAll("[data-reveal]");
  if (hasIO && !reduceMotion) {
    revealEls.forEach((el) => {
      const sibs = [...el.parentElement.children].filter((c) => c.hasAttribute("data-reveal"));
      if (sibs.length > 1) el.style.setProperty("--i", String(Math.min(sibs.indexOf(el), 5)));
    });
    const revealer = new IntersectionObserver((entries) => entries.forEach((entry) => {
      if (entry.isIntersecting) { entry.target.classList.add("is-visible"); revealer.unobserve(entry.target); }
    }), { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });
    revealEls.forEach((el) => revealer.observe(el));
  } else {
    revealEls.forEach((el) => el.classList.add("is-visible"));
  }

  /* 4. Menu-item oplichten van de sectie die je leest */
  const links = [...document.querySelectorAll(".site-nav__link")];
  const targets = links.map((a) => document.getElementById(a.hash.slice(1))).filter(Boolean);
  if (hasIO && targets.length) {
    const spy = new IntersectionObserver((entries) => entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      links.forEach((a) => a.hash === `#${entry.target.id}` ? a.setAttribute("aria-current", "location") : a.removeAttribute("aria-current"));
    }), { rootMargin: "-45% 0px -50% 0px" });
    targets.forEach((t) => spy.observe(t));
  }

  /* 5. Kompas: de naald wijst naar het element dat je leest of aanwijst */
  const wrap = document.querySelector("[data-compass-root]");
  if (wrap) {
    const compass = wrap.querySelector("[data-compass]");
    const cards = [...wrap.querySelectorAll("[data-value]")];
    let turns = 0;
    const single = window.matchMedia("(max-width: 1023px)");
    const activate = (index) => {
      const current = ((turns % 4) + 4) % 4;
      let delta = index - current;
      if (delta > 2) delta -= 4;
      if (delta < -2) delta += 4;
      turns += delta;
      compass.style.setProperty("--active", String(turns));
      compass.querySelectorAll("[data-label]").forEach((l) => l.classList.toggle("is-active", Number(l.dataset.label) === index));
      cards.forEach((c) => c.classList.toggle("is-active", Number(c.dataset.value) === index));
    };
    activate(0);
    cards.forEach((card) => card.addEventListener("mouseenter", () => activate(Number(card.dataset.value))));
    if (hasIO) {
      const watcher = new IntersectionObserver((entries) => entries.forEach((entry) => {
        if (entry.isIntersecting && !single.matches) activate(Number(entry.target.dataset.value));
      }), { rootMargin: "-40% 0px -45% 0px" });
      cards.forEach((c) => watcher.observe(c));
    }

    /* Op mobiel staat het kompas boven de kaarten en scrolt het uit beeld voordat je de kaarten leest.
       Daarom draait de naald daar zelf langs de vier elementen zolang het kompas in beeld is.
       Tik op een kaart om de naald er direct naartoe te laten wijzen. */
    let index = 0, timer = null;
    const go = (i) => { index = i; activate(i); };
    const start = () => { if (!timer && !reduceMotion && single.matches) timer = setInterval(() => go((index + 1) % 4), 2200); };
    const stop = () => { clearInterval(timer); timer = null; };
    cards.forEach((card) => card.addEventListener("click", () => { stop(); go(Number(card.dataset.value)); }));
    if (hasIO) {
      new IntersectionObserver(([entry]) => (entry.isIntersecting ? start() : stop()), { threshold: 0.5 }).observe(compass);
    }
  }

  /* 6. Foto van de begeleider tonen zodra img/stephen-2.webp bestaat */
  const photo = document.querySelector("[data-photo]");
  if (photo) {
    const test = new Image();
    test.onload = () => photo.classList.add("has-photo");
    test.src = "img/stephen-2.webp";
  }

  /* Zwevende knop op mobiel pas tonen als de aanmeldknop bovenaan uit beeld is */
  if (hasIO && sticky && heroCta) {
    new IntersectionObserver(([e]) => { heroCtaVisible = e.isIntersecting; onScroll(); }).observe(heroCta);
  }

  /* 7. Aanmeldformulier in 5 stappen (alleen op aanmelden.html) */
  const form = document.getElementById("aanmeld-form");
  if (form) initForm(form);

  function initForm(form) {
  const card = form.closest(".form-card");
  const steps = [...form.querySelectorAll(".form-step")];
  const bars = [...form.querySelectorAll(".progress span")];
  const prev = document.getElementById("prev");
  const next = document.getElementById("next");
  const stepNum = document.getElementById("step-num");
  const stepName = document.getElementById("step-name");
  const stepError = document.getElementById("step-error");
  const status = document.getElementById("form-status");
  const nextHTML = next.innerHTML;
  let current = 0;
  // Anonieme statistieken (js/meten.js): zien, beginnen, stappen, vastlopen en versturen
  const meet = (soort, n) => { try { window.trMeten && window.trMeten(soort, n); } catch (e) { /* stil */ } };
  if (hasIO) new IntersectionObserver(([e], o) => { if (e.isIntersecting) { meet("gezien"); o.disconnect(); } }, { threshold: 0.3 }).observe(card);
  form.addEventListener("input", () => { meet("gestart"); meet("stap", 1); }, { once: true });

  form.querySelectorAll(".counter").forEach((c) => {
    const field = document.getElementById(c.dataset.for);
    field.addEventListener("input", () => (c.textContent = `${field.value.length} / ${field.maxLength}`));
  });

  form.querySelectorAll("[data-other]").forEach((input) => {
    const other = document.getElementById(input.dataset.other);
    form.querySelectorAll(`[name="${input.name}"]`).forEach((g) => g.addEventListener("change", () => {
      other.classList.toggle("show", input.checked);
      if (input.checked) other.focus();
    }));
  });

  form.addEventListener("input", (e) => e.target.classList.remove("invalid"));

  const validStep = (i) => {
    let ok = true;
    steps[i].querySelectorAll("textarea[required], input[required]:not([type=checkbox])").forEach((f) => {
      const bad = !f.value.trim() || !f.checkValidity();
      f.classList.toggle("invalid", bad);
      if (bad) ok = false;
    });
    steps[i].querySelectorAll("fieldset[data-required]").forEach((fs) => { if (!fs.querySelector("input:checked")) ok = false; });
    const privacy = steps[i].querySelector("#privacy");
    if (privacy && !privacy.checked) ok = false;
    return ok;
  };

  const scrollToCard = () => {
    const top = card.getBoundingClientRect().top + window.scrollY - 96;
    if (window.scrollY > top) window.scrollTo({ top, behavior: reduceMotion ? "auto" : "smooth" });
  };

  const show = (i) => {
    steps.forEach((s, n) => s.classList.toggle("active", n === i));
    bars.forEach((b, n) => b.classList.toggle("on", n <= i));
    stepNum.textContent = i + 1;
    stepName.textContent = steps[i].dataset.name;
    prev.classList.toggle("show", i > 0);
    next.innerHTML = i === steps.length - 1 ? "Verstuur mijn aanmelding" : nextHTML;
    stepError.classList.remove("show");
    current = i;
    if (i > 0) meet("stap", i + 1);
  };

  prev.addEventListener("click", () => { if (current > 0) { show(current - 1); scrollToCard(); } });
  next.addEventListener("click", async () => {
    if (!validStep(current)) { stepError.classList.add("show"); meet("vast", current + 1); return; }
    if (current < steps.length - 1) { show(current + 1); scrollToCard(); return; }
    await submit();
  });

  async function submit() {
    if (form.querySelector('[name="_gotcha"]').value) return;
    status.className = "form-status";
    next.disabled = true;
    next.textContent = "Bezig met versturen…";
    try {
      const res = await fetch(FORM_ENDPOINT, { method: "POST", body: new FormData(form), headers: { Accept: "application/json" } });
      if (!res.ok) throw new Error(String(res.status));
      sendConfirmation(form);
      saveCopy(form);
      meet("verstuurd");
      if (window.trTrackLead) window.trTrackLead();
      form.hidden = true;
      const done = document.getElementById("form-done");
      done.classList.add("show");
      done.focus({ preventScroll: true });
      scrollToCard();
    } catch (err) {
      meet("fout");
      status.textContent = "Versturen is niet gelukt. Probeer het nog een keer, of mail direct naar stephen@tacticalreset.nl.";
      status.classList.add("err");
      next.disabled = false;
      next.textContent = "Verstuur mijn aanmelding";
    }
  }
  }
})();
