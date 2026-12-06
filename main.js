/* Hotell Korpen – rörelsesystem
   Huvudrörelse: fönsterljuset i dimman (WebGL). Allt annat är dämpat. */
document.documentElement.classList.add('js');
if (new URLSearchParams(location.search).has('gra')) document.documentElement.classList.add('gray');

const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* Avvikelserna är alltid på (de kan slås av här). Fler effekter finns i spok.js. */
window.korpenRare = { title: true, ghost: true, ljus: true };
// Rörelsesystemet kräver både GSAP och ScrollTrigger. Saknas ett av dem visas sidan statiskt, men resten av
// main.js (kartan, glaset, arkivet) körs ändå. SplitText är en förstärkning av rubriken och får saknas.
const hasGsap = typeof gsap !== 'undefined' && typeof ScrollTrigger !== 'undefined';
const hasSplit = hasGsap && typeof SplitText !== 'undefined';

/* ---------- Bakgrundsfoton längre ner (.lazy-bg) ----------
   Korridoren och arkivet ligger flera skärmar ner. De hämtas först när de är en och en halv skärm bort,
   så att första vyn inte delar bandbredden med dem. Utan JavaScript visar index.html dem direkt. */
(function lazyBakgrunder() {
  const els = document.querySelectorAll('.lazy-bg');
  const pa = el => el.classList.add('bg-pa');
  if (!('IntersectionObserver' in window)) { els.forEach(pa); return; }
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { pa(e.target); io.unobserve(e.target); } }), { rootMargin: '150% 0px' });
  els.forEach(el => io.observe(el));
})();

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

