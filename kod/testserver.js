/* =====================================================================
   Testservern (bara i Korpen-designtest)

   Personalsidan i den riktiga mappen pratar med en Google Apps Script-tjänst
   som har den riktiga driftdatan. I den här testkopian pekar app.js i stället
   på https://testserver.invalid/exec, en adress som aldrig kan nås. Den här
   filen fångar de anropen i webbläsaren och svarar som servern skulle ha
   gjort, men sparar allt i webbläsarens localStorage (korpenTestserverV1).

   Inget lämnar alltså datorn. Om den här filen av någon anledning inte
   laddas misslyckas anropen i stället, eftersom adressen inte finns.

   Testinloggning: namn "Adam" eller "Testperson", lösenord "test".
   Skärmar: namn "kö", "biljett" eller "pos", lösenord "test".
   Nollställ testdatan: kör korpenTestserver.reset() i konsolen.

   Behörigheterna (samma som den riktiga servern ska ha, se SERVER-SAKERHET.md):
   - Den som inte är inloggad personal ser bara tid och antal i bokningarna
     och bara granskade omdömen.
   - Nycklarna i ADMIN_WRITE får bara admin skriva, och bara admin får sätta någon annans lösenord.
   - Inloggning och verify spärras i 15 minuter efter fem felaktiga försök.
   scripts/kontroll.mjs prövar reglerna automatiskt.
   ===================================================================== */
