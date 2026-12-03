/* Brainfoam - website version. Built from the Claude app by tools/build.py. */
(() => {
'use strict';
const $ = s => document.querySelector(s);
const el = (tag, props = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(props)) { if (k === 'style') e.style.cssText = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k in e && k !== 'list') e[k] = v; else e.setAttribute(k, v); } for (const c of kids) if (c != null) e.append(c); return e; };
const uid8 = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- palettes ---------- */
const TEXT_COLORS = ['#0b3d91','#00796b','#2e7d32','#e65100','#c62828','#ad1457','#6a1b9a','#ffffff','#111111'];
const BUBBLE_COLORS = TEXT_COLORS;
const BUB_TINTS = ['#8fdcff','#a8f0d8','#c9f7a8','#fff1a0','#ffc9a8','#ffb3dd','#d6b8ff','#e4ecf5'];
const STICKY_COLORS = ['#fff07a','#ffc4a8','#b9f2c8','#bfe3ff','#f6c4ff'];
const DEFAULT_CATS = [
  {id:'c-school', name:'School', color:'#0b3d91'},
  {id:'c-biz', name:'Business', color:'#e65100'},
  {id:'c-me', name:'Personal', color:'#ad1457'},
  {id:'c-rand', name:'Random', color:'#00796b'}];
const THEMES = [
  {id:'auto', name:'Aero sky'},
  {id:'meadow', name:'Meadow', bg1:'#5cc6ff', bg2:'#f7fffb', bg3:'#8fe84a', ink:'#1d4a12', accent:'#34b82a', bub:'#b6ff8a'},
  {id:'lagoon', name:'Lagoon', bg1:'#3fd6ee', bg2:'#effffd', bg3:'#5ff0d2', ink:'#0a4a56', accent:'#00a6c4', bub:'#8ff8ff'},
  {id:'night', name:'Lavender', bg1:'#bba8ff', bg2:'#f8f4ff', bg3:'#ffc8f0', ink:'#3b2470', accent:'#8a5cf6', bub:'#d9c8ff'},
  {id:'gum', name:'Bubblegum', bg1:'#ffa8d6', bg2:'#fff3fa', bg3:'#ffd0ea', ink:'#6b1f50', accent:'#ec4899', bub:'#ffc2e6'},
  {id:'sunset', name:'Sunny', bg1:'#ffbe55', bg2:'#fffbe8', bg3:'#ffe070', ink:'#6b3410', accent:'#f08c00', bub:'#ffe08a'},
  {id:'silver', name:'Cloud', bg1:'#a8d8ff', bg2:'#ffffff', bg3:'#dff3ff', ink:'#2a3f55', accent:'#3d8bfd', bub:'#cfe9ff'},
  {id:'custom', name:'My own'}];

/* ---------- state ---------- */
let settings = null;            // {float, themeId, custom, categories}
const ideas = new Map();        // id -> idea
let store = null;               // private store: settings (+ private ideas)
let ideaStore = null;           // where the ideas on screen are saved: the private store or a shared foam
let UID = null;
let currentFoam = null;         // null = my private foam, else a shared foam id
const foams = new Map();        // shared foams I'm in: id -> {name, code, owner, members}
let foamUnsub = null, lastPrivateDocs = [], canWriteShared = true;
let assets = null;
let filterCat = null;
let loaded = false;
let leftWall = 0; // keep bubbles clear of the open sidebar on wide screens
function updateWalls(){ const sd = document.getElementById('side'); leftWall = sd && !sd.hidden && innerWidth > 760 ? sd.getBoundingClientRect().right + 8 : 0; if (store) kick(); }

function defaultSettings(){ return {kind:'settings', float:!reduceMotion, themeId:'auto', custom:{bg1:'#3db4ff', bg2:'#f0fcff', bg3:'#8ee83c', ink:'#0a3d66', accent:'#1593f5', bub:'#6fd8ff'}, bubble:null, speed:1, categories:DEFAULT_CATS.map(c=>({...c}))}; }
const cats = () => (settings && settings.categories) || DEFAULT_CATS;
const catById = id => cats().find(c => c.id === id);
const OLD_BUBBLE = new Set(['#5b8def','#3fb6c8','#59c9a5','#9bd35a','#f2c14e','#f2a541','#f07167','#e86a92','#b57edc','#7a86b8']); // v1 bubble fills, too light for text
const ideaColor = i => (i.cat && catById(i.cat)?.color) || (OLD_BUBBLE.has(i.color) ? null : i.color) || null; // title text color; null = theme text

/* ---------- sanitize rich text (only underline / bold / italic / size / line breaks survive) ---------- */
const OK_TAGS = new Set(['B','STRONG','I','EM','U','FONT','BR','DIV','P','SPAN']);
function sanitize(html){
  const doc = new DOMParser().parseFromString('<div>' + (html || '') + '</div>', 'text/html');
  const root = doc.body.firstChild;
  const walk = node => {
    for (const ch of [...node.childNodes]) {
      if (ch.nodeType === 3) continue;
      if (ch.nodeType !== 1 || !OK_TAGS.has(ch.tagName)) {
        if (ch.nodeType === 1 && !['SCRIPT','STYLE','IFRAME','OBJECT'].includes(ch.tagName)) { walk(ch); ch.replaceWith(...ch.childNodes); }
        else ch.remove();
        continue;
      }
      const size = ch.tagName === 'FONT' ? ch.getAttribute('size') : null;
      for (const a of [...ch.attributes]) ch.removeAttribute(a.name);
      if (size && /^[1-7]$/.test(size)) ch.setAttribute('size', size);
      walk(ch);
    }
  };
  walk(root);
  return root.innerHTML;
}
const htmlToText = html => { const d = document.createElement('div'); d.innerHTML = sanitize(html); d.querySelectorAll('div,p,br').forEach(n => n.before(' ')); return d.textContent || ''; };
const words = s => (s.trim().match(/\S+/g) || []).length;

/* how "full" an idea is -> bubble size */
function ideaScore(i){
  if (i.example) return i.exampleScore;
  const w = words(htmlToText(i.html || '')) + words(i.title || '');
  const notes = (i.stickies || []).reduce((n, s) => n + 6 + words(s.text || ''), 0);
  return w + notes + 18 * ((i.files || []).length + (i.links || []).length);
}
function metaLine(i){
  if (i.example) return 'example';
  const w = words(htmlToText(i.html || ''));
  const parts = [];
  if (w) parts.push(w + (w === 1 ? ' word' : ' words'));
  const f = (i.files || []).length + (i.links || []).length; if (f) parts.push(f + (f === 1 ? ' file' : ' files'));
  const s = (i.stickies || []).length; if (s) parts.push(s + (s === 1 ? ' sticky' : ' stickies'));
  return parts.join(' · ');
}

/* ---------- storage adapters ---------- */
function makeLocalStore(){
  const KEY = 'brainfoam-local-v1';
  let data = {}; try { data = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch {}
  let cb = null;
  const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch {} };
  return {
    kind:'local',
    subscribe(onData){ cb = onData; setTimeout(() => onData(Object.entries(data).map(([id, b]) => ({id, ...b})), {fromCache:false}), 0); return () => {}; },
    save(id, body){ data[id] = JSON.parse(JSON.stringify(body)); persist(); },
    remove(id){ delete data[id]; persist(); }
  };
}
function saveErr(e){
  const code = e && e.code;
  if (code === '42501' || /row-level security/i.test(e?.message || '')) toast("You can't change this foam any more.");
  else toast("Couldn't save just now. Check your connection.");
}

/* ---------- Supabase connection (website version) ----------
   Fill in config.js with your Supabase project URL and anon key. Without them the app still works,
   saving ideas only in this browser. */
const CFG = window.BRAINFOAM_CONFIG || {};
const clean = v => /YOUR_SUPABASE/.test(v = String(v || '').trim()) ? '' : v;
const CFG_URL = clean(CFG.supabaseUrl).replace(/^YOUR_/, '').replace(/\/(rest|auth)\/v1.*$/, '').replace(/\/+$/, ''), CFG_KEY = clean(CFG.supabaseAnonKey).replace(/^YOUR_/, '');
const CONFIG_PROBLEM = !CFG_URL || !CFG_KEY ? '' : !/^https:\/\/[\w.-]+$/.test(CFG_URL) ? 'The Supabase URL in config.js should look like https://abcdefgh.supabase.co' : /^sb_secret_/.test(CFG_KEY) ? 'config.js has the SECRET key. Use the publishable key instead, and delete the secret key in Supabase.' : '';
const CONFIGURED = !!(CFG_URL && CFG_KEY && !CONFIG_PROBLEM && window.supabase);
const SB = CONFIGURED ? window.supabase.createClient(CFG_URL, CFG_KEY, {auth:{persistSession:true, autoRefreshToken:true, detectSessionInUrl:false, storageKey:'brainfoam-auth'}}) : null;
const EMAIL_DOMAIN = CFG.emailDomain || 'users.brainfoam.app';
const nameToEmail = u => u.toLowerCase() + '@' + EMAIL_DOMAIN;
let USERNAME = '';

