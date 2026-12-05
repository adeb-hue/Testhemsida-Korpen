# Hur Spökhotellet Korpens webbplats fungerar

Det här dokumentet beskriver den riktiga, publicerade webbplatsen och hur testkopian i det här repot förhåller sig till den. Det är skrivet för att en människa eller en AI som kommer ny till projektet ska förstå sammanhanget innan något ändras.

## 1. Två repon, en webbplats

| | Den riktiga sidan | Den här testkopian |
|---|---|---|
| Adress | [spokhotellet.github.io](https://spokhotellet.github.io/) | Körs lokalt, eller på GitHub Pages för det här repot |
| Server | Google Apps Script (`Kod.gs`, finns inte i något av repona) med den riktiga driftdatan | `kod/testserver.js`, som svarar i webbläsaren och sparar i `localStorage` |
| Gästsida och personalsystem | Samma fil, `index.html`. `personal.html` och `/personal` leder till samma app i personalläge. | `personal.html` är en kopia av den riktiga `index.html` |
| Ny startsida | Finns inte än | `index.html`, `main.js` och `styles.css` är ett designförslag |

Ändringar förs över till den riktiga sidan för hand. När `personal.html` kopieras tillbaka blir den `index.html` där, och tre saker måste återställas: adressen `API_URL` i `kod/app.js` ska peka på Apps Script igen, raden som laddar `kod/testserver.js` ska bort, och Apps Script-adresserna ska läggas till i `connect-src` i sidans Content Security Policy.

Designförslaget i `index.html` hämtar inget från servern. Pris, betalning, bokning, öppetdagar och adress står i stället i `besok.js`, som är förslagets gemensamma källa: `main.js` skriver texterna till fälten med `data-besok`, och `scripts/kontroll.mjs` kontrollerar att HTML, beskrivning och strukturerad data stämmer med filen. Texterna står också i HTML, så att sidan fungerar utan JavaScript. Den riktiga gästsidan hämtar däremot priser, öppetdagar, texter och omdömen från servern, så uppgifterna i `besok.js` måste hållas i takt med den för hand. I december 2026 har den riktiga prislistan 50 kr för vuxna och 30 kr för barn, och gästerna betalar med Swish eller kontant.

Fotona i `bilder/foto/` är riktiga bilder inifrån Korpen och ersätter de AI-genererade stämningsbilderna. Varje rum finns som en mindre kopia (`-600`, 600 × 800) i filmrullen. Receptionen finns också i full storlek (1086 × 1448), som bakgrund i Planera besöket på skärmar bredare än 767 px, och korridoren har en liggande beskärning (`-bred`) som är både bakgrund och textur i glaseffekten. Fotona längre ner på startsidan (`.lazy-bg`) och glasets texturer hämtas av `main.js` först när de är en och en halv skärm bort, så att första vyn inte delar bandbredden med dem.

Loggan finns som `bilder/korpen.webp`, som personalsidan använder, och som `bilder/korpen.png`. PNG-filen ligger kvar, eftersom sparade bildval för köskärmen och ändringar i Redigera sidan kan peka på den. När `personal.html` förs över till den riktiga sidan måste `korpen.webp` därför följa med.

## 2. Attraktionen

Spökhotellet Korpen är en skräckattraktion som gästerna går igenom till fots, i en ladugård på Skattegården i Österplana på Kinnekulle. Ladugården är inredd som det fiktiva Hotell Korpen från 1930-talet, med en påhittad historia: hotellet öppnade 1892, något hände under ett oväder i november 1936, portarna stängdes och öppnades igen 2022. Den historien, direktören Arvid Janson och hans ordningsregler är fiktion och genomsyrar både text och form på webbplatsen.

Casper Thor byggde attraktionen på egen hand våren 2022, när han var 20 år. Den har öppet en helg under Vårrundan och en under Höstrundan, Kinnekulles konst- och hantverksrundor. Gästerna kommer oftast på drop in och betalar i receptionen, med Swish eller kontant, men det går också att boka en tid. Attraktionen rekommenderas från 9 år och är inte rullstolsanpassad.

Webbplatsen och personalsystemet är byggda av Adam (GitHub-kontot adeb-hue), som också äger det här repot.

## 3. Användarna och deras delar

Webbplatsen har fyra slags användare. Behörigheten avgörs av servern, inte av gränssnittet.

### Gäster (publikt, ingen inloggning)

Gästsidan är det besökare ser på spokhotellet.github.io. Den ska få folk att komma och ge dem det de behöver inför besöket.

- **Startsidan**: säsongsmeddelande (ett "telegram" när det är stängt), om attraktionen, priser, öppetdagar och tider, frågor och svar, vägbeskrivning och sociala medier. Texterna och priserna hämtas från servern, så att admin kan ändra dem utan att röra koden.
- **Registerkortet** (`kod/guest.js`): ett litet frågeformulär som ger ett råd om hur läskigt besöket blir för sällskapet. Inget sparas på servern.
- **Gästboken**: omdömen med betyg. Gäster lämnar omdömen via `?review`, som QR-koden i receptionen leder till. Admin kan välja att granska kommentarer innan de visas.
- **Bokning** (`?boka`, `kod/bokning.js`): gästen väljer en halvtimme en öppen dag och anger namn och sällskapets storlek. Bokningen betalas på plats. Gästen kan avboka sin egen bokning, eftersom bokningen sparas i gästens webbläsare (`myBookingsV1`) tillsammans med en avbokningsnyckel.

### Personal (inloggade)

Personalen loggar in med namn och lösenord på samma sida och kommer då till personalvyn. Servern svarar med ett passerkort (token) som skickas med i varje anrop. Funktionerna används på plats under öppetdagarna, ofta på surfplattor och telefoner.

- **Min sida** (`kod/minsida.js`): startsidan efter inloggning, med dagens läge, det egna passet, meddelanden och "Kan du jobba?".
- **Kassa** (`kod/app.js`): produktknappar, kundkorg, betalning med Swish eller kontant och kvällens bokningar. Bara personal med kassabehörighet och enheter som admin har registrerat som kassa får använda den. Kassan kan låsas och låsas upp av en annan person.
- **Insläpp**: räknar vilka som går in, hanterar biljetter och Re-Entry-pass (ett pass som låter gästen gå igenom flera gånger).
- **Kö**: kötiden räknas fram automatiskt eller sätts för hand, och visas på köskärmen och gästsidan.
- **Statistik** (`kod/statistik.js`): säsongen, dag för dag, mönster per veckodag och timme samt jämförelse med föregående år. Kronor visas bara för admin.
- **Övningsläge**: kassa, kö och insläpp sparas bara i den egna webbläsaren, så att ny personal kan öva utan att påverka riktiga siffror.

### Skärmar (inloggade som skärm)

Skärmar loggar in med egna namn (i testkopian `kö`, `biljett` och `pos`) och får bara läsa och skriva det de behöver.

- **Köskärmen** visar kötid, infotexter, bilder och prislista för gästerna i kön.
- **Kundskärmen** står vid kassan och visar kundkorgen, Swish-koden med rätt belopp och ett tack. Swish-koden ritas lokalt av `kod/qr.js`.

### Admin

Admin är personal med administratörsbehörighet och har dessutom **Hantera** (`kod/admin.js` med flera), där verksamheten planeras och ställs in:

| Panel | Vad den gör |
|---|---|
| Kalender | Öppetdagar, öppettider och personalschema |
| Bokningar | Bokningsinställningar, tider och kommande bokningar (`kod/bokning.js`) |
| Personal | Personal, lösenord, behörigheter, uppgifter och kompetenser |
| Produkter & priser | Det som säljs i kassan och visas på gästsidan |
| Ekonomi | Kostnader och prognoser |
| Löner | En lekfull uppskattning av vad dagarna gav personalen, inte ett riktigt löneunderlag (`kod/lon.js`) |
| Recensioner | Gästboken, granskning och QR-kort att skriva ut |
| Skärmar & enheter | Kassaenheter, köskärm och kundskärm med förhandsvisning (`kod/skarmar.js`) |
| Redigera sidan | Ändra texter, bilder och avsnitt på gästsidan direkt i sidan (`kod/sidtext.js`) |
| Ändringslogg | Vem som ändrade vad |
| Säkerhetskopia | Kopia av all data på admins enheter, återställning och katastrofövning (`kod/kopia.js`) |

## 4. Data och behörigheter

Servern är en enkel nyckel–värde-lagring. Varje uppgift ligger under en nyckel med versionssuffix, exempelvis `productsV1`, `bookingsV1` och `salesHistoryV1`. Klienten läser med GET (`?key=` eller `?keys=`) och skriver med POST. Gästernas bokningar och omdömen går via serveråtgärder (`addBooking`, `cancelBooking`, `addReview`), eftersom gäster inte får skriva i den delade datan.

Reglerna i testkopian (`kod/testserver.js`) är:

- Gäster får läsa det gästsidan visar. I bokningarna ser de bara tid och antal, och i gästboken bara granskade omdömen.
- Personal får läsa allt och skriva det som behövs under en öppetdag. Nycklarna i `ADMIN_WRITE`, bland annat Swish-numret, priserna och ändringsloggen, får bara admin skriva.
- Skärmar får läsa och skriva sina egna nycklar. När en skärm stängs lämnar den tillbaka sitt passerkort.
- Bara admin får sätta någon annans lösenord (`setPassword`).
- Inloggningen spärras i 15 minuter efter fem felaktiga försök.

I testkopian är gästsidan i `personal.html` dold, eftersom gästerna har den nya startsidan. Undantagen är bokningssidan (`personal.html?boka`) och gästbokens formulär (`personal.html?review`), som QR-koden under Recensioner leder till.

`scripts/kontroll.mjs` prövar reglerna vid varje push. Den riktiga servern ska ha samma regler. Kända avvikelser i den riktiga servern dokumenteras utanför det här repot, eftersom repot kan vara publikt.

## 5. Teknik och arbetssätt

- Inga ramverk, inget byggsteg och inga npm-paket. Filerna laddas som de är, i den ordning som står i `personal.html`, och funktionerna delar globalt scope.
- Den publika startsidan (designförslaget) använder GSAP och Lenis från jsDelivr med låsta versioner och SRI.
- Kommentarer och texter i koden är på svenska.
- Gästsidan har ett eget mörkt uttryck i hotellets anda (1930-tal, telegram, registerkort, vykort). Den följer inte Adams vanliga designstil.
- Tillgänglighet (WCAG 2.2 AA) och `prefers-reduced-motion` ska fungera på alla sidor.