(function(){
  'use strict';
  var HOST = 'testserver.invalid';
  var LS = 'korpenTestserverV1';
  var TEST_PW = 'test';
  var SCREEN_NAMES = ['kö', 'biljett', 'pos'];
  var PUBLIC_READ = ['openingHoursV1','queueTimeV1','guestHiddenV1','openDatesV1','liveStampV1','welcomeTextV1','welcomeFaqV1',
    'welcomeHotelNameV1','welcomeHeadlineV1','welcomeTaglineV1','socialInstagramV1','socialFacebookV1','siteContentV1','productsV1',
    'reviewsV1','openTicketsV1','bookingsV1','bookingSettingsV1','displayTickerTextV1','displayImagesV1','displaySettingsV1'];
  // Nycklar som bara admin får skriva. Övrig personal kan annars byta Swish-nummer, priser eller skriva över loggen.
  // Samma lista behöver finnas i den riktiga servern (se SERVER-SAKERHET.md).
  var ADMIN_WRITE = ['usersV1','swishNumberV1','productsV1','adminLogV1','siteContentV1','reviewsV1','reviewSettingsV1',
    'staffBroadcastV1','bookingSettingsV1','displaySettingsV1','displayImagesV1','displayTickerTextV1','welcomeTextV1',
    'welcomeFaqV1','welcomeHotelNameV1','welcomeHeadlineV1','welcomeTaglineV1','socialInstagramV1','socialFacebookV1',
    'wageSettingsV1','registeredDevicesV1'];
  // Spärr mot lösenordsgissning: efter MAX_FAILS felaktiga försök på samma namn nekas inloggning i LOCK_MS.
  var MAX_FAILS = 5, LOCK_MS = 15 * 60 * 1000;
  var SCREEN_KEYS = ['openTicketsV1','admissionsTodayV1','reEntryV1','queueTimeV1','liveStampV1','dailyStats','salesHistoryV1',
    'staffBroadcastV1','deviceDirV1','customerDisplayCartV1','customerDisplayOwnerV1'];
  var DISPLAY_KEYS = ['customerDisplayCartV1','deviceDirV1'];
  // Kundskärmen visar vem som kopplat den, men får inte ändra det. Pågående köp och ägaren läses annars bara av personalen
  // (och biljettskärmen via SCREEN_KEYS), aldrig av den som inte är inloggad.
  var DISPLAY_READ = DISPLAY_KEYS.concat(['customerDisplayOwnerV1']);

  function seed(){
    var users = {
      uadam0001: { name:'Adam', admin:true, hasAccess:true, hasInslepp:true },
      utest0001: { name:'Testperson', admin:false }
    };
    return { kv: { usersV1: JSON.stringify(users) }, sessions: {} };
  }
  function load(){ try{ var s = JSON.parse(localStorage.getItem(LS) || 'null'); if(s && s.kv) return s; }catch(_e){} var n = seed(); save(n); return n; }
  function save(s){ try{ localStorage.setItem(LS, JSON.stringify(s)); }catch(_e){} }
  function today(){ var d = new Date(); return d.getFullYear() + '-' + ('0'+(d.getMonth()+1)).slice(-2) + '-' + ('0'+d.getDate()).slice(-2); }
  function token(){ var a = new Uint8Array(32); crypto.getRandomValues(a); return Array.prototype.map.call(a, function(b){ return ('0'+b.toString(16)).slice(-2); }).join(''); }
  function uid(n){ return token().slice(0, n); }
  function users(st){ try{ return JSON.parse(st.kv.usersV1 || '{}') || {}; }catch(_e){ return {}; } }

  function session(st, t){
    var s = st.sessions[String(t || '')]; if(!s) return null;
    var u = users(st)[s.id]; if(!u && s.role === 'staff') return null;
    return { id:s.id, role:s.role, user:u || null };
  }
  function canRead(s, key){
    if(key.charAt(0) === '_') return false;
    if(PUBLIC_READ.indexOf(key) >= 0) return true;
    if(!s) return false;
    if(s.role === 'staff') return true;
    return (s.role === 'screen' ? SCREEN_KEYS : DISPLAY_READ).indexOf(key) >= 0 || key.indexOf('seen_') === 0;
  }
  function canWrite(s, key){
    if(key.charAt(0) === '_' || !s) return false;
    if(s.role === 'staff') return ADMIN_WRITE.indexOf(key) >= 0 ? !!(s.user && s.user.admin) : true;
    return (s.role === 'screen' ? SCREEN_KEYS : DISPLAY_KEYS).indexOf(key) >= 0 || key.indexOf('seen_') === 0;
  }
  function findUser(st, name){
    var all = users(st), want = String(name || '').trim().toLowerCase();
    for(var id in all){ if(all[id] && String(all[id].name || '').trim().toLowerCase() === want) return { id:id, user:all[id] }; }
    return null;
  }
  function readJSON(st, key, def){ try{ var v = JSON.parse(st.kv[key] || ''); return v == null ? def : v; }catch(_e){ return def; } }

  // Det som visas för den som inte är inloggad personal. Bokningarna innehåller gästernas namn, bokningsnummer och
  // avbokningsnyckel, så utåt lämnas bara tid och antal (det gästsidan behöver för att räkna lediga platser).
  // Omdömen som väntar på granskning eller är dolda visas bara för personalen.
  function publicValue(key, raw){
    if(key === 'bookingsV1'){
      var all; try{ all = JSON.parse(raw || '{}') || {}; }catch(_e){ return raw; }
      var out = {};
      Object.keys(all).forEach(function(d){ out[d] = (Array.isArray(all[d]) ? all[d] : []).map(function(b){
        return { slot:b.slot, adult:Number(b.adult) || 0, child:Number(b.child) || 0 }; }); });
      return JSON.stringify(out);
    }
    if(key === 'reviewsV1'){
      var rv; try{ rv = JSON.parse(raw || '[]'); }catch(_e){ return raw; }
      if(!Array.isArray(rv)) return raw;
      return JSON.stringify(rv.filter(function(r){ return r && r.status !== 'pending' && r.status !== 'hidden'; }));
    }
    return raw;
  }
  function readValue(st, s, key){
    var raw = st.kv[key] || '';
    return s && s.role === 'staff' ? raw : publicValue(key, raw);
  }

  function lockedOut(st, name){
    var f = (st.fails || {})[name]; return !!(f && f.n >= MAX_FAILS && Date.now() - f.at < LOCK_MS);
  }
  function noteFail(st, name){
    st.fails = st.fails || {}; var f = st.fails[name];
    if(!f || Date.now() - f.at >= LOCK_MS) f = { n:0, at:0 };
    f.n += 1; f.at = Date.now(); st.fails[name] = f; save(st);
  }

  function action(st, a, p){
    if(a === 'login'){
      var name = String(p.name || '').trim(), pw = String(p.pw || ''), lk = name.toLowerCase();
      if(!name || !pw) return { ok:false, error:'missing' };
      if(lockedOut(st, lk)) return { ok:false, error:'locked' };
      if(pw !== TEST_PW){ noteFail(st, lk); return { ok:false, error:'wrong' }; }
      var isScreen = SCREEN_NAMES.indexOf(lk) >= 0;
      var hit = isScreen ? { id:Object.keys(users(st))[0], user:null } : findUser(st, name);
      if(!hit){ noteFail(st, lk); return { ok:false, error:'wrong' }; }
      if(st.fails && st.fails[lk]){ delete st.fails[lk]; }
      var role = !isScreen ? 'staff' : name.toLowerCase() === 'biljett' ? 'screen' : 'display';
      var t = token(); st.sessions[t] = { id:hit.id, role:role }; save(st);
      return { ok:true, role:role, token:t, id:hit.id, user:isScreen ? null : hit.user };
    }
    if(a === 'verify'){
      // Bara för den som redan är inloggad personal, och med samma spärr som inloggningen.
      var sv = session(st, p.t); if(!sv || sv.role !== 'staff') return { ok:false, error:'auth' };
      var vk = String(p.name || '').trim().toLowerCase();
      if(lockedOut(st, vk)) return { ok:false, error:'locked' };
      var h = findUser(st, p.name);
      if(!h || String(p.pw || '') !== TEST_PW){ noteFail(st, vk); return { ok:false, error:'wrong' }; }
      return { ok:true, admin:!!h.user.admin };
    }
    if(a === 'logout'){ delete st.sessions[String(p.t || '')]; save(st); return { ok:true }; }
    if(a === 'me'){ var s = session(st, p.t); return s ? { ok:true, id:s.id, role:s.role, user:s.user } : { ok:false, error:'auth' }; }
    if(a === 'setPassword'){
      // Bara admin får sätta någon annans lösenord. Annars kan vem som helst i personalen ta över admins konto.
      // Testservern sparar inget lösenord (alla loggar in med TEST_PW), men regeln är densamma som i den riktiga servern.
      var s2 = session(st, p.t); if(!s2 || s2.role !== 'staff') return { ok:false, error:'auth' };
      var me = users(st)[s2.id] || {};
      if(!me.admin && String(p.id || '') !== s2.id) return { ok:false, error:'forbidden' };
      if(!users(st)[String(p.id || '')]) return { ok:false, error:'no_user' };
      if(String(p.pw || '').length < 4) return { ok:false, error:'short' };
      return { ok:true };
    }
    if(a === 'addReview'){
      var rating = Math.round(Number(p.rating)); if(!(rating >= 1 && rating <= 5)) return { ok:false, error:'bad_rating' };
      var rv = readJSON(st, 'reviewsV1', []); if(!Array.isArray(rv)) rv = [];
      var r = { rating:rating, comment:String(p.comment || '').trim().slice(0, 1000), ts:new Date().toISOString(), date:today() };
      if(readJSON(st, 'reviewSettingsV1', {}).moderate && r.comment) r.status = 'pending';
      rv.push(r); st.kv.reviewsV1 = JSON.stringify(rv); save(st); return { ok:true };
    }
    if(a === 'addBooking'){
      var all = readJSON(st, 'bookingsV1', {}), d = String(p.date || ''), day = all[d] || [];
      // Prövas här och inte bara i gästens webbläsare, så att två gäster som valt samma tid inte båda får den sista platsen.
      // Hela åtgärden körs utan avbrott, så räkningen och sparandet kan inte blandas med en annan bokning.
      var bs = readJSON(st, 'bookingSettingsV1', {}) || {}, slot = String(p.slot || ''), pers = (Number(p.adult) || 0) + (Number(p.child) || 0);
      var lim = Number((bs.limits || {})[slot]) || Number(bs.limit) || 3, maxP = Number(bs.maxPersons) || 6;
      if(!String(p.name || '').trim()) return { ok:false, error:'no_name' };
      if(!(pers >= 1 && pers <= maxP) || Number(p.adult) < 0 || Number(p.child) < 0) return { ok:false, error:'bad_party' };
      if(!/^\d{4}-\d{2}-\d{2}$/.test(d) || !/^\d{2}:\d{2}$/.test(slot) || d < today()) return { ok:false, error:'too_late' };
      if(!bs.enabled || (bs.off || []).indexOf(d) >= 0) return { ok:false, error:'closed' };
      if(day.filter(function(x){ return x.slot === slot; }).length >= lim) return { ok:false, error:'full' };
      var b = { id:'b' + uid(12), code:101 + Math.floor(Math.random() * 899), slot:String(p.slot || ''), adult:Number(p.adult) || 0,
        child:Number(p.child) || 0, name:String(p.name || '').slice(0, 40), key:uid(32), ts:new Date().toISOString() };
      day.push(b); all[d] = day; st.kv.bookingsV1 = JSON.stringify(all); save(st);
      return { ok:true, booking:{ id:b.id, code:b.code, date:d, slot:b.slot, adult:b.adult, child:b.child, name:b.name, key:b.key } };
    }
    if(a === 'cancelBooking' || a === 'bookingStaff'){
      if(a === 'bookingStaff'){ var s3 = session(st, p.t); if(!s3 || s3.role !== 'staff') return { ok:false, error:'auth' }; }
      var all2 = readJSON(st, 'bookingsV1', {}), d2 = String(p.date || ''), id = String(p.id || ''), op = a === 'cancelBooking' ? 'delete' : String(p.op || '');
      var found = op === 'tidy', list = all2[d2] || [];
      list.forEach(function(x){ if(x.id !== id) return; if(a === 'cancelBooking' && x.key !== p.key) return; found = true;
        if(op === 'arrived') x.arrived = true; if(op === 'unarrived') delete x.arrived; });
      if(op === 'delete' && found) list = list.filter(function(x){ return x.id !== id; });
      // Passerade dagar behåller tid, antal, nummer och anlänt (för historiken), men inte gästens namn eller avbokningsnyckel
      if(op === 'tidy') Object.keys(all2).forEach(function(dd){ if(dd < today() && Array.isArray(all2[dd])) all2[dd].forEach(function(x){ delete x.name; delete x.key; }); });
      if(op !== 'tidy' && d2) all2[d2] = list;
      st.kv.bookingsV1 = JSON.stringify(all2); save(st);
      return found ? { ok:true } : { ok:false, error:'not_found' };
    }
    return { ok:false, error:'unknown_action' };
  }

  function handle(url, init){
    var st = load(), u = new URL(url), method = String((init && init.method) || 'GET').toUpperCase();
    if(method === 'GET'){
      var q = u.searchParams, s = session(st, q.get('t'));
      if(q.get('keys')){
        if(q.get('t') && !s) return { ok:false, error:'auth' };
        var values = {}; q.get('keys').split(',').forEach(function(k){ k = k.trim(); if(k) values[k] = canRead(s, k) ? readValue(st, s, k) : null; });
        return { ok:true, values:values };
      }
      var key = String(q.get('key') || '').trim();
      if(!key) return { ok:false, error:'missing_key' };
      if(!canRead(s, key)) return { ok:false, error:(s || !q.get('t')) ? 'forbidden' : 'auth', value:null };
      return { ok:true, value:readValue(st, s, key) };
    }
    var p = {}; new URLSearchParams(String((init && init.body) || '')).forEach(function(v, k){ p[k] = v; });
    if(p.action) return action(st, p.action, p);
    var k2 = String(p.key || '').trim();
    if(!k2) return { ok:false, error:'missing_key' };
    if(k2 === 'webVisit') return { ok:true };
    var s2 = session(st, p.t);
    if(!canWrite(s2, k2)) return { ok:false, error:(s2 || !p.t) ? 'forbidden' : 'auth' };
    st.kv[k2] = String(p.value == null ? '' : p.value); save(st);
    return { ok:true };
  }

  var realFetch = window.fetch.bind(window);
  window.fetch = function(input, init){
    var url = typeof input === 'string' ? input : (input && input.url) || '';
    var host = ''; try{ host = new URL(url, location.href).hostname; }catch(_e){}
    if(host === HOST){
      return new Promise(function(res){ setTimeout(function(){
        res(new Response(JSON.stringify(handle(url, init)), { status:200, headers:{ 'Content-Type':'application/json' } }));
      }, 60); });
    }
    // Spärr: inget anrop får gå till den riktiga servern från testkopian
    if(/script\.google(usercontent)?\.com$/.test(host)) return Promise.reject(new Error('Testkopian får inte prata med den riktiga servern.'));
    return realFetch(input, init);
  };
  window.korpenTestserver = { reset: function(){ localStorage.removeItem(LS); location.reload(); }, dump: function(){ return load(); } };
})();
