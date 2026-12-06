# The Tactical RESET – website

Schone HTML/CSS/JavaScript. Geen build-stap, geen framework: Vercel zet de bestanden direct online.

## Bestanden

```
tactical-reset-website/
├── index.html      ← de homepage
├── aanmelden.html  ← de aanmeldpagina met het formulier in 5 stappen
├── privacy.html    ← privacyverklaring
├── css/style.css   ← het ontwerp (kleuren bovenaan als variabelen)
├── js/main.js      ← menu, animaties en het aanmeldformulier
├── img/beeldmerk.png ← jouw schild (logo)
├── img/favicon.png ← icoontje in het browsertabblad
├── img/hero.webp   ← sfeerfoto bovenaan
├── img/stephen.webp ← portretfoto bij "Je begeleider"
├── img/topo.svg    ← topografische lijnen als achtergrondtextuur
├── vercel.json     ← Vercel-instellingen + doorverwijzing van oude URL's
├── robots.txt / sitemap.xml ← voor Google
└── LEESMIJ.md      ← dit bestand
```

Sla de hele map op, precies zoals hij is.

## Stap 1 – Foto's vervangen (optioneel)

De foto's staan er al in. Wil je een andere foto? Vervang dan `img/hero.webp` of `img/stephen.webp` door een nieuw bestand met precies dezelfde naam.

## Stap 2 – Aanmeldformulier (al gekoppeld)

Het formulier verstuurt naar Formspree (`https://formspree.io/f/mgayeoob`, ingesteld in `js/main.js`, regel 7).
Na de eerste echte aanmelding vraagt Formspree je per e-mail om het formulier te bevestigen. Daarna komt elke aanmelding in je mailbox.

## Stap 3 – Op GitHub zetten

1. Ga naar https://github.com/new en maak een repository, bijv. `tactical-reset-website` (privé mag).
2. Klik op **uploading an existing file** en sleep de *inhoud* van de map erin (dus `index.html` moet in de hoofdmap staan, niet in een submap).
3. Klik op **Commit changes**.

## Stap 4 – Publiceren op Vercel

1. Log in op https://vercel.com met je GitHub-account.
2. **Add New → Project** → kies je repository → **Deploy**. Framework: *Other*, verder niets invullen.
3. Je site staat binnen een minuut online op een `.vercel.app`-adres. Controleer alles.
4. Domein koppelen: **Settings → Domains** → voeg `tacticalreset.nl` en `www.tacticalreset.nl` toe. Vercel laat zien welke DNS-records je bij je domeinbeheerder moet invullen. Doe dit pas als je klaar bent om de WordPress-site te vervangen.

Elke wijziging die je later op GitHub opslaat, zet Vercel automatisch online.

## Nog in te vullen

- `privacy.html`: alleen de vestigingsplaats (Tilburg) staat erin. Voeg eventueel straat en huisnummer toe.

## Bevestigingsmail naar de klant (Resend)
Na een aanmelding krijgt de klant automatisch een bevestigingsmail. Dat regelt `api/bevestiging.js` via Resend.
Werkt pas als in Vercel → Settings → Environment Variables de variabele `RESEND_API_KEY` staat
en het domein tacticalreset.nl in Resend is geverifieerd. De tekst van de mail pas je aan in `api/bevestiging.js`.

## Klantpagina na de intake (/k/... en /beheer)
Elke klant krijgt één rustige, persoonlijke pagina via een geheime link (`/k/<code>`), zonder wachtwoord.
Daarop: data en ophalen in Alicante, maximaal 3 to-do's, paklijst, factuur met betaalstatus en contact met noodnummer.
Na de vertrekdatum wordt de pagina vanzelf een nazorgpagina met de 3 sessies.
Jij vult alles in via `/beheer`.

Bestanden: `api/klant.js` (de klantpagina), `api/beheer.js` + `beheer.html` + `js/beheer.js` (beheer),
`api/_lib/kern.js` (gedeeld), `css/klant.css`, `css/beheer.css`, `js/klant.js`.

Eenmalig instellen in Vercel:
1. **Storage → Create Database → Upstash (Redis)**, gratis plan, regio **Frankfurt (eu-central-1)**. Koppel hem aan dit project.
   Vercel zet dan zelf `KV_REST_API_URL` en `KV_REST_API_TOKEN` klaar.
2. **Settings → Environment Variables**:
   - `BEHEER_WACHTWOORD`: een lang wachtwoord (minimaal 12 tekens, liefst 20+). Bewaar het in je wachtwoordmanager.
   - `CONTACT_TELEFOON`: je mobiele nummer, bijv. `+31 6 12345678` (verschijnt als noodnummer op de klantpagina).
3. Opnieuw deployen.

Privacy: links zijn 192-bits willekeurige codes (niet te raden), de pagina's hebben noindex en no-store,
en de opslag staat in de EU. Verwijder een klant in /beheer zodra de nazorg klaar is; de factuur bewaar je
voor je administratie in je eigen boekhouding. Lekt een link uit, maak dan in /beheer een nieuwe link.
