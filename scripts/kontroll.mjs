// Automatisk kontroll av projektet. Körs med `node scripts/kontroll.mjs` och i GitHub Actions vid varje push.
// Kräver inga paket. Avslutas med felkod om något brister.
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join, dirname, posix } from 'node:path';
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
const jsFiles = ['main.js', 'besok.js', 'spok.js', ...readdirSync(join(ROOT, 'kod')).filter(f => f.endsWith('.js')).map(f => 'kod/' + f)];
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
// Bilder som pekas ut i CSS (relativt CSS-filen), i inline-stilar (relativt sidan) och som 'bilder/…' i JavaScript.
// Referenser inuti data-URI:er (url(%23…)) och externa adresser räknas inte.
{
  const cssFiles = ['styles.css', ...readdirSync(join(ROOT, 'kod')).filter(f => f.endsWith('.css')).map(f => 'kod/' + f)];
  const urls = (text, base) => [...text.matchAll(/url\(\s*["']?([^"')]+?)["']?\s*\)/g)].map(m => m[1])
    .filter(u => !/^(data:|https?:|#|%23)/.test(u)).map(u => posix.join(base, u.split(/[?#]/)[0]));
  const saknas = [
    ...cssFiles.flatMap(f => urls(read(f), posix.dirname(f)).map(p => [f, p])),
    ...['index.html', 'personal.html', '404.html'].flatMap(f => urls(read(f), '.').map(p => [f, p.replace(/^[\\/]/, '')])),
    ...jsFiles.flatMap(f => [...read(f).matchAll(/['"`](bilder\/[^'"`$\s)]+\.(?:png|jpe?g|webp|gif|svg))['"`]/g)].map(m => [f, m[1]])),
  ].filter(([, p]) => !existsSync(join(ROOT, p)));
  check(!saknas.length, 'Bilder i CSS, inline-stilar och JavaScript finns' + (saknas.length ? ' (saknas: ' + saknas.map(([f, p]) => `${f} → ${p}`).join(', ') + ')' : ''));
}
const allCode = jsFiles.map(read).join('\n') + read('personal.html') + read('index.html');
check(/const API_URL = 'https:\/\/testserver\.invalid\/exec'/.test(read('kod/app.js')), 'Testkopian pekar på testservern, inte på den riktiga servern');
check(!/script\.google(usercontent)?\.com\/macros/.test(allCode), 'Ingen adress till den riktiga Apps Script-servern');
check(read('personal.html').indexOf('kod/testserver.js') < read('personal.html').indexOf('kod/app.js'), 'testserver.js laddas före app.js');
check(!/api\.qrserver\.com\/v1/.test(allCode), 'Ingen QR-kod hämtas från api.qrserver.com');

// 2b. Startsidans besöksuppgifter stämmer med den gemensamma källan besok.js
console.log('Besöksuppgifter (besok.js mot index.html)');
const bctx = { location:{ search:'' }, Date, Object };
bctx.window = bctx; vm.createContext(bctx);
vm.runInContext(read('besok.js'), bctx, { filename:'besok.js' });
const B = bctx.KORPEN_BESOK;
const start = read('index.html');
const texter = B.texter();
const falt = [...start.matchAll(/<(\w+)[^>]*\sdata-besok="([^"]+)"[^>]*>([^<]*)<\/\1>/g)].map(m => ({ nyckel:m[2], text:m[3].trim() }));
const fel_falt = falt.filter(f => f.nyckel !== 'idag' && texter[f.nyckel] !== f.text);
check(falt.length >= 10 && !fel_falt.length, `Alla ${falt.length} fält med data-besok har samma text som besok.js` +
  (fel_falt.length ? ' (avviker: ' + fel_falt.map(f => `${f.nyckel}="${f.text}"`).join(', ') + ')' : ''));
const okandaFalt = falt.filter(f => f.nyckel !== 'idag' && !(f.nyckel in texter));
check(!okandaFalt.length, 'Inga data-besok-fält utan text i besok.js');
const metaDesc = (start.match(/<meta name="description" content="([^"]+)"/) || [])[1] || '';
check([`${B.pris.vuxen} kr`, `${B.pris.barn} kr`, 'Swish eller kontant', B.adress.gata, 'skräckattraktion på Kinnekulle'].every(s => metaDesc.includes(s)),
  'Beskrivningen har pris, betalning, adress och "skräckattraktion på Kinnekulle"');
check(/<title>[^<]*skräckattraktion på Kinnekulle[^<]*<\/title>/.test(start), 'Titeln säger skräckattraktion på Kinnekulle');
let ld = null; try{ ld = JSON.parse((start.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/) || [])[1]); }catch(_e){}
check(!!ld, 'Den strukturerade datan (JSON-LD) går att tolka');
if(ld){
  const priser = (Array.isArray(ld.offers) ? ld.offers : [ld.offers]).map(o => Number(o.price)).sort((a, b) => a - b);
  check(priser.join() === [B.pris.barn, B.pris.vuxen].sort((a, b) => a - b).join(), `JSON-LD har samma priser som besok.js (${priser.join(' och ')} kr)`);
  check(ld.address && ld.address.streetAddress === B.adress.gata, `JSON-LD har adressen ${B.adress.gata}`);
  check(ld.geo && ld.geo.latitude === B.adress.lat && ld.geo.longitude === B.adress.lng, 'JSON-LD har samma koordinater som besok.js');
  check(/^https:\/\//.test(ld.image), 'JSON-LD har en fullständig bildadress');
}
const synlig = start.replace(/<script[\s\S]*?<\/script>/g, '');
check(!/\b\d+ (omdömen|gäster)\b|aggregateRating|reviewCount|class="num"/.test(start), 'Antalet omdömen skrivs inte ut');
check(!/\b25 kr\b/.test(start), 'Inget gammalt pris (25 kr) kvar');
check(!/kort eller kontant|Swish, kort|med kort|kortbetalning/i.test(start), 'Ingen kortbetalning utlovas');
// Korpen tar inte kort, så kassan ska bara erbjuda Swish och kontant
check(!/value="Kort"|setPayChoice\('Kort'\)/.test(read('personal.html') + read('kod/app.js')), 'Kassan erbjuder inte kort som betalsätt');
check(!/ingen bokning/i.test(start), 'Ingen text säger "ingen bokning"');
check(!/Skattegården(?! 1)/.test(synlig.replace(/Österplana Skattegården 1/g, '')), 'Adressen skrivs alltid Österplana Skattegården 1');
check([...start.matchAll(/<a[^>]*\sdata-boka[^>]*>/g)].every(m => /\shidden[\s>]/.test(m[0])), '"Boka tid" är dold tills main.js hittar en bokningsväg');
check(B.kanBoka() === !!(B.bokning.oppen && /\S/.test(B.bokning.adress)), 'Bokningen räknas som öppen bara med en adress');
check(/<a[^>]*class="btn btn-primary[^"]*"[^>]*href="#besok"[^>]*>Planera ditt besök<\/a>\s*<a[^>]*href="#hitta" data-map>Hitta hit<\/a>/.test(start) && /id="besok"/.test(start), '"Planera ditt besök" leder till #besok, med "Hitta hit" bredvid');
check(/<nav class="tabbar"[\s\S]*?href="#hitta" data-map[\s\S]*?<\/nav>/.test(start), '"Hitta hit" finns i flikraden på mobil');
check(start.indexOf('src="besok.js') > 0 && start.indexOf('src="besok.js') < start.indexOf('src="main.js'), 'besok.js laddas före main.js');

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
check((await post({ action:'setPassword', id:admin.id, pw:'nyttlosen', t:staff.token })).ok === false, 'Vanlig personal kan inte byta admins lösenord');
check((await post({ action:'setPassword', id:staff.id, pw:'nyttlosen', t:admin.token })).ok === true, 'Admin kan byta lösenord åt personalen');
check((await post({ action:'setPassword', id:staff.id, pw:'nyttlosen' })).ok === false, 'Lösenordsbyte kräver inloggning');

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
