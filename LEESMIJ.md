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

## Advertentie-pixels (Meta en LinkedIn) en cookiebanner
De Meta Pixel en de LinkedIn Insight Tag staan in `js/consent.js`. Ze laden pas nadat een bezoeker op **Accepteren** klikt.
1. Vul bovenaan `js/consent.js` je nummers in: `META_PIXEL_ID` (Meta Events Manager) en `LINKEDIN_PARTNER_ID` (LinkedIn Campaign Manager → Insight Tag).
2. Zolang beide leeg zijn, verschijnt er geen cookiebanner en wordt er niets geladen.
3. Na een geslaagde aanmelding stuurt de site het signaal "Lead" naar Meta (en naar LinkedIn als `LINKEDIN_CONVERSION_ID` is ingevuld). Persoonsgegevens worden niet gedeeld.
4. Bezoekers kunnen hun keuze wijzigen via "Cookie-instellingen" in de footer.
