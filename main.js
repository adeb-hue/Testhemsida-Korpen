/* Hotell Korpen – rörelsesystem
   Huvudrörelse: lyktan i dimman (WebGL). Allt annat är dämpat. */
document.documentElement.classList.add('js');
if (new URLSearchParams(location.search).has('gra')) document.documentElement.classList.add('gray');

const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* Avvikelserna är alltid på (de kan slås av här). Fler effekter finns i spok.js. */
window.korpenRare = { title: true, ghost: true, flicker: true };
const hasGsap = typeof gsap !== 'undefined';

/* ---------- 0. Besöksuppgifter från besok.js ----------
   Texterna står redan i HTML (för läget utan JavaScript); här skrivs de från den gemensamma källan.
   "Hitta hit" lyfts fram under öppetdagarna, och "Boka tid" visas bara när det finns en bokningsväg. */
(function besok() {
  const B = window.KORPEN_BESOK;
  if (!B) return;
  const idag = B.oppetIdag();
  const text = B.texter();
  text.idag = idag ? 'Öppet i dag' + (idag.tider ? ', ' + idag.tider : '') : '';
  document.querySelectorAll('[data-besok]').forEach(el => { const v = text[el.dataset.besok]; if (v) el.textContent = v; });
  document.querySelectorAll('[data-oppetdag]').forEach(el => { el.hidden = !idag; });
  const boka = B.kanBoka();
  document.querySelectorAll('[data-boka]').forEach(el => { el.hidden = !boka; if (boka) el.href = B.bokning.adress; });
})();

/* ---------- 1. Ambient: dimma, ljuskägla och lykta ----------
   Innehållet först: stillbilden (body::before i CSS) och besöksinfon syns direkt. Dimman startas
   först när sidan har laddats och webbläsaren har en ledig stund, och tonas sedan in över stillbilden.
   På mobil väntar den lite längre. Utan WebGL eller JavaScript ligger stillbilden kvar. */