/* ---------- 1. Ambient: fönsterljus i dimman ----------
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

  const mobile = matchMedia('(max-width: 767px)').matches;
  const vs = `attribute vec2 p; void main(){ gl_Position = vec4(p,0.,1.); }`;
  // Strålföljt fönsterljus: en tänkt korridor med ett fönster i högra väggen, utanför bild. Strålen från
  // kameran marscheras genom dimman, och i varje steg prövas analytiskt om fönstret syns från punkten
  // (spröjs och halvskugga som växer med avståndet). Väggar, golv och tak ritas inte; de finns bara som
  // gränser där ljuset slutar och där fönstrets avtryck syns, svagt, på ett ställe på golvet.
  const fs = `
  precision ${gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT).precision ? 'highp' : 'mediump'} float;
  uniform vec2 r; uniform float t; uniform float s; uniform float ljus;
  uniform float moon, car, carZ, flash, sc;   // sc: hur långt sidan är scrollad, i skärmhöjder
  uniform vec4 figur;   // gestalt utanför fönstret: x, y, sort (0 människa, 1 korp, tecknet ger riktningen), styrka
  const float RW = 2.4;
  const vec3 CAM = vec3(0., 0., 1.6);
  const vec2 WC = vec2(-1.9, .85), WH = vec2(.85, .55);
  float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
  float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
    return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
  float fbm(vec2 p){ float v=0., a=.5; for(int i=0;i<4;i++){ v+=a*n(p); p=p*2.03+vec2(1.7,9.2); a*=.5; } return v; }
  float n3(vec3 p){ return n(p.xy + p.z*vec2(.71,1.37)) * .62 + n(p.zx*1.31 + p.y*vec2(1.1,.43) + 7.) * .38; }
  float ellips(vec2 q, vec2 r){ return (length(q / r) - 1.) * min(r.x, r.y); }
  vec2 vrid(vec2 q, float a){ float c = cos(a), si = sin(a); return vec2(c*q.x + si*q.y, -si*q.x + c*q.y); }
  float smin(float a, float b, float k){ float hh = clamp(.5 + .5*(b - a)/k, 0., 1.); return mix(b, a, hh) - k*hh*(1. - hh); }
  // kapsel som smalnar av från radien ra i a till rb i b (näbb, stjärt, ben)
  float kapsel(vec2 q, vec2 a, vec2 b, float ra, float rb){
    vec2 pa = q - a, ba = b - a;
    float k = clamp(dot(pa, ba) / dot(ba, ba), 0., 1.);
    return length(pa - ba * k) - mix(ra, rb, k);
  }
  // Gestalten som ibland står utanför fönstret, som avståndsfält i fönstrets plan (negativt = inuti)
  float gestalt(vec2 w){
    vec2 q = w - figur.xy;
    if (abs(figur.z) < .5) {   // en tecknad herre i 30-talshatt, från bröstet och uppåt, mjukt sammansmält
      float d = length(q - vec2(0., .1)) - .18;
      d = smin(d, ellips(q - vec2(0., .26), vec2(.3, .04)), .04);    // hattbrätte
      d = smin(d, ellips(q - vec2(0., .35), vec2(.16, .11)), .05);   // hattkulle
      d = smin(d, ellips(q - vec2(0., -.12), vec2(.09, .12)), .08);  // hals
      return smin(d, ellips(q - vec2(0., -.5), vec2(.48, .34)), .12);
    }
    // Korpen efter fotot, sittande och upprätt med infällda vingar: tung krökt näbb, burrig strupe,
    // kilformad stjärt som hänger över brädan. Skalas upp kring fötterna så att den sitter kvar på brädan.
    const float S = 1.3;
    q.x *= sign(figur.z);
    q = vec2(q.x, q.y + .56) / S - vec2(0., .56);
    float d = ellips(vrid(q - vec2(0., -.33), .75), vec2(.19, .115));              // kropp
    d = smin(d, ellips(vrid(q - vec2(-.05, -.33), .7), vec2(.22, .085)), .03);       // infälld vinge
    d = smin(d, kapsel(q, vec2(-.14, -.44), vec2(-.27, -.62), .055, .025), .03);     // stjärt
    d = smin(d, ellips(q - vec2(.08, -.17), vec2(.08, .1)) - .007 * sin(atan(q.y + .17, q.x - .08) * 14.), .04); // strupe
    d = smin(d, length(q - vec2(.1, -.06)) - .075, .03);                            // huvud
    d = smin(d, kapsel(q, vec2(.15, -.05), vec2(.27, -.1), .04, .006), .012);        // näbb
    d = smin(d, kapsel(q, vec2(.24, -.08), vec2(.28, -.115), .012, .004), .01);      // näbbkrok
    d = min(d, kapsel(q, vec2(0., -.43), vec2(0., -.56), .014, .01));               // ben
    return min(d, kapsel(q, vec2(.05, -.43), vec2(.06, -.56), .014, .01)) * S;
  }
  // Ljus genom fönstret från riktningen L till punkten X (0..1). extra gör kanten suddig: det
  // används för ljuset som studsar i dimman runt schaktet.
  float fonster(vec3 X, vec3 L, float extra){
    float k = (RW - X.x) / L.x;
    if (k < 0.) return 0.;
    vec2 w = vec2(X.z + L.z*k, X.y + L.y*k) - WC;
    float soft = .012 + k * .03 + extra;
    vec2 e = smoothstep(WH + soft, WH - soft, abs(w));
    float v  = smoothstep(.03 - soft, .03 + soft, abs(w.x));
    float hz = smoothstep(.03 - soft, .03 + soft, abs(abs(w.y) - WH.y/3.));
    float o = e.x * e.y * mix(1., v * hz, .45);   // spröjsen skuggar bara lätt
    if (figur.w > .01) {
      float sud = abs(figur.z) < .5 ? .1 : .015;   // människan är suddig, korpen tydligare
      o *= mix(1., smoothstep(-soft * .8 - sud, soft * .8 + sud, gestalt(w)), figur.w);
    }
    return o;
  }
  float rummet(vec3 ro, vec3 rd){
    float te = 7.5;
    if (rd.z < 0.) te = min(te, (-4.4 - ro.z) / rd.z);
    if (rd.y < 0.) te = min(te, (-1.1 - ro.y) / rd.y);
    if (rd.y > 0.) te = min(te, ( 1.7 - ro.y) / rd.y);
    if (rd.x > 0.) te = min(te, (  RW - ro.x) / rd.x);
    if (rd.x < 0.) te = min(te, ( -RW - ro.x) / rd.x);
    return te;
  }
  void main(){
    vec2 p = (gl_FragCoord.xy - .5*r) / r.y;
    vec3 ro = CAM, rd = normalize(vec3(p, -1.1));
    float te = rummet(ro, rd);
    vec3 L  = normalize(vec3(1., .92, .28));   // cirka 42° snett ned
    vec3 L2 = normalize(vec3(1., .1, carZ));
    vec3 cWin = mix(vec3(1., .64, .3), vec3(.55, .68, .95), moon);
    vec3 cCar = vec3(1., .9, .72), cFl = vec3(.7, .8, 1.);
    vec3 li = cWin * 1.6 * ljus + cFl * flash * 3.;

    // Volymen: skarpa schakt plus ett mjukt sken där ljuset studsar i dimman runt dem
    vec3 acc = vec3(0.);
    const int N = ${mobile ? 18 : 28};
    float dt = te / float(N);
    float j = h(gl_FragCoord.xy + fract(t * 7.) * 31.);
    for (int i = 0; i < N; i++) {
      float tt = (float(i) + j) * dt;
      vec3 X = ro + rd * tt;
      float d = n3(X * 1.5 + vec3(t*.06, t*.012, -t*.035));
      d = .2 + d * d * 1.7;
      vec3 c = li * (fonster(X, L, 0.) + fonster(X, L, .45) * .35);
      if (car > .01) c += cCar * car * 2.2 * (fonster(X, L2, 0.) + fonster(X, L2, .45) * .35);
      acc += c * d * dt * exp(-tt * .12);
    }
    vec3 col = vec3(.008, .01, .014) + acc * .11;

    // Fönstrets avtryck, bara på golvet där schaktet landar och svagt utfasat runt det
    if (rd.y < 0.) {
      float kf = (-1.1 - ro.y) / rd.y;
      if (kf <= te + .01) {
        vec3 X = ro + rd * kf;
        vec3 F = vec3(RW, WC.y, WC.x) - L * ((WC.y + 1.1) / L.y);
        float plats = exp(-dot(X.xz - F.xz, X.xz - F.xz) * .9);
        col += li * fonster(X + vec3(0., .002, 0.), L, 0.) * L.y * plats * .09 * exp(-kf * .08);
      }
    }

    // Damm: några få korn på olika djup, mjuka (oskarpa) nära kameran och små längre bort. De
    // glider med scrollen i olika takt och håller sig mest ute vid kanterna, bort från texten.
    float kant = smoothstep(.12, .55, abs(p.x) / (.5 * r.x / r.y));
    for (int k = 0; k < 4; k++) {
      float fk = float(k);
      float sk = 5. + fk * 3.5;
      vec2 q = p * sk + vec2(t * .02 * (1. + fk * .3), sc * (1.4 - fk * .25) * sk * .35 + t * .012) + fk * 13.7;
      vec2 c = floor(q), f = fract(q) - .5;
      float hc = h(c + fk * 4.3);
      if (hc > .13) continue;
      vec2 o = (vec2(h(c + 1.7), h(c + 5.3)) - .5) * .6 + .08 * vec2(sin(t * .3 + hc * 50.), cos(t * .23 + hc * 30.));
      float rad = mix(.16, .05, fk / 3.);
      float korn = exp(-dot(f - o, f - o) / (rad * rad));
      vec3 Y = ro + rd * (1.2 + fk * .9);
      float lys = .25 + 3. * fonster(Y, L, .1) * ljus + flash;
      col += mix(cWin, vec3(.8, .82, .85), .5) * korn * lys * mix(.012, .03, fk / 3.) * kant;
    }

    // Tonkurva, vinjett och scrolltoning. Inget korn: duken har halv upplösning, så kornet blev ett rutnät.
    col = 1. - exp(-col * 1.35);
    float vig = smoothstep(1.4, .2, length(p * vec2(.75, 1.)));
    col *= mix(.5, 1., vig) * (1. - s * .3);
    gl_FragColor = vec4(col, 1.);
  }`;
  const sh = (type, src) => { const o = gl.createShader(type); gl.shaderSource(o, src); gl.compileShader(o); return o; };
  const prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, vs));
  gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { document.documentElement.classList.add('no-gl'); return; }
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'p');
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const u = name => gl.getUniformLocation(prog, name);
  const U = {};
  ['r', 't', 's', 'ljus', 'figur', 'moon', 'car', 'carZ', 'flash', 'sc'].forEach(k => { U[k] = u(k); });

  // Ljuset är mjukt, så det ritas i låg upplösning och skalas upp; det håller också kostnaden nere
  const dpr = mobile ? .4 : .5;
  let W, H;
  function size() {
    W = canvas.clientWidth; H = canvas.clientHeight;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(U.r, canvas.width, canvas.height);
  }
  // Ljusschaktet på skärmen, för glansen på rubriker och kort: från fönstret (A) till golvet (B),
  // projicerat med samma kamera som i shadern
  const Lv = (() => { const l = Math.hypot(1, .92, .28); return [1 / l, .92 / l, .28 / l]; })();
  const proj = (x, y, z) => { const k = 1.1 / (1.6 - z); return [x * k * H + W / 2, H / 2 - y * k * H]; };
  let schakt;
  function matSchakt() {
    const kf = (.85 + 1.1) / Lv[1];
    const A = proj(2.4, .85, -1.9), B = proj(2.4 - Lv[0] * kf, .85 - Lv[1] * kf, -1.9 - Lv[2] * kf);
    const len = Math.hypot(B[0] - A[0], B[1] - A[1]), d = [(B[0] - A[0]) / len, (B[1] - A[1]) / len];
    const n = [-d[1], d[0]];
    schakt = { A, d, n, len, bredd: .13 * H, vinkel: Math.atan2(n[0], -n[1]) * 180 / Math.PI };
  }
  window.korpenSchakt = () => schakt;   // för granskning i konsolen
  size(); matSchakt(); addEventListener('resize', () => { size(); matSchakt(); });

  const rare = window.korpenRare || {};
  // Sällsynta ljushändelser i heron: en bil vars strålkastare sveper genom rummet, en blixt, någon
  // som går förbi utanför fönstret och stannar, eller en korp på fönsterbrädan. Den första kommer
  // efter 10–18 sekunder, sedan var 12–25 sekund. Längre ned på sidan händer bara blixten, glesare.
  const ev = { bil: -99, blixt: -99, gast: -99, korp: -99 };
  let nastaHandelse = rare.ljus ? 10 + Math.random() * 8 : Infinity;
  // För granskning i konsolen: korpenLjus('bil' | 'blixt' | 'gast' | 'korp' | 'mane')
  window.korpenLjus = namn => {
    if (namn === 'mal') { if (window.korpenMal) window.korpenMal(); return; }
    if (namn === 'mane') { maneMal = maneMal ? 0 : 1; maneByte = (performance.now() - start) / 1000 + 30; return; }
    ev[namn] = (performance.now() - start) / 1000;
  };
  // Testpanel: ?ljustest i adressen visar knappar för alla ljushändelser
  if (/[?&]ljustest(&|=|$)/.test(location.search)) {
    const panel = document.createElement('div');
    panel.className = 'ljustest';
    panel.setAttribute('role', 'group'); panel.setAttribute('aria-label', 'Prova ljushändelser');
    [['bil', 'Bil passerar'], ['blixt', 'Blixt'], ['gast', 'Någon utanför'], ['korp', 'Korp på brädan'], ['mane', 'Byt måne/varmt'], ['mal', 'Mal']]
      .forEach(([k, txt]) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = txt; b.addEventListener('click', () => window.korpenLjus(k)); panel.appendChild(b); });
    document.body.appendChild(panel);
  }
  const bell = (k, len) => (k < 0 || k > len) ? 0 : Math.sin(Math.PI * k / len) ** 2;
  // Ibland blir fönsterljuset kallt månljus en stund och glider sedan tillbaka
  let mane = 0, maneMal = 0, maneByte = 20 + Math.random() * 15, dampat = 0;
  // Fönsterljuset hör till heron och tonas ut när man scrollar vidare
  let niva = 1;

  const mjuk = x => x * x * (3 - 2 * x), klamp = x => Math.min(1, Math.max(0, x));
  // Gestalten: en människa går in från ena sidan, stannar och ser in, och går vidare (10 s).
  // En korp landar på fönsterbrädan, vänder på huvudet och flyger upp igen (9 s).
  function figur(kg, kk) {
    if (kg >= 0 && kg < 10) {
      const x = kg < 3 ? -1.5 + 1.35 * mjuk(kg / 3) : kg < 7 ? -.15 + Math.sin((kg - 3) * .8) * .03 : -.15 + 1.6 * mjuk(klamp((kg - 7) / 3));
      const gang = kg < 3 || kg > 7 ? Math.abs(Math.sin(kg * 5.5)) * .02 : 0;
      return [x, gang, 0, 1];
    }
    if (kk >= 0 && kk < 9) {
      const y = kk < .7 ? .8 * (1 - mjuk(kk / .7)) : kk > 8 ? 1.1 * mjuk(kk - 8) : 0;
      return [.3 + (kk > 8 ? (kk - 8) * .4 : 0), y, kk > 4 && kk < 6.5 ? -1 : 1, 1];
    }
    return [0, 0, 0, 0];
  }
  // Glansen: rubriker och kort som står i ljusschaktet får ett varmt (eller kallt) band över sig,
  // i schaktets vinkel. Varje element i bild får bandets läge räknat från sitt eget mått.
  const glansSynliga = new Set();
  const rot = document.documentElement.style;
  if (!reduced) {
    document.body.classList.add('glans');
    const io = new IntersectionObserver(es => es.forEach(e => glansSynliga[e.isIntersecting ? 'add' : 'delete'](e.target)));
    document.querySelectorAll('.glans-text, .glans-yta').forEach(el => io.observe(el));
  }
  let fargNu = '', gnistor = 0;
  // Gnister: små ljuspunkter som tänds och slocknar längs bandets mitt på det som står i ljuset
  // en gnista varannan sekund eller så per element i fullt ljus, oberoende av bildfrekvensen
  function gnista(r, l, dt) {
    if (gnistor > 3 || Math.random() > l * dt * .5) return;
    const { A, d, n, len, bredd } = schakt;
    // bandets längdled över elementet: hörnens läge längs schaktet
    const us = [[r.left, r.top], [r.right, r.top], [r.left, r.bottom], [r.right, r.bottom]].map(([x, y]) => (x - A[0]) * d[0] + (y - A[1]) * d[1]);
    const u0 = Math.max(0, Math.min(...us)), u1 = Math.min(len * 1.4, Math.max(...us));
    if (u1 <= u0) return;
    for (let f = 0; f < 6; f++) {
      const u = u0 + Math.random() * (u1 - u0), sid = (Math.random() - .5) * bredd * .7;
      const x = A[0] + d[0] * u + n[0] * sid, y = A[1] + d[1] * u + n[1] * sid;
      if (x < r.left + 4 || x > r.right - 4 || y < r.top + 4 || y > r.bottom - 4) continue;
      const g = document.createElement('i');
      g.className = 'gnista'; g.setAttribute('aria-hidden', 'true');
      g.style.left = Math.round(x) + 'px'; g.style.top = Math.round(y) + 'px';
      g.style.setProperty('--gs', (.35 + Math.random() * .4).toFixed(2));
      gnistor++;
      g.addEventListener('animationend', () => { g.remove(); gnistor--; });
      document.body.appendChild(g);
      return;
    }
  }
  function glansa(styrka, mane, blixt, dt) {
    const c = [255 + (175 - 255) * mane, 198 + (200 - 198) * mane, 132 + (240 - 132) * mane].map((v, i) => Math.round(v + (255 - v) * blixt * (i === 2 ? 1 : .6)));
    const farg = c.join(', ');
    if (farg !== fargNu) { fargNu = farg; rot.setProperty('--bc', farg); }
    const { A, d, n, len, bredd, vinkel } = schakt;
    const th = vinkel * Math.PI / 180;
    glansSynliga.forEach(el => {
      const r = el.getBoundingClientRect();
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      const langs = klamp(((cx - A[0]) * d[0] + (cy - A[1]) * d[1]) / len);
      const g = Math.abs(r.width * Math.sin(th)) + Math.abs(r.height * Math.cos(th));
      const mitt = g / 2 + (A[0] - cx) * n[0] + (A[1] - cy) * n[1];
      const l = styrka * mjuk(klamp(langs / .2)) * (1 - .55 * langs);
      el.style.setProperty('--ba', vinkel.toFixed(1) + 'deg');
      el.style.setProperty('--b0', Math.round(mitt - bredd) + 'px');
      el.style.setProperty('--b1', Math.round(mitt) + 'px');
      el.style.setProperty('--b2', Math.round(mitt + bredd) + 'px');
      el.style.setProperty('--bl', l.toFixed(3));
      if (l > .12) gnista(r, l, dt);
    });
  }
  let visible = true, running = false, start = performance.now();
  function frame(now) {
    if (!visible || document.hidden) { running = false; return; }
    const t = (now - start) / 1000;
    const s = Math.min(1, scrollY / H);
    // spok.js dämpar fönsterljuset när ingen rör sig
    dampat += ((window.korpenDim || 0) - dampat) * .03;
    const hero = 1 - mjuk(klamp((scrollY / H - .45) / .5));
    if (t > nastaHandelse) {
      const v = Math.random();
      if (hero > .5) { ev[v < .35 ? 'bil' : v < .6 ? 'blixt' : v < .82 ? 'gast' : 'korp'] = t; nastaHandelse = t + 12 + Math.random() * 13; }
      else { ev.blixt = t; nastaHandelse = t + 25 + Math.random() * 25; }
    }
    if (t > maneByte) { maneMal = maneMal ? 0 : 1; maneByte = t + (maneMal ? 15 + Math.random() * 15 : 25 + Math.random() * 25); }
    mane += (maneMal - mane) * .006;
    const kb = t - ev.bil, kf = t - ev.blixt;
    // Ljusnivå: fullt i heron, och kvar så länge någon står i fönstret
    const fig = figur(t - ev.gast, t - ev.korp);
    const malNiva = Math.max(hero, fig[3] * .85);
    niva += (malNiva - niva) * (malNiva > niva ? .5 : .08);
    const farg = mane;
    gl.uniform1f(U.moon, farg);
    gl.uniform1f(U.car, bell(kb, 4.2));
    gl.uniform1f(U.carZ, -1.6 + Math.min(Math.max(kb, 0), 4.2) * .8);   // samma svep, lite långsammare
    gl.uniform1f(U.flash, kf < 0 || kf > 1.2 ? 0 : kf < .08 ? 1 : kf < .16 ? .15 : kf < .26 ? .8 : .8 * Math.exp(-(kf - .26) * 6));
    gl.uniform4fv(U.figur, fig);
    gl.uniform1f(U.sc, (scrollY / H) % 50);
    gl.uniform1f(U.t, t); gl.uniform1f(U.s, s); gl.uniform1f(U.ljus, niva * (1 - dampat * .7));
    const blixt = kf < 0 || kf > 1.2 ? 0 : kf < .26 ? .8 : .8 * Math.exp(-(kf - .26) * 6);
    glansa((.85 * niva + blixt * .6) * (1 - dampat * .7), farg, blixt, Math.min(.25, t - (frame.forra || t)));
    frame.forra = t;
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    requestAnimationFrame(frame);
  }
  function run() { if (!running && !reduced) { running = true; requestAnimationFrame(frame); } }

  if (reduced) { // en rik stillbild, som ritas om när duken byter storlek (då töms den)
    const still = () => {
      gl.uniform1f(U.t, 12.); gl.uniform1f(U.s, 0.); gl.uniform1f(U.sc, 0.); gl.uniform1f(U.ljus, 1.);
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
  tabs.forEach((t, i) => {
    t.addEventListener('click', () => show(i));
    t.addEventListener('keydown', e => {
      const k = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (k) { e.preventDefault(); show(cur + k, true); }
      if (e.key === 'Home') { e.preventDefault(); show(0, true); }
      if (e.key === 'End') { e.preventDefault(); show(tabs.length - 1, true); }
    });
  });
  document.querySelectorAll('.arkiv-nav [data-step]').forEach(b => b.addEventListener('click', () => show(cur + +b.dataset.step)));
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
    document.addEventListener('visibilitychange', () => { document.title = document.hidden ? 'Kom tillbaka …' : orig; });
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

/* ---------- Fotoraden: dras i sidled med musen, sveps med fingret ----------
   Raden rör sig bara när besökaren själv drar, aldrig med sidans scroll. */