/* one store per foam: null = my private foam (plus my settings), else a shared foam id */
const liveStores = new Set();
function makeCloudStore(foamId){
  const queues = {};
  let pending = 0, cb = null, onErr = null, chan = null, pollT = null, refetchT = null, wantRefetch = false, dead = false, lastJson = '';
  const fetchAll = async () => {
    if (dead || !cb) return;
    if (pending) { wantRefetch = true; return; }
    let q = SB.from('ideas').select('id,data');
    q = foamId ? q.eq('foam_id', foamId) : q.is('foam_id', null).eq('owner', UID);
    const reqs = [q];
    if (!foamId) reqs.push(SB.from('user_settings').select('data').eq('user_id', UID).maybeSingle());
    const [ir, sr] = await Promise.all(reqs);
    if (dead) return;
    if (ir.error || (sr && sr.error)) { onErr && onErr(ir.error || sr.error); return; }
    if (pending) { wantRefetch = true; return; }
    const docs = ir.data.map(r => ({...(r.data || {}), id:r.id}));
    if (sr && sr.data) docs.push({...(sr.data.data || {}), id:'settings'});
    const j = JSON.stringify(docs); if (j === lastJson) return; lastJson = j; // nothing changed
    cb(docs, {fromCache:false});
  };
  const soon = () => { clearTimeout(refetchT); refetchT = setTimeout(fetchAll, 250); };
  const write = async (id, job) => {
    if (id === 'settings') {
      if (job.del) return SB.from('user_settings').delete().eq('user_id', UID);
      return SB.from('user_settings').upsert({user_id:UID, data:job.body, updated_at:new Date().toISOString()});
    }
    if (job.del) return SB.from('ideas').delete().eq('id', id);
    return SB.from('ideas').upsert({id, foam_id:foamId, data:job.body, updated_at:new Date().toISOString()});
  };
  const pump = async id => {
    const q = queues[id]; if (!q || q.busy || !q.next) return;
    q.busy = true; const job = q.next; q.next = null;
    let r; try { r = await write(id, job); } catch (e) { r = {error:e}; }
    if (r && r.error) { await new Promise(res => setTimeout(res, 800 + Math.random() * 800)); try { r = await write(id, job); } catch (e) { r = {error:e}; } if (r && r.error) saveErr(r.error); }
    q.busy = false; pending--;
    if (q.next) pump(id);
    if (!pending && wantRefetch) { wantRefetch = false; lastJson = ''; soon(); }
  };
  const enqueue = (id, job) => { const q = (queues[id] ||= {busy:false, next:null}); if (!q.next) pending++; q.next = job; pump(id); };
  const store = {
    kind:'cloud',
    subscribe(onData, err){
      cb = onData; onErr = err;
      fetchAll();
      chan = SB.channel('bf-' + (foamId || 'me') + '-' + uid8())
        .on('postgres_changes', {event:'*', schema:'public', table:'ideas', filter: foamId ? 'foam_id=eq.' + foamId : 'owner=eq.' + UID}, soon);
      if (!foamId) chan.on('postgres_changes', {event:'*', schema:'public', table:'user_settings', filter:'user_id=eq.' + UID}, soon);
      chan.subscribe();
      pollT = setInterval(fetchAll, 30000); // backup in case live updates drop
      liveStores.add(store);
      return () => { dead = true; clearInterval(pollT); clearTimeout(refetchT); liveStores.delete(store); if (chan) SB.removeChannel(chan); };
    },
    refresh: fetchAll,
    save(id, body){ enqueue(id, {body: JSON.parse(JSON.stringify(body))}); },
    remove(id){ enqueue(id, {del:true}); }
  };
  return store;
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) { for (const s of liveStores) s.refresh(); if (SB && UID) refreshFoams(); } });

/* files go to Supabase Storage, in a folder named after you */
function makeAssets(){
  return {
    async upload(f){
      const safe = (f.name || 'file').replace(/[^\w.\- ]+/g, '_').slice(-80);
      const path = UID + '/' + uid8() + '-' + safe;
      const {error} = await SB.storage.from('files').upload(path, f, {contentType: f.type || 'application/octet-stream', upsert:false});
      if (error) throw error;
      return {id:path, url: SB.storage.from('files').getPublicUrl(path).data.publicUrl, contentType: f.type};
    },
    async delete(path){ if (String(path).startsWith(UID + '/')) await SB.storage.from('files').remove([path]); }
  };
}

/* ---------- sign in ---------- */
function askLogin(){
  return new Promise(resolve => {
    const dlg = $('#authDlg'), form = $('#authForm'), msg = $('#authMsg');
    let mode = 'in';
    const setMode = m => {
      mode = m;
      $('#authTitle').textContent = m === 'in' ? 'Welcome back' : 'Make your account';
      $('#authSub').textContent = m === 'in' ? 'Sign in to see your foam.' : 'Pick a username and a password you will remember.';
      $('#authGo').textContent = m === 'in' ? 'Sign in' : 'Create account';
      $('#authSwap').textContent = m === 'in' ? 'New here? Create an account' : 'Already have an account? Sign in';
      $('#authPass').autocomplete = m === 'in' ? 'current-password' : 'new-password';
      msg.textContent = '';
    };
    setMode('in');
    $('#authSwap').onclick = () => setMode(mode === 'in' ? 'up' : 'in');
    dlg.hidden = false; setTimeout(() => $('#authUser').focus(), 50);
    form.onsubmit = async ev => {
      ev.preventDefault();
      const user = $('#authUser').value.trim().toLowerCase(), pass = $('#authPass').value;
      if (!/^[a-z0-9_.-]{3,24}$/.test(user)) { msg.textContent = 'Usernames are 3 to 24 letters or numbers (you can also use _ . -).'; return; }
      if (pass.length < 6) { msg.textContent = 'Passwords need at least 6 characters.'; return; }
      const go = $('#authGo'); go.disabled = true; msg.textContent = mode === 'in' ? 'Signing in…' : 'Creating your account…';
      try {
        let r;
        if (mode === 'in') r = await SB.auth.signInWithPassword({email:nameToEmail(user), password:pass});
        else r = await SB.auth.signUp({email:nameToEmail(user), password:pass, options:{data:{username:user}}});
        if (r.error) {
          const m = r.error.message || '';
          msg.textContent = /invalid login/i.test(m) ? 'Wrong username or password.'
            : /already registered|already exists/i.test(m) ? 'That username is taken. Try another one.'
            : /not confirmed/i.test(m) ? 'Your account is waiting for an email check. In Supabase, turn off "Confirm email" (see the guide).'
            : /rate limit/i.test(m) ? 'Too many tries. Wait a minute and try again.'
            : /fetch|network/i.test(m) ? "Can't reach the server. Check your connection."
            : 'Something went wrong: ' + m;
        } else if (!r.data.session) {
          msg.textContent = 'Account made, but Supabase wants an email check first. Turn off "Confirm email" in Supabase (see the guide), then sign in.';
        } else { dlg.hidden = true; form.reset(); resolve(r.data.session); }
      } catch { msg.textContent = "Can't reach the server. Check your connection."; }
      go.disabled = false;
    };
  });
}

/* ---------- shared foams on Supabase ---------- */
async function fetchFoamList(){
  const {data, error} = await SB.from('foams').select('id,name,code,owner,foam_members(user_id)');
  if (error) throw error;
  return data.map(f => ({id:f.id, name:f.name, code:f.code, owner:f.owner, members:(f.foam_members || []).map(m => m.user_id)}));
}
let foamFetchT = null, foamsLoadedOnce = false;
async function refreshFoams(){
  let list; try { list = await fetchFoamList(); } catch { return; }
  foams.clear();
  for (const f of list) foams.set(f.id, f);
  foamsLoadedOnce = true;
  if (currentFoam && !foams.has(currentFoam)) { toast('That shared foam is gone.'); switchFoam(null); }
  else if (!currentFoam && settings?.currentFoam && foams.has(settings.currentFoam) && !ideaStoreChosen) { ideaStoreChosen = true; switchFoam(settings.currentFoam, true); }
  renderFoams();
}
function watchFoams(){
  const soon = () => { clearTimeout(foamFetchT); foamFetchT = setTimeout(refreshFoams, 300); };
  SB.channel('bf-foams-' + uid8())
    .on('postgres_changes', {event:'*', schema:'public', table:'foams'}, soon)
    .on('postgres_changes', {event:'*', schema:'public', table:'foam_members'}, soon)
    .subscribe();
  setInterval(refreshFoams, 45000);
  refreshFoams();
}
async function profileNames(ids){
  const {data} = await SB.from('profiles').select('id,username').in('id', ids);
  const out = {}; for (const p of data || []) out[p.id] = p.username; return out;
}