function whenIdle(fn, delay) {
  const go = () => setTimeout(() => ('requestIdleCallback' in window ? requestIdleCallback(fn, { timeout: 800 }) : fn()), delay);
  if (document.readyState === 'complete') go(); else addEventListener('load', go, { once: true });
}
whenIdle(function fog() {
  const canvas = document.getElementById('fog');
  const gl = canvas && canvas.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power', preserveDrawingBuffer: reduced });
  if (!gl) { document.documentElement.classList.add('no-gl'); return; } // stillbilden i CSS blir reserv
  // Klassen sätts på duken, eftersom Lenis skriver om klasserna på <html>
  const fadeIn = () => requestAnimationFrame(() => canvas.classList.add('on'));

  const vs = `attribute vec2 p; void main(){ gl_Position = vec4(p,0.,1.); }`;
  const fs = `
  precision mediump float;
  uniform vec2 r; uniform float t; uniform vec2 m; uniform float s; uniform float lamp;
  float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
  float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
    return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
  float fbm(vec2 p){ float v=0., a=.5; for(int i=0;i<5;i++){ v+=a*n(p); p=p*2.03+vec2(1.7,9.2); a*=.5; } return v; }
  void main(){
    vec2 p = (gl_FragCoord.xy - .5*r) / r.y;
    float tt = t * .6;
    // dimma i två lager som glider åt olika håll
    vec2 q = vec2(fbm(p*1.3 + vec2(tt*.04, tt*.015)), fbm(p*1.3 + vec2(-tt*.03, 4.)));
    float fog = fbm(p*1.7 + q*1.6 + vec2(tt*.02, 0.));
    // volymetriskt ljus från ett högt fönster uppe till höger
    vec2 L = vec2(.3*r.x/r.y, .58);
    vec2 d = p - L;
    float ang = atan(d.x, -d.y);
    float cone = smoothstep(.75, .0, abs(ang + .38)) * step(d.y, .0);
    float rays = .55 + .45 * fbm(vec2(ang*7., tt*.12));
    float fall = exp(-length(d) * .9);
    float god = cone * rays * fall * (.35 + fog);
    // lyktan följer pekaren
    float lan = exp(-length(p - m) * 2.4) * lamp;
    vec3 base = vec3(.032, .038, .05);
    vec3 cool = vec3(.42, .5, .6);
    vec3 warm = vec3(1., .66, .28);
    vec3 col = base + cool * fog * fog * .2 + warm * god * .62 + warm * lan * (.2 + fog * .45);
    // vinjett, scrolltoning och korn
    float vig = smoothstep(1.35, .25, length(p * vec2(.8, 1.)));
    col *= mix(.55, 1., vig) * (1. - s * .3);
    col += (h(gl_FragCoord.xy + fract(t) * 91.) - .5) * .028;
    gl_FragColor = vec4(col, 1.);
  }`;
  const sh = (type, src) => { const o = gl.createShader(type); gl.shaderSource(o, src); gl.compileShader(o); return o; };
  const prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, vs));
  gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'p');
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const u = name => gl.getUniformLocation(prog, name);
  const U = { r: u('r'), t: u('t'), m: u('m'), s: u('s'), lamp: u('lamp') };

  const mobile = matchMedia('(max-width: 767px)').matches;
  const dpr = Math.min(devicePixelRatio || 1, mobile ? 1 : 1.5) * (mobile ? .75 : 1);
  let W, H;
  function size() {
    W = canvas.clientWidth; H = canvas.clientHeight;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(U.r, canvas.width, canvas.height);
  }
  size(); addEventListener('resize', size);

  // pekaren i shaderns koordinater, med tröghet
  const target = { x: .25, y: -.1 }, cur = { x: .25, y: -.1 };
  let lamp = 0, lampTarget = mobile ? .7 : 0;
  addEventListener('pointermove', e => {
    target.x = (e.clientX - W / 2) / H;
    target.y = (H / 2 - e.clientY) / H;
    lampTarget = 1;
  }, { passive: true });

  // Lyktans dolda text: masken följer lyktan
  const secret = document.querySelector('.hero-secret');
  const rare = window.korpenRare || {};
  // Lyktan flimrar och slocknar en kort stund då och då, första gången efter 9–15 sekunder
  let flickerAt = rare.flicker ? 9 + Math.random() * 6 : Infinity;

  // Ljusreflexen kräver mus (lyktan följer pekaren); på pekskärm står den stilla
  const glans = matchMedia('(hover: hover) and (pointer: fine)').matches && !mobile ? { x: 0, y: 0, l: -1 } : null;
  const root = document.documentElement.style;
  const glansSynliga = new Set();
  if (glans) {
    document.body.classList.add('glans');
    const io = new IntersectionObserver(es => es.forEach(e => glansSynliga[e.isIntersecting ? 'add' : 'delete'](e.target)));
    document.querySelectorAll('.glans-text, .glans-yta').forEach(el => io.observe(el));
  }
  let visible = true, running = false, start = performance.now();
  function frame(now) {
    if (!visible || document.hidden) { running = false; return; }
    const t = (now - start) / 1000;
    if (mobile) { target.x = Math.sin(t * .23) * .35; target.y = Math.cos(t * .17) * .2 - .05; }
    cur.x += (target.x - cur.x) * .06; cur.y += (target.y - cur.y) * .06;
    lamp += (lampTarget - lamp) * .03;
    // Sällsynt: lyktan slocknar en kort stund och tänds igen
    const s = Math.min(1, scrollY / H);
    // Lyktan hör till heron: den slocknar när heron glider undan, ljuset från fönstret ligger kvar
    let lampNow = lamp * Math.max(0, 1 - s * 1.6);
    if (t > flickerAt) {
      const k = t - flickerAt;
      lampNow = k < 1.4 ? lampNow * (k < .15 || (k > .3 && k < .38) ? .6 : .02) : lampNow;
      if (k > 1.4) flickerAt = t + 30 + Math.random() * 30;
    }
    // "Är ni kvar?" (spok.js) dämpar lyktan
    lampNow *= 1 - (window.korpenDim || 0);
    // Ljusreflexen: lyktans läge och styrka till CSS (glans-text, glans-yta). Nedanför heron bär
    // besökaren lyktan med sig, svagare, så att reflexerna finns kvar men inte tar fokus.
    if (glans) {
      const gx = Math.round(cur.x * H + W / 2), gy = Math.round(H / 2 - cur.y * H);
      const gl2 = (lampNow + (lamp - lampNow) * .45) * (1 - (window.korpenDim || 0));
      if (Math.abs(gl2 - glans.l) > .01) { glans.l = gl2; root.setProperty('--ll', gl2.toFixed(3)); }
      // Varje rubrik och kort i bild får lyktans läge räknat från sitt eget hörn
      glansSynliga.forEach(el => {
        const r = el.getBoundingClientRect();
        el.style.setProperty('--gx', Math.round(gx - r.left) + 'px');
        el.style.setProperty('--gy', Math.round(gy - r.top) + 'px');
      });
    }
    if (secret) {
      const px = cur.x * H + W / 2, py = H / 2 - cur.y * H;
      const b = secret.getBoundingClientRect();
      secret.style.setProperty('--lx', (px - b.left) + 'px');
      secret.style.setProperty('--ly', (py - b.top) + 'px');
      secret.style.setProperty('--lr', Math.round(190 * lampNow) + 'px');
    }
    gl.uniform1f(U.t, t); gl.uniform2f(U.m, cur.x, cur.y); gl.uniform1f(U.s, s); gl.uniform1f(U.lamp, lampNow);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    requestAnimationFrame(frame);
  }
  function run() { if (!running && !reduced) { running = true; requestAnimationFrame(frame); } }

  if (reduced) { // en rik stillbild, som ritas om när duken byter storlek (då töms den)
    const still = () => {
      gl.uniform1f(U.t, 12.); gl.uniform2f(U.m, .3, 0.); gl.uniform1f(U.s, 0.); gl.uniform1f(U.lamp, .6);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    still();
    addEventListener('resize', still);
    // Visa bara shaderns stillbild om den faktiskt blev ritad; annars ligger CSS-stillbilden kvar
    const px = new Uint8Array(4);
    gl.readPixels(canvas.width >> 1, canvas.height >> 1, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    if (px[0] + px[1] + px[2] > 3) fadeIn();
    return;
  }
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; run(); }).observe(canvas);
  document.addEventListener('visibilitychange', run);
  run();
  fadeIn();
}, matchMedia('(max-width: 767px)').matches ? 600 : 100);


