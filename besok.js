/* =====================================================================
   Besöksuppgifter för den publika startsidan – gemensam källa

   Pris, betalning, bokning, öppetdagar och adress står bara här.
   - index.html har samma texter skrivna i HTML, så att sidan fungerar
     utan JavaScript och syns för sökmotorer. main.js skriver över fälten
     med data-besok="…" från den här filen när sidan laddas.
   - scripts/kontroll.mjs läser filen och kontrollerar att texterna i
     index.html, metadata och den strukturerade datan stämmer med den.
     Ändra alltså här först och sedan i index.html tills kontrollen går igenom.

   Ingen koppling till den riktiga servern. Den riktiga gästsidan hämtar
   sina priser och öppetdagar från Apps Script; den här filen är
   designförslagets egen, handskrivna källa.

   Håll isär det som gällde senast och det som är bekräftat inför nästa
   öppning. Ett fält som inte är bekräftat ska säga det i texten.
   ===================================================================== */
window.KORPEN_BESOK = (function(){
  'use strict';
  var d = {
    uppdaterad: '2026-12-04',

    // Senast öppet (bekräftat)
    senast: {
      runda: 'Höstrundan 2026',
      datum: '5–6 september 2026'
    },

    // Nästa öppning. Datum och tider är inte bekräftade förrän de står här.
    nasta: {
      runda: 'Vårrundan 2027',
      bekraftad: false,
      text: 'Datum meddelas. Vårrundan brukar hållas en helg i början av maj.',
      kort: 'Vårrundan 2027 · datum meddelas'
    },

    // Öppetdagar med tider när de är bekräftade, t.ex. { datum:'2027-05-01', tider:'18:00–21:00' }.
    // Under de här dagarna lyfts "Hitta hit" fram i första vyn.
    oppetdagar: [],

    // Prislistan. Belopp i kronor; texten visas på sidan.
    pris: {
      vuxen: 50,
      barn: 30,
      bekraftadNasta: false,
      not: 'Senaste prislistan. Priset inför Vårrundan 2027 bekräftas när datumet är satt.'
    },

    // Betalning på plats i receptionen
    betalning: {
      satt: ['Swish', 'kontant'],
      text: 'Swish eller kontant, i receptionen'
    },

    // Drop in gäller alltid. Bokning visas bara när det finns en fungerande bokningsväg:
    // sätt oppen till true och adress till bokningssidan (i testkopian personal.html?boka,
    // som också kräver att bokningen är påslagen under Hantera → Bokningar).
    bokning: {
      oppen: false,
      adress: '',
      text: 'Drop in. Kom när det passar under öppettiderna.'
    },

    alder: 'Rekommenderas från 9 år',
    tillganglighet: 'Inte rullstolsanpassad',

    adress: {
      gata: 'Österplana Skattegården 1',
      ort: 'Kinnekulle, Götene kommun',
      lat: 58.576528,
      lng: 13.418722
    }
  };

  // Pristexten byggs av beloppen, så att text och strukturerad data inte kan glida isär
  d.pris.text = d.pris.vuxen + ' kr för vuxna, ' + d.pris.barn + ' kr för barn';

  // Är det öppetdag i dag? ?oppetdag i adressen visar läget i förväg (bara för test).
  d.oppetIdag = function(now){
    if (typeof location !== 'undefined' && /[?&]oppetdag\b/.test(location.search)) return { datum:'test', tider:'' };
    var t = now || new Date();
    var iso = t.getFullYear() + '-' + ('0' + (t.getMonth() + 1)).slice(-2) + '-' + ('0' + t.getDate()).slice(-2);
    for (var i = 0; i < d.oppetdagar.length; i++) if (d.oppetdagar[i].datum === iso) return d.oppetdagar[i];
    return null;
  };
  d.kanBoka = function(){ return !!(d.bokning.oppen && d.bokning.adress); };

  // Texterna bakom data-besok="…" i index.html. Samma tabell används av main.js och scripts/kontroll.mjs.
  d.texter = function(){
    return {
      'nasta': d.nasta.text,
      'nasta-kort': d.nasta.kort,
      'senast-datum': d.senast.datum,
      'pris': d.pris.text,
      'pris-not': d.pris.not,
      'betalning': d.betalning.text,
      'bokning': d.bokning.text,
      'alder': d.alder,
      'tillganglighet': d.tillganglighet,
      'adress': d.adress.gata
    };
  };

  return Object.freeze(d);
})();