(() => {
  const rulle = document.querySelector('.filmrulle');
  if (!rulle) return;
  let start = null, moved = false;
  rulle.addEventListener('pointerdown', e => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return; // pekskärmar sveper själva
    start = { x: e.clientX, left: rulle.scrollLeft }; moved = false;
  });
  addEventListener('pointermove', e => {
    if (!start) return;
    const dx = e.clientX - start.x;
    if (!moved && Math.abs(dx) < 4) return;
    if (!moved) { moved = true; rulle.classList.add('drar'); }
    rulle.scrollLeft = start.left - dx;
  });
  const slapp = () => {
    if (!start) return;
    start = null;
    if (moved) { rulle.classList.remove('drar'); rulle.scrollBy({ left: 0, behavior: 'smooth' }); }
  };
  addEventListener('pointerup', slapp);
  addEventListener('pointercancel', slapp);
  rulle.addEventListener('dragstart', e => e.preventDefault());
  // Lenis ska inte fånga hjulet när man rullar i sidled i raden
  rulle.setAttribute('data-lenis-prevent-wheel', '');
})();

/* ---------- Gästboken: de sex senaste syns, resten fälls ut med knappen ---------- */
(() => {
  const grid = document.getElementById('all-reviews'), btn = document.querySelector('.gb-fler');
  if (!grid || !btn) return;
  const alla = [...grid.querySelectorAll(':scope > blockquote:not(.ghost-entry)')];
  if (alla.length <= 6) return;
  alla.slice(6).forEach(b => b.classList.add('gb-dold'));
  // Antalet omdömen hämtas från betygsdiagrammet, så att knappen och diagrammet alltid säger samma sak
  const n = [...document.querySelectorAll('.bars li')].reduce((t, li) => t + (+li.dataset.n || 0), 0) || alla.length;
  btn.textContent = `Visa alla ${n} omdömen`;
  btn.hidden = false;
  btn.addEventListener('click', () => {
    const oppen = grid.classList.toggle('alla');
    btn.setAttribute('aria-expanded', String(oppen));
    btn.textContent = oppen ? 'Visa färre' : `Visa alla ${n} omdömen`;
    if (oppen) alla[6].setAttribute('tabindex', '-1'), alla[6].focus({ preventScroll: true });
    if (window.ScrollTrigger) ScrollTrigger.refresh();
  });
})();