/* ---------- Betygsstaplar ---------- */
document.querySelectorAll('.bars li').forEach(li => li.style.setProperty('--v', li.dataset.v));

/* ---------- Historien: arkivmapp med flikar ---------- */
(function archive() {
  const tabs = [...document.querySelectorAll('.arkiv-tabs [role="tab"]')];
  if (!tabs.length) return;
  const panels = tabs.map(t => document.getElementById(t.getAttribute('aria-controls')));
  const ind = document.querySelector('.arkiv-ind');
  const anim = typeof gsap !== 'undefined' && !reduced;
  const fill = document.querySelector('.tl-fill');
  const marks = [...document.querySelectorAll('.tl [data-ch]')];
  const STOPS = [32.84, 32.84, 97.01, 100];
  let cur = 0, seen = false;
  function setFill(pct, instant) {
    if (!fill) return;
    const v = `inset(0 ${(100 - pct).toFixed(2)}% 0 0)`;
    if (anim && !instant) gsap.to(fill, { clipPath: v, duration: 1.1, ease: 'expo.out', overwrite: true });
    else fill.style.clipPath = v;
  }
  function mark(i) {
    marks.forEach(m => m.classList.toggle('on', +m.dataset.ch === i));
  }
  function moveInd(i, instant) {
    if (!ind) return;
    const t = tabs[i], host = t.parentElement.getBoundingClientRect(), r = t.getBoundingClientRect();
    const x = r.left - host.left + t.parentElement.scrollLeft, w = r.width;
    if (anim && !instant) gsap.to(ind, { x, scaleX: w / 100, duration: .6, ease: 'expo.out' });
    else ind.style.transform = `translateX(${x}px) scaleX(${w / 100})`;
  }
  function show(i, focus) {
    i = (i + tabs.length) % tabs.length;
    if (i === cur) { if (focus) tabs[i].focus(); return; }
    const prev = panels[cur], next = panels[i], dir = i > cur ? 1 : -1;
    tabs.forEach((t, k) => { t.setAttribute('aria-selected', k === i); t.tabIndex = k === i ? 0 : -1; });
    prev.hidden = true; next.hidden = false;
    if (anim) {
      gsap.fromTo(next.querySelector('.arkiv-year'), { autoAlpha: 0, xPercent: 12 * dir, filter: 'blur(10px)' }, { autoAlpha: 1, xPercent: 0, filter: 'blur(0px)', duration: .9, ease: 'expo.out' });
      gsap.fromTo(next.querySelectorAll('.arkiv-text > *'), { autoAlpha: 0, y: 18 }, { autoAlpha: 1, y: 0, duration: .8, ease: 'expo.out', stagger: .06, delay: .1 });
    }
    cur = i; moveInd(i); mark(i);
    if (seen) setFill(STOPS[i]);
    if (focus) tabs[i].focus();
    if (tabs[i].getBoundingClientRect().right > innerWidth || tabs[i].getBoundingClientRect().left < 0)
      tabs[i].scrollIntoView({ block: 'nearest', inline: 'center', behavior: anim ? 'smooth' : 'auto' });
  }
  const select = show;
  tabs.forEach((t, i) => {
    t.addEventListener('click', () => select(i));
    t.addEventListener('keydown', e => {
      const k = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (k) { e.preventDefault(); select(cur + k, true); }
      if (e.key === 'Home') { e.preventDefault(); select(0, true); }
      if (e.key === 'End') { e.preventDefault(); select(tabs.length - 1, true); }
    });
  });
  document.querySelectorAll('.arkiv-nav [data-step]').forEach(b => b.addEventListener('click', () => select(cur + +b.dataset.step)));
  // svep på mobil
  const body = document.querySelector('.arkiv-body'); let sx = null;
  body.addEventListener('touchstart', e => { sx = e.touches[0].clientX; }, { passive: true });
  body.addEventListener('touchend', e => { if (sx == null) return; const dx = e.changedTouches[0].clientX - sx; if (Math.abs(dx) > 50) show(cur + (dx < 0 ? 1 : -1)); sx = null; });
  addEventListener('resize', () => moveInd(cur, true));
  document.fonts.ready.then(() => moveInd(cur, true));
  mark(0);
  if (!anim) { setFill(STOPS[0], true); seen = true; }
  window.korpenArkiv = {
    show, setFill, count: tabs.length, stops: STOPS,
    // Tidslinjen ritas när arkivet kommer in i bild (olåst läge)
    reveal() { seen = true; setFill(STOPS[cur]); },
  };
})();

/* ---------- Sällsynta avvikelser ---------- */
(function anomalies() {
  const R = window.korpenRare || {};
  // Fliktiteln ändras när besökaren lämnar fliken
  if (R.title) {
    const orig = document.title;
    document.addEventListener('visibilitychange', () => { document.title = document.hidden ? 'Ni glömde er nyckel …' : orig; });
  }
  // En rad i gästboken som inte borde stå där
  const grid = document.getElementById('all-reviews');
  if (grid && R.ghost) {
    const b = document.createElement('blockquote');
    b.className = 'ghost-entry'; b.setAttribute('aria-hidden', 'true');
    b.innerHTML = '<p>”Tack för gästfriheten. Vi stannar ännu en tid.”</p><footer>23/11 1936</footer>';
    grid.insertBefore(b, grid.children[3] || null);
  }
})();

