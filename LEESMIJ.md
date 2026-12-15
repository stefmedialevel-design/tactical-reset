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
1. Maak een gratis account op https://console.upstash.com (geen creditcard nodig) en maak een **Redis**-database,
   type Regional, regio **Frankfurt (eu-central-1)**, plan **Free**. Kopieer onder **REST API** de URL en de token.
2. **Vercel → Settings → Environment Variables**:
   - `UPSTASH_REDIS_REST_URL`: de URL uit Upstash.
   - `UPSTASH_REDIS_REST_TOKEN`: de token uit Upstash.
   - `BEHEER_WACHTWOORD`: een lang wachtwoord (minimaal 12 tekens, liefst 20+). Bewaar het in je wachtwoordmanager.
   - `CONTACT_TELEFOON` (optioneel): alleen nodig als het noodnummer moet afwijken van +31 6 22 41 30 14.
3. Opnieuw deployen.

Privacy: links zijn 192-bits willekeurige codes (niet te raden), de pagina's hebben noindex en no-store,
en de opslag staat in de EU. Verwijder een klant in /beheer zodra de nazorg klaar is; de factuur bewaar je
voor je administratie in je eigen boekhouding. Lekt een link uit, maak dan in /beheer een nieuwe link.

## Backups van de klantpagina's

Elke nacht (rond 03:17) haalt GitHub een **versleutelde** backup op van alle klantgegevens: klanten, geheime links, eigen factuur-PDF's en factuurnummers. De backup blijft **30 dagen** bewaard bij de workflow *Dagelijkse backup* (tabblad Actions op GitHub). Mislukt een backup, dan krijg je een e-mail van GitHub.

**Eenmalig instellen**
1. Maak in je wachtwoordmanager een willekeurige sleutel van minimaal 24 tekens en bewaar hem daar als "Tactical Reset backupsleutel". Zonder deze sleutel is geen enkele backup te openen.
2. Vercel → Settings → Environment Variables: voeg `BACKUP_SLEUTEL` toe met die sleutel, en klik op Redeploy.
3. GitHub → Settings → Secrets and variables → Actions → New repository secret: `BACKUP_SLEUTEL`, dezelfde sleutel.
4. GitHub → Actions → Dagelijkse backup → Run workflow, om te testen.

**Zelf een backup downloaden**: /beheer → onderaan Backups → Download backup.

**Terugzetten**: download op GitHub de backup van de gewenste dag (Actions → Dagelijkse backup → kies de run → Artifacts; je krijgt een .zip, pak die uit). Ga naar /beheer → Backups → kies het .json-bestand, typ TERUGZETTEN en klik op Backup terugzetten. Alle huidige klantgegevens worden dan vervangen; vooraf downloadt de pagina automatisch een backup van de huidige stand.

De backups zijn versleuteld met AES-256. Ook al is deze repository openbaar, zonder de sleutel is de inhoud onleesbaar. Wissel je de sleutel, dan zijn oudere backups alleen nog te openen met de oude sleutel.

## Statistieken (gratis, zonder cookies)

Twee dingen meten samen hoe de site gebruikt wordt. Geen Google Analytics, geen Clarity, geen cookiebanner nodig.

1. **Vercel Web Analytics**: aantal verschillende bezoekers, pagina's, herkomst, land en apparaat.
   Gratis tot 50.000 paginaweergaven per maand, je ziet de laatste maand terug.
   Aanzetten (eenmalig): Vercel → je project → **Analytics** → **Enable**. De code staat al in de pagina's.
2. **Eigen anonieme tellers** (`js/meten.js` → `api/meten.js` → Upstash): of mensen het aanmeldformulier zien,
   beginnen, tot welke stap ze komen en versturen; scrolldiepte; tot welk onderdeel van de homepage ze lezen;
   op welke knoppen ze klikken en op welke pagina ze de site verlaten. Bekijken: **/beheer → Statistieken**.
   Kies **Vandaag** voor bezoeken per uur; bovenaan staat **Nu op de site** (open pagina's in de laatste 5 minuten,
   ververst elke 15 seconden).
   Werkt vanzelf met de Upstash-instellingen die er al zijn en telt alleen op de live site (niet op previews).

Privacy: er worden alleen opgetelde aantallen per dag bewaard (400 dagen), geen IP-adressen, geen cookies,
niets in de browser van de bezoeker. Wat iemand in het formulier typt, wordt nooit gemeten.
Eigen bezoeken uitsluiten: /beheer → Statistieken → "Hoe wordt er gemeten?" → vinkje aan (per browser).
Campagnes meten: gebruik links als `https://tacticalreset.nl/?bron=flyer`.

## Aanmeldingen en online betalen

**Aanmeldingen**: elke aanmelding via /aanmelden komt (naast de mail van Formspree) in /beheer onder Aanmeldingen. Daar plan je een intake (uitnodigingsmail opent in je mailprogramma), wijs je af (afwijzingsmail; gegevens worden na 30 dagen automatisch gewist) of maak je na de intake met één klik een klantportaal. Naam, e-mail, telefoon, functie en bedrijf gaan mee; de antwoorden en je notitie zie alleen jij.

**Online betalen met Mollie**: zet in Vercel de variabele `MOLLIE_API_KEY` (Mollie Dashboard → Developers → API keys; begin met de sleutel die met `test_` begint) en klik op Redeploy. De klant ziet dan "Betaal nu" bij de factuur. Na betaling staat de factuur vanzelf op Betaald. Klaar om echt te ontvangen? Vervang de sleutel door de `live_`-sleutel en klik opnieuw op Redeploy. Zonder sleutel blijft overmaken (en een eventuele losse betaallink) werken zoals voorheen.

## Advertentie-pixels (Meta en LinkedIn) en cookiebanner
De Meta Pixel en de LinkedIn Insight Tag staan in `js/consent.js`. Ze laden pas nadat een bezoeker op **Accepteren** klikt.
1. Vul bovenaan `js/consent.js` je nummers in: `META_PIXEL_ID` (Meta Events Manager) en `LINKEDIN_PARTNER_ID` (LinkedIn Campaign Manager → Insight Tag).
2. Zolang beide leeg zijn, verschijnt er geen cookiebanner en wordt er niets geladen.
3. Na een geslaagde aanmelding stuurt de site het signaal "Lead" naar Meta (en naar LinkedIn als `LINKEDIN_CONVERSION_ID` is ingevuld). Persoonsgegevens worden niet gedeeld.
4. Bezoekers kunnen hun keuze wijzigen via "Cookie-instellingen" in de footer.