/* ---------- Navigering: aktiv sektion ---------- */
const navLinks = [...document.querySelectorAll('.nav-links a, .tabbar a')];
const header = document.querySelector('.nav');
addEventListener('scroll', () => header.classList.toggle('scrolled', scrollY > 40), { passive: true });

if (!hasGsap) {
  console.warn('GSAP eller ScrollTrigger kunde inte laddas – sidan visas utan rörelse.');
} else {
  gsap.registerPlugin(ScrollTrigger);
  if (hasSplit) gsap.registerPlugin(SplitText);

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
    // Varje sektion hör till en flik (data-sec), så att någon flik alltid lyser när man är inne på sidan
    const hor = a => (a.dataset.sec || a.getAttribute('href').slice(1)).split(' ').includes(id);
    navLinks.forEach(a => { const on = !!id && hor(a); a.classList.toggle('active', on); if (on) a.setAttribute('aria-current', 'location'); else a.removeAttribute('aria-current'); });
    const link = id && [...document.querySelectorAll('.nav-links a')].find(hor);
    if (!ind) return;
    if (!link) { gsap.to(ind, { autoAlpha: 0, duration: .3 }); return; }
    const a = link.getBoundingClientRect(), n = navWrap.getBoundingClientRect();
    gsap.to(ind, { x: a.left - n.left + 16, scaleX: (a.width - 32) / 100, autoAlpha: 1, duration: .6, ease: 'expo.out' });
  }
  ['besok', 'besokarna', 'hitta', 'byggaren', 'reglerna', 'historien', 'gastboken', 'fragor', 'folj'].forEach(id => {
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
      gsap.utils.toArray('.rule-list li, blockquote, .bars li, .reg-stats > div, .weekend').forEach(el =>
        gsap.from(el, { opacity: 0, duration: .6, scrollTrigger: { trigger: el, start: 'top 90%' } }));
      if (A) A.reveal();
      return;
    }

    /* ---- 4. Intro: rubriken sätts ord för ord ----
       Bara på större skärmar. På mobil syns rubriken och besökskortet direkt, utan att vänta på någon intoning. */
    if (desk && hasSplit) document.fonts.ready.then(() => {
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
      gsap.from('.hero-fade', { opacity: 0, y: 24, duration: 1.2, ease: 'power3.out', stagger: .12, delay: .7, clearProps: 'transform' });
      gsap.from('.nav', { opacity: 0, y: -16, duration: 1, ease: 'power3.out', delay: 1.1 });
    }


    /* ---- Arkivet: kapitel man bläddrar i med flikarna eller knapparna, ingen låst scroll ----
       Tidslinjen ritas fram när arkivet kommer in i bild och följer sedan det valda kapitlet. */
    if (A) ScrollTrigger.create({ trigger: '.tl', start: 'top 88%', once: true, onEnter: () => A.reveal() });

    /* ---- Byggaren: ettan ligger på ett eget djupplan ---- */
    gsap.fromTo('.builder-num', { yPercent: 14 }, { yPercent: -14, ease: 'none', scrollTrigger: { trigger: '.builder-intro', start: 'top bottom', end: 'bottom top', scrub: true } });

    /* ---- Byggaren: varje foto framkallas ur mörkret när det dras in i bild ---- */
    const rulle = document.querySelector('.filmrulle');
    if (rulle && 'IntersectionObserver' in window) {
      const io = new IntersectionObserver(es => es.forEach(e => {
        if (e.isIntersecting) { e.target.classList.remove('mork'); io.unobserve(e.target); }
      }), { root: rulle, threshold: .35 });
      rulle.querySelectorAll('.foto').forEach(f => { f.classList.add('mork'); io.observe(f); });
    }

    /* ---- Arkivet på mobil: kapitlen står som en tidslinje och punkten tänds när kapitlet når mitten ---- */
    if (!desk) gsap.utils.toArray('.arkiv-panel').forEach(p => ScrollTrigger.create({ trigger: p, start: 'top 60%', toggleClass: 'on' }));

    /* ---- Citatremsan glider i jämn takt och påverkas inte av scrollen ---- */
    const track = document.querySelector('.marquee-track');
    const remsaLyss = new AbortController(); // tas bort om rörelsen stängs av medan sidan är öppen
    if (track) {
      // En andra uppsättning gör loopen sömlös. Den är bara för ögat och döljs för skärmläsare,
      // så att varje citat läses upp en gång.
      [...track.children].forEach(p => { const kopia = p.cloneNode(true); kopia.setAttribute('aria-hidden', 'true'); track.append(kopia); });
      const remsa = gsap.to(track, { xPercent: -50, duration: 60, ease: 'none', repeat: -1 });
      // Rörelse som pågår längre än fem sekunder ska gå att stoppa (WCAG 2.2.2). Med musen står remsan
      // också still medan man läser i den.
      const paus = document.querySelector('.marquee-paus');
      let stoppad = false;
      if (paus) {
        paus.hidden = false;
        paus.addEventListener('click', () => {
          stoppad = !stoppad;
          paus.setAttribute('aria-pressed', String(stoppad));
          stoppad ? remsa.pause() : remsa.play();
        }, { signal: remsaLyss.signal });
      }
      track.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') remsa.pause(); }, { signal: remsaLyss.signal });
      track.addEventListener('pointerleave', () => { if (!stoppad) remsa.play(); }, { signal: remsaLyss.signal });
    }

    /* Rubrikerna står stilla: de glider inte in och tonas inte, så att de aldrig hoppar eller försvinner */

    /* ---- Arkivet glider in ---- */
    gsap.from('.arkiv-tabs button', { opacity: 0, y: 24, duration: 1, ease: 'expo.out', stagger: .08, scrollTrigger: { trigger: '.arkiv', start: 'top 80%' } });
    gsap.from('.arkiv-body', { opacity: 0, y: 40, duration: 1.2, ease: 'expo.out', scrollTrigger: { trigger: '.arkiv', start: 'top 80%' } });

    /* ---- Gästboken: betygsstaplar ritas, siffror räknas ---- */
    const bars = gsap.timeline({ scrollTrigger: { trigger: '.chart', start: 'top 80%' } });
    document.querySelectorAll('.bars li').forEach((li, i) => {
      const bar = li.querySelector('.bar');
      if (bar) bars.from(bar, { scaleX: 0, duration: 1.4, ease: 'expo.out' }, i * .15);
    });
    // Omdömena i gästboken står stilla: de glider inte in med scrollen

    /* ---- Pressremsa, besökare och helgerna ---- */
    /* Ficklampan sveper över tidningarna när remsan syns, och sedan då och då */
    const logos = document.querySelector('.press-logos');
    if (logos) {
      const lankar = [...logos.querySelectorAll('a')];
      // Ljuskäglans läge styr vilka loggor som lyser, så att de tänds exakt när ljuset når dem
      const ljus = { x: -15, o: 0 };
      const rita = () => {
        logos.style.setProperty('--lx', ljus.x + '%');
        logos.style.setProperty('--lo', ljus.o);
        const ram = logos.getBoundingClientRect();
        const mitt = ram.left + ljus.x / 100 * ram.width;
        lankar.forEach(a => {
          const r = a.getBoundingClientRect();
          const traffad = ljus.o > .3 && mitt > r.left - 30 && mitt < r.right + 30;
          a.classList.toggle('lyst', traffad);
        });
      };
      const svep = gsap.timeline({ paused: true, repeat: -1, repeatDelay: 6, onUpdate: rita });
      svep.set(ljus, { x: -15, o: 0 })
        .to(ljus, { o: 1, duration: .4 }, 0)
        .to(ljus, { x: 115, duration: 2.6, ease: 'sine.inOut' }, 0)
        .to(ljus, { o: 0, duration: .5 }, 2.2);
      ScrollTrigger.create({ trigger: '.press', start: 'top 92%', end: 'bottom top', onToggle: self => self.isActive ? svep.play() : svep.pause() });
    }
    gsap.from('.urklipp', { opacity: 0, y: 40, rotate: -7, duration: 1.3, ease: 'expo.out', scrollTrigger: { trigger: '.urklipp', start: 'top 88%' } });
    /* ---- Pressurklippen: faller ner på bordet, gungar sakta och lutar sig mot pekaren ---- */
    gsap.from('.press-label', { opacity: 0, y: 16, duration: 1, ease: 'power3.out', scrollTrigger: { trigger: '.press', start: 'top 92%' } });
    gsap.from('.press-logos li', { autoAlpha: 0, y: -46, rotation: i => (i % 2 ? 9 : -9), duration: 1.3, ease: 'expo.out', stagger: .11, clearProps: 'transform', scrollTrigger: { trigger: '.press', start: 'top 92%' } });
    gsap.utils.toArray('.press-logos a').forEach((a, i) => {
      // Långsam, ojämn gungning så att urklippen aldrig står helt still
      const gung = gsap.to(a, { rotation: i % 2 ? -1.1 : 1.1, y: -2, duration: 4.5 + i * .9, ease: 'sine.inOut', yoyo: true, repeat: -1, paused: true });
      ScrollTrigger.create({ trigger: a, start: 'top bottom', end: 'bottom top', onToggle: s => s.isActive ? gung.play() : gung.pause() });
      if (!window.matchMedia('(hover: hover)').matches) return;
      const rx = gsap.quickTo(a, 'rotationX', { duration: .6, ease: 'power3.out' });
      const ry = gsap.quickTo(a, 'rotationY', { duration: .6, ease: 'power3.out' });
      const lyft = gsap.quickTo(a, 'z', { duration: .5, ease: 'power3.out' });
      a.addEventListener('pointermove', e => {
        const r = a.getBoundingClientRect();
        ry(((e.clientX - r.left) / r.width - .5) * 16);
        rx(-((e.clientY - r.top) / r.height - .5) * 16);
        lyft(30);
      });
      a.addEventListener('pointerleave', () => { rx(0); ry(0); lyft(0); });
    });
    gsap.from('.reg-stats > div', { opacity: 0, y: 30, duration: 1.2, ease: 'expo.out', stagger: .12, scrollTrigger: { trigger: '.reg-stats', start: 'top 88%' } });
    document.querySelectorAll('.count').forEach(el => {
      const o = { v: 0 }, to = +el.dataset.to;
      gsap.to(o, { v: to, duration: 1.8, ease: 'expo.out', scrollTrigger: { trigger: el, start: 'top 88%' }, onUpdate: () => { el.textContent = 'int' in el.dataset ? Math.round(o.v).toLocaleString('sv-SE') : o.v.toFixed(1).replace('.', ','); } });
    });
    gsap.from('.weekend', { opacity: 0, y: 50, duration: 1.2, ease: 'expo.out', stagger: .15, scrollTrigger: { trigger: '.weekends', start: 'top 82%' } });

    /* ---- Stämningsbilder: långsam parallax ---- */
    gsap.utils.toArray('.mood-img, .mood-bg').forEach(el => gsap.fromTo(el, { yPercent: -8, scale: 1.08 }, { yPercent: 8, scale: 1, ease: 'none', scrollTrigger: { trigger: el.parentElement, scrub: true } }));
    gsap.fromTo('.desk', { scale: 1.12 }, { scale: 1, ease: 'none', scrollTrigger: { trigger: '.archive', scrub: true } });

    /* ---- Byggaren: siffran ritas fram ---- */
    gsap.from('.builder-num span', { opacity: 0, scale: .85, duration: 1.8, ease: 'expo.out', scrollTrigger: { trigger: '.builder', start: 'top 70%' } });
    gsap.from('.inline-quote', { opacity: 0, x: -30, duration: 1.2, ease: 'expo.out', scrollTrigger: { trigger: '.inline-quote', start: 'top 88%' } });

    /* ---- Hitta hit: vykortet lägger sig på bordet ---- */
    gsap.from('.postcard', { opacity: 0, y: 80, rotation: 8, duration: 1.6, ease: 'expo.out', scrollTrigger: { trigger: '.find', start: 'top 75%' } });
    gsap.from('.find-lede, .find-cta, .find .source', { opacity: 0, y: 24, duration: 1, ease: 'expo.out', stagger: .12, scrollTrigger: { trigger: '.find-lede', start: 'top 85%' } });
    gsap.from('.follow-inner > *', { opacity: 0, y: 30, duration: 1.1, ease: 'expo.out', stagger: .1, scrollTrigger: { trigger: '.follow', start: 'top 80%' } });

    /* ---- Regler, FAQ, boka ---- */
    gsap.from('.rule-list li', { opacity: 0, x: -30, duration: 1.1, ease: 'expo.out', stagger: .12, scrollTrigger: { trigger: '.rule-list', start: 'top 80%' } });
    gsap.from('.signed', { opacity: 0, duration: 1.2, delay: .6, scrollTrigger: { trigger: '.rule-list', start: 'top 80%' } });
    gsap.from('details', { opacity: 0, y: 24, duration: .9, ease: 'power3.out', stagger: .08, scrollTrigger: { trigger: '.faq', start: 'top 70%' } });
    gsap.from('.book-card', { opacity: 0, y: 50, duration: 1.2, ease: 'expo.out', scrollTrigger: { trigger: '.book-card', start: 'top 92%' } });

    /* ---- Magnetiska knappar (bara mus) ---- */
    if (matchMedia('(hover: hover)').matches) document.querySelectorAll('.magnetic').forEach(btn => {
      const x = gsap.quickTo(btn, 'x', { duration: .5, ease: 'power3.out' });
      const y = gsap.quickTo(btn, 'y', { duration: .5, ease: 'power3.out' });
      btn.addEventListener('pointermove', e => { const b = btn.getBoundingClientRect(); x((e.clientX - b.left - b.width / 2) * .25); y((e.clientY - b.top - b.height / 2) * .35); });
      btn.addEventListener('pointerleave', () => { x(0); y(0); });
    });

    return () => {
      remsaLyss.abort();
      const paus = document.querySelector('.marquee-paus');
      if (paus) { paus.hidden = true; paus.setAttribute('aria-pressed', 'false'); }
    };
  });

  /* Toningarna ändrar bara opaciteten, så att innehållet finns kvar för skärmläsare innan det har tonats in.
     Hamnar tangentbordsfokus i något som ännu inte syns, visas det direkt. */
  document.addEventListener('focusin', e => {
    for (let el = e.target; el && el !== document.body; el = el.parentElement)
      gsap.getTweensOf(el).forEach(t => { if (t.vars.opacity === 0 && t.progress() < 1) t.progress(1); });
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
   Reducerad rörelse: stillastående glas. Öppnas sidan från file:// vägrar webbläsaren
   ge WebGL bildpixlarna, och då visas bilderna utan glas. */
(function antiqueGlass() {
  const VS = 'attribute vec2 p; varying vec2 v; void main(){ v = p * .5 + .5; gl_Position = vec4(p, 0., 1.); }';
  const FS = `precision mediump float;
uniform sampler2D T; uniform vec2 R, I; uniform float Tm;
varying vec2 v;
vec2 cover(vec2 uv){ float ra = R.x / R.y, ia = I.x / I.y; vec2 sc = ra > ia ? vec2(1., ia / ra) : vec2(ra / ia, 1.); return (uv - .5) * sc + .5; }
vec3 tex(vec2 uv){ return texture2D(T, clamp(cover(uv), .001, .999)).rgb; }
void main(){
  // Grundglaset: långsamma, ojämna vågor som i handblåst fönsterglas
  float t = Tm * .12;
  vec2 wave = vec2(
    sin(v.y * 9. + sin(v.x * 4. + t) * 1.6) + .5 * sin(v.y * 23. + v.x * 5. - t * 1.3),
    cos(v.x * 7. + sin(v.y * 5. - t) * 1.4) + .5 * cos(v.x * 19. - v.y * 6. + t * 1.1)
  ) * .0018;
  vec2 uv = v + wave, ca = wave * .3;
  vec3 c = vec3(tex(uv + ca).r, tex(uv).g, tex(uv - ca).b);
  // svag efterbild, som en dubbelexponering i glaset
  c = mix(c, max(c, tex(uv + vec2(.012, -.005))), .06);
  // ljusreflex som glider diagonalt över rutan
  float band = v.x * .8 + v.y * .6 - fract(t * .35) * 2.6 + .6;
  c += smoothstep(.09, 0., abs(band)) * .07 + smoothstep(.02, 0., abs(band - .06)) * .05;
  // glasets ojämna tjocklek mörkar kanterna en aning
  vec2 e = abs(v - .5) * 2.;
  c *= 1. - .12 * pow(max(e.x, e.y), 6.);
  gl_FragColor = vec4(c, 1.);
}`;
  [
    { host: document.querySelector('.pc-front'), area: document.querySelector('.pc-front'), src: 'bilder/vykort-korpen.jpg' },
    { host: document.querySelector('.mood-img'), area: document.querySelector('.mood-band'), src: 'bilder/foto/korridoren-bred.webp' },
  ].forEach(setup);

  function setup({ host, area, src }) {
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
    const U = {}; ['R', 'I', 'Tm'].forEach(k => U[k] = gl.getUniformLocation(prog, k));

    let ready = false, raf = 0, visible = false;
    const t0 = performance.now();
    function draw() {
      if (!ready) return;
      gl.viewport(0, 0, c.width, c.height);
      gl.uniform2f(U.R, c.width, c.height);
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

    // Bilden till glaset hämtas först när rutan är en och en halv skärm bort, som de andra fotona längre ner
    const narmar = new Promise(res => {
      if (!('IntersectionObserver' in window)) return res();
      const io = new IntersectionObserver(([en]) => { if (en.isIntersecting) { io.disconnect(); res(); } }, { rootMargin: '150% 0px' });
      io.observe(area);
    });
    const img = new Image();
    narmar.then(() => { img.src = src; return img.decode(); }).then(() => {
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