/* ---------- Ljudkuliss: korridoren (Web Audio, syntetiserad) ---------- */
(function corridorSound() {
  const btn = document.getElementById('listen');
  if (!btn) return;
  const label = btn.querySelector('.listen-label');
  let ctx = null, master = null, stopTimer = null, nodes = [];
  function noiseBuffer(c, sec) {
    const b = c.createBuffer(1, c.sampleRate * sec, c.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return b;
  }
  function stop() {
    clearTimeout(stopTimer);
    if (master && ctx) { master.gain.setTargetAtTime(0, ctx.currentTime, .3); const c = ctx; setTimeout(() => c.close(), 1200); }
    ctx = null; master = null; nodes = [];
    btn.setAttribute('aria-pressed', 'false'); label.textContent = 'Lyssna på korridoren';
  }
  function play() {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    const c = ctx, now = c.currentTime;
    master = c.createGain(); master.gain.setValueAtTime(0, now); master.gain.linearRampToValueAtTime(.9, now + 2);
    master.connect(c.destination);
    // Rumsklang: enkel ekoslinga
    const verb = c.createDelay(1); verb.delayTime.value = .19;
    const fb = c.createGain(); fb.gain.value = .35;
    const vf = c.createBiquadFilter(); vf.type = 'lowpass'; vf.frequency.value = 1400;
    verb.connect(vf).connect(fb).connect(verb); vf.connect(master);
    // Drone: två låga, svävande toner
    [43, 43.6, 86.3].forEach((f, i) => {
      const o = c.createOscillator(), g = c.createGain();
      o.type = i === 2 ? 'triangle' : 'sine'; o.frequency.value = f;
      g.gain.value = i === 2 ? .025 : .09;
      o.connect(g).connect(master); o.start(now); nodes.push(o);
    });
    // Vind/sus: filtrerat brus som andas
    const n = c.createBufferSource(); n.buffer = noiseBuffer(c, 4); n.loop = true;
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 380; bp.Q.value = .8;
    const ng = c.createGain(); ng.gain.value = .05;
    const lfo = c.createOscillator(), lg = c.createGain(); lfo.frequency.value = .12; lg.gain.value = .035;
    lfo.connect(lg).connect(ng.gain); lfo.start(now);
    n.connect(bp).connect(ng).connect(master); n.start(now); nodes.push(n, lfo);
    // Fotsteg som närmar sig
    const step = (t, vol) => {
      const s = c.createBufferSource(); s.buffer = noiseBuffer(c, .25);
      const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 260 + vol * 500;
      const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .01); g.gain.exponentialRampToValueAtTime(.001, t + .22);
      const thump = c.createOscillator(), tg = c.createGain(); thump.frequency.setValueAtTime(90, t); thump.frequency.exponentialRampToValueAtTime(45, t + .15);
      tg.gain.setValueAtTime(vol * .9, t); tg.gain.exponentialRampToValueAtTime(.001, t + .18);
      s.connect(f).connect(g); g.connect(master); g.connect(verb);
      thump.connect(tg).connect(master); s.start(t); thump.start(t); thump.stop(t + .2);
    };
    for (let i = 0; i < 14; i++) step(now + 4 + i * .62, .05 + (i / 13) * .55);
    // Golvet knarrar
    const creak = (t) => {
      const o = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain();
      o.type = 'sawtooth'; o.frequency.setValueAtTime(140, t); o.frequency.linearRampToValueAtTime(95, t + .9);
      const am = c.createOscillator(), ag = c.createGain(); am.frequency.value = 28; ag.gain.value = 40;
      am.connect(ag).connect(o.frequency);
      f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 6;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.12, t + .15); g.gain.linearRampToValueAtTime(0, t + .95);
      o.connect(f).connect(g); g.connect(master); g.connect(verb);
      o.start(t); am.start(t); o.stop(t + 1); am.stop(t + 1);
    };
    creak(now + 2.2); creak(now + 12.8);
    // Tystnad … och tre knackningar
    const knock = (t) => {
      const o = c.createOscillator(), g = c.createGain();
      o.frequency.setValueAtTime(160, t); o.frequency.exponentialRampToValueAtTime(70, t + .08);
      g.gain.setValueAtTime(.9, t); g.gain.exponentialRampToValueAtTime(.001, t + .14);
      o.connect(g); g.connect(master); g.connect(verb); o.start(t); o.stop(t + .16);
    };
    [15.6, 15.95, 16.3].forEach(k => knock(now + k));
    btn.setAttribute('aria-pressed', 'true'); label.textContent = 'Stoppa ljudet';
    stopTimer = setTimeout(stop, 20500);
  }
  btn.addEventListener('click', () => (ctx ? stop() : play()));
  document.addEventListener('visibilitychange', () => { if (document.hidden && ctx) stop(); });
})();

