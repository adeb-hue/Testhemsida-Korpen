# Testsida för Spökhotellet Korpen

**Se det nya förslaget:** [adeb-hue.github.io/Testhemsida-Korpen](https://adeb-hue.github.io/Testhemsida-Korpen/)

Det här repot är en testkopia av webbplatsen för Spökhotellet Korpen. Den publicerade sidan ligger på [spokhotellet.github.io](https://spokhotellet.github.io/) i ett annat repo och är den som gäster och personal faktiskt använder. Här prövas ny design och nya funktioner utan att den publicerade sidan eller den riktiga driftdatan påverkas, och det som fungerar förs sedan över för hand.

Den som arbetar i repot, människa eller AI, bör läsa [docs/OVERSIKT.md](docs/OVERSIKT.md) först. Där beskrivs hur den riktiga sidan fungerar, vem som använder vilka delar och hur testkopian skiljer sig från den. Arbetsregler för AI-assistenter finns i [AGENTS.md](AGENTS.md).

## Bakgrund

Spökhotellet Korpen är en skräckattraktion som besökarna går igenom till fots. Den är byggd i en gammal ladugård på Skattegården i Österplana på Kinnekulle (Götene kommun) och är inredd som det fiktiva Hotell Korpen från 1930-talet, med en egen påhittad historia som börjar 1892. Casper Thor byggde attraktionen på egen hand våren 2022, när han var 20 år. Sedan dess har den hållit öppet en helg under Vårrundan och en under Höstrundan, de konst- och hantverksrundor som lockar besökare till Kinnekulle varje vår och höst.

Webbplatsen och personalsystemet är byggda av Adam (GitHub-kontot adeb-hue). Webbplatsen har två uppgifter. Utåt ska den få fler att besöka attraktionen genom att visa när den är öppen, vad det kostar, hur man hittar dit och vad tidigare gäster tycker. Inåt är den verktyget som personalen driver attraktionen med under öppetdagarna: kassa, insläpp, kö, bokningar, skärmar, schema och statistik. Allt är byggt utan ramverk eller byggsteg, som vanliga HTML-, CSS- och JavaScript-filer på GitHub Pages med en Google Apps Script-tjänst som server.

## Innehåll

| Fil eller mapp | Vad den är |
|---|---|
| `index.html`, `main.js`, `styles.css` | Ett nytt designförslag för den publika startsidan. Finns inte på den riktiga sidan än. |
| `personal.html`, `kod/` | En kopia av den riktiga sidans `index.html`: gästsidan, personalsystemet och administrationen i en och samma sida |
| `kod/testserver.js` | Ersätter den riktiga servern i webbläsaren och sparar allt i `localStorage` |
| `kod/qr.js` | Ritar QR-koder (Swish och gästboken) lokalt, utan extern tjänst |
| `404.html`, `robots.txt`, `sitemap.xml` | Felsida och filer för sökmotorer |
| `docs/OVERSIKT.md` | Hur den riktiga sidan fungerar, del för del |
| `AGENTS.md`, `CLAUDE.md` | Arbetsregler för AI-assistenter |
| `scripts/kontroll.mjs` | Automatisk kontroll som körs vid varje push |

## Köra lokalt

Sidan behöver en enkel webbserver, eftersom webbläsaren inte tillåter allt från `file://`:

```
python -m http.server 5517
```

Öppna sedan `http://localhost:5517/` för designförslaget och `http://localhost:5517/personal.html` för kopian av den riktiga sidan. Personalsystemet nås genom att logga in på `personal.html`. Testinloggningarna står överst i `kod/testserver.js`, och testdatan nollställs med `korpenTestserver.reset()` i webbläsarens konsol.

Testkopian når aldrig den riktiga servern. Adressen till servern är utbytt mot `https://testserver.invalid/exec`, som inte finns, och `kod/testserver.js` fångar anropen och svarar som servern skulle ha gjort.

## Kontroll

```
node scripts/kontroll.mjs
```

Skriptet kräver inga paket. Det kontrollerar att all JavaScript går att tolka, att sidorna bara pekar på filer som finns (också bilder i CSS och JavaScript), att externa skript har SRI och att sidorna har en Content Security Policy. Det prövar också testserverns behörigheter (exempelvis att anonyma inte kan läsa gästernas bokningar) och att QR-koderna är oförändrade. Samma kontroll körs i GitHub Actions vid varje push.
