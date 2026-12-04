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
  kvar: true,      // Är ni kvar? Efter en stund utan rörelse dämpas fönsterljuset och hotellet frågar
  fotsteg: true,   // Fotsteg i dammet: spår går över sidfoten och bleknar
  mal: false      // En mal fladdrar ibland in, sätter sig på en rubrik en stund och flyger vidare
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

  /* ---- Malen ----
     Var 40–80 sekund fladdrar en mal in från sidan, sätter sig på en rubrik som syns, fäller vingarna
     sakta och flyger vidare efter en stund, eller direkt om pekaren kommer nära. */
  if (VAL.mal) {
    const vinge = 'M0 -2 C-7 -12 -18 -12 -18 -5 C-18 1 -9 2 0 1Z M0 1 C-6 3 -12 7 -10 11 C-7 13 -2 7 0 3Z';
    const mal = el('div', 'spok-mal', `<svg viewBox="-20 -14 40 28"><g class="v"><path d="${vinge}"/><path class="teckning" d="M-6 -6 C-9 -7 -12 -6 -14 -4"/></g><g class="h"><path d="${vinge}" transform="scale(-1 1)"/><path class="teckning" d="M6 -6 C9 -7 12 -6 14 -4"/></g><ellipse class="kropp" cx="0" cy="1.5" rx="1.7" ry="6.5"/><path class="spro" d="M-.5 -4.5 C-2 -8 -4 -10 -6 -11 M.5 -4.5 C2 -8 4 -10 6 -11"/></svg>`);
    document.body.appendChild(mal);
    let laget = 'borta', timer = 0, x = 0, y = 0, vinkel = 0;
    const satt = () => { mal.style.transform = `translate(${x}px, ${y}px) rotate(${vinkel}deg)`; };
    // flyg från (x, y) till (tx, ty) i sidans koordinater, fladdrigt och i en båge
    function flyg(tx, ty, klar) {
      const x0 = x, y0 = y, dx = tx - x0, dy = ty - y0, langd = Math.hypot(dx, dy);
      const tid0 = performance.now(), varak = 900 + langd * 3.2, bage = (Math.random() < .5 ? -1 : 1) * Math.min(120, langd * .3);
      mal.classList.add('flyger'); mal.classList.remove('vilar');
      (function steg(nu) {
        const k = Math.min(1, (nu - tid0) / varak), e = k * k * (3 - 2 * k), sv = Math.sin(Math.PI * k);
        const nx = -dy / (langd || 1), ny = dx / (langd || 1);
        const px = x, py = y;
        x = x0 + dx * e + nx * bage * sv + Math.sin(nu / 70) * 3 * sv;
        y = y0 + dy * e + ny * bage * sv + Math.cos(nu / 53) * 4 * sv;
        if (Math.hypot(x - px, y - py) > .3) vinkel = Math.atan2(y - py, x - px) * 180 / Math.PI + 90;
        satt();
        if (k < 1) requestAnimationFrame(steg); else klar();
      })(tid0);
    }
    function kant() {   // en punkt precis innanför bildens vänstra eller högra kant (utanför ger vågrät scroll)
      const hoger = Math.random() < .5;
      return [scrollX + (hoger ? innerWidth - 18 : 18), scrollY + innerHeight * (.2 + Math.random() * .5)];
    }
    function lamna() {
      if (laget !== 'sitter') return;
      laget = 'flyger';
      const [kx, ky] = kant();
      setTimeout(() => { mal.style.opacity = 0; }, 900);
      flyg(kx, ky, () => { laget = 'borta'; mal.classList.remove('flyger'); planera(); });
    }
    function kom() {
      if (laget !== 'borta' || document.hidden) return planera();
      // en rubrik som syns och ligger en bit in i bild
      const kandidater = [...document.querySelectorAll('main h2, .h2')].filter(h => {
        const r = h.getBoundingClientRect(); return r.width > 0 && r.top > innerHeight * .15 && r.bottom < innerHeight * .8;
      });
      if (!kandidater.length) return planera(tid(8000, 2000));
      const h = kandidater[Math.floor(Math.random() * kandidater.length)];
      const r = h.getBoundingClientRect(), rr = document.createRange();
      rr.selectNodeContents(h);
      const text = rr.getBoundingClientRect();
      const tx = scrollX + text.left + 12 + Math.random() * Math.max(0, Math.min(text.width, r.width) - 24);
      const ty = scrollY + text.top + 4;
      [x, y] = kant(); laget = 'flyger'; mal.style.opacity = 1;
      flyg(tx, ty, () => {
        laget = 'sitter'; mal.classList.remove('flyger'); mal.classList.add('vilar');
        vinkel = (Math.random() - .5) * 30; satt();
        clearTimeout(timer); timer = setTimeout(lamna, tid(7000 + Math.random() * 6000, 4000));
      });
    }
    function planera(om) { clearTimeout(timer); timer = setTimeout(kom, om || tid(40000 + Math.random() * 40000, 6000)); }
    // pekaren skrämmer iväg den
    addEventListener('pointermove', e => {
      if (laget === 'sitter' && Math.hypot(e.pageX - x, e.pageY - y) < 140) { clearTimeout(timer); lamna(); }
    }, { passive: true });
    window.korpenMal = () => { if (laget === 'borta') { clearTimeout(timer); kom(); } };
    planera(tid(20000 + Math.random() * 15000, 3000));
  }
})();