/* ---------- Navigering: aktiv sektion ---------- */
const navLinks = [...document.querySelectorAll('.nav-links a, .tabbar a')];
const header = document.querySelector('.nav');
addEventListener('scroll', () => header.classList.toggle('scrolled', scrollY > 40), { passive: true });

if (!hasGsap) {
  console.warn('GSAP kunde inte laddas – sidan visas statiskt.');
} else {
  gsap.registerPlugin(ScrollTrigger, SplitText);

  /* Mjuk scroll */
  let lenis = null;
  if (!reduced && typeof Lenis !== 'undefined') {
    lenis = window.__lenis = new Lenis({ lerp: .09 });
    lenis.on('scroll', ScrollTrigger.update);
    gsap.ticker.add(t => lenis.raf(t * 1000));
    gsap.ticker.lagSmoothing(0);
  }
  document.querySelectorAll('a[href^="#"]:not([data-map]):not(.map-more)').forEach(a => a.addEventListener('click', e => {
    const id = a.getAttribute('href');
    const el = id.length > 1 && document.querySelector(id);
    if (!el) return;
    e.preventDefault();
    if (lenis) lenis.scrollTo(el, { offset: id === '#hero' ? 0 : -72, duration: 1.4 });
    else el.scrollIntoView();
    history.replaceState(null, '', id);
  }));

  /* Indikator under aktiv länk */
  const ind = document.querySelector('.nav-ind');
  const navWrap = document.querySelector('.nav nav');
  function setActive(id) {
    navLinks.forEach(a => a.classList.toggle('active', a.getAttribute('href') === '#' + id));
    const link = document.querySelector(`.nav-links a[href="#${id}"]`);
    if (!link || !ind) { gsap.to(ind, { autoAlpha: 0, duration: .3 }); return; }
    const a = link.getBoundingClientRect(), n = navWrap.getBoundingClientRect();
    gsap.to(ind, { x: a.left - n.left + 16, scaleX: (a.width - 32) / 100, autoAlpha: 1, duration: .6, ease: 'expo.out' });
  }
  ['besok', 'besokarna', 'hur-laskigt', 'historien', 'reglerna', 'gastboken', 'hitta', 'fragor'].forEach(id => {
    ScrollTrigger.create({
      trigger: '#' + id, start: 'top 50%', end: 'bottom 50%', refreshPriority: -1,
      onToggle: self => { if (self.isActive) setActive(id); },
    });
  });
  ScrollTrigger.create({ trigger: '#hero', start: 'top top', end: 'bottom 50%', onEnterBack: () => setActive('') });

  const mm = gsap.matchMedia();
  mm.add({ motion: '(prefers-reduced-motion: no-preference)', calm: '(prefers-reduced-motion: reduce)', desk: '(min-width: 768px)' }, ctx => {
    const { motion, desk } = ctx.conditions;
    const A = window.korpenArkiv;

    if (!motion) {
      // Reducerad rörelse: enkla toningar, inga scrubs
      gsap.utils.toArray('.rule-list li, blockquote, .bars li, .stat, .weekend').forEach(el =>
        gsap.from(el, { autoAlpha: 0, duration: .6, scrollTrigger: { trigger: el, start: 'top 90%' } }));
      if (A) A.reveal();
      return;
    }

    /* ---- 4. Intro: rubriken sätts ord för ord ----
       Bara på större skärmar. På mobil syns rubriken och besökskortet direkt, utan att vänta på någon intoning. */
    if (desk) document.fonts.ready.then(() => {
      SplitText.create('#hero-title .h1-text', {
        type: 'lines,words', mask: 'lines', autoSplit: true,
        onSplit(self) {
          // Ge maskerna plats för nedstaplar (g, p, å) så att bokstäverna inte klipps
          self.masks.forEach(m => { m.style.paddingBottom = '.2em'; m.style.marginBottom = '-.2em'; });
          return gsap.from(self.words, { yPercent: 115, rotate: 4, duration: 1.4, ease: 'expo.out', stagger: .07, delay: .25,
            onComplete: () => self.revert() });
        },
      });
    });
    if (desk) {
      gsap.from('.hero-fade', { autoAlpha: 0, y: 24, duration: 1.2, ease: 'power3.out', stagger: .12, delay: .7, clearProps: 'transform' });
      gsap.from('.nav', { autoAlpha: 0, y: -16, duration: 1, ease: 'power3.out', delay: 1.1 });
    }


    /* ---- Arkivet: kapitel man bläddrar i med flikarna eller knapparna, ingen låst scroll ----
       Tidslinjen ritas fram när arkivet kommer in i bild och följer sedan det valda kapitlet. */
    if (A) ScrollTrigger.create({ trigger: '.tl', start: 'top 88%', once: true, onEnter: () => A.reveal() });

    /* ---- Ljuskäglan: stämningsbilderna öppnas som ljuset från fönstret i heron ---- */
    const cone = ['polygon(49% 0%, 51% 0%, 51% 0%, 49% 0%)', 'polygon(42% 0%, 58% 0%, 94% 100%, 6% 100%)', 'polygon(0% 0%, 100% 0%, 100% 100%, 0% 100%)'];
    gsap.utils.toArray('.mood-img, .mood-bg').forEach(el => gsap.timeline({ scrollTrigger: { trigger: el.parentElement, start: 'top 92%', end: 'top 20%', scrub: .8 } })
      .fromTo(el, { clipPath: cone[0] }, { clipPath: cone[1], ease: 'power1.in', duration: 1 })
      .to(el, { clipPath: cone[2], ease: 'power2.out', duration: 1 }));

    /* ---- Byggaren: ettan ligger på ett eget djupplan ---- */
    gsap.fromTo('.builder-num', { yPercent: 14 }, { yPercent: -14, ease: 'none', scrollTrigger: { trigger: '.builder-intro', start: 'top bottom', end: 'bottom top', scrub: true } });

    /* ---- Byggaren: fotona framkallas ur mörkret, och den övre kopian ligger på ett eget djup ---- */
    gsap.utils.toArray('.bygge .foto').forEach(f => {
      f.classList.add('mork');
      ScrollTrigger.create({ trigger: f, start: 'top 80%', once: true, onEnter: () => f.classList.remove('mork') });
    });
    gsap.utils.toArray('.bygg-par .foto:last-child').forEach(f => gsap.fromTo(f, { y: 48 }, { y: -48, ease: 'none',
      scrollTrigger: { trigger: f.parentElement, start: 'top bottom', end: 'bottom top', scrub: true } }));
    gsap.utils.toArray('.bygg-text').forEach(t => gsap.from(t.children, { autoAlpha: 0, y: 24, duration: 1, ease: 'expo.out', stagger: .08,
      scrollTrigger: { trigger: t, start: 'top 85%' } }));

    /* ---- Marquee som följer scrollhastigheten ---- */
    const track = document.querySelector('.marquee-track');
    track.innerHTML += track.innerHTML; // sömlös loop
    const loop = gsap.to(track, { xPercent: -50, duration: 60, ease: 'none', repeat: -1 });
    if (lenis) {
      const speed = gsap.quickTo(loop, 'timeScale', { duration: .6, ease: 'power2.out' });
      lenis.on('scroll', ({ velocity }) => speed(1 + Math.min(Math.abs(velocity) * .25, 5) * Math.sign(velocity || 1)));
      ScrollTrigger.addEventListener('scrollEnd', () => speed(1));
    }

    /* Rubrikerna står stilla: de glider inte in och tonas inte, så att de aldrig hoppar eller försvinner */

    /* ---- Arkivet glider in ---- */
    gsap.from('.arkiv-tabs button', { autoAlpha: 0, y: 24, duration: 1, ease: 'expo.out', stagger: .08, scrollTrigger: { trigger: '.arkiv', start: 'top 80%' } });
    gsap.from('.arkiv-body', { autoAlpha: 0, y: 40, duration: 1.2, ease: 'expo.out', scrollTrigger: { trigger: '.arkiv', start: 'top 80%' } });

    /* ---- Gästboken: betygsstaplar ritas, siffror räknas ---- */
    const bars = gsap.timeline({ scrollTrigger: { trigger: '.chart', start: 'top 80%' } });
    document.querySelectorAll('.bars li').forEach((li, i) => {
      const bar = li.querySelector('.bar');
      if (bar) bars.from(bar, { scaleX: 0, duration: 1.4, ease: 'expo.out' }, i * .15);
    });
    ScrollTrigger.batch('.all-reviews blockquote', { start: 'top 90%', once: true,
      onEnter: els => gsap.from(els, { autoAlpha: 0, y: 40, duration: 1.1, ease: 'expo.out', stagger: .08 }) });

    /* ---- Pressremsa, besökare och helgerna ---- */
    gsap.from('.press-logos li, .press-label', { autoAlpha: 0, y: 16, duration: 1, ease: 'power3.out', stagger: .08, scrollTrigger: { trigger: '.press', start: 'top 92%' } });
    gsap.from('.stat', { autoAlpha: 0, y: 40, duration: 1.2, ease: 'expo.out', stagger: .12, scrollTrigger: { trigger: '.stat-row', start: 'top 82%' } });
    document.querySelectorAll('.count').forEach(el => {
      const o = { v: 0 }, to = +el.dataset.to;
      gsap.to(o, { v: to, duration: 1.8, ease: 'expo.out', scrollTrigger: { trigger: el, start: 'top 88%' }, onUpdate: () => { el.textContent = 'int' in el.dataset ? Math.round(o.v).toLocaleString('sv-SE') : o.v.toFixed(1).replace('.', ','); } });
    });
    gsap.from('.weekend', { autoAlpha: 0, y: 50, duration: 1.2, ease: 'expo.out', stagger: .15, scrollTrigger: { trigger: '.weekends', start: 'top 82%' } });

    /* ---- Stämningsbilder: långsam parallax ---- */
    gsap.utils.toArray('.mood-img, .mood-bg').forEach(el => gsap.fromTo(el, { yPercent: -8, scale: 1.08 }, { yPercent: 8, scale: 1, ease: 'none', scrollTrigger: { trigger: el.parentElement, scrub: true } }));
    gsap.fromTo('.desk', { scale: 1.12 }, { scale: 1, ease: 'none', scrollTrigger: { trigger: '.archive', scrub: true } });

    /* ---- Byggaren: siffran ritas fram ---- */
    gsap.from('.builder-num span', { autoAlpha: 0, scale: .85, duration: 1.8, ease: 'expo.out', scrollTrigger: { trigger: '.builder', start: 'top 70%' } });
    gsap.from('.inline-quote', { autoAlpha: 0, x: -30, duration: 1.2, ease: 'expo.out', scrollTrigger: { trigger: '.inline-quote', start: 'top 88%' } });

    /* ---- Hitta hit: vykortet lägger sig på bordet ---- */
    gsap.from('.postcard', { autoAlpha: 0, y: 80, rotation: 8, duration: 1.6, ease: 'expo.out', scrollTrigger: { trigger: '.find', start: 'top 75%' } });
    gsap.from('.route li', { autoAlpha: 0, y: 24, duration: 1, ease: 'expo.out', stagger: .15, scrollTrigger: { trigger: '.route', start: 'top 82%' } });
    gsap.from('.follow-inner > *', { autoAlpha: 0, y: 30, duration: 1.1, ease: 'expo.out', stagger: .1, scrollTrigger: { trigger: '.follow', start: 'top 80%' } });

    /* ---- Regler, FAQ, boka ---- */
    gsap.from('.rule-list li', { autoAlpha: 0, x: -30, duration: 1.1, ease: 'expo.out', stagger: .12, scrollTrigger: { trigger: '.rule-list', start: 'top 80%' } });
    gsap.from('.signed', { autoAlpha: 0, duration: 1.2, delay: .6, scrollTrigger: { trigger: '.rule-list', start: 'top 80%' } });
    gsap.from('details', { autoAlpha: 0, y: 24, duration: .9, ease: 'power3.out', stagger: .08, scrollTrigger: { trigger: '.faq', start: 'top 70%' } });
    gsap.from('.book-card', { autoAlpha: 0, y: 50, duration: 1.2, ease: 'expo.out', scrollTrigger: { trigger: '.book-card', start: 'top 92%' } });

    /* ---- Magnetiska knappar (bara mus) ---- */
    if (matchMedia('(hover: hover)').matches) document.querySelectorAll('.magnetic').forEach(btn => {
      const x = gsap.quickTo(btn, 'x', { duration: .5, ease: 'power3.out' });
      const y = gsap.quickTo(btn, 'y', { duration: .5, ease: 'power3.out' });
      btn.addEventListener('pointermove', e => { const b = btn.getBoundingClientRect(); x((e.clientX - b.left - b.width / 2) * .25); y((e.clientY - b.top - b.height / 2) * .35); });
      btn.addEventListener('pointerleave', () => { x(0); y(0); });
    });

  });

  document.fonts.ready.then(() => ScrollTrigger.refresh());
}