/* ---------- install as an app (PWA) ---------- */
function setupInstall(){
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
  let ev = null;
  const btn = $('#installBtn');
  addEventListener('beforeinstallprompt', e => {
    e.preventDefault(); ev = e;
    $('#installSec').hidden = false; btn.textContent = 'Install Brainfoam as an app';
    btn.onclick = async () => { ev.prompt(); const r = await ev.userChoice.catch(() => null); if (r && r.outcome === 'accepted') $('#installSec').hidden = true; ev = null; };
  });
  addEventListener('appinstalled', () => { $('#installSec').hidden = true; toast('Brainfoam is installed!'); });
}

/* ---------- toast / status ---------- */
let toastT;
function toast(msg){ const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 3200); }
function status(msg){ const s = $('#status'); s.hidden = !msg; s.textContent = msg || ''; }

/* ---------- theme ---------- */
const THEME_KEYS = {bg1:'--bg1', bg2:'--bg2', bg3:'--bg3', ink:'--ink', accent:'--accent', bub:'--bub'};
const lum = hex => { const n = parseInt(String(hex).slice(1), 16) || 0; const c = [n>>16, n>>8&255, n&255].map(v => { v/=255; return v <= .03928 ? v/12.92 : ((v+.055)/1.055)**2.4; }); return .2126*c[0] + .7152*c[1] + .0722*c[2]; };
function applyTheme(){
  const r = document.documentElement.style;
  const id = settings?.themeId || 'auto';
  const t = id === 'custom' ? settings.custom : THEMES.find(x => x.id === id);
  for (const v of [...Object.values(THEME_KEYS), '--paper', '--glow', '--glass-hi', '--field', '--lift']) r.removeProperty(v);
  if (t && id !== 'auto') {
    for (const [k, v] of Object.entries(THEME_KEYS)) if (t[k]) r.setProperty(v, t[k]);
    if (!t.bg3) r.setProperty('--bg3', t.bg2);
    const dark = lum(t.bg2) < .2;
    r.setProperty('--paper', dark ? 'color-mix(in srgb,var(--bg1) 70%,#56789a)' : 'color-mix(in srgb,var(--bg2) 55%,#ffffff)');
    r.setProperty('--glow', dark ? 'rgba(0,20,50,.8)' : 'rgba(255,255,255,.85)');
    r.setProperty('--glass-hi', dark ? 'rgba(255,255,255,.28)' : 'rgba(255,255,255,.75)');
    r.setProperty('--field', dark ? 'color-mix(in srgb,var(--bg1) 75%,#000)' : 'rgba(255,255,255,.78)');
    r.setProperty('--lift', dark ? '55%' : '0%');
    r.setProperty('color-scheme', dark ? 'dark' : 'only light');
  }
  if (settings?.bubble) r.setProperty('--bub', settings.bubble);
  applySky();
}

/* ---------- settings save ---------- */
function saveSettings(){ if (store) store.save('settings', settings); }

/* ---------- sidebar ---------- */
const side = $('#side'), menuBtn = $('#menuBtn');
function setSide(open){ side.hidden = !open; menuBtn.setAttribute('aria-expanded', String(open)); updateWalls(); }
setSide(innerWidth > 760);
menuBtn.onclick = () => setSide(side.hidden);
const mvBtn = $('#mvBtn'), mvPanel = $('#mvPanel'), mvSpeed = $('#mvSpeed');
mvBtn.onclick = () => { mvPanel.hidden = !mvPanel.hidden; mvBtn.setAttribute('aria-expanded', String(!mvPanel.hidden)); };
const setFloat = on => { if (settings.float === on) return; settings.float = on; renderFloat(); saveSettings(); if (on) kick(); };
$('#mvOn').onclick = () => setFloat(true);
$('#mvOff').onclick = () => setFloat(false);
const speedLabel = v => v < .6 ? 'Lazy' : v < 1.4 ? 'Normal' : v < 2.2 ? 'Quick' : 'Wild';
mvSpeed.addEventListener('input', () => { settings.speed = +mvSpeed.value; if (!settings.float) { settings.float = true; } renderFloat(); kick(); });
mvSpeed.addEventListener('change', saveSettings);
function renderFloat(){
  const on = !!settings?.float, sp = settings?.speed || 1;
  $('#mvOn').setAttribute('aria-pressed', String(on)); $('#mvOff').setAttribute('aria-pressed', String(!on));
  if (document.activeElement !== mvSpeed) mvSpeed.value = sp;
  $('#mvSpeedVal').textContent = speedLabel(sp) + ' · ' + sp.toFixed(1) + '×';
  $('#mvSpeedBox').setAttribute('aria-disabled', String(!on));
  $('#mvVal').textContent = on ? speedLabel(sp) : 'Off';
  document.body.classList.toggle('frozen', !on);
  document.documentElement.style.setProperty('--fizz-rate', String(sp));
  $('#floatNote').textContent = on ? 'Moving the slider turns movement on.' : 'Frozen. You can still drag bubbles around.';
}
function renderCats(){
  const box = $('#cats'); box.replaceChildren();
  const counts = {}; for (const i of ideas.values()) if (i.cat) counts[i.cat] = (counts[i.cat] || 0) + 1;
  for (const c of cats()) {
    const b = el('button', {className:'cat' + (filterCat === c.id ? ' on' : ''), 'aria-pressed': String(filterCat === c.id), onclick(){ filterCat = filterCat === c.id ? null : c.id; renderCats(); syncBubbles(); }},
      el('span', {className:'dot', style:'--c:' + c.color}), el('span', {className:'n', textContent:c.name}), el('span', {className:'k', textContent:String(counts[c.id] || 0)}));
    box.append(b);
  }
}

/* ---------- bubbles + physics ---------- */
const stage = $('#stage');
const bodies = new Map(); // id -> {x,y,vx,vy,r,tr,el,idea}
let W = innerWidth, H = innerHeight;
addEventListener('resize', () => { W = innerWidth; H = innerHeight; updateWalls(); syncBubbles(); });
const EXAMPLES = [
  {id:'ex1', example:true, title:'Short film about my street', color:'#6a1b9a', exampleScore:220},
  {id:'ex2', example:true, title:'Coffee cart at school games', cat:'c-biz', exampleScore:70},
  {id:'ex3', example:true, title:'Learn guitar', cat:'c-me', exampleScore:4},
  {id:'ex4', example:true, title:'Science fair: plant music', cat:'c-school', exampleScore:30}];
