import { createStore } from 'crm-store';
import * as L from './logic.js';

const $ = s => document.querySelector(s), root = $('#app');
// h('div.clasa', {atribute}, ...copii): textul intră mereu ca text, niciodată ca HTML.
function h(tag, a, ...kids) {
  const [t, ...cls] = tag.split('.'), e = document.createElement(t);
  if (cls.length) e.className = cls.join(' ');
  if (a != null && a !== false && (typeof a !== 'object' || a.nodeType || Array.isArray(a))) { kids.unshift(a); a = null; }
  for (const [k, v] of Object.entries(a || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'value') e.value = v; else if (k === 'checked') e.checked = v; else if (k === 'html') e.innerHTML = v; else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...kids.flat(3).filter(k => k != null && k !== false && k !== '').map(k => k.nodeType ? k : String(k)));
  return e;
}
const icon = (d, w = 22) => h('span', { 'aria-hidden': 'true', style: 'display:inline-flex', html: `<svg width="${w}" height="${w}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>` });
const LENS = 'M11 4a7 7 0 100 14 7 7 0 000-14zM16.2 16.2L21 21', BACK = 'M15 5l-7 7 7 7';
let tt; function toast(m, undo) {
  const t = $('#toast'); (dlg || document.body).append(t);
  t.replaceChildren(m, ...(undo ? [h('button', { type: 'button', onclick: () => { t.classList.remove('on'); undo(); } }, 'Anulează')] : []));
  t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), undo ? 7000 : 3500);
}
const ERR = [[/permission/, 'Nu ai voie să faci modificarea asta.'], [/popup-closed|cancelled-popup/, 'Ai închis fereastra de login. Încearcă din nou.'], [/popup-blocked/, 'Browserul a blocat fereastra de login. Permite ferestrele pop-up și încearcă din nou.'], [/unauthorized-domain/, 'Domeniul nu e adăugat în Firebase, la Authorized domains.']];
const explain = e => ERR.find(([r]) => r.test(e?.code || e?.message || ''))?.[1] || 'Nu s-a salvat. Verifică internetul și încearcă din nou.';
async function run(btn, fn, ok) {
  if (btn.disabled) return false; btn.disabled = true;
  try { await fn(); if (ok) toast(ok); return true; } catch (e) { console.error(e); toast(explain(e)); return false; } finally { btn.disabled = false; }
}
const opt = (v, t, sel) => h('option', { value: v, selected: v === sel }, t);
const lab = (t, el) => h('label.f', t, el);
// Ștergerea cere a doua apăsare.
const sure = (text, ask, fn, cls = 'button.link.stop') => h(cls, { type: 'button', onclick: e => { const b = e.currentTarget; if (b.dataset.sure) fn(b); else { b.dataset.sure = 1; b.textContent = ask; } } }, text);

const PLURAL = [['nou', 'Noi'], ['contactat', 'Contactate'], ['discutie', 'În discuție'], ['client', 'Clienți']];
// În previzualizări adresa nu se poate schimba, dar butonul Înapoi trebuie să meargă.
const nav = (how, state, url) => { try { history[how](state, '', url); } catch { history[how](state, ''); } };
const store = createStore();
const F0 = { q: '', stage: '', city: '', vertical: '', owner: '' };
const S = { user: null, me: null, companies: [], members: [], deals: [], pricing: null, ready: {}, tab: 'azi', f: { ...F0 }, limit: 50, allTasks: false };
let offs = [], dlg = null, pending = false, busy = false, lastInfo = '';
const isAdmin = () => S.user?.email === L.OWNER || !!(S.me?.active && S.me.role === 'admin');
const nameOf = e => !e ? '' : S.members.find(m => m.id === e)?.name || (e === L.OWNER ? 'Bogdan' : e.split('@')[0]);
const team = () => [...new Set([L.OWNER, ...S.members.filter(m => m.active).map(m => m.id)])];
const find = id => S.companies.find(c => c.id === id);
const stamp = () => ({ updatedAt: L.nowIso(), updatedBy: S.user.email });
const act = (type, text, at = L.nowIso()) => ({ id: L.hash(at + type + text + S.user.email + Math.random()), type, text, at, by: S.user.email });
const many = (n, one, more) => n === 1 ? '1 ' + one : `${n} ${n % 100 === 0 && n || n % 100 > 19 ? 'de ' : ''}${more}`;