/* ---------- Vykortet: vänds för att visa adress och kartknapp ---------- */
(function postcard() {
  const card = document.getElementById('postcard');
  if (!card) return;
  const btn = card.querySelector('.pc-flip'), label = card.querySelector('.pc-flip-label');
  const front = card.querySelector('.pc-front'), back = card.querySelector('.pc-back');
  function flip() {
    const on = !card.classList.contains('flipped');
    card.classList.toggle('flipped', on);
    btn.setAttribute('aria-pressed', on);
    label.textContent = on ? 'Vänd tillbaka' : 'Vänd vykortet';
    back.inert = !on; front.inert = on;
  }
  btn.addEventListener('click', flip);
  front.addEventListener('click', flip);
  back.addEventListener('click', e => { if (!e.target.closest('a')) flip(); });
})();

/* ---------- Bilderna: sedda genom gammalt, ojämnt fönsterglas ----------
   Glaset syns alltid (bucklor, ljusreflex, lätt färgbrytning).
   Reducerad rörelse: stillastående glas. */
(function antiqueGlass() {
  const VS = 'attribute vec2 p; varying vec2 v; void main(){ v = p * .5 + .5; gl_Position = vec4(p, 0., 1.); }';
  const FS = `precision mediump float;
uniform sampler2D T; uniform vec2 R, I, M; uniform float S, Tm;
varying vec2 v;
vec2 cover(vec2 uv){ float ra = R.x / R.y, ia = I.x / I.y; vec2 sc = ra > ia ? vec2(1., ia / ra) : vec2(ra / ia, 1.); return (uv - .5) * sc + .5; }
vec3 tex(vec2 uv){ return texture2D(T, clamp(cover(uv), .001, .999)).rgb; }
void main(){
  vec2 asp = vec2(R.x / R.y, 1.);
  // Grundglaset: långsamma, ojämna vågor som i handblåst fönsterglas
  float t = Tm * .12;
  vec2 wave = vec2(
    sin(v.y * 9. + sin(v.x * 4. + t) * 1.6) + .5 * sin(v.y * 23. + v.x * 5. - t * 1.3),
    cos(v.x * 7. + sin(v.y * 5. - t) * 1.4) + .5 * cos(v.x * 19. - v.y * 6. + t * 1.1)
  ) * .0018;
  // Linsen: förstorar under pekaren, starkast i mitten
  vec2 d = (v - M) * asp; float L = length(d), r = .12;
  float f = smoothstep(r, 0., L) * S;
  vec2 lens = -(d / asp) * f * .32;
  vec2 uv = v + wave * (1. + 3. * f) + lens;
  vec2 ca = (wave * .3 + d / asp * f * .03);
  vec3 c = vec3(tex(uv + ca).r, tex(uv).g, tex(uv - ca).b);
  // svag efterbild, som en dubbelexponering i glaset
  vec3 g = tex(uv + vec2(.012, -.005));
  c = mix(c, max(c, g), .06 + .22 * f);
  // ljusreflex som glider diagonalt över rutan
  float band = v.x * .8 + v.y * .6 + (M.x - .5) * .25 * S - fract(t * .35) * 2.6 + .6;
  c += smoothstep(.09, 0., abs(band)) * .07 + smoothstep(.02, 0., abs(band - .06)) * .05;
  // linsens kant
  float rim = smoothstep(r * .84, r * .97, L) * smoothstep(r * 1.04, r * .97, L) * S;
  c += rim * .1;
  // glasets ojämna tjocklek mörkar kanterna en aning
  vec2 e = abs(v - .5) * 2.;
  c *= 1. - .12 * pow(max(e.x, e.y), 6.);
  gl_FragColor = vec4(c, 1.);
}`;
  // Från file:// vägrar webbläsaren ge WebGL bildpixlarna, så då används inbäddade kopior
  const local = location.protocol === 'file:';
  if (local && !window.GLASS_TEX) {
    const sc = document.createElement('script'); sc.src = 'bilder/glas-texturer.js';
    sc.onload = () => antiqueGlass(); document.head.appendChild(sc); return;
  }
  [
    { host: document.querySelector('.pc-front'), area: document.querySelector('.pc-front'), src: 'bilder/vykort-korpen.jpg', key: 'vykort' },
    { host: document.querySelector('.mood-img'), area: document.querySelector('.mood-band'), src: 'bilder/foto/korridoren-bred.webp', key: 'korridor' },
  ].forEach(setup);

  function setup({ host, area, src, key }) {
    if (!host || !area) return;
    const c = document.createElement('canvas');
    c.className = 'glass'; c.setAttribute('aria-hidden', 'true');
    const gl = c.getContext('webgl', { antialias: false });
    if (!gl) return;
    const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); return o; };
    const prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const U = {}; ['R', 'I', 'M', 'S', 'Tm'].forEach(k => U[k] = gl.getUniformLocation(prog, k));

    let ready = false, raf = 0, visible = false;
    const s = 0, m = { x: .5, y: .5 }, t0 = performance.now();
    function draw() {
      if (!ready) return;
      gl.viewport(0, 0, c.width, c.height);
      gl.uniform2f(U.R, c.width, c.height); gl.uniform2f(U.M, m.x, m.y); gl.uniform1f(U.S, s);
      gl.uniform1f(U.Tm, reduced ? 2 : (performance.now() - t0) / 1000);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    function resize() {
      const dpr = Math.min(devicePixelRatio || 1, 1.5);
      c.width = Math.max(1, Math.round(host.clientWidth * dpr)); c.height = Math.max(1, Math.round(host.clientHeight * dpr));
      draw();
    }
    function loop() {
      raf = 0;
      if (!visible || reduced) return;
      draw();
      raf = requestAnimationFrame(loop);
    }
    const kick = () => { if (!raf && visible && !reduced) raf = requestAnimationFrame(loop); };

    const img = new Image();
    img.src = local && window.GLASS_TEX ? window.GLASS_TEX[key] : src;
    img.decode().then(() => {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
      [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T].forEach(k => gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE));
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.uniform2f(U.I, img.naturalWidth, img.naturalHeight);
      host.appendChild(c); ready = true; resize();
      c.classList.add('on');
      new ResizeObserver(resize).observe(host);
      new IntersectionObserver(([en]) => { visible = en.isIntersecting; kick(); }, { rootMargin: '100px' }).observe(area);
    }).catch(() => {});
  }
})();

