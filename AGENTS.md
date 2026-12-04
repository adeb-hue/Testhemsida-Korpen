# Arbetsregler för AI-assistenter

Läs [docs/OVERSIKT.md](docs/OVERSIKT.md) innan du ändrar något. Den beskriver den riktiga webbplatsen, användarna och hur testkopian skiljer sig.

## Sammanhanget i korthet

- Det här är en **testkopia** av [spokhotellet.github.io](https://spokhotellet.github.io/), webbplatsen för skräckattraktionen Spökhotellet Korpen på Kinnekulle. Den riktiga sidan ligger i ett annat repo och används av riktiga gäster och riktig personal.
- `personal.html` och `kod/` är en kopia av den riktiga sidans `index.html`: gästsida, personalsystem och administration i en sida.
- `index.html`, `main.js` och `styles.css` är ett nytt designförslag för den publika startsidan.
- `kod/testserver.js` ersätter den riktiga Google Apps Script-servern.

## Regler

1. **Rör aldrig den riktiga servern eller driftdatan.** `API_URL` i `kod/app.js` ska vara `https://testserver.invalid/exec`, och `kod/testserver.js` ska laddas före `kod/app.js`. Lägg aldrig in en `script.google.com`-adress i det här repot.
2. **Behörigheter avgörs av servern.** Ändras vad klienten läser eller skriver, ändra också reglerna i `kod/testserver.js` och prövningen i `scripts/kontroll.mjs`. Gästdata (namn, bokningsnummer, avbokningsnycklar) får aldrig gå till den som inte är inloggad personal.
3. **Inga hemligheter eller personuppgifter i repot.** Testinloggningarna i `kod/testserver.js` är påhittade och får finnas. Riktiga lösenord, Swish-nummer, gästers namn eller Apps Script-adresser får inte.
4. **Escapa allt som hamnar i HTML.** Använd `escapeHtml()` för text och `jsArg()` för värden i inline-hanterare (`onclick="f(${jsArg(v)})"`). Bygg aldrig `onclick` med egna citattecken runt data.
5. **Inga externa tjänster för sådant som rör betalning.** QR-koder ritas med `kod/qr.js`. Nya skript från CDN ska ha låst version, `integrity` och `crossorigin`, och sidans Content Security Policy ska uppdateras.
6. **Kör `node scripts/kontroll.mjs` innan du är klar.** Alla kontroller ska gå igenom. Den körs också i GitHub Actions.
7. **Inget byggsteg.** Vanlig HTML, CSS och JavaScript utan ramverk eller npm-paket. Ladda nya skript i rätt ordning i `personal.html`, eftersom filerna delar globalt scope.
8. **Svenska.** Kommentarer, texter i gränssnittet och dokumentation skrivs på svenska. Gästsidan talar i hotellets 1930-talston (*äro*, *erlägges*), personalsidan i vanlig saklig svenska.
9. **Gästsidans uttryck är Korpens eget**: mörkt, 1930-tal, telegram, registerkort och vykort. Följ det i stället för en generisk stil. Rörelse ska respektera `prefers-reduced-motion`, och WCAG 2.2 AA gäller.
10. **Testa i webbläsaren.** Starta `python -m http.server 5517`, öppna `personal.html` och logga in med testinloggningen överst i `kod/testserver.js`. Webbläsaren cachar gärna gamla skript, så ladda om utan cache.

## Mappar som inte finns i repot

`_arkiv/` (gamla versioner och oanvända bilder) och granskningsrapporterna finns bara lokalt hos Adam och är undantagna i `.gitignore`.