function loginView(msg, wrong) {
  root.replaceChildren(h('main.login', h('img', { src: 'mark.png', alt: 'PeakLogic Digital', width: 150, height: 160 }), h('h1', 'PeakLogic CRM'),
    h('p.mute', { role: msg ? 'alert' : null }, msg || 'Intră cu contul de Google pe care i l-ai dat lui Bogdan.'),
    store && !wrong && h('button.btn.pri.full', { onclick: e => run(e.currentTarget, () => store.login()) }, 'Intră cu Google'),
    wrong && h('button.btn.full', { onclick: () => store.logout() }, 'Încearcă alt cont')));
}
function stop() { offs.forEach(f => f()); offs = []; if (dlg) { dlg.dirty = false; kill(); } Object.assign(S, { companies: [], members: [], deals: [], pricing: null, ready: {}, me: null }); }
function start(user) {
  stop(); S.user = user; if (!user) return loginView();
  root.replaceChildren(h('p.boot', 'Se încarcă firmele…'));
  const denied = e => { console.error(e); if (/permission/.test(e.code || '')) { stop(); loginView(`Contul ${user.email} nu are acces. Trimite-i lui Bogdan adresa asta ca să te adauge.`, true); } else toast(explain(e)); };
  let off = null, mode = ''; offs.push(() => off?.());
  offs.push(store.watch('members', null, r => {
    S.members = r; S.me = r.find(m => m.id === user.email); S.ready.members = true;
    const m = isAdmin() ? 'all' : 'mine';
    if (m !== mode) { off?.(); mode = m; off = store.watch('deals', m === 'all' ? null : user.email, d => { S.deals = d; refresh(); }, denied); }
    refresh();
  }, denied));
  offs.push(store.watch('settings', null, r => { S.pricing = r.find(x => x.id === 'pricing') || null; L.setPricing(S.pricing); refresh(); }, denied));
  offs.push(store.watch('companies', null, r => { S.companies = r.sort((a, b) => a.name.localeCompare(b.name, 'ro')); S.ready.companies = true; refresh(); }, denied));
}
function refresh() {
  if (!S.ready.members || !S.ready.companies) return;
  if (!$('header.top')) { shell(); const [, t, id] = location.hash.match(/^#(\w+)(?:\/(.+))?$/) || []; if (TABS[t]) S.tab = t; draw(true); if (t === 'firma' && find(id)) { nav('replaceState', null, '#' + S.tab); openCompany(id); } return; }
  if (dlg) { pending = true; dlg.sync?.(); return; }
  draw();
}

const TABS = { azi: ['Azi', vToday], firme: ['Firme', vCompanies], comisioane: ['Comisioane', vDeals], cont: ['', vTeam] };
function shell() {
  root.replaceChildren(h('a.skip', { href: '#main', onclick: e => { e.preventDefault(); $('main').focus(); } }, 'Sari la conținut'),
    h('header.top', h('div.brand', { translate: 'no' }, h('img', { src: 'mark.png', alt: '', width: 150, height: 160 }), 'PeakLogic'),
      h('nav.tabs', { 'aria-label': 'Secțiuni' }, ['azi', 'firme', 'comisioane'].map(k => h('button', { 'data-t': k, onclick: () => go(k) }, TABS[k][0]))),
      h('button.me', { 'data-t': 'cont', onclick: () => go('cont') }, isAdmin() ? 'Echipă' : 'Cont')), h('main', { id: 'main', tabindex: -1 }));
}
function go(t, f) { S.tab = t; if (f) S.f = { ...F0, ...f }; S.limit = 50; nav('replaceState', null, '#' + t); draw(true); scrollTo(0, 0); }
function draw(force) {
  document.querySelectorAll('header.top [data-t]').forEach(b => b.dataset.t === S.tab ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  const m = $('main'), ae = document.activeElement;
  if (!force && S.tab === 'firme') return results(); // nu deranjăm pe cine scrie în căutare
  if (!force && S.tab === 'cont' && (busy || m.contains(ae) && /INPUT|SELECT/.test(ae.tagName))) return;
  m.replaceChildren(...TABS[S.tab][1]().filter(Boolean));
  if (S.tab === 'firme') results();
}

const place = c => [c.vertical, c.city].filter(Boolean).join(', ');
function status(c) { // ce scrie în dreapta firmei
  const own = L.heldBy(c);
  if (c.dnc) return ['stop', 'Nu contacta'];
  if (c.stage === 'nou') return ['nou', own ? 'Rezervată' : 'Liberă', own && nameOf(own)];
  return [c.stage, L.STAGE[c.stage], c.lastContact && L.fmt(c.lastContact)];
}
function row(c) { const [k, t, s] = status(c); return h('button.row', { onclick: () => openCompany(c.id) }, h('span.n', c.name), h('span.d', place(c)), h('span.r.st-' + k, t, s && h('small', s))); }
function taskRow(c) {
  const t = L.today(), d = c.nextDate, late = d <= t;
  return h('button.row.task', { onclick: () => openCompany(c.id) }, h(late ? 'span.day.late' : 'span.day', d === t ? h('span', h('b', { style: 'font-size:17px' }, 'Azi')) : [h('b.num', +d.slice(8)), h('span', L.MON[+d.slice(5, 7) - 1])]),
    h('span.n', c.name), h('span.d', (d < t ? 'Întârziat. ' : '') + (c.nextAction || 'De revenit')));
}
const count = k => S.companies.filter(c => !c.dnc && c.stage === k).length;

function vToday() {
  const mine = c => isAdmin() || L.heldBy(c) === S.user.email;
  const T = S.companies.filter(c => !c.dnc && c.nextDate && mine(c)).sort((a, b) => a.nextDate.localeCompare(b.nextDate)), show = S.allTasks ? T : T.slice(0, 6);
  return [h('section.sec', h('h1', 'Ai o firmă în minte?'), h('p.mute', 'Vezi întâi dacă a contactat-o cineva.'), h('button.find', { onclick: () => { go('firme', {}); $('#q').focus(); } }, icon(LENS), 'Caută nume, telefon sau email')),
    S.companies.length === 0 && isAdmin() && h('div.say.warn', 'Lista e goală. Intră la Echipă și importă firmele.'),
    h('section.sec', h('h2', 'De făcut'), show.length ? h('div.rows', show.map(taskRow)) : h('p.none', 'Nimic programat. Când notezi o discuție, alegi și când revii.'), T.length > show.length && h('button.btn', { onclick: () => { S.allTasks = true; draw(true); } }, `Arată toate (${T.length})`)),
    h('section.sec', h('h2', 'Unde sunt firmele'), h('div.climb',
      h('div', { 'aria-hidden': 'true', html: '<svg viewBox="0 0 400 84" preserveAspectRatio="none" fill="none" stroke-width="12" stroke-linecap="round"><g vector-effect="non-scaling-stroke"><path vector-effect="non-scaling-stroke" stroke="#0482C3" d="M250 44C290 44 300 12 350 12"/><path vector-effect="non-scaling-stroke" stroke="#2561E7" d="M150 62C200 62 200 44 250 44"/><path vector-effect="non-scaling-stroke" stroke="#0D172A" d="M12 74C80 74 90 62 150 62"/></g></svg>' }), h('div.top', { 'aria-hidden': 'true' }),
      h('ol', PLURAL.map(([k, t]) => h('li', h('button', { onclick: () => go('firme', { stage: k }) }, h('b.num', count(k)), h('span', t)))))))];
}

const uniq = k => [...new Set(S.companies.map(c => c[k]).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ro'));
const inStage = (c, s) => !s || (s === 'stop' ? c.dnc : !c.dnc && c.stage === s);
function vCompanies() {
  const f = S.f, q = h('input', { id: 'q', type: 'search', name: 'cauta', autocomplete: 'off', spellcheck: 'false', enterkeyhint: 'search', placeholder: 'Nume, telefon sau email', 'aria-label': 'Caută o firmă', value: f.q, oninput: e => { f.q = e.target.value; S.limit = 50; results(); } });
  const sel = (k, t, all, o) => lab(t, h('select', { onchange: e => { f[k] = e.target.value; results(); } }, opt('', all, f[k]), o.map(([v, x]) => opt(v, x, f[k]))));
  return [h('section.sec', h('div.head', h('h1', 'Firme'), h('button.btn.pri', { onclick: () => editCompany() }, 'Adaugă firmă')), h('div.find', icon(LENS), q),
    h('div.chips', { role: 'group', 'aria-label': 'Etapa' }, [['', 'Toate'], ...PLURAL, ['stop', 'Nu contacta']].map(([k, t]) => h('button.chip', { 'data-s': k, onclick: () => { f.stage = k; S.limit = 50; results(); } }, t))),
    h('details', { open: !!(f.city || f.vertical || f.owner) }, h('summary', 'Alege orașul, domeniul sau colegul'), h('div.sec', sel('city', 'Oraș', 'Toate orașele', uniq('city').map(x => [x, x])), sel('vertical', 'Domeniu', 'Toate domeniile', uniq('vertical').map(x => [x, x])), sel('owner', 'Coleg', 'Toți', team().map(e => [e, nameOf(e)]))))),
  h('section.sec', { id: 'res' })];
}
function results() {
  const f = S.f, q = f.q.trim(), box = $('#res');
  const base = S.companies.filter(c => (!f.city || c.city === f.city) && (!f.vertical || c.vertical === f.vertical) && (!f.owner || L.heldBy(c) === f.owner) && L.matches(c, q)), a = base.filter(c => inStage(c, f.stage));
  document.querySelectorAll('.chip[data-s]').forEach(b => b.setAttribute('aria-pressed', b.dataset.s === f.stage));
  const other = base.length - a.length, all = () => { S.f = { ...F0, q: f.q }; draw(true); };
  box.replaceChildren(...[h('p.mute', { role: 'status' }, a.length ? many(a.length, 'firmă', 'firme') : other ? 'Nimic aici, dar există în altă etapă.' : q ? `„${q}” nu e în listă.` : 'Nicio firmă aici.'),
    a.length > 0 && h('div.rows', a.slice(0, S.limit).map(row)), a.length > S.limit && h('button.btn', { onclick: () => { S.limit += 100; results(); } }, 'Arată mai multe'),
    !a.length && other > 0 && h('button.btn', { onclick: all }, 'Caută în toate'),
    !a.length && !other && (f.city || f.vertical || f.owner) && h('button.btn', { onclick: all }, 'Scoate filtrele'),
    !base.length && q && !(f.city || f.vertical || f.owner) && h('div.say.free', h('b', 'Firma e nouă'), 'Adaug-o înainte să o contactezi, ca să știe toți.', h('button.btn', { onclick: () => editCompany(null, q) }, 'Adaugă firma'))].filter(Boolean));
}

// Un singur panou deschis. Butonul Înapoi al telefonului îl închide.
function kill() { const d = dlg; if (!d) return; dlg = null; document.body.append($('#toast')); d.off?.(); d.close(); d.remove(); }
function sheet(label, content, back) {
  $('#toast').classList.remove('on'); const had = !!dlg, from = had ? dlg.from : document.activeElement; kill();
  const keep = h('div'), d = h('dialog', { 'aria-label': label }, h('div.bar', h('button.back', { type: 'button', onclick: () => leave(() => back ? back() : history.back()) }, icon(BACK, 20), 'Înapoi'), keep), h('div.body', content));
  const leave = then => d.dirty ? ask(then) : then();
  const ask = then => { keep.replaceChildren(h('div.keep', { role: 'alert' }, 'Nu ai salvat ce ai scris.', h('div.acts', h('button.btn', { type: 'button', onclick: () => keep.replaceChildren() }, 'Rămân aici'), h('button.link.stop', { type: 'button', onclick: () => { d.dirty = false; then(); } }, 'Renunț')))); d.scrollTo(0, 0); };
  Object.assign(d, { ask, from });
  d.addEventListener('input', () => { d.dirty = true; });
  d.addEventListener('cancel', e => { e.preventDefault(); leave(() => back ? back() : history.back()); });
  d.addEventListener('click', e => { if (e.target === d) leave(() => history.back()); });
  if (!had) nav('pushState', { sheet: 1 }, location.hash);
  document.body.append(d); d.showModal(); dlg = d; d.append($('#toast')); d.scrollTo(0, 0); return d;
}
addEventListener('popstate', () => {
  if (!dlg) return;
  if (dlg.dirty) { nav('pushState', { sheet: 1 }, location.hash); return dlg.ask(() => history.back()); }
  const f = dlg.from; kill(); if (pending) pending = false; draw(); if (f?.isConnected) f.focus();
});

const web = u => { try { const x = new URL(/^https?:\/\//i.test(u) ? u : 'https://' + u); return u && /^https?:$/.test(x.protocol) ? x.href : ''; } catch { return ''; } };
const intl = c => { const d = (c.phone || '').replace(/[^\d+]/g, ''); if (d.startsWith('+')) return d; if (d.startsWith('00')) return '+' + d.slice(2); if (c.city === 'București' || /^0\d{9}$/.test(d)) return '+4' + d; return /^[6789]\d{8}$/.test(d) ? '+34' + d : d; };
const until = c => c.ownerUntil ? ' până pe ' + L.fmt(L.today(new Date(c.ownerUntil))) : '';

function openCompany(id, note) {
  const c0 = find(id); if (!c0) return;
  let acts = null, all = false; const top = h('div.sec'), mid = h('div'), low = h('div.sec');
  top.style.gap = low.style.gap = '26px';
  const btn = h('button.btn.pri.full', { onclick: () => showLog() }, 'Notează ce s-a întâmplat');
  const showLog = () => { mid.replaceChildren(logForm(id, () => mid.replaceChildren(btn))); mid.querySelector('.chip').focus(); };
  mid.append(btn);
  const d = sheet(c0.name, [top, mid, low]); nav('replaceState', { sheet: 1 }, '#firma/' + id);
  const save = (b, p, a, ok) => run(b, () => store.saveCompany(id, { ...p, ...stamp() }, a), ok);
  const move = async (b, to) => {
    const c = find(id), was = c.stage; if (to === was) return;
    const swap = (s, x, u) => save(b, { stage: s }, [act('sistem', `${L.STAGE[x]} → ${L.STAGE[s]}`)]).then(ok => ok && toast(`Mutată la „${L.STAGE[s]}”.`, u && (() => swap(x, s))));
    swap(to, was, true);
  };
  const paint = () => {
    const c = find(id); if (!c) return history.back();
    const own = L.heldBy(c), me = S.user.email, adm = isAdmin(), tel = intl(c), site = web(c.website), map = web(c.maps), free = !own && !c.firstContact;
    const say = c.dnc ? h('div.say.stop', h('b', 'Nu contacta firma asta'), c.dncReason)
      : own === me ? h('div.say', h('b', 'E a ta' + until(c)))
      : own ? h('div.say.warn', h('b', `Rezervată de ${nameOf(own)}${until(c)}`), 'Vorbiți între voi înainte să o contactezi.')
      : free ? h('div.say.free', h('b', 'E liberă'), 'Nu a contactat-o nimeni.', h('button.btn', { onclick: e => save(e.currentTarget, { owner: me, ownerUntil: Date.now() + L.HOLD_DAYS * 864e5 }, [act('sistem', 'Rezervată pentru 60 de zile')], 'E a ta pentru 60 de zile.') }, 'O iau eu'))
      : h(adm ? 'div.say' : 'div.say.warn', h('b', `Contactată deja pe ${L.fmt(c.firstContact)}`), !adm && 'Întreabă-l pe Bogdan înainte să îi scrii.');
    const links = c.dnc ? [] : [c.phone && h('a.btn', { href: 'tel:' + tel }, 'Sună'), c.phone && /^\+(407|34[67])/.test(tel) && h('a.btn', { href: 'https://wa.me/' + tel.slice(1), target: '_blank', rel: 'noopener' }, 'WhatsApp'), c.email && !c.badEmail && h('a.btn', { href: 'mailto:' + c.email }, 'Email')].filter(Boolean);
    const at = L.STAGES.findIndex(s => s[0] === c.stage);
    top.replaceChildren(...[h('div', h('h1', c.name), h('p.mute', place(c))), say,
      !c.dnc && h('ol.path', { 'aria-label': 'Etapa firmei' }, L.STAGES.map(([k, t], i) => h(i <= at ? 'li.on' : 'li', h('button', { 'aria-current': i === at ? 'step' : null, onclick: e => move(e.currentTarget, k) }, h('i'), t)))),
      links.length > 0 && h('div.go', links), !c.dnc && c.badEmail && h('p.none', 'Emailul nu merge. Sună sau caută altă adresă.'),
      !c.dnc && (c.nextDate || c.nextAction) && h('div', h('h3', 'Ce urmează'), h('p', [c.nextDate && L.fmt(c.nextDate), c.nextAction].filter(Boolean).join(', ')))].filter(Boolean));
    mid.hidden = c.dnc;
    const link = (u, t) => h('a', { href: u, target: '_blank', rel: 'noopener noreferrer' }, t);
    const A = acts && (all ? acts : acts.slice(0, 5));
    low.replaceChildren(h('section.sec', h('h2', 'Istoric'), !A ? h('p.none', 'Se încarcă…') : A.length ? h('ol.tl', A.map(a => h('li', h('p', a.text || L.TYPE[a.type]), h('p.mute.sm', `${L.TYPE[a.type] || a.type}, ${L.fmt(a.at)}${a.by ? ', ' + nameOf(a.by) : ''}`),
        (adm || a.by === me) && a.type !== 'sistem' && a.by && sure('Șterge', 'Apasă din nou ca să ștergi', b => run(b, () => store.deleteActivity(id, a.id), 'Șters.'), 'button.link.stop.sm')))) : h('p.none', 'Nimic notat încă.'), acts?.length > 5 && !all && h('button.btn', { onclick: () => { all = true; paint(); } }, 'Arată tot istoricul')),
      h('section.sec', h('h2', 'Date de contact'), h('dl', [['Persoană', c.person], ['Telefon', c.phone], ['Email', c.email], ['Site', site && link(site, new URL(site).hostname.replace(/^www\./, ''))], ['Adresă', c.address && (map ? link(map, c.address) : c.address)], ['Note', c.notes]].filter(x => x[1]).map(([k, v]) => h('div', h('dt', k), h('dd', v)))), h('div', h('button.btn', { onclick: () => editCompany(c) }, 'Modifică datele'))),
      h('div.acts', adm && !c.dnc && S.pricing && h('button.link', { onclick: () => editDeal(null, c) }, 'Trece o vânzare'),
        own === me && h('button.link', { onclick: e => save(e.currentTarget, { owner: '', ownerUntil: 0 }, [act('sistem', 'Rezervare anulată')], 'Firma e liberă din nou.') }, 'Nu o mai vreau'),
        !c.dnc ? h('button.link.stop', { onclick: () => closeCompany(c) }, 'Nu mai contactăm firma') : adm && sure('Permite din nou contactul', 'Sigur? Apasă din nou', b => save(b, { dnc: false, dncReason: '' }, [act('sistem', 'Se poate contacta din nou')], 'Se poate contacta din nou.'), 'button.link')));
  };
  d.sync = paint; paint(); if (note) toast(note);
  d.off = store.watchActivity(id, r => { acts = r.sort((a, b) => b.at.localeCompare(a.at)); paint(); }, e => toast(explain(e)));
}
function pick(legend, name, items, on) { // butoane din care alegi unul
  let val = null; const f = h('fieldset', h('legend', legend), h('div.chips', items.map(([v, t]) => h('button.chip', { type: 'button', 'aria-pressed': 'false', onclick: e => set(v, e.currentTarget) }, t))));
  const set = (v, b) => { val = v; f.querySelectorAll('.chip').forEach(x => x.setAttribute('aria-pressed', x === b)); if (dlg) dlg.dirty = true; on?.(v); };
  return { el: f, get: () => val };
}
function logForm(id, done) {
  const c = find(id), t = L.today(), type = pick('Ce s-a întâmplat?', 'tip', L.TYPES, () => { err.textContent = ''; });
  const text = h('textarea', { name: 'detalii', placeholder: 'Pe scurt, ce ați vorbit' }), when = h('input', { type: 'date', name: 'data', value: t, max: t }), nd = h('input', { type: 'date', name: 'revin', min: t }), na = h('input', { name: 'urmeaza', autocomplete: 'off', placeholder: 'De exemplu, sun din nou' });
  const more = h('div.sec', { hidden: true }, lab('Data', nd), lab('Ce ai de făcut', na)), err = h('p', { role: 'alert', style: 'color:var(--rust);font-weight:600' });
  const next = pick('Când revii?', 'revin', [[1, 'Mâine'], [7, 'Peste o săptămână'], [30, 'Peste o lună'], ['alta', 'Altă zi'], [0, 'Nu e nevoie']], v => { more.hidden = v === 0; if (v > 0) nd.value = L.addDays(t, v); if (v === 'alta') { nd.value = ''; nd.focus(); } });
  const btn = h('button.btn.pri', { type: 'submit' }, 'Salvează');
  return h('form', { onsubmit: async e => {
    e.preventDefault(); const k = type.get(), cur = find(id), day = when.value || t, at = day === t ? L.nowIso() : day + 'T12:00', p = stamp(), n = next.get();
    if (!k) { err.textContent = 'Alege ce s-a întâmplat.'; type.el.querySelector('.chip').focus(); return; }
    if (k === 'nota' && !text.value.trim()) { err.textContent = 'Scrie câteva cuvinte.'; text.focus(); return; }
    if (n === 'alta' && !nd.value) { err.textContent = 'Alege ziua în care revii.'; nd.focus(); return; }
    if (k !== 'nota') { if (!cur.firstContact) p.firstContact = day; if (day > (cur.lastContact || '')) p.lastContact = day; }
    if (['raspuns', 'intalnire'].includes(k) && ['nou', 'contactat'].includes(cur.stage)) p.stage = 'discutie'; else if (k !== 'nota' && cur.stage === 'nou') p.stage = 'contactat';
    if (n !== null) Object.assign(p, n === 0 ? { nextDate: '', nextAction: '' } : { nextDate: nd.value, nextAction: na.value.trim() });
    if (await run(btn, () => store.saveCompany(id, p, [act(k, text.value.trim(), at)]))) { if (dlg) dlg.dirty = false; done(); toast(p.stage ? `Salvat. Firma e acum la „${L.STAGE[p.stage]}”.` : 'Salvat.'); }
  } }, type.el, lab('Detalii', text), lab('Când a fost', when), next.el, more, (c.nextDate || c.nextAction) && h('p.mute.sm', `Acum e notat: ${[c.nextDate && L.fmt(c.nextDate), c.nextAction].filter(Boolean).join(', ')}. Rămâne așa dacă nu alegi nimic.`), err, h('div.acts', btn, h('button.link', { type: 'button', onclick: () => { dlg.dirty = false; done(); } }, 'Renunț')));
}
function closeCompany(c) {
  const err = h('p', { role: 'alert', style: 'color:var(--rust);font-weight:600' }), why = pick('De ce?', 'motiv', [['A refuzat', 'A refuzat'], ['A cerut să nu mai fie contactată', 'Ne-a cerut să nu mai scriem'], ['', 'Alt motiv']]), txt = h('input', { name: 'motiv', autocomplete: 'off' }), btn = h('button.btn.pri', { type: 'submit' }, 'Nu o mai contactăm');
  sheet('Nu mai contactăm firma', h('form', { onsubmit: async e => { e.preventDefault(); if (why.get() === null) { err.textContent = 'Alege motivul.'; return; } const r = [why.get(), txt.value.trim()].filter(Boolean).join('. ');
    if (await run(btn, () => store.saveCompany(c.id, { dnc: true, dncReason: r, nextDate: '', nextAction: '', ...stamp() }, [act('sistem', 'Nu mai contactăm firma. ' + r)]))) openCompany(c.id, 'Salvat. Toată echipa vede că nu mai e de contactat.'); } },
    h('div', h('h1', c.name), h('p.mute', 'Rămâne în listă, marcată „Nu contacta”. Doar un admin poate schimba asta.')), why.el, lab('Detalii, dacă vrei', txt), err, h('div', btn)), () => openCompany(c.id));
}
function editCompany(c, q = '') {
  const isNew = !c, v = c ? { ...c } : L.blank(), adm = isAdmin(), F = {};
  if (isNew && q) { if (/@/.test(q)) v.email = q; else if (/^[\d+\s()-]{7,}$/.test(q)) v.phone = q; else v.name = q; }
  const inp = (k, t, a = {}) => lab(t, F[k] = h('input', { name: k, autocomplete: 'off', value: v[k] ?? '', ...a })), dl = (id, k) => h('datalist', { id }, uniq(k).map(x => h('option', { value: x })));
  F.notes = h('textarea', { name: 'note', value: v.notes || '' }); F.owner = h('select', opt('', 'Nimeni', v.owner), team().map(e => opt(e, nameOf(e), v.owner)));
  const mine = h('input', { type: 'checkbox', checked: true }), warn = h('div', { role: 'status' }), btn = h('button.btn.pri', { type: 'submit' }, isNew ? 'Adaugă firma' : 'Salvează');
  let twin = null;
  const check = () => {
    const d = L.duplicates({ id: c?.id, name: F.name.value, email: F.email.value, phone: F.phone.value, website: F.website.value }, S.companies).slice(0, 4); twin = isNew && d.find(x => x.sure);
    warn.replaceChildren(...(d.length ? [h('div.say' + (d[0].sure ? '.stop' : '.warn'), h('b', d[0].sure ? 'Firma e deja în listă' : 'E cumva una dintre astea?'), h('div', d.map(x => h('button.link', { type: 'button', style: 'display:block;color:inherit', onclick: () => { dlg.dirty = false; openCompany(x.c.id); } }, `${x.c.name} (${x.why})`))))] : []));
  };
  const form = h('form', { onsubmit: async e => {
    e.preventDefault(); if (twin && !adm) { warn.scrollIntoView({ block: 'center' }); return; }
    const p = { ...Object.fromEntries(['name', 'vertical', 'city', 'person', 'phone', 'email', 'website', 'address', 'notes'].map(k => [k, F[k].value.trim()])), ...stamp() }; if (!p.name) return F.name.focus();
    if (p.email !== v.email) p.badEmail = false; if (adm && !isNew && F.owner.value !== v.owner) Object.assign(p, { owner: F.owner.value, ownerUntil: 0 });
    const id = c?.id || store.newId(), acts = [];
    if (isNew) { const own = mine.checked ? S.user.email : ''; Object.assign(p, { ...L.blank(), ...p, owner: own, ownerUntil: own ? Date.now() + L.HOLD_DAYS * 864e5 : 0, source: 'Adăugat în CRM', createdBy: S.user.email, createdAt: L.nowIso() }); acts.push(act('sistem', 'Firmă adăugată')); }
    else if (p.owner !== undefined) acts.push(act('sistem', p.owner ? 'Se ocupă ' + nameOf(p.owner) : 'Nu se ocupă nimeni'));
    if (await run(btn, () => store.saveCompany(id, p, acts, isNew))) { dlg.dirty = false; openCompany(id, isNew ? 'Firmă adăugată.' : 'Salvat.'); }
  } }, h('h1', isNew ? 'Firmă nouă' : 'Modifică datele'), inp('name', 'Numele firmei', { required: true }), inp('phone', 'Telefon', { type: 'tel' }), inp('email', 'Email', { type: 'email', spellcheck: 'false' }), warn, inp('city', 'Oraș', { list: 'dl-c' }), inp('vertical', 'Domeniu', { list: 'dl-v' }),
    h('details', { open: !isNew }, h('summary', 'Mai multe date'), h('div.sec', { style: 'gap:20px' }, inp('person', 'Persoană de contact'), inp('website', 'Site', { spellcheck: 'false' }), inp('address', 'Adresă'), lab('Note', F.notes), adm && !isNew && lab('Cine se ocupă', F.owner))),
    isNew && h('label.chk', mine, 'Mă ocup eu, 60 de zile'), dl('dl-c', 'city'), dl('dl-v', 'vertical'),
    h('div.acts', btn, !isNew && adm && sure('Șterge firma', 'Apasă din nou, nu se poate recupera', b => run(b, () => store.deleteCompany(c.id), 'Firmă ștearsă.').then(ok => { if (ok && dlg) { dlg.dirty = false; history.back(); } }))));
  for (const k of ['name', 'email', 'phone', 'website']) F[k].addEventListener('input', check);
  sheet(isNew ? 'Firmă nouă' : 'Modifică datele', form, c && (() => openCompany(c.id))); check();
}

const pct = x => new Intl.NumberFormat('ro-RO', { style: 'percent', maximumFractionDigits: 2 }).format(x);
function vDeals() {
  const adm = isAdmin(), D = [...S.deals].sort((a, b) => b.signed.localeCompare(a.signed)), k = L.commissions(S.deals), by = {};
  if (!S.pricing) return [h('h1', 'Comisioane'), h('p.none', adm ? 'Lipsesc prețurile. Intră la Echipă și importă fișierul.' : 'Bogdan nu a trecut încă prețurile.')];
  for (const d of D) { const x = by[d.agent] ||= { e: 0, p: 0 }; x.e += k.get(d.id).earned; x.p += d.paidOut || 0; }
  return [h('div.head', h('h1', 'Comisioane'), adm && h('button.btn.pri', { onclick: () => editDeal() }, 'Trece o vânzare')),
    ...Object.entries(by).map(([e, x]) => h('div.money', h('span', adm ? `De plătit pentru ${nameOf(e)}` : 'Ai de primit'), h('b.num', L.eur(x.e - x.p)), h('span.mute', `Câștigat în total ${L.eur(x.e)}, plătit deja ${L.eur(x.p)}`))),
    h('section.sec', h('h2', 'Vânzări'), D.length ? h('div.rows', D.map(d => { const m = k.get(d.id); return h(adm ? 'button.row' : 'div.row', { onclick: adm ? () => editDeal(d) : null }, h('span.n', d.companyName), h('span.d', `${d.pack}, ${L.fmt(d.signed)}${adm ? ', ' + nameOf(d.agent) : ''}. ${pct(m.up)} din plata inițială${d.monthly ? ` și ${pct(m.mo)} din ${many(Math.min(12, d.monthsPaid || 0), 'lună plătită', 'luni plătite')}` : ''}.`), h('span.r.num', L.eur(m.earned))); })) : h('p.none', 'Nicio vânzare încă.')),
    D.length > 0 && h('p.mute.sm', 'Comisionul se calculează doar din banii pe care clientul i-a plătit, în primele 12 luni.')];
}
function editDeal(d, c) {
  const v = d || { companyId: c?.id || '', companyName: c?.name || '', agent: (c && L.heldBy(c)) || '', pack: L.PACKAGES[0][0], kind: L.KINDS[0][0], setup: L.PACKAGES[0][1], monthly: L.PACKAGES[0][3], signed: L.today(), upfrontPaid: false, monthsPaid: 0, paidOut: 0, payout: 'lunar' };
  const num = (k, max) => h('input', { type: 'number', name: k, min: 0, max, step: max ? 1 : '0.01', inputmode: 'decimal', value: v[k] || 0 });
  const comp = h('select', { required: true }, opt('', 'Alege firma', v.companyId), S.companies.filter(x => !x.dnc || x.id === v.companyId).map(x => opt(x.id, x.name, v.companyId))), agent = h('select', { required: true }, opt('', 'Alege', v.agent), [...new Set([...team(), v.agent].filter(Boolean))].map(e => opt(e, nameOf(e), v.agent)));
  const pack = h('select', L.PACKAGES.map(p => opt(p[0], p[0], v.pack))), kind = h('select', L.KINDS.map(k => opt(k[0], k[1], v.kind))), setup = num('setup'), monthly = num('monthly'), signed = h('input', { type: 'date', value: v.signed, required: true }), up = h('input', { type: 'checkbox', checked: v.upfrontPaid }), months = num('monthsPaid', 12), paid = num('paidOut'), payout = h('select', opt('lunar', 'Lunar', v.payout), opt('final', 'O dată, după 12 luni', v.payout));
  const note = h('div', { role: 'status' }), btn = h('button.btn.pri', { type: 'submit' }, 'Salvează'), sub = [lab('Abonament pe lună (€)', monthly), lab('Câte luni a plătit clientul', months), lab('Comisionul se plătește', payout)];
  const P = () => L.PACKAGES.find(x => x[0] === pack.value), check = () => { const p = P(), bad = []; if (+setup.value < p[1] || +setup.value > p[2]) bad.push(`plata inițială e între ${L.eur(p[1])} și ${L.eur(p[2])}`); if (!p[5] && (+monthly.value < p[3] || +monthly.value > p[4])) bad.push(`abonamentul e între ${L.eur(p[3])} și ${L.eur(p[4])}`); sub.forEach(x => { x.hidden = p[5]; }); note.replaceChildren(...(bad.length ? [h('div.say.warn', 'În lista de prețuri, ' + bad.join(', iar ') + '.')] : [])); };
  pack.onchange = () => { const p = P(); setup.value = p[1]; monthly.value = p[3]; if (p[5]) months.value = 0; check(); }; setup.oninput = monthly.oninput = check; check();
  sheet(d ? 'Modifică vânzarea' : 'Vânzare nouă', h('form', { onsubmit: async e => {
    e.preventDefault(); const co = find(comp.value), id = d?.id || store.newId(), x = { companyId: comp.value, companyName: co?.name || v.companyName, agent: agent.value, pack: pack.value, kind: kind.value, setup: +setup.value, monthly: +monthly.value, signed: signed.value, upfrontPaid: up.checked, monthsPaid: +months.value, paidOut: +paid.value, payout: payout.value };
    if (await run(btn, async () => { await store.put('deals', id, x); if (co && co.stage !== 'client') await store.saveCompany(co.id, { stage: 'client', ...stamp() }, [act('sistem', 'Client nou, ' + x.pack)]); }, 'Salvat.')) { dlg.dirty = false; history.back(); }
  } }, h('h1', d ? 'Modifică vânzarea' : 'Vânzare nouă'), lab('Firma', comp), lab('Cine a adus clientul', agent), lab('Cum l-a adus', kind), lab('Pachet', pack), lab('Data semnării', signed), lab('Plata inițială (€)', setup), sub[0], note, h('label.chk', up, 'Clientul a achitat plata inițială'), sub[1], sub[2], lab('Comision plătit deja (€)', paid),
    h('div.acts', btn, d && sure('Șterge vânzarea', 'Apasă din nou ca să ștergi', b => run(b, () => store.remove('deals', d.id), 'Șters.').then(ok => { if (ok) { dlg.dirty = false; history.back(); } })))));
}

function vTeam() {
  const adm = isAdmin(), me = h('section.sec', h('p.mute', `Ești conectat cu ${S.user.email}.`), h('div', h('button.btn', { onclick: () => store.logout() }, 'Ieși din cont')));
  if (!adm) return [h('h1', 'Cont'), me];
  const em = h('input', { type: 'email', name: 'email', autocomplete: 'off', spellcheck: 'false', required: true, placeholder: 'nume@gmail.com' }), nm = h('input', { name: 'nume', autocomplete: 'off', required: true }), ro = h('input', { type: 'checkbox' }), btn = h('button.btn.pri', { type: 'submit' }, 'Dă acces');
  const file = h('input', { type: 'file', accept: '.json,application/json' }), info = h('p.mute', { role: 'status' }, lastInfo || 'Firmele care există deja se completează, nu se dublează.');
  return [h('h1', 'Echipă'), h('div.rows', [{ id: L.OWNER, name: 'Bogdan', role: 'admin', active: true, fix: true }, ...S.members.filter(m => m.id !== L.OWNER)].map(m => h('div.row', h('span.n', m.name), h('span.d', m.id), h('span.r', m.fix ? 'Proprietar' : h('button.link', { onclick: e => run(e.currentTarget, () => store.patch('members', m.id, { active: !m.active }), m.active ? `${m.name} nu mai are acces.` : `${m.name} are din nou acces.`) }, m.active ? 'Oprește accesul' : 'Dă acces din nou'))))),
    h('form', { onsubmit: async e => { e.preventDefault(); const id = em.value.trim().toLowerCase(), n = nm.value.trim(); if (await run(btn, () => store.put('members', id, { name: n, role: ro.checked ? 'admin' : 'agent', active: true, addedAt: L.nowIso() }), `${n} are acces.`)) { document.activeElement?.blur(); draw(true); } } }, h('h2', 'Adaugă pe cineva'), lab('Nume', nm), lab('Contul de Google', em), h('label.chk', ro, 'Admin, poate schimba tot'), h('p.mute.sm', 'Un colaborator vede toate firmele, dar numai comisioanele lui.'), h('div', btn)),
    h('details', h('summary', 'Import și copie de siguranță'), h('div.sec', lab('Fișierul cu firme (.json)', file), info, h('div.acts', h('button.btn.pri', { onclick: e => run(e.currentTarget, async () => { busy = true; try { await doImport(file, info); lastInfo = info.textContent; } finally { busy = false; } }) }, 'Importă'), h('button.btn', { onclick: e => run(e.currentTarget, () => backup(info), 'Copia e descărcată.') }, 'Descarcă o copie'), h('button.btn', { onclick: exportCsv }, 'Descarcă pentru Excel')))), me];
}

async function doImport(input, info) {
  const f = input.files[0]; if (!f) { info.textContent = 'Alege întâi fișierul.'; return; }
  let data; try { data = JSON.parse(await f.text()); } catch { info.textContent = 'Fișierul nu poate fi citit.'; return; }
  if (!Array.isArray(data.companies)) { info.textContent = 'Fișierul nu are firme.'; return; }
  const byId = new Map(S.companies.map(c => [c.id, c])), byMail = new Map(S.companies.filter(c => c.email).map(c => [L.mailKey(c.email), c]));
  if (data.settings?.pricing) await store.put('settings', 'pricing', data.settings.pricing);
  let add = 0, upd = 0, n = 0; const total = data.companies.length, jobs = [];
  for (const x of data.companies) {
    const old = byId.get(x.id) || byMail.get(L.mailKey(x.email)), acts = (x.activity || []).map(a => ({ by: '', ...a, id: a.id || 'i' + L.hash(a.at + a.type + a.text) }));
    if (!old) { const { activity, ...c } = x; jobs.push([x.id || store.newId(), { ...L.blank(), ...c, ownerUntil: +c.ownerUntil || 0, createdBy: c.createdBy || S.user.email, createdAt: c.createdAt || L.nowIso() }, acts, true]); add++; }
    else {
      // Actualizare: istoricul se adaugă, câmpurile goale se completează. Cu "set" se schimbă explicit.
      const p = { ...(x.set || {}) }; for (const k of ['phone', 'website', 'address', 'person', 'maps', 'email']) if (!old[k] && x[k]) p[k] = x[k];
      if (acts.length) { const c = acts.filter(a => L.CONTACT_TYPES.includes(a.type) || a.type === 'raspuns').map(a => a.at.slice(0, 10)).sort(); if (c.length) { if (!old.firstContact || c[0] < old.firstContact) p.firstContact = c[0]; if (c.at(-1) > (old.lastContact || '')) p.lastContact = c.at(-1); } }
      if (Object.keys(p).length || acts.length) { jobs.push([old.id, { updatedAt: L.nowIso(), ...p }, acts, false]); upd++; }
    }
  }
  for (let i = 0; i < jobs.length; i += 15) { await Promise.all(jobs.slice(i, i + 15).map(j => store.saveCompany(...j))); n = Math.min(i + 15, jobs.length); info.textContent = `${n} din ${jobs.length}…`; }
  input.value = ''; info.textContent = `Gata. Adăugate: ${add}. Actualizate: ${upd}. Total în fișier: ${total}.`;
}
const save = (name, text, type) => { const u = URL.createObjectURL(new Blob([text], { type })), a = h('a', { href: u, download: name }); a.click(); setTimeout(() => URL.revokeObjectURL(u), 5000); };
async function backup(info) { const A = await store.allActivity(S.companies.map(c => c.id), n => { info.textContent = `Se pregătește copia: ${n} din ${S.companies.length}`; }); save(`peaklogic-crm-${L.today()}.json`, JSON.stringify({ version: 1, companies: S.companies.map(c => ({ ...c, activity: A[c.id] || [] })), settings: S.pricing ? { pricing: S.pricing } : {}, deals: S.deals, members: S.members }), 'application/json'); info.textContent = ''; }
function exportCsv() {
  const cols = [['name', 'Nume'], ['vertical', 'Domeniu'], ['city', 'Oraș'], ['person', 'Persoană'], ['phone', 'Telefon'], ['email', 'Email'], ['website', 'Site'], ['stage', 'Etapă'], ['dnc', 'Nu contacta'], ['owner', 'Responsabil'], ['firstContact', 'Primul contact'], ['lastContact', 'Ultimul contact'], ['nextDate', 'Data următoare'], ['nextAction', 'Ce urmează'], ['notes', 'Note']];
  const q = s => { s = String(s ?? ''); if (/^[=@\t\r]|^[+-](?![\d\s()]+$)/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
  save(`peaklogic-firme-${L.today()}.csv`, '\ufeff' + [cols.map(c => q(c[1])), ...S.companies.map(c => cols.map(([k]) => q(k === 'stage' ? (c.dnc ? '' : L.STAGE[c.stage]) : k === 'dnc' ? (c.dnc ? 'da' : '') : k === 'owner' ? nameOf(L.heldBy(c)) : c[k])))].map(r => r.join(',')).join('\r\n'), 'text/csv');
}

if (!store) loginView('CRM-ul e aproape gata. Mai trebuie legat de contul Firebase.');
else { loginView(); store.onUser(start); }
