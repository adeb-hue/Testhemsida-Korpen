// Automatisk kontroll av projektet. Körs med `node scripts/kontroll.mjs` och i GitHub Actions vid varje push.
// Kräver inga paket. Avslutas med felkod om något brister.
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = p => readFileSync(join(ROOT, p), 'utf8');
let fel = 0;
const ok = msg => console.log('  ok   ' + msg);
const brist = msg => { fel++; console.log('  FEL  ' + msg); };
const check = (cond, msg) => (cond ? ok(msg) : brist(msg));

// 1. All JavaScript går att tolka
console.log('Syntax');
const jsFiles = ['main.js', ...readdirSync(join(ROOT, 'kod')).filter(f => f.endsWith('.js')).map(f => 'kod/' + f)];
for(const f of jsFiles){
  try{ new vm.Script(read(f), { filename:f }); ok(f); }catch(e){ brist(`${f}: ${e.message}`); }
}

// 2. Sidorna pekar bara på filer som finns, och externa skript har SRI
console.log('Sidor');
for(const page of ['index.html', 'personal.html', '404.html']){
  const html = read(page);
  const refs = [...html.matchAll(/\s(?:src|href)="([^"#?]+)[^"]*"/g)].map(m => m[1])
    .filter(u => !/^(https?:|mailto:|tel:|data:|\/$)/.test(u));
  const saknas = refs.filter(u => !existsSync(join(ROOT, u.replace(/^\//, ''))));
  check(!saknas.length, `${page}: alla lokala filer finns${saknas.length ? ' (saknas: ' + saknas.join(', ') + ')' : ''}`);
  const ext = [...html.matchAll(/<script[^>]+src="https?:[^"]+"[^>]*>/g)].map(m => m[0]);
  check(ext.every(t => /integrity="sha(256|384|512)-/.test(t)), `${page}: externa skript har integrity (SRI)`);
  check(/http-equiv="Content-Security-Policy"/.test(html), `${page}: har Content Security Policy`);
  check(!/src="http:\/\//.test(html), `${page}: inga osäkra http-resurser`);
}
const allCode = jsFiles.map(read).join('\n') + read('personal.html') + read('index.html');
check(/const API_URL = 'https:\/\/testserver\.invalid\/exec'/.test(read('kod/app.js')), 'Testkopian pekar på testservern, inte på den riktiga servern');
check(!/script\.google(usercontent)?\.com\/macros/.test(allCode), 'Ingen adress till den riktiga Apps Script-servern');
check(read('personal.html').indexOf('kod/testserver.js') < read('personal.html').indexOf('kod/app.js'), 'testserver.js laddas före app.js');
check(!/api\.qrserver\.com\/v1/.test(allCode), 'Ingen QR-kod hämtas från api.qrserver.com');

// 3. Testserverns behörigheter
console.log('Behörigheter (kod/testserver.js)');
const store = new Map();
const sandbox = {
  localStorage:{ getItem:k => store.has(k) ? store.get(k) : null, setItem:(k, v) => store.set(k, String(v)), removeItem:k => store.delete(k) },
  location:{ href:'http://localhost/', reload(){} },
  setTimeout:(fn) => fn(), URL, URLSearchParams, Response, crypto:globalThis.crypto, Promise, JSON,
};
sandbox.window = sandbox; sandbox.fetch = () => Promise.reject(new Error('nät'));
vm.createContext(sandbox);
vm.runInContext(read('kod/testserver.js'), sandbox, { filename:'kod/testserver.js' });
const API = 'https://testserver.invalid/exec';
const get = async q => (await sandbox.fetch(API + q)).json();
const post = async b => (await sandbox.fetch(API, { method:'POST', body:new URLSearchParams(b).toString() })).json();

const admin = await post({ action:'login', name:'Adam', pw:'test' });
const staff = await post({ action:'login', name:'Testperson', pw:'test' });
check((await post({ action:'addBooking', date:'2099-01-01', slot:'18:00', adult:'2', child:'0', name:'Test Gäst' })).error === 'closed', 'Bokning nekas när bokningen är avstängd');
await post({ key:'bookingSettingsV1', value:JSON.stringify({ enabled:true, limit:3, maxPersons:6, limits:{ '19:00':1 } }), t:admin.token });
const bok = await post({ action:'addBooking', date:'2099-01-01', slot:'18:00', adult:'2', child:'1', name:'Test Gäst' });
const anon = await get('?key=bookingsV1');
const dag = JSON.parse(anon.value)['2099-01-01'] || [];
check(dag.length === 1 && dag[0].adult === 2 && dag[0].slot === '18:00', 'Gästsidan ser tid och antal i bokningarna');
check(dag.every(b => !('key' in b) && !('name' in b) && !('code' in b) && !('id' in b)), 'Anonyma ser inte namn, nummer eller avbokningsnyckel');

const full = JSON.parse((await get('?key=bookingsV1&t=' + staff.token)).value)['2099-01-01'];
check(full[0].name === 'Test Gäst' && full[0].key === bok.booking.key, 'Inloggad personal ser hela bokningen');

// Två gäster har valt samma tid med en plats kvar: bara den första får den
const sista = await Promise.all(['Gäst Ett', 'Gäst Två'].map(name => post({ action:'addBooking', date:'2099-01-01', slot:'19:00', adult:'1', child:'0', name })));
check(sista.filter(r => r.ok).length === 1 && sista.some(r => r.error === 'full'), 'Sista platsen kan bara bokas en gång');
check((await post({ action:'addBooking', date:'2099-01-01', slot:'18:30', adult:'7', child:'0', name:'Stort Sällskap' })).error === 'bad_party', 'För stora sällskap nekas av servern');

// Rensningen tar bort namn och avbokningsnyckel från passerade dagar men behåller tid och antal
const medGammal = JSON.parse((await get('?key=bookingsV1&t=' + staff.token)).value);
medGammal['2000-01-01'] = [{ id:'bgammal', code:123, slot:'18:00', adult:2, child:0, name:'Påhittad Gäst', key:'påhittadnyckel', arrived:true }];
await post({ key:'bookingsV1', value:JSON.stringify(medGammal), t:staff.token });
check((await post({ action:'bookingStaff', op:'tidy', date:'', id:'', t:admin.token })).ok === true, 'Rensningen av gamla bokningar svarar ok');
const efter = JSON.parse((await get('?key=bookingsV1&t=' + staff.token)).value);
const gammal = efter['2000-01-01'][0];
check(!('name' in gammal) && !('key' in gammal) && gammal.adult === 2 && gammal.arrived === true, 'Rensningen tar bort namnet men behåller historiken');
check(efter['2099-01-01'].some(b => b.name === 'Test Gäst'), 'Rensningen rör inte kommande bokningar');

// Kundskärmen: pågående köp och den som kopplat skärmen är inte publika
await post({ key:'customerDisplayOwnerV1', value:'Testperson', t:staff.token });
await post({ key:'customerDisplayCartV1', value:'{"items":[{"name":"Vuxen","qty":2}],"total":100}', t:staff.token });
const anonDisp = await get('?keys=customerDisplayCartV1,customerDisplayOwnerV1');
check(anonDisp.values.customerDisplayCartV1 === null && anonDisp.values.customerDisplayOwnerV1 === null, 'Anonyma ser inte kundskärmens köp eller ägare');
const pos = await post({ action:'login', name:'pos', pw:'test' });
const posDisp = await get('?keys=customerDisplayCartV1,customerDisplayOwnerV1&t=' + pos.token);
check(posDisp.values.customerDisplayOwnerV1 === 'Testperson' && /Vuxen/.test(posDisp.values.customerDisplayCartV1), 'Kundskärmen läser köpet och ägaren');
check((await post({ key:'customerDisplayOwnerV1', value:'Någon', t:pos.token })).ok === false, 'Kundskärmen kan inte byta ägare');
check((await post({ key:'openingManualV1', value:'2099-01-01', t:staff.token })).ok === true, 'Personal kan markera manuell stängning');

check((await post({ key:'swishNumberV1', value:'1239999999', t:staff.token })).ok === false, 'Vanlig personal kan inte byta Swish-nummer');
check((await post({ key:'productsV1', value:'[]', t:staff.token })).ok === false, 'Vanlig personal kan inte ändra priser');
check((await post({ key:'adminLogV1', value:'[]', t:staff.token })).ok === false, 'Vanlig personal kan inte skriva över loggen');
check((await post({ key:'swishNumberV1', value:'1231234567', t:admin.token })).ok === true, 'Admin kan byta Swish-nummer');
check((await post({ key:'queueTimeV1', value:'"10 min"', t:staff.token })).ok === true, 'Vanlig personal kan fortfarande sätta kötid');

await post({ key:'reviewSettingsV1', value:'{"moderate":true}', t:admin.token });
await post({ action:'addReview', rating:'5', comment:'Väntar på granskning' });
const pubRev = JSON.parse((await get('?key=reviewsV1')).value);
check(!pubRev.some(r => r.status === 'pending'), 'Omdömen som väntar på granskning visas inte publikt');

check((await post({ action:'verify', name:'Adam', pw:'test' })).ok === false, 'verify kräver inloggning');
for(let i = 0; i < 5; i++) await post({ action:'login', name:'Testperson', pw:'fel' + i });
check((await post({ action:'login', name:'Testperson', pw:'test' })).error === 'locked', 'Inloggningen spärras efter fem felaktiga försök');

// 4. QR-koden är oförändrad (matrisen kontrollerades mot api.qrserver.com 2026-12-04)
console.log('QR-kod (kod/qr.js)');
const qctx = { TextEncoder, Math, Array, Number, String, Infinity, encodeURIComponent };
qctx.window = qctx; vm.createContext(qctx);
vm.runInContext(read('kod/qr.js'), qctx, { filename:'kod/qr.js' });
const fp = (t, o) => { const q = qctx.korpenQR.matrix(t, o); let h = 0x811c9dc5; q.modules.flat().forEach(b => { h ^= b ? 1 : 0; h = Math.imul(h, 0x01000193); }); return q.size + ':' + (h >>> 0).toString(36); };
const facit = { L:'29:1xllsxa', M:'29:18kougy', Q:'33:jrnhyu', H:'37:7fai2j' }; // samma fingeravtryck som api.qrserver.com gav
for(const ecl of Object.keys(facit)){
  const f = fp('https://spokhotellet.github.io/?review', { ecl, mask:2 });
  check(f === facit[ecl], `QR nivå ${ecl} oförändrad (${f})`);
}
check(/^data:image\/svg\+xml/.test(qctx.korpenQR.dataUrl('C1231234567;125;Spökhotellet Korpen;0')), 'Swish-koden ritas som lokal SVG');

console.log(fel ? `\n${fel} kontroll(er) misslyckades.` : '\nAlla kontroller gick igenom.');
process.exit(fel ? 1 : 0);