(function mapDialog() {
  /* ---- Hitta hit: karta och adress i en ruta ---- */
  const mapDlg = document.getElementById('map-dialog');
  if (mapDlg && typeof mapDlg.showModal === 'function') {
    mapDlg.setAttribute('data-lenis-prevent', '');
    const frame = mapDlg.querySelector('iframe');
    let opener = null, toFind = false;
    const close = () => { mapDlg.close(); };
    document.querySelectorAll('a[data-map]').forEach(a => a.addEventListener('click', e => {
      e.preventDefault();
      opener = a;
      if (!frame.src) frame.src = frame.dataset.src;
      mapDlg.showModal();
      if (window.__lenis) window.__lenis.stop();
    }));
    mapDlg.addEventListener('close', () => {
      if (window.__lenis) window.__lenis.start();
      if (opener) opener.focus({ preventScroll: true });
      if (toFind) {
        toFind = false;
        const el = document.getElementById('hitta');
        if (window.__lenis) window.__lenis.scrollTo(el, { offset: -72, duration: 1.4 }); else el.scrollIntoView();
      }
    });
    mapDlg.querySelector('.map-close').addEventListener('click', close);
    mapDlg.querySelector('.map-more').addEventListener('click', e => { e.preventDefault(); toFind = true; close(); });
    mapDlg.addEventListener('click', e => { if (e.target === mapDlg) close(); });
  }
})();
