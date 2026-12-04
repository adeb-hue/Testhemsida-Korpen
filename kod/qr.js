/* =====================================================================
   QR-koder utan extern tjänst

   Swish-koden och länken till gästboken ritades tidigare av api.qrserver.com.
   Då bestämde en tredje part vilket nummer gästen betalade till, och kassan
   slutade fungera utan mobilnät. Den här filen ritar koden i webbläsaren.

   Följer QR-standarden (ISO/IEC 18004): byte-läge (UTF-8), version 1–40,
   felkorrigering L/M/Q/H och val av mask med standardens straffpoäng.
   Uppbyggnaden följer Project Nayukis referensimplementation (MIT).

   korpenQR.matrix(text, {ecl:'M'})          → { size, modules[y][x], version, mask }
   korpenQR.svg(text, {ecl, margin, dark, light}) → SVG-text
   korpenQR.dataUrl(text, opts)              → data:image/svg+xml;… för <img src>
   ===================================================================== */
(function(){
  'use strict';

  const ECL = { L:{ord:0,bits:1}, M:{ord:1,bits:0}, Q:{ord:2,bits:3}, H:{ord:3,bits:2} };
  const ECC_PER_BLOCK = [
    [-1,7,10,15,20,26,18,20,24,30,18,20,24,26,30,22,24,28,30,28,28,28,28,30,30,26,28,30,30,30,30,30,30,30,30,30,30,30,30,30,30],
    [-1,10,16,26,18,24,16,18,22,22,26,30,22,22,24,24,28,28,26,26,26,26,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28],
    [-1,13,22,18,26,18,24,18,22,20,24,28,26,24,20,30,24,28,28,26,30,28,30,30,30,30,28,30,30,30,30,30,30,30,30,30,30,30,30,30,30],
    [-1,17,28,22,16,22,28,26,26,24,28,24,28,22,24,24,30,28,28,26,28,30,24,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30]];
  const NUM_BLOCKS = [
    [-1,1,1,1,1,1,2,2,2,2,4,4,4,4,4,6,6,6,6,7,8,8,9,9,10,12,12,12,13,14,15,16,17,18,19,19,20,21,22,24,25],
    [-1,1,1,1,2,2,4,4,4,5,5,5,8,9,9,10,10,11,13,14,16,17,17,18,20,21,23,25,26,28,29,31,33,35,37,38,40,43,45,47,49],
    [-1,1,1,2,2,4,4,6,6,8,8,8,10,12,16,12,17,16,18,21,20,23,23,25,27,29,34,34,35,38,40,43,45,48,51,53,56,59,62,65,68],
    [-1,1,1,2,4,4,4,5,6,8,8,11,11,16,16,18,16,19,21,25,25,25,34,30,32,35,37,40,42,45,48,51,54,57,60,63,66,70,74,77,81]];

  function rawModules(ver){
    let r = (16 * ver + 128) * ver + 64;
    if(ver >= 2){ const n = Math.floor(ver / 7) + 2; r -= (25 * n - 10) * n - 55; if(ver >= 7) r -= 36; }
    return r;
  }
  function dataCodewords(ver, e){ return Math.floor(rawModules(ver) / 8) - ECC_PER_BLOCK[e.ord][ver] * NUM_BLOCKS[e.ord][ver]; }

  function gfMul(x, y){ let z = 0; for(let i = 7; i >= 0; i--){ z = (z << 1) ^ ((z >>> 7) * 0x11D); z ^= ((y >>> i) & 1) * x; } return z; }
  function rsDivisor(deg){
    const r = new Array(deg).fill(0); r[deg - 1] = 1; let root = 1;
    for(let i = 0; i < deg; i++){
      for(let j = 0; j < r.length; j++){ r[j] = gfMul(r[j], root); if(j + 1 < r.length) r[j] ^= r[j + 1]; }
      root = gfMul(root, 0x02);
    }
    return r;
  }
  function rsRemainder(data, div){
    const r = div.map(() => 0);
    for(const b of data){ const f = b ^ r.shift(); r.push(0); div.forEach((c, i) => { r[i] ^= gfMul(c, f); }); }
    return r;
  }

  function encodeData(bytes, e){
    let ver = 1;
    for(; ver <= 40; ver++){ const cc = ver <= 9 ? 8 : 16; if(4 + cc + bytes.length * 8 <= dataCodewords(ver, e) * 8) break; }
    if(ver > 40) throw new Error('För mycket text för en QR-kod.');
    const bits = [], put = (v, n) => { for(let i = n - 1; i >= 0; i--) bits.push((v >>> i) & 1); };
    put(4, 4); put(bytes.length, ver <= 9 ? 8 : 16); bytes.forEach(b => put(b, 8));
    const cap = dataCodewords(ver, e) * 8;
    put(0, Math.min(4, cap - bits.length)); put(0, (8 - bits.length % 8) % 8);
    for(let pad = 0xEC; bits.length < cap; pad ^= 0xEC ^ 0x11) put(pad, 8);
    const cw = []; for(let i = 0; i < bits.length; i += 8){ let v = 0; for(let j = 0; j < 8; j++) v = (v << 1) | bits[i + j]; cw.push(v); }
    return { ver, cw };
  }
  function addEcc(data, ver, e){
    const nb = NUM_BLOCKS[e.ord][ver], el = ECC_PER_BLOCK[e.ord][ver], raw = Math.floor(rawModules(ver) / 8);
    const nShort = nb - raw % nb, shortLen = Math.floor(raw / nb), div = rsDivisor(el), blocks = [];
    for(let i = 0, k = 0; i < nb; i++){
      const dat = data.slice(k, k + shortLen - el + (i < nShort ? 0 : 1)); k += dat.length;
      const ecc = rsRemainder(dat, div); if(i < nShort) dat.push(0); blocks.push(dat.concat(ecc));
    }
    const out = [];
    for(let i = 0; i < blocks[0].length; i++) blocks.forEach((b, j) => { if(i !== shortLen - el || j >= nShort) out.push(b[i]); });
    return out;
  }

  // Texten kodas som UTF-8, precis som api.qrserver.com gjorde, så att Swish läser koden på samma sätt som förut.
  // Kontrollerat 2026-12-04: koden blir bit för bit identisk med api.qrserver.com för version 2–29 och nivå L, M, Q och H.
  function toBytes(s, charset){
    if(charset === 'latin1' && !/[^\u0000-ÿ]/.test(s)) return Array.from(s, c => c.charCodeAt(0));
    return Array.from(new TextEncoder().encode(s));
  }

  function build(text, opts){
    const e = ECL[(opts && opts.ecl) || 'M'] || ECL.M;
    const bytes = toBytes(String(text), opts && opts.charset);
    const { ver, cw } = encodeData(bytes, e);
    const size = ver * 4 + 17;
    const mod = Array.from({ length:size }, () => new Array(size).fill(false));
    const fn = Array.from({ length:size }, () => new Array(size).fill(false));
    const set = (x, y, d) => { mod[y][x] = d; fn[y][x] = true; };

    for(let i = 0; i < size; i++){ set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
    [[3, 3], [size - 4, 3], [3, size - 4]].forEach(([cx, cy]) => {
      for(let dy = -4; dy <= 4; dy++) for(let dx = -4; dx <= 4; dx++){
        const d = Math.max(Math.abs(dx), Math.abs(dy)), x = cx + dx, y = cy + dy;
        if(x >= 0 && x < size && y >= 0 && y < size) set(x, y, d !== 2 && d !== 4);
      }
    });
    const al = [];
    if(ver > 1){
      const n = Math.floor(ver / 7) + 2, step = ver === 32 ? 26 : Math.ceil((ver * 4 + 4) / (n * 2 - 2)) * 2;
      al.push(6); for(let p = size - 7; al.length < n; p -= step) al.splice(1, 0, p);
    }
    al.forEach((ax, i) => al.forEach((ay, j) => {
      if((i === 0 && j === 0) || (i === 0 && j === al.length - 1) || (i === al.length - 1 && j === 0)) return;
      for(let dy = -2; dy <= 2; dy++) for(let dx = -2; dx <= 2; dx++) set(ax + dx, ay + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }));
    const drawFormat = mask => {
      const data = (e.bits << 3) | mask; let r = data;
      for(let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);
      const b = ((data << 10) | r) ^ 0x5412, bit = i => ((b >>> i) & 1) !== 0;
      for(let i = 0; i <= 5; i++) set(8, i, bit(i));
      set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8));
      for(let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
      for(let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i));
      for(let i = 8; i < 15; i++) set(8, size - 15 + i, bit(i));
      set(8, size - 8, true);
    };
    drawFormat(0);
    if(ver >= 7){
      let r = ver; for(let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1F25);
      const b = (ver << 12) | r;
      for(let i = 0; i < 18; i++){ const d = ((b >>> i) & 1) !== 0, a = size - 11 + i % 3, c = Math.floor(i / 3); set(a, c, d); set(c, a, d); }
    }

    const all = addEcc(cw, ver, e);
    let i = 0;
    for(let right = size - 1; right >= 1; right -= 2){
      if(right === 6) right = 5;
      for(let v = 0; v < size; v++) for(let j = 0; j < 2; j++){
        const x = right - j, up = ((right + 1) & 2) === 0, y = up ? size - 1 - v : v;
        if(!fn[y][x] && i < all.length * 8){ mod[y][x] = ((all[i >>> 3] >>> (7 - (i & 7))) & 1) !== 0; i++; }
      }
    }

    const MASKS = [
      (x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
      (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => x * y % 2 + x * y % 3 === 0,
      (x, y) => (x * y % 2 + x * y % 3) % 2 === 0, (x, y) => ((x + y) % 2 + x * y % 3) % 2 === 0];
    const applyMask = m => { for(let y = 0; y < size; y++) for(let x = 0; x < size; x++) if(!fn[y][x] && MASKS[m](x, y)) mod[y][x] = !mod[y][x]; };

    let mask = opts && Number.isInteger(opts.mask) ? opts.mask : -1;
    if(mask < 0){
      let best = Infinity;
      for(let m = 0; m < 8; m++){
        applyMask(m); drawFormat(m);
        const p = penalty(mod, size); if(p < best){ best = p; mask = m; }
        applyMask(m);
      }
    }
    applyMask(mask); drawFormat(mask);
    return { size, modules:mod, version:ver, mask };
  }

  // Straffpoäng enligt standarden: långa rader av samma färg, 2×2-block, mönster som liknar sökmönstren och färgbalans.
  function penalty(m, size){
    let p = 0, dark = 0;
    const line = get => {
      let run = 1;
      for(let i = 1; i <= size; i++){
        if(i < size && get(i) === get(i - 1)) run++;
        else { if(run >= 5) p += 3 + run - 5; run = 1; }
      }
      for(let i = 0; i + 10 < size; i++){
        const s = []; for(let k = 0; k < 11; k++) s.push(get(i + k) ? 1 : 0);
        const t = s.join('');
        if(t === '10111010000' || t === '00001011101') p += 40;
      }
    };
    for(let y = 0; y < size; y++) line(x => m[y][x]);
    for(let x = 0; x < size; x++) line(y => m[y][x]);
    for(let y = 0; y < size - 1; y++) for(let x = 0; x < size - 1; x++){
      const c = m[y][x]; if(c === m[y][x + 1] && c === m[y + 1][x] && c === m[y + 1][x + 1]) p += 3;
    }
    for(let y = 0; y < size; y++) for(let x = 0; x < size; x++) if(m[y][x]) dark++;
    const total = size * size;
    p += (Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1) * 10;
    return p;
  }

  function svg(text, opts){
    const o = opts || {}, q = build(text, o), mg = o.margin == null ? 4 : o.margin, n = q.size + mg * 2;
    const dark = o.dark || '#000', light = o.light || '#fff';
    let d = '';
    for(let y = 0; y < q.size; y++) for(let x = 0; x < q.size; x++) if(q.modules[y][x]) d += `M${x + mg},${y + mg}h1v1h-1z`;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges"><rect width="${n}" height="${n}" fill="${light}"/><path d="${d}" fill="${dark}"/></svg>`;
  }
  function dataUrl(text, opts){ return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg(text, opts)); }

  window.korpenQR = { matrix:build, svg, dataUrl };
})();
