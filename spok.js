/* =====================================================================
   Spökeffekter på startsidan

   Alla effekter är alltid på och återkommer: varje gång man kommer
   tillbaka till platsen, eller står still länge nog, händer det igen
   (med en kort vila emellan, så att det inte blir tjatigt).
   Varje effekt kan slås av här, utan att något annat påverkas.
   ?spok i adressen gör väntetiderna korta, för att prova.
   Vid minskad rörelse körs inget av detta. Allt som visas är
   aria-hidden, så skärmläsare läser sidan som vanligt.
   ===================================================================== */
window.KORPEN_SPOK = {
  ogon: true,      // Ögon i mörkret: ett par ögon blinkar i arkivet när man har stått still en stund
  regel: true,     // Ordningsregeln: § 4 skriver om sig själv i en sekund
  kvar: true,      // Är ni kvar? Efter en stund utan rörelse dämpas lyktan och hotellet frågar
  fotsteg: true    // Fotsteg i dammet: spår går över sidfoten och bleknar
};

(function spok() {
  'use strict';
  const VAL = window.KORPEN_SPOK;
  const snabb = /[?&]spok\b/.test(location.search);
  if (matchMedia('(prefers-reduced-motion: reduce)').matches && !snabb) return;
  const tid = (vanlig, kort) => (snabb ? kort : vanlig);

  const el = (tag, cls, html) => { const n = document.createElement(tag); n.className = cls; n.setAttribute('aria-hidden', 'true'); if (html) n.innerHTML = html; return n; };
  // Startar om en CSS-animation från början
  const spela = (n, cls) => { n.classList.remove(cls); void n.offsetWidth; n.classList.add(cls); };
  // Kör fn varje gång elementet kommer in i bild, men inte oftare än var vila:e millisekund
  const varjeGang = (n, andel, vila, fn) => {
    let senast = -Infinity;
    new IntersectionObserver(([e]) => {
      if (e.intersectionRatio >= andel && performance.now() - senast > vila) { senast = performance.now(); fn(); }
    }, { threshold: [andel] }).observe(n);
  };

  /* ---- Ögon i mörkret ---- */
  const arkiv = document.querySelector('.archive');
  if (VAL.ogon && arkiv) {
    const ogon = el('div', 'spok-ogon', '<i></i><i></i>');
    arkiv.appendChild(ogon);
    let iBild = false, timer = 0, visas = false;
    const placera = () => { ogon.style.top = Math.round(40 + Math.random() * 50) + 'px'; ogon.style.right = Math.round(4 + Math.random() * 12) + '%'; };
    // När man står still med arkivet i bild tittar något tillbaka
    const vanta = () => {
      clearTimeout(timer);
      if (!iBild || visas) return;
      timer = setTimeout(() => { visas = true; placera(); ogon.classList.remove('borta'); spela(ogon, 'pa'); }, tid(5000, 1500));
    };
    ogon.addEventListener('animationend', e => { if (e.target === ogon) { ogon.classList.remove('pa'); visas = false; setTimeout(vanta, tid(12000, 3000)); } });
    new IntersectionObserver(([e]) => { iBild = e.intersectionRatio >= .3; if (iBild) vanta(); else clearTimeout(timer); }, { threshold: [.3] }).observe(arkiv);
    addEventListener('scroll', vanta, { passive: true });
    // Ögonen drar sig undan om man för pekaren mot dem
    arkiv.addEventListener('pointermove', e => {
      if (!visas) return;
      const b = ogon.getBoundingClientRect();
      if (Math.hypot(e.clientX - (b.left + b.width / 2), e.clientY - (b.top + b.height / 2)) < 220) {
        ogon.classList.remove('pa'); ogon.classList.add('borta'); visas = false; setTimeout(vanta, tid(12000, 3000));
      }
    });
  }

  /* ---- Ordningsregeln som skriver om sig ---- */
  const regel = document.querySelector('.rule-list [data-alt]');
  if (VAL.regel && regel) {
    varjeGang(regel, .9, tid(12000, 4000), () => setTimeout(() => {
      regel.classList.add('byter');
      setTimeout(() => regel.classList.remove('byter'), 1100);
    }, tid(2500, 1000)));
  }

  /* ---- Är ni kvar? ---- */
  if (VAL.kvar) {
    const fraga = el('p', 'spok-kvar', 'Är ni kvar?');
    document.body.appendChild(fraga);
    let timer = 0;
    const vakna = () => {
      if (fraga.classList.contains('pa')) { fraga.classList.remove('pa'); window.korpenDim = 0; }
      clearTimeout(timer);
      timer = setTimeout(() => { if (!document.hidden) { fraga.classList.add('pa'); window.korpenDim = .85; } }, tid(30000, 8000));
    };
    ['pointermove', 'keydown', 'scroll', 'touchstart'].forEach(t => addEventListener(t, vakna, { passive: true }));
    vakna();
  }

  /* ---- Fotsteg i dammet ---- */
  const fot = document.querySelector('.foot');
  if (VAL.fotsteg && fot) {
    const spar = el('div', 'spok-fotsteg');
    const sko = '<svg viewBox="0 0 20 40"><path d="M10 1c5 0 8 5 8 12s-3 13-8 13-8-6-8-13 3-12 8-12z"/><path d="M10 29c3 0 5 2 5 5s-2 5-5 5-5-2-5-5 2-5 5-5z"/></svg>';
    for (let i = 0; i < 9; i++) {
      const s = el('span', i % 2 ? 'h' : 'v', sko);
      s.style.left = (8 + i * 10) + '%';
      s.style.animationDelay = (i * .55) + 's';
      spar.appendChild(s);
    }
    fot.appendChild(spar);
    varjeGang(fot, .5, tid(12000, 4000), () => spela(spar, 'pa'));
  }
})();