function visibleIdeas(){ return ideas.size ? [...ideas].map(([id, i]) => (i.id = id, i)) : (loaded ? EXAMPLES : []); }
function syncBubbles(){
  const list = visibleIdeas();
  const ids = new Set(list.map(i => i.id));
  for (const [id, b] of bodies) if (!ids.has(id)) { b.el.remove(); bodies.delete(id); }
  // sizes
  const minR = Math.max(30, Math.min(W, H) * .055), maxR = Math.min(W, H) * .26;
  let raw = list.map(i => clamp(minR + 7.5 * Math.sqrt(ideaScore(i)), minR, maxR));
  const area = raw.reduce((a, r) => a + Math.PI * r * r, 0), room = W * H * .42;
  const k = area > room ? Math.sqrt(room / area) : 1;
  list.forEach((i, n) => {
    const tr = Math.max(26, raw[n] * k);
    let b = bodies.get(i.id);
    if (!b) {
      const e = el('div', {className:'bubble' + (i.example ? ' example' : ''), role:'button', tabIndex:0});
      e.append(el('span', {className:'lbl'}));
      const spot = freeSpot(tr);
      b = {x:spot.x, y:spot.y, vx:(Math.random()-.5)*30, vy:(Math.random()-.5)*30, r:i.example || !loaded ? tr : 4, tr, el:e};
      bindBubble(b, i.id);
      stage.append(e); bodies.set(i.id, b);
    }
    b.idea = i; b.tr = tr;
    const c = ideaColor(i);
    if (c) b.el.style.setProperty('--tc', c); else b.el.style.removeProperty('--tc');
    const lbl = b.el.firstChild; const meta = metaLine(i);
    lbl.replaceChildren(document.createTextNode(i.title || 'Untitled'));
    if (meta && tr > 54) lbl.append(el('span', {className:'meta', textContent:meta}));
    b.el.setAttribute('aria-label', (i.title || 'Untitled') + (meta ? ', ' + meta : ''));
    b.el.classList.toggle('dim', !!filterCat && i.cat !== filterCat);
  });
  draw();
  const empty = $('#empty');
  empty.hidden = !(loaded && !ideas.size);
  if (!empty.hidden) empty.firstChild.textContent = 'These are examples. Tap the bubble wand to blow your first idea, and they will pop away.';
}
function freeSpot(r){
  for (let t = 0; t < 60; t++) {
    const x = leftWall + r + 10 + Math.random() * Math.max(1, W - leftWall - 2*r - 20), y = r + 70 + Math.random() * Math.max(1, H - 2*r - 90);
    let ok = true; for (const b of bodies.values()) if (Math.hypot(b.x - x, b.y - y) < b.r + r + 6) { ok = false; break; }
    if (ok) return {x, y};
  }
  return {x: W/2 + (Math.random()-.5)*40, y: H/2 + (Math.random()-.5)*40};
}
function draw(){
  for (const b of bodies.values()) {
    const d = b.r * 2, t = `translate(${b.x - b.r}px,${b.y - b.r}px)`;
    b.el.style.width = b.el.style.height = d + 'px';
    b.el.style.transform = t; b.el.style.setProperty('--t', t);
    const lbl = b.el.firstChild;
    lbl.style.fontSize = clamp(b.r * .24, 11, 30) + 'px';
    lbl.style.webkitLineClamp = b.r > 70 ? 4 : 3;
  }
}
let dragging = null, last = performance.now(), idleFrames = 0;
function step(now){
  const dt = Math.min(.05, (now - last) / 1000); last = now;
  const floating = settings ? settings.float : false; const spd = (settings && settings.speed) || 1;
  const arr = [...bodies.values()];
  let moving = false;
  const top = 0, left = Math.min(leftWall, W * .5);
  for (const b of arr) {
    if (Math.abs(b.tr - b.r) > .3) { b.r += (b.tr - b.r) * Math.min(1, dt * 6); moving = true; } else b.r = b.tr;
    if (b === dragging) continue;
    if (floating) {
      b.vx += (Math.random() - .5) * 26 * spd * dt; b.vy += (Math.random() - .5) * 26 * spd * dt;
      const sp = Math.hypot(b.vx, b.vy), max = 46 * spd, min = 9 * spd;
      if (sp > max) { b.vx *= max / sp; b.vy *= max / sp; }
      else if (sp < min) { const a = Math.random() * 6.28; b.vx += Math.cos(a) * 4 * spd; b.vy += Math.sin(a) * 4 * spd; }
    } else { b.vx *= Math.pow(.02, dt); b.vy *= Math.pow(.02, dt); }
    b.x += b.vx * dt; b.y += b.vy * dt;
    if (b.x - b.r < left) { b.x = left + b.r; b.vx = Math.abs(b.vx); }
    if (b.x + b.r > W) { b.x = W - b.r; b.vx = -Math.abs(b.vx); }
    if (b.y - b.r < top) { b.y = top + b.r; b.vy = Math.abs(b.vy); }
    if (b.y + b.r > H) { b.y = H - b.r; b.vy = -Math.abs(b.vy); }
    if (Math.abs(b.vx) + Math.abs(b.vy) > .5) moving = true;
  }
  for (let i = 0; i < arr.length; i++) for (let j = i + 1; j < arr.length; j++) {
    const a = arr[i], c = arr[j];
    const dx = c.x - a.x, dy = c.y - a.y, dist = Math.hypot(dx, dy) || .01, min = a.r + c.r + 2;
    if (dist >= min) continue;
    moving = true;
    const nx = dx / dist, ny = dy / dist, over = min - dist;
    const ma = a === dragging ? 1e9 : a.r * a.r, mc = c === dragging ? 1e9 : c.r * c.r, tot = ma + mc;
    a.x -= nx * over * (mc / tot); a.y -= ny * over * (mc / tot);
    c.x += nx * over * (ma / tot); c.y += ny * over * (ma / tot);
    const rv = (c.vx - a.vx) * nx + (c.vy - a.vy) * ny;
    if (rv < 0) {
      const e = floating ? .9 : .2, jimp = -(1 + e) * rv / (1 / ma + 1 / mc);
      if (a !== dragging) { a.vx -= jimp * nx / ma; a.vy -= jimp * ny / ma; }
      if (c !== dragging) { c.vx += jimp * nx / mc; c.vy += jimp * ny / mc; }
    }
  }
  draw();
  idleFrames = moving || floating || dragging ? 0 : idleFrames + 1;
  if (idleFrames < 30) requestAnimationFrame(step); else running = false;
}
let running = false;
function kick(){ if (!running) { running = true; last = performance.now(); idleFrames = 0; requestAnimationFrame(step); } }
function bindBubble(b, id){
  const e = b.el; let start = null, moved = false, lastP = null;
  e.addEventListener('pointerdown', ev => { e.setPointerCapture(ev.pointerId); start = {x:ev.clientX, y:ev.clientY, bx:b.x, by:b.y}; lastP = {x:ev.clientX, y:ev.clientY, t:performance.now()}; moved = false; });
  e.addEventListener('pointermove', ev => {
    if (!start) return;
    if (!moved && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) > 6) { moved = true; dragging = b; kick(); }
    if (moved) {
      const now = performance.now(), dt = Math.max(1, now - lastP.t) / 1000;
      b.vx = (ev.clientX - lastP.x) / dt * .5; b.vy = (ev.clientY - lastP.y) / dt * .5;
      b.x = start.bx + ev.clientX - start.x; b.y = start.by + ev.clientY - start.y;
      lastP = {x:ev.clientX, y:ev.clientY, t:now};
    }
  });
  const end = () => { if (!start) return; const wasDrag = moved; start = null; if (dragging === b) { dragging = null; const sp = Math.hypot(b.vx, b.vy); if (sp > 400) { b.vx *= 400/sp; b.vy *= 400/sp; } kick(); } if (!wasDrag) openBubble(id); };
  e.addEventListener('pointerup', end);
  e.addEventListener('pointercancel', () => { start = null; if (dragging === b) dragging = null; });
  e.addEventListener('keydown', ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); openBubble(id); } });
}
function openBubble(id){
  const i = ideas.get(id);
  if (!i) { toast('That one is just an example. Tap + to add your own idea.'); return; }
  openEditor(id);
}

/* ---------- clouds (model B, soft and fluffy): one seamless puff silhouette, white on top, soft blue underneath, blurred edges ---------- */
(function drawClouds(){
  const BASE = [[70,92,30],[112,70,42],[165,58,52],[220,72,40],[258,92,28],[95,104,26],[140,108,30],[190,108,30],[235,104,26]];
  document.querySelectorAll('#sky .cl').forEach((holder, n) => {
    let seed = 97 + n * 131; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const flip = n % 2 ? -1 : 1; // mirror every other cloud so they don't look identical
    const puffs = BASE.map(([x, y, r]) => [165 + (x - 165) * flip + (rnd() - .5) * 10, y + (rnd() - .5) * 8, r * (.88 + rnd() * .24)]);
    const id = 'cl' + n;
    holder.innerHTML = `<svg viewBox="20 0 290 150" aria-hidden="true"><defs>
      <linearGradient id="${id}g" gradientUnits="userSpaceOnUse" x1="0" y1="10" x2="0" y2="135"><stop offset="0" stop-color="#fff"/><stop offset=".65" stop-color="#f6fbff"/><stop offset="1" stop-color="#cfe7fb"/></linearGradient>
      <filter id="${id}f" x="-20%" y="-30%" width="140%" height="160%"><feGaussianBlur stdDeviation="3"/></filter></defs>
      <g filter="url(#${id}f)">${puffs.map(([x, y, r]) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r.toFixed(1)}" fill="url(#${id}g)"/>`).join('')}</g></svg>`;
  });
})();
function applySky(){ $('#sky').hidden = settings?.clouds === false; $('#sun').hidden = settings?.sun === false; }

/* ---------- glass lens map: pixels near the rim sample from farther in, like a real bubble ---------- */
(function lensMap(){
  try {
    const N = 256, c = document.createElement('canvas'); c.width = c.height = N;
    const g = c.getContext('2d'), img = g.createImageData(N, N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const nx = (x + .5) / N * 2 - 1, ny = (y + .5) / N * 2 - 1, r = Math.hypot(nx, ny);
      const k = r < 1 ? Math.pow(r, 2.2) : 0;           // stronger bend toward the edge
      const i = (y * N + x) * 4;
      img.data[i] = 128 - nx * k * 127; img.data[i+1] = 128 - ny * k * 127; img.data[i+2] = 128; img.data[i+3] = 255;
    }
    g.putImageData(img, 0, 0);
    document.getElementById('lensMap').setAttribute('href', c.toDataURL());
  } catch {}
})();

/* ---------- fizz background ---------- */
(function fizz(){ const f = $('#fizz'); if (reduceMotion) return; for (let n = 0; n < 16; n++) { const s = 4 + Math.random() * 10; f.append(el('i', {className:'fz', style:`left:${Math.random()*100}%;width:${s}px;height:${s}px;--dx:${(Math.random()-.5)*80}px;animation-duration:${18 + Math.random()*24}s;animation-delay:-${Math.random()*40}s`})); } })();

/* ---------- new idea flow ---------- */
const nameDlg = $('#nameDlg'), nameIn = $('#nameIn');
function newIdea(){ if (currentFoam && !canWriteShared) { toast('This foam is view-only for you.'); return; } if (!ideaStore) { toast('Still opening your foam, one second…'); return; } nameIn.value = ''; nameDlg.hidden = false; setTimeout(() => nameIn.focus(), 30); if (innerWidth <= 760) setSide(false); }
$('#fab').onclick = newIdea;
$('#nameCancel').onclick = () => { nameDlg.hidden = true; };
$('#nameForm').onsubmit = ev => {
  ev.preventDefault();
  const title = nameIn.value.trim();
  if (!title) { nameIn.focus(); toast('Give it a name first, even a silly one.'); return; }
  const id = 'idea-' + uid8();
  const idea = {kind:'idea', id, title, color:null, cat:null, html:'', stickies:[], files:[], links:[], created:Date.now(), updated:Date.now()};
  ideas.set(id, idea); ideaStore.save(id, idea);
  nameDlg.hidden = true; syncBubbles(); renderCats(); kick();
  openEditor(id, true);
};

/* ---------- editor ---------- */
const editor = $('#editor'), eText = $('#eText'), eTitle = $('#eTitle'), ePage = $('#ePage');
let cur = null, saveT = null, placingColor = null, openSticky = null;
function openEditor(id, focusBody){
  cur = id; const i = ideas.get(id);
  eTitle.value = i.title || '';
  eText.innerHTML = sanitize(i.html || '');
  $('#delConfirm').hidden = true; $('#linkForm').hidden = true; $('#stickyOpen').hidden = true; endPlacing();
  renderColors(); renderStickies(); renderAttach(); renderTools();
  editor.hidden = false;
  setTimeout(() => (focusBody ? eText : eTitle).focus({preventScroll:true}), 40);
}
function closeEditor(){ if (!cur) return; flush(); editor.hidden = true; cur = null; syncBubbles(); renderCats(); kick(); }
function touch(){ const i = ideas.get(cur); if (!i) return; i.updated = Date.now(); clearTimeout(saveT); saveT = setTimeout(flush, 700); syncBubbles(); }
function flush(){ clearTimeout(saveT); saveT = null; const i = cur && ideas.get(cur); if (i) ideaStore.save(cur, i); }
eTitle.addEventListener('input', () => { ideas.get(cur).title = eTitle.value.trim() || 'Untitled'; touch(); });
eText.addEventListener('input', () => { ideas.get(cur).html = sanitize(eText.innerHTML); touch(); });
eText.addEventListener('paste', ev => { ev.preventDefault(); const t = (ev.clipboardData || window.clipboardData).getData('text/plain'); document.execCommand('insertText', false, t); });
$('#eClose').onclick = closeEditor;
editor.addEventListener('pointerdown', ev => { if (ev.target === editor) closeEditor(); });
document.addEventListener('keydown', ev => {
  if (ev.key !== 'Escape') return;
  if (!$('#stickyOpen').hidden) return closeSticky();
  if (placingColor) return endPlacing();
  if (!editor.hidden) return closeEditor();
  if (!nameDlg.hidden) nameDlg.hidden = true;
  if (!$('#themeDlg').hidden) $('#themeDlg').hidden = true;
});
function renderColors(){
  const i = ideas.get(cur), box = $('#eColors'); box.replaceChildren();
  const tc = ideaColor(i);
  const orb = $('#eOrb'); orb.textContent = 'Aa'; if (tc) orb.style.color = tc; else orb.style.removeProperty('color');
  box.append(el('span', {className:'note', textContent:'Title color', style:'margin-right:4px'}));
  for (const c of cats()) box.append(el('button', {className:'chip', 'aria-pressed': String(i.cat === c.id), onclick(){ i.cat = i.cat === c.id ? null : c.id; if (!i.cat) i.color = c.color; renderColors(); touch(); renderCats(); }}, el('span', {className:'dot', style:'--c:' + c.color}), c.name));
  box.append(el('span', {className:'sep'}));
  box.append(el('button', {className:'chip', 'aria-pressed': String(!i.cat && !i.color), title:'Theme text color', onclick(){ i.cat = null; i.color = null; renderColors(); touch(); renderCats(); }}, 'Default'));
  for (const col of TEXT_COLORS) box.append(el('button', {className:'sw', style:'--c:' + col, 'aria-label':'Text color ' + col, 'aria-pressed': String(!i.cat && i.color === col), onclick(){ i.cat = null; i.color = col; renderColors(); touch(); renderCats(); }}));
  const pick = el('input', {type:'color', value: i.color || '#0b3d91', 'aria-label':'Pick any text color'});
  pick.addEventListener('input', () => { i.cat = null; i.color = pick.value; orb.style.color = pick.value; touch(); });
  pick.addEventListener('change', () => { renderColors(); renderCats(); });
  box.append(el('span', {className:'customc', title:'Any color'}, pick));
}
/* toolbar */
function renderTools(){ try { $('#tUnder').classList.toggle('on', document.queryCommandState('underline')); } catch {} }
document.addEventListener('selectionchange', () => { if (cur) renderTools(); });
$('#tUnder').onmousedown = ev => ev.preventDefault();
$('#tUnder').onclick = () => { eText.focus(); document.execCommand('underline'); eText.dispatchEvent(new Event('input')); renderTools(); };
let savedRange = null;
$('#tSize').addEventListener('pointerdown', () => { const s = getSelection(); if (s.rangeCount && eText.contains(s.anchorNode)) savedRange = s.getRangeAt(0).cloneRange(); });
$('#tSize').addEventListener('change', ev => {
  eText.focus();
  if (savedRange) { const s = getSelection(); s.removeAllRanges(); s.addRange(savedRange); }
  document.execCommand('styleWithCSS', false, false);
  document.execCommand('fontSize', false, ev.target.value);
  eText.dispatchEvent(new Event('input'));
});
/* sticky notes */
const stickyPick = $('#stickyPick');
let lastStickyColor = STICKY_COLORS[0];
for (const c of STICKY_COLORS) stickyPick.append(el('button', {className:'sw', style:'--c:' + c, 'aria-label':'Sticky color', 'data-c':c, onclick(){ startPlacing(c); }}));
// One tap on "Sticky note" is enough: it starts placing right away in the last color; the swatches just change the color.
$('#tSticky').onclick = () => { if (placingColor) { endPlacing(); return; } startPlacing(lastStickyColor); };
function startPlacing(c){
  placingColor = lastStickyColor = c; stickyPick.hidden = false; $('#tSticky').classList.add('on');
  stickyPick.querySelectorAll('.sw').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.c === c)));
  ePage.classList.add('placing'); const h = $('#placeHint'); h.hidden = false; h.style.background = c; h.style.color = '#3a2c12';
}
function endPlacing(){ placingColor = null; stickyPick.hidden = true; $('#tSticky').classList.remove('on'); ePage.classList.remove('placing'); $('#placeHint').hidden = true; }
ePage.addEventListener('click', ev => {
  if (!placingColor || ev.target.closest('.sticky') || ev.target.closest('.place-hint')) return;
  const r = ePage.getBoundingClientRect();
  const x = clamp((ev.clientX - r.left - 37) / r.width, 0, Math.max(0, (r.width - 78) / r.width));
  const y = Math.max(0, ev.clientY - r.top - 37);
  const s = {id:'s' + uid8(), x, y, color:placingColor, text:'', rot: Math.round((Math.random() - .5) * 10)};
  ideas.get(cur).stickies.push(s); endPlacing(); renderStickies(); touch();
});
function scribble(s){
  const len = (s.text || '').trim().length;
  if (!len) return el('span', {className:'blank', textContent:'tap to write'});
  const lines = clamp(Math.ceil(len / 22), 1, 5);
  let seed = [...s.id].reduce((a, ch) => a * 31 + ch.charCodeAt(0) >>> 0, 7);
  const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg'); svg.setAttribute('viewBox', '0 0 100 100'); svg.setAttribute('preserveAspectRatio', 'none'); svg.setAttribute('aria-hidden', 'true');
  for (let l = 0; l < lines; l++) {
    const y = 12 + l * (78 / Math.max(1, lines - .5)) ;
    const endX = l === lines - 1 ? 40 + rnd() * 50 : 88 + rnd() * 10;
    let d = `M${4 + rnd()*6} ${y}`; let x = 6;
    while (x < endX) { const w = 6 + rnd() * 7; d += ` q${w/2} ${-(5 + rnd()*7)} ${w} ${rnd()*4 - 2}`; x += w; }
    const p = document.createElementNS(ns, 'path'); p.setAttribute('d', d); p.setAttribute('fill', 'none'); p.setAttribute('stroke', '#3a2c12'); p.setAttribute('stroke-opacity', '.62'); p.setAttribute('stroke-width', '3.6'); p.setAttribute('stroke-linecap', 'round'); p.setAttribute('vector-effect', 'non-scaling-stroke'); p.style.strokeWidth = '1.8px';
    svg.append(p);
  }
  return svg;
}
function stickyEl(s){
  const b = el('button', {className:'sticky', 'data-id':s.id, style:`left:${s.x * 100}%;top:${s.y}px;--c:${s.color};--r:${s.rot || 0}deg`, 'aria-label': s.text ? 'Sticky note: ' + s.text.slice(0, 60) : 'Empty sticky note'});
  b.append(scribble(s));
  b.onclick = ev => { ev.stopPropagation(); if (!placingColor) openStickyNote(s.id); };
  return b;
}
function renderStickies(){ const box = $('#eStickies'); box.replaceChildren(...(ideas.get(cur).stickies || []).map(stickyEl)); }
function openStickyNote(sid){
  const s = ideas.get(cur).stickies.find(x => x.id === sid); if (!s) return;
  openSticky = sid; $('#bigNote').style.setProperty('--c', s.color);
  $('#bigText').value = s.text || ''; $('#stickyOpen').hidden = false; setTimeout(() => $('#bigText').focus(), 30);
}
function closeSticky(){
  if (!openSticky) return; const s = ideas.get(cur).stickies.find(x => x.id === openSticky);
  if (s) { const t = $('#bigText').value; if (t !== s.text) { s.text = t; touch(); } }
  $('#stickyOpen').hidden = true; openSticky = null; renderStickies();
}
$('#bigDone').onclick = closeSticky;
$('#stickyOpen').addEventListener('pointerdown', ev => { if (ev.target.id === 'stickyOpen') closeSticky(); });
$('#bigCrumple').onclick = () => {
  const sid = openSticky; $('#stickyOpen').hidden = true; openSticky = null;
  const node = document.querySelector(`.sticky[data-id="${sid}"]`);
  const finish = () => { const i = ideas.get(cur); i.stickies = i.stickies.filter(x => x.id !== sid); renderStickies(); touch(); };
  if (!node) return finish();
  node.classList.add('crumple');
  node.addEventListener('animationend', ev => { if (ev.animationName === 'crumple') finish(); });
  setTimeout(() => { if (node.isConnected) finish(); }, 1200);
};
/* files + links */
const ICON_FILE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M6 3h8l5 5v13H6z"/><path d="M14 3v5h5"/></svg>';
const ICON_PDF = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M6 3h8l5 5v13H6z"/><path d="M14 3v5h5"/><path d="M9 14h6M9 17h4"/></svg>';
const ICON_IMG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-9 9"/></svg>';
const ICON_CLOUD = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M7 18h11a4 4 0 0 0 .5-8 6 6 0 0 0-11.3-1.5A4.8 4.8 0 0 0 7 18z"/></svg>';
const ICON_X = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M7 7l10 10M17 7L7 17"/></svg>';
const svgIcon = s => { const t = document.createElement('template'); t.innerHTML = s; return t.content.firstChild; };
const safeUrl = u => typeof u === 'string' && (/^https:\/\//i.test(u) || u.startsWith('/_blob/')) ? u : null;
function renderAttach(){
  const i = ideas.get(cur), box = $('#eAttach'); box.replaceChildren();
  const all = [...(i.files || []).map(f => ({...f, t:'file'})), ...(i.links || []).map(l => ({...l, t:'link'}))];
  if (!all.length) { box.append(el('span', {className:'empty', textContent:'No files yet. Attach PDFs or pictures, or add OneDrive links for slides and documents.'})); return; }
  for (const a of all) {
    const url = safeUrl(a.url);
    const icon = a.t === 'link' ? ICON_CLOUD : (a.type || '').includes('pdf') ? ICON_PDF : (a.type || '').startsWith('image') ? ICON_IMG : ICON_FILE;
    const link = el('a', {href: url || '#', target:'_blank', rel:'noopener noreferrer', title: a.t === 'link' ? 'Opens in OneDrive' : 'Open file'}, svgIcon(icon), el('span', {textContent: a.name || 'File'}));
    const x = el('button', {className:'x', 'aria-label':'Remove ' + (a.name || 'file'), onclick(){ removeAttach(a); }}, svgIcon(ICON_X));
    box.append(el('span', {className:'att'}, link, x));
  }
}
async function removeAttach(a){
  const i = ideas.get(cur);
  if (a.t === 'link') i.links = i.links.filter(l => l.id !== a.id);
  else { i.files = i.files.filter(f => f.id !== a.id); if (assets && a.assetId) assets.delete(a.assetId).catch(() => {}); }
  renderAttach(); touch();
}
$('#tFile').onclick = () => { if (!assets) { toast(store?.kind === 'local' ? 'Set up the online part (see the guide) to attach files. OneDrive links still work.' : "Files can't be added right now. OneDrive links still work."); return; } $('#fileIn').click(); };
$('#fileIn').addEventListener('change', async ev => {
  const files = [...ev.target.files]; ev.target.value = '';
  const id = cur;
  for (const f of files) {
    if (f.size > 20 * 1024 * 1024) { toast(`${f.name} is over 20 MB. Put it in OneDrive and add the link instead.`); continue; }
    toast('Uploading ' + f.name + '…');
    try {
      const r = await assets.upload(f);
      const i = ideas.get(id); if (!i) continue;
      i.files.push({id:'f' + uid8(), assetId:r.id, url:r.url, name:f.name, type:r.contentType || f.type});
      if (cur === id) renderAttach();
      cur === id ? touch() : ideaStore.save(id, i);
      toast('Added ' + f.name);
    } catch (e) {
      toast(`Couldn't add ${f.name}. Check your connection and try again.`);
    }
  }
});
$('#tLink').onclick = () => { const f = $('#linkForm'); f.hidden = !f.hidden; if (!f.hidden) { $('#linkName').value = ''; $('#linkUrl').value = ''; $('#linkUrl').focus(); } };
$('#linkCancel').onclick = () => { $('#linkForm').hidden = true; };
$('#linkForm').onsubmit = ev => {
  ev.preventDefault();
  let url = $('#linkUrl').value.trim();
  if (/^[\w.-]+\.[a-z]{2,}\//i.test(url)) url = 'https://' + url;
  if (!/^https:\/\//i.test(url)) { toast('Paste the full share link, starting with https://'); return; }
  let name = $('#linkName').value.trim();
  if (!name) { try { name = new URL(url).hostname.replace(/^www\./, ''); } catch { name = 'Link'; } }
  ideas.get(cur).links.push({id:'l' + uid8(), name, url});
  $('#linkForm').hidden = true; renderAttach(); touch();
};
/* delete */
$('#eDelete').onclick = () => { $('#delConfirm').hidden = false; };
$('#delNo').onclick = () => { $('#delConfirm').hidden = true; };
$('#delYes').onclick = () => {
  const id = cur, i = ideas.get(id);
  clearTimeout(saveT); editor.hidden = true; cur = null;
  if (assets) for (const f of i.files || []) if (f.assetId) assets.delete(f.assetId).catch(() => {});
  const b = bodies.get(id);
  const gone = () => { ideas.delete(id); ideaStore.remove(id); syncBubbles(); renderCats(); kick(); };
  if (b) { b.el.classList.add('pop'); setTimeout(gone, 380); } else gone();
};

/* ---------- theme dialog ---------- */
const themeDlg = $('#themeDlg');
$('#themeBtn').onclick = () => { renderThemeDlg(); themeDlg.hidden = false; };
$('#themeClose').onclick = () => { themeDlg.hidden = true; };
themeDlg.addEventListener('pointerdown', ev => { if (ev.target === themeDlg) themeDlg.hidden = true; });
function renderThemeDlg(){
  const list = $('#themeList'); list.replaceChildren();
    for (const t of THEMES) {
    const v = t.id === 'auto' ? {bg1:'#3db4ff', bg2:'#f0fcff', bg3:'#8ee83c', bub:'#6fd8ff'} : t.id === 'custom' ? settings.custom : t;
    const pv = el('span', {className:'pv', style:`display:block;background:linear-gradient(180deg,${v.bg1},${v.bg2} 60%,${v.bg3 || v.bg2})`});
    const bb = settings.bubble || v.bub || '#8fdcff'; [[14,12,22],[52,22,15],[76,8,10]].forEach(([l, tp, s]) => pv.append(el('i', {style:`left:${l}%;top:${tp}px;width:${s*1.6}px;height:${s*1.6}px;background:radial-gradient(ellipse 60% 35% at 50% 20%,#fffe,#fff0 70%),radial-gradient(circle,#fff0 55%,${bb} 92%,#fff 100%);box-shadow:inset 0 0 0 1px #fff8`})));
    list.append(el('button', {className:'th', 'aria-pressed': String(settings.themeId === t.id), onclick(){ settings.themeId = t.id; applyTheme(); saveSettings(); renderThemeDlg(); }}, pv, el('span', {className:'nm', textContent:t.name})));
  }
  const map = {cBg1:'bg1', cBg2:'bg2', cBg3:'bg3', cInk:'ink', cAcc:'accent', cBub:'bub'};
  for (const [inp, key] of Object.entries(map)) {
    const n = $('#' + inp); n.value = settings.custom[key] || '#8fdcff';
    n.oninput = () => { settings.custom[key] = n.value; settings.themeId = 'custom'; applyTheme(); };
    n.onchange = () => { saveSettings(); renderThemeDlg(); };
  }
  for (const [sw, key] of [['#swClouds', 'clouds'], ['#swSun', 'sun']]) {
    const b = $(sw); b.setAttribute('aria-checked', String(settings[key] !== false));
    b.onclick = () => { settings[key] = settings[key] === false; applySky(); saveSettings(); renderThemeDlg(); };
  }
  const bp = $('#bubPick'); bp.replaceChildren();
  bp.append(el('button', {className:'chip', 'aria-pressed': String(!settings.bubble), onclick(){ settings.bubble = null; applyTheme(); saveSettings(); renderThemeDlg(); }}, 'Theme default'));
  for (const c of BUB_TINTS) bp.append(el('button', {className:'sw', style:'--c:' + c, 'aria-label':'Bubble color ' + c, 'aria-pressed': String(settings.bubble === c), onclick(){ settings.bubble = c; applyTheme(); saveSettings(); renderThemeDlg(); }}));
  const any = el('input', {type:'color', value: settings.bubble || '#8fdcff', 'aria-label':'Pick any bubble color'});
  any.addEventListener('input', () => { settings.bubble = any.value; applyTheme(); });
  any.addEventListener('change', () => { saveSettings(); renderThemeDlg(); });
  bp.append(el('span', {className:'customc', title:'Any color'}, any));
  const ce = $('#catEdit'); ce.replaceChildren();
  for (const c of settings.categories) {
    const col = el('input', {type:'color', value:c.color, 'aria-label':'Color for ' + c.name});
    col.oninput = () => { c.color = col.value; syncBubbles(); renderCats(); };
    col.onchange = saveSettings;
    const nm = el('input', {className:'field', value:c.name, maxLength:24, 'aria-label':'Category name'});
    nm.oninput = () => { c.name = nm.value.trim() || 'Untitled'; renderCats(); };
    nm.onchange = saveSettings;
    const del = el('button', {className:'iconbtn', 'aria-label':'Delete category ' + c.name, onclick(){
      settings.categories = settings.categories.filter(x => x !== c);
      for (const [id, i] of ideas) if (i.cat === c.id) { i.cat = null; i.color = c.color; ideaStore.save(id, i); }
      if (filterCat === c.id) filterCat = null;
      saveSettings(); renderThemeDlg(); renderCats(); syncBubbles(); }}, svgIcon(ICON_X));
    ce.append(el('div', {className:'r'}, col, nm, del));
  }
}
$('#catAdd').onclick = () => { if (settings.categories.length >= 12) { toast('12 categories is the most.'); return; } settings.categories.push({id:'c-' + uid8(), name:'New category', color:TEXT_COLORS[settings.categories.length % 7]}); saveSettings(); renderThemeDlg(); renderCats(); };

/* ---------- data in ---------- */
function onPrivate(docs, meta){ lastPrivateDocs = docs; onData(docs, meta, !currentFoam); if (!ideaStoreChosen && settings?.currentFoam && foams.has(settings.currentFoam) && !currentFoam) { ideaStoreChosen = true; switchFoam(settings.currentFoam, true); } }
function onData(docs, meta, useIdeas = true){
  const firstLoad = !loaded;
  let gotSettings = false;
  const seen = new Set();
  for (const d of docs) {
    if (!useIdeas && d.id !== 'settings') continue;
    if (d.id === 'settings') {
      gotSettings = true;
      const s = {...defaultSettings(), ...JSON.parse(JSON.stringify(d))}; delete s.id; // store data arrives frozen: work on a copy
      if (!Array.isArray(s.categories)) s.categories = DEFAULT_CATS.map(c => ({...c}));
      const MAP = {'#5b8def':'#0b3d91','#f2a541':'#e65100','#e86a92':'#ad1457','#59c9a5':'#00796b'}; // v1 light fills -> readable text colors
      s.categories = s.categories.map(c => OLD_BUBBLE.has(c.color) ? {...c, color: MAP[c.color] || '#0b3d91'} : c);
      if (themeDlg.hidden) settings = s; else if (!settings) settings = s;
    } else if (d.id.startsWith('idea-')) {
      seen.add(d.id);
      if (d.id === cur) continue; // the open idea is edited here; keep local copy
      const {id, ...body} = JSON.parse(JSON.stringify(d)); // store data arrives frozen: copy so stickies/files/links can be edited
      ideas.set(id, {stickies:[], files:[], links:[], ...body, id});
    }
  }
  if (useIdeas && meta && !meta.fromCache) for (const id of [...ideas.keys()]) if (!seen.has(id) && id !== cur && !pendingNew(id)) ideas.delete(id);
  if (!settings) settings = defaultSettings();
  if (!gotSettings && meta && !meta.fromCache && firstLoad) saveSettings();
  if (useIdeas) { if (meta && !meta.fromCache) { loaded = true; clearTimeout(loadT); status(''); } else if (docs.length) { loaded = true; } }
  else if (firstLoad && settings.currentFoam && !currentFoam && foams.size === 0) { /* wait for foam list */ }
  applyTheme(); renderFloat(); renderCats(); syncBubbles(); kick();
}
function onShared(docs, meta){ if (!currentFoam) return; onData(docs.filter(d => d.id.startsWith('idea-')), meta, true); }
const pendingNew = id => { const i = ideas.get(id); return i && Date.now() - (i.created || 0) < 8000; };
let loadT;

/* ---------- shared foams ----------
   A shared foam is a row in "foams"; its people are in "foam_members" and its ideas in "ideas" (foam_id = the foam).
   You get in with the 6-letter code. The database rules (supabase/setup.sql) keep everything else private. */
const ICON_PRIV = '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';
const ICON_SHARED = '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="9" cy="9" r="3.2"/><circle cx="17" cy="10" r="2.6"/><path d="M3 20c.6-3.4 3-5 6-5s5.4 1.6 6 5M15 15.3c2.6-.3 5 1 5.6 4.7"/></svg>';
const ICON_INFO = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/></svg>';
const newCode = () => { const A = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; let c = ''; for (let n = 0; n < 6; n++) c += A[Math.floor(Math.random() * A.length)]; return c; };
function renderFoams(){
  const box = $('#foamList'); box.replaceChildren();
  const row = (id, name, icon, sub) => {
    const r = el('div', {className:'foam' + (currentFoam === id ? ' on' : '')});
    r.append(el('button', {className:'go', title: name, onclick(){ switchFoam(id); }}, svgIcon(icon), el('span', {textContent: name + (sub ? ' · ' + sub : '')})));
    if (id) r.append(el('button', {className:'info', 'aria-label':'About ' + name, onclick(){ showFoamInfo(id); }}, svgIcon(ICON_INFO)));
    box.append(r);
  };
  row(null, 'My foam', ICON_PRIV, 'private');
  for (const [id, f] of [...foams].sort((a, b) => (a[1].name || '').localeCompare(b[1].name || ''))) row(id, f.name || 'Shared foam', ICON_SHARED, (f.members || []).length + '');
  $('#foamLabel').textContent = currentFoam ? '· ' + (foams.get(currentFoam)?.name || 'Shared') : '';
}
function switchFoam(id, quiet){
  if (id === currentFoam && ideaStore) return;
  if (cur) closeEditor();
  if (foamUnsub) { try { foamUnsub(); } catch {} foamUnsub = null; }
  currentFoam = id; ideas.clear(); for (const b of bodies.values()) b.el.remove(); bodies.clear(); loaded = false; filterCat = null;
  if (!id) { ideaStore = store; onData(lastPrivateDocs, {fromCache:false}, true); }
  else {
    ideaStore = makeCloudStore(id);
    foamUnsub = ideaStore.subscribe(onShared, () => toast("Couldn't load that foam."));
    setTimeout(() => { if (currentFoam === id && !loaded) { loaded = true; syncBubbles(); } }, 2500);
  }
  if (!quiet && settings && settings.currentFoam !== id) { settings.currentFoam = id; saveSettings(); }
  checkWrite(); renderFoams(); syncBubbles(); kick();
  if (innerWidth <= 760) setSide(false);
}
async function checkWrite(){
  canWriteShared = true;
    $('#roBanner').hidden = !(currentFoam && !canWriteShared);
}
let ideaStoreChosen = false;
const foamDlg = $('#foamDlg'), foamCard = $('#foamCard');
foamDlg.addEventListener('pointerdown', ev => { if (ev.target === foamDlg) foamDlg.hidden = true; });
function foamDialog(...kids){ foamCard.replaceChildren(...kids); foamDlg.hidden = false; const f = foamCard.querySelector('input'); if (f) setTimeout(() => f.focus(), 30); }
const closeBtn = () => el('button', {type:'button', className:'btn ghost', textContent:'Close', onclick(){ foamDlg.hidden = true; }});
$('#foamNew').onclick = () => {
  const inp = el('input', {className:'field', id:'foamName', maxLength:40, placeholder:'e.g. Science fair team', autocomplete:'off'});
  const form = el('form', {}, el('h2', {textContent:'New shared foam'}), el('p', {className:'sub', textContent:'Everyone you invite can add and edit ideas in it.'}),
    el('label', {className:'sr', htmlFor:'foamName', textContent:'Foam name'}), inp,
    el('div', {className:'actions'}, closeBtn(), el('button', {className:'btn primary', textContent:'Create'})));
  form.onsubmit = async ev => {
    ev.preventDefault(); const name = inp.value.trim(); if (!name) { inp.focus(); return; }
    const id = 'f' + uid8();
    const {data:code, error} = await SB.rpc('create_foam', {p_id:id, p_name:name.slice(0, 60)});
    if (error) { toast("Couldn't create the foam. Try again."); return; }
    foams.set(id, {id, name, code, members:[UID], owner:UID}); switchFoam(id); showFoamInfo(id, true);
  };
  foamDialog(form);
};
$('#foamJoin').onclick = () => {
  const inp = el('input', {className:'field', id:'foamCode', maxLength:6, placeholder:'ABC123', autocomplete:'off', style:'text-transform:uppercase;letter-spacing:.2em;font-size:22px;text-align:center'});
  const form = el('form', {}, el('h2', {textContent:'Join a shared foam'}), el('p', {className:'sub', textContent:'Type the 6-letter code your friend sent you.'}),
    el('label', {className:'sr', htmlFor:'foamCode', textContent:'Join code'}), inp,
    el('div', {className:'actions'}, closeBtn(), el('button', {className:'btn primary', textContent:'Join'})));
  form.onsubmit = async ev => {
    ev.preventDefault(); const code = inp.value.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (code.length !== 6) { toast('Codes have 6 letters and numbers.'); return; }
    try {
      const {data:fid, error} = await SB.rpc('join_foam', {p_code:code});
      if (error) throw error;
      if (!fid) { toast("No foam has that code. Check it with your friend."); return; }
      await refreshFoams();
      const f = foams.get(fid) || {name:'the foam'};
      foamDlg.hidden = true; switchFoam(fid); toast('Joined ' + (f.name || 'the foam') + '!');
    } catch (e) { toast("Couldn't join right now. Try again."); }
  };
  foamDialog(form);
};
async function showFoamInfo(id, justMade){
  const f = foams.get(id); if (!f) return;
  const fresh = (await fetchFoamList().catch(() => [])).find(x => x.id === id) || f;
  const code = fresh.code || '······';
  const copy = el('button', {className:'btn', textContent:'Copy', onclick(){ navigator.clipboard?.writeText(code).then(() => toast('Code copied'), () => toast('Select the code and copy it')); }});
  const mem = el('div', {className:'members'});
  const ids = fresh.members || [];
  try { const ps = await profileNames(ids); for (const m of ids) mem.append(el('span', {textContent: (m === UID ? 'You' : (ps[m] || 'Someone')) + (m === fresh.owner ? ' (owner)' : '')})); }
  catch { for (const m of ids) mem.append(el('span', {textContent: m === UID ? 'You' : 'Someone'})); }
  const isOwner = fresh.owner === UID;
  const confirmRow = el('div', {className:'actions', hidden:true});
  const leave = el('button', {className:'btn danger', textContent: isOwner ? 'Delete foam' : 'Leave foam', onclick(){ confirmRow.hidden = false; leave.hidden = true; }});
  confirmRow.append(el('span', {className:'note', textContent: isOwner ? 'Delete it for everyone, with all its ideas?' : 'Leave this foam? You can rejoin with the code.', style:'flex:1;align-self:center'}),
    el('button', {className:'btn', textContent:'Cancel', onclick(){ confirmRow.hidden = true; leave.hidden = false; }}),
    el('button', {className:'btn danger', textContent: isOwner ? 'Delete' : 'Leave', async onclick(){
      try {
        if (isOwner) {
          const {data:all} = await SB.from('ideas').select('data').eq('foam_id', id);
          for (const d of all || []) for (const fl of d.data?.files || []) if (assets && fl.assetId) assets.delete(fl.assetId).catch(() => {});
          const {error} = await SB.from('foams').delete().eq('id', id); if (error) throw error;
        } else { const {error} = await SB.from('foam_members').delete().eq('foam_id', id).eq('user_id', UID); if (error) throw error; }
        foams.delete(id); foamDlg.hidden = true; if (currentFoam === id) switchFoam(null); renderFoams();
      } catch { toast("Couldn't do that right now. Try again."); }
    }}));
  foamDialog(
    el('div', {className:'row'}, el('h2', {textContent: justMade ? 'Invite people to ' + (fresh.name || 'your foam') : (fresh.name || 'Shared foam')}), el('button', {className:'iconbtn', 'aria-label':'Close', onclick(){ foamDlg.hidden = true; }}, svgIcon(ICON_X))),
    el('p', {className:'sub', textContent:'To bring a friend in:'}),
    el('ol', {className:'steps'},
      el('li', {textContent:'Send them the Brainfoam link. They make their own account.'}),
      el('li', {textContent:'Send them this code. They tap "Join with code" and type it.'})),
    el('div', {className:'codebox'}, el('b', {textContent: code}), copy),
    el('h3', {className:'note', textContent:'In this foam', style:'margin:0;font-weight:700'}), mem,
    el('p', {className:'note', textContent:'Only people who join with the code can see this foam. Your private foam stays only yours.'}),
    el('div', {className:'actions'}, leave), confirmRow);
}

/* ---------- boot ---------- */
async function boot(){
  settings = defaultSettings(); renderFloat(); renderCats(); kick();
  setupInstall();
  if (SB) {
    let session = null;
    try { session = (await SB.auth.getSession()).data.session; } catch {}
    if (!session) session = await askLogin();
    UID = session.user.id;
    USERNAME = session.user.user_metadata?.username || (session.user.email || '').split('@')[0];
    SB.auth.onAuthStateChange((ev, s) => { if (ev === 'SIGNED_OUT' || (s && s.user.id !== UID)) location.reload(); });
    loadT = setTimeout(() => status("Can't reach your ideas yet. Check your connection."), 10000);
    assets = makeAssets();
    store = makeCloudStore(null);
    ideaStore = store;
    $('#foamSec').hidden = false; renderFoams(); watchFoams();
    $('#acctNote').textContent = 'Signed in as ' + USERNAME + '. Your own foam is private and syncs to every device you sign in on.';
    $('#logoutBtn').hidden = false;
    $('#logoutBtn').onclick = async () => { $('#logoutBtn').disabled = true; try { await SB.auth.signOut(); } catch {} try { localStorage.removeItem('brainfoam-auth'); } catch {} location.reload(); };
  } else {
    store = makeLocalStore(); ideaStore = store;
    $('#acctNote').textContent = 'The online part is not set up yet, so ideas are saved only in this browser. Follow the guide to add Supabase for sign-in and syncing.';
    if (CONFIG_PROBLEM) { $('#acctNote').textContent = 'Sign-in is off: ' + CONFIG_PROBLEM + ' Until then, ideas are saved only in this browser.'; setTimeout(() => toast(CONFIG_PROBLEM), 1500); setSide(true); }
  }
  store.subscribe(onPrivate, () => { clearTimeout(loadT); status("Couldn't load your ideas. Reload to try again."); });
}
boot();
})();
