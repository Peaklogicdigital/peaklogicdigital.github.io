import { createStore } from 'crm-store';
import * as L from './logic.js';

const $ = s => document.querySelector(s);
const root = $('#app');
// h('div.klass', {attr}, ...copii): textul intră mereu ca text, niciodată ca HTML.
function h(tag, a, ...kids) {
  const [t, ...cls] = tag.split('.'), e = document.createElement(t);
  if (cls.length) e.className = cls.join(' ');
  if (a != null && a !== false && (typeof a !== 'object' || a.nodeType || Array.isArray(a))) { kids.unshift(a); a = null; }
  for (const [k, v] of Object.entries(a || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'value') e.value = v; else if (k === 'checked') e.checked = v; else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...kids.flat(3).filter(k => k != null && k !== false && k !== '').map(k => k.nodeType ? k : String(k)));
  return e;
}
let tt; const toast = m => { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), 3500); };
const explain = e => /permission/i.test(e?.code || e?.message || '') ? 'Nu ai voie să faci modificarea asta.' : /popup-closed|cancelled-popup/.test(e?.code || '') ? 'Ai închis fereastra de login.' : /popup-blocked/.test(e?.code || '') ? 'Browserul a blocat fereastra de login. Permite ferestrele pop-up și încearcă din nou.' : /unauthorized-domain/.test(e?.code || '') ? 'Domeniul nu e adăugat în Firebase, la Authorized domains.' : 'Nu a mers. Verifică internetul și încearcă din nou.';
async function run(btn, fn, ok) {
  if (btn.disabled) return false; btn.disabled = true;
  try { await fn(); if (ok) toast(ok); return true; } catch (e) { console.error(e); toast(explain(e)); return false; } finally { btn.disabled = false; }
}
const opt = (v, t, sel) => h('option', { value: v, selected: v === sel }, t);
const lab = (t, el, w) => h(w ? 'label.w' : 'label', t, el);

const store = createStore();
const S = { user: null, me: null, companies: [], members: [], deals: [], ready: {}, tab: 'azi', f: { q: '', stage: '', city: '', vertical: '', owner: '' }, limit: 60 };
const priced = () => L.PACKAGES.length > 0;
let offs = [], dlg = null, pending = false, busy = false, lastInfo = '';
const isAdmin = () => S.user?.email === L.OWNER || (S.me?.active && S.me.role === 'admin');
const nameOf = e => !e ? '' : S.members.find(m => m.id === e)?.name || (e === L.OWNER ? 'Bogdan' : e.split('@')[0]);
const team = () => [...new Set([L.OWNER, ...S.members.filter(m => m.active).map(m => m.id)])];

function loginView(msg, wrong) {
  root.replaceChildren(h('div.login', h('div', h('img', { src: 'mark.png', alt: 'PeakLogic Digital' }), h('h1', 'PeakLogic CRM'),
    h('p.muted', { role: msg ? 'alert' : null }, msg || 'Intră cu contul de Google primit de la Bogdan pe listă.'),
    store && !wrong && h('button.btn.pri', { onclick: e => run(e.currentTarget, () => store.login()) }, 'Intră cu Google'),
    wrong && h('button.btn', { onclick: () => store.logout() }, 'Încearcă alt cont'))));
}
function stop() { offs.forEach(f => f()); offs = []; dlg?.close(); Object.assign(S, { companies: [], members: [], deals: [], ready: {}, me: null }); }

function start(user) {
  stop(); S.user = user;
  if (!user) return loginView();
  root.replaceChildren(h('p.boot', 'Se încarcă datele…'));
  const denied = e => { console.error(e); if (/permission/.test(e.code || '')) { stop(); loginView(`Contul ${user.email} nu are acces. Trimite-i lui Bogdan adresa asta ca să te adauge.`, true); } else toast(explain(e)); };
  let dealsOff = null, dealsMode = '';
  offs.push(() => dealsOff?.());
  offs.push(store.watch('members', null, r => {
    S.members = r; S.me = r.find(m => m.id === user.email); S.ready.members = true;
    const mode = isAdmin() ? 'all' : 'mine';
    if (mode !== dealsMode) { dealsOff?.(); dealsMode = mode; dealsOff = store.watch('deals', mode === 'all' ? null : user.email, d => { S.deals = d; S.ready.deals = true; refresh(); }, denied); }
    refresh();
  }, denied));
  offs.push(store.watch('settings', null, r => { S.pricing = r.find(x => x.id === 'pricing') || null; L.setPricing(S.pricing); refresh(); }, denied));
  offs.push(store.watch('companies', null, r => { S.companies = r.sort((a, b) => a.name.localeCompare(b.name, 'ro')); S.ready.companies = true; refresh(); }, denied));
}

// Nu redesenăm lista cât timp cineva scrie în căutare; doar conținutul de sub filtre se schimbă.
function refresh() {
  if (!S.ready.members || !S.ready.companies) return;
  if (!$('main')) shell();
  if (dlg) { pending = true; dlg.sync?.(); return; }
  draw();
}
function shell() {
  const tabs = [['azi', 'Azi'], ['firme', 'Firme'], ['vanzari', isAdmin() ? 'Vânzări' : 'Comisioane'], ['echipa', isAdmin() ? 'Echipă' : 'Cont']];
  root.replaceChildren(h('header.top', h('div.in', h('div.brand', h('img', { src: 'mark.png', alt: '' }), 'PeakLogic CRM'),
    h('nav', { 'aria-label': 'Secțiuni' }, tabs.map(([k, t]) => h('button', { 'data-t': k, onclick: () => go(k) }, t))))), h('main'));
}
function go(t, f) { S.tab = t; if (f) S.f = { q: '', stage: '', city: '', vertical: '', owner: '', ...f }; S.limit = 60; draw(true); scrollTo(0, 0); }
function draw(force) {
  document.querySelectorAll('nav button').forEach(b => b.dataset.t === S.tab ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  const m = $('main');
  if (S.tab === 'firme' && !force && $('#res')) return results();
  const ae = document.activeElement;
  if (!force && S.tab === 'echipa' && busy) return;
  if (!force && S.tab === 'echipa' && m.contains(ae) && /INPUT|SELECT/.test(ae.tagName)) return;
  m.replaceChildren(...({ azi: vToday, firme: vCompanies, vanzari: vDeals, echipa: vTeam })[S.tab]().filter(Boolean));
  if (S.tab === 'firme') results();
}

const pill = c => c.dnc ? h('span.pill.p-dnc', 'Nu contacta') : h('span.pill.s-' + c.stage, L.STAGE[c.stage] || c.stage);
function row(c, next) {
  const own = L.heldBy(c), late = c.nextDate && c.nextDate < L.today();
  const bits = [c.city, c.vertical, own && 'a lui ' + nameOf(own), !next && c.lastContact && 'ultimul contact ' + L.fmt(c.lastContact)].filter(Boolean).join(' · ');
  return h('button.row', { onclick: () => openCompany(c.id) }, h('span.n', c.name), pill(c),
    next && h('span.m', c.nextDate && h(late ? 'span.late' : 'span', L.fmt(c.nextDate) + ': '), c.nextAction || 'De revenit'), h('span.m', bits));
}
const listOf = (a, empty, next) => h('div.list', a.length ? a.map(c => row(c, next)) : h('p.empty', empty));

function vToday() {
  const C = S.companies, t = L.today(), wk = L.addDays(t, 7), on = C.filter(c => !c.dnc);
  const nx = on.filter(c => c.nextDate).sort((a, b) => a.nextDate.localeCompare(b.nextDate)), warm = on.filter(c => ['raspuns', 'demo', 'oferta'].includes(c.stage));
  const now = nx.filter(c => c.nextDate <= t), soon = nx.filter(c => c.nextDate > t && c.nextDate <= wk), later = nx.filter(c => c.nextDate > wk).slice(0, 8);
  const st = (n, l, f) => h('button.stat', { onclick: () => go('firme', f) }, h('b.num', n), h('span', l));
  return [h('div.head', h('h1', 'Azi'), h('button.btn.pri', { onclick: () => editCompany() }, 'Adaugă firmă')),
    h('div.stats', st(C.filter(c => c.firstContact).length, 'firme contactate', { stage: '_contactate' }), st(on.filter(c => c.stage === 'de_contactat').length, 'de contactat', { stage: 'de_contactat' }),
      st(warm.length, 'în discuție', { stage: '_calde' }), st(C.filter(c => c.stage === 'client').length, 'clienți', { stage: 'client' })),
    C.length === 0 && isAdmin() && h('div.banner.warn', 'CRM-ul e gol. Mergi la Echipă și importă fișierul cu firme.'),
    h('section.sec', h('h2', 'De făcut acum'), listOf(now, 'Nimic pentru azi.', true)),
    h('section.sec', h('h2', 'Următoarele 7 zile'), listOf(soon, 'Nimic programat.', true)),
    later.length > 0 && h('section.sec', h('h2', 'Mai târziu'), listOf(later, '', true)),
    h('section.sec', h('h2', 'În discuție'), listOf(warm, 'Nicio discuție deschisă.'))];
}

const uniq = k => [...new Set(S.companies.map(c => c[k]).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ro'));
function filtered() {
  const f = S.f;
  return S.companies.filter(c => (!f.stage || (f.stage === '_dnc' ? c.dnc : f.stage === '_contactate' ? c.firstContact : f.stage === '_calde' ? !c.dnc && ['raspuns', 'demo', 'oferta'].includes(c.stage) : c.stage === f.stage))
    && (!f.city || c.city === f.city) && (!f.vertical || c.vertical === f.vertical) && (!f.owner || (f.owner === '_none' ? !L.heldBy(c) : L.heldBy(c) === f.owner)) && L.matches(c, f.q));
}
function vCompanies() {
  const f = S.f, set = k => e => { f[k] = e.target.value; S.limit = 60; results(); };
  const sel = (k, all, o) => h('select', { 'aria-label': all, onchange: set(k) }, opt('', all, f[k]), o.map(([v, t]) => opt(v, t, f[k])));
  return [h('div.head', h('h1', 'Firme'), h('button.btn.pri', { onclick: () => editCompany(null, f.q) }, 'Adaugă firmă')),
    h('div.filters', h('input', { type: 'search', placeholder: 'Caută nume, email, telefon, site', 'aria-label': 'Caută o firmă', value: f.q, oninput: set('q') }),
      sel('stage', 'Toate etapele', [...L.STAGES, ['_contactate', 'Toate contactate'], ['_calde', 'În discuție'], ['_dnc', 'Nu contacta']]),
      sel('city', 'Toate orașele', uniq('city').map(x => [x, x])), sel('vertical', 'Toate domeniile', uniq('vertical').map(x => [x, x])),
      sel('owner', 'Toți colaboratorii', [['_none', 'Fără responsabil'], ...team().map(e => [e, nameOf(e)])])), h('div.sec', { id: 'res' })];
}
function results() {
  const a = filtered(), q = S.f.q.trim(), box = $('#res');
  box.replaceChildren(h('p.muted', { role: 'status' }, a.length === 1 ? '1 firmă' : `${a.length} ${a.length === 0 || (a.length % 100 > 0 && a.length % 100 < 20) ? '' : 'de '}firme`),
    a.length ? h('div.list', a.slice(0, S.limit).map(c => row(c))) : h('div.card', h('p', q ? `„${q}” nu apare în listă cu filtrele astea. Dacă e o firmă nouă, adaug-o înainte să o contactezi.` : 'Nicio firmă cu filtrele astea.'),
      q && h('div', h('button.btn', { onclick: () => editCompany(null, q) }, 'Adaugă firma'))),
    a.length > S.limit ? h('button.btn', { onclick: () => { S.limit += 100; results(); } }, 'Arată mai multe') : '');
}

function modal(title, body, sub) {
  const back = document.activeElement; dlg?.close();
  const d = h('dialog', { 'aria-label': title }, h('div.dh', h('div', h('h2', title), sub), h('button.x', { 'aria-label': 'Închide', onclick: () => d.close() }, '×')), h('div.db', body));
  d.addEventListener('close', () => { d.remove(); d.off?.(); if (dlg === d) { dlg = null; if (pending) { pending = false; draw(); } if (back?.isConnected) back.focus(); } });
  d.addEventListener('click', e => { if (e.target === d && !d.dirty) d.close(); });
  d.addEventListener('input', () => { d.dirty = true; });
  d.addEventListener('cancel', e => { if (d.dirty) { e.preventDefault(); toast('Ai ceva nesalvat. Închide din X dacă renunți.'); } });
  document.body.append(d); d.showModal(); dlg = d; return d;
}
const act = (type, text, at = L.nowIso()) => ({ id: L.hash(at + type + text + S.user.email + Math.random()), type, text, at, by: S.user.email });
const web = u => { try { const x = new URL(/^https?:\/\//i.test(u) ? u : 'https://' + u); return /^https?:$/.test(x.protocol) ? x.href : ''; } catch { return ''; } };
const intl = c => { const d = (c.phone || '').replace(/[^\d+]/g, ''); if (d.startsWith('+')) return d; if (d.startsWith('00')) return '+' + d.slice(2); if (c.city === 'București' || /^0\d{9}$/.test(d)) return '+4' + d; return /^[6789]\d{8}$/.test(d) ? '+34' + d : d; };
const mobile = p => /^\+(407|34[67])/.test(p);

function openCompany(id) {
  let acts = null;
  const head = h('div.sec'), tl = h('div.sec'), c0 = S.companies.find(x => x.id === id); if (!c0) return;
  const form = logForm(id), d = modal(c0.name, [head, form, tl]);
  const paint = () => {
    const c = S.companies.find(x => x.id === id); if (!c) return d.close();
    d.querySelector('h2').textContent = c.name;
    const own = L.heldBy(c), me = S.user.email, tel = intl(c), site = web(c.website || ''), map = web(c.maps || '');
    const expired = c.owner && !own, claim = !c.dnc && !own && !c.firstContact;
    head.replaceChildren(...[h('div.acts', pill(c), c.vertical && h('span.pill', c.vertical), c.city && h('span.pill', c.city)),
      c.dnc && h('div.banner.bad', 'Nu contacta firma asta. ' + (c.dncReason || '')),
      !c.dnc && own && own !== me && h('div.banner.warn', `${nameOf(own)} se ocupă de firma asta${c.ownerUntil ? ' până pe ' + L.fmt(L.today(new Date(c.ownerUntil))) : ''}. Vorbește cu el sau cu ea înainte să o contactezi.`),
      !c.dnc && !own && c.firstContact && !isAdmin() && h('div.banner.warn', `Echipa a contactat-o deja, prima dată pe ${L.fmt(c.firstContact)}. Întreabă-l pe Bogdan înainte să îi scrii.`),
      !c.dnc && own === me && h('div.banner.ok', `E a ta${c.ownerUntil ? ' până pe ' + L.fmt(L.today(new Date(c.ownerUntil))) : ''}.`),
      claim && h('div.banner.ok', expired ? 'Rezervarea veche a expirat. Firma e liberă.' : 'Firma e liberă. Nu a contactat-o nimeni.'),
      !c.dnc && h('div.acts', c.phone && h('a.btn', { href: 'tel:' + tel }, 'Sună'), c.phone && mobile(tel) && h('a.btn', { href: 'https://wa.me/' + tel.slice(1), target: '_blank', rel: 'noopener' }, 'WhatsApp'),
        c.email && h('a.btn', { href: 'mailto:' + c.email }, 'Email'), claim && h('button.btn.pri', { onclick: e => run(e.currentTarget, () => store.saveCompany(id, { owner: me, ownerUntil: Date.now() + L.HOLD_DAYS * 864e5 }, [act('sistem', 'Firmă rezervată pentru 60 de zile')]), 'Firma e a ta pentru 60 de zile.') }, 'Rezerv-o pentru mine')),
      h('div.card', h('dl', [['Persoană', c.person], ['Telefon', c.phone], ['Email', c.email], ['Site', site && h('a', { href: site, target: '_blank', rel: 'noopener noreferrer' }, L.siteDomain(c.website) || new URL(site).hostname)],
        ['Adresă', c.address && (map ? h('a', { href: map, target: '_blank', rel: 'noopener noreferrer' }, c.address) : c.address)], ['Google', c.rating && `${String(c.rating).replace('.', ',')} din ${c.reviews || 0} recenzii`],
        ['Primul contact', L.fmt(c.firstContact)], ['Ultimul contact', L.fmt(c.lastContact)], ['Urmează', (c.nextAction || c.nextDate) && [L.fmt(c.nextDate), c.nextAction].filter(Boolean).join(': ')], ['Note', c.notes], ['Sursă', c.source]]
        .filter(x => x[1]).map(([k, v]) => [h('dt', k), h('dd', v)])),
        h('div.acts', h('button.btn', { onclick: () => editCompany(c) }, 'Modifică'),
          own === me && me !== L.OWNER && h('button.btn', { onclick: e => run(e.currentTarget, () => store.saveCompany(id, { owner: '', ownerUntil: 0 }, [act('sistem', 'Rezervare anulată')]), 'Ai eliberat firma.') }, 'Eliberează'),
          isAdmin() && priced() && !c.dnc && h('button.btn', { onclick: () => editDeal(null, c) }, 'Trece o vânzare')))].filter(Boolean));
    form.hidden = c.dnc && !isAdmin();
    tl.replaceChildren(h('h3', 'Istoric'), acts === null ? h('p.muted', 'Se încarcă…') : acts.length ? h('ol.tl', acts.map(a => h('li', h('div.small.muted', `${L.fmt(a.at)}${a.at.length > 10 ? ', ' + a.at.slice(11, 16) : ''} · ${L.TYPE[a.type] || a.type}${a.by ? ' · ' + nameOf(a.by) : ''}`), h('p', a.text),
      (isAdmin() || a.by === S.user.email) && a.type !== 'sistem' && h('button.link.small', { onclick: e => { const b = e.currentTarget; if (b.dataset.sure) run(b, () => store.deleteActivity(id, a.id), 'Șters.'); else { b.dataset.sure = 1; b.textContent = 'Apasă din nou ca să ștergi'; } } }, 'Șterge')))) : h('p.muted', 'Nimic încă.'));
  };
  d.sync = paint; paint();
  d.off = store.watchActivity(id, r => { acts = r.sort((a, b) => b.at.localeCompare(a.at)); paint(); }, e => toast(explain(e)));
}
function logForm(id) {
  const c = S.companies.find(x => x.id === id);
  const type = h('select', L.TYPES.map(([v, t]) => opt(v, t, 'apel'))), at = h('input', { type: 'datetime-local', value: L.nowIso(), max: L.today() + 'T23:59' });
  const text = h('textarea', { placeholder: 'Ce s-a discutat', required: true }), stage = h('select', L.STAGES.map(([v, t]) => opt(v, t, c.stage)));
  const na = h('input', { value: c.nextAction || '', placeholder: 'De exemplu: sună din nou' }), nd = h('input', { type: 'date', value: c.nextDate || '' });
  let touched = false; stage.onchange = () => { touched = true; };
  type.onchange = () => { const cur = S.companies.find(x => x.id === id); if (!touched) stage.value = type.value === 'raspuns' && ['de_contactat', 'contactat', 'followup'].includes(cur.stage) ? 'raspuns' : type.value === 'demo' && !['oferta', 'client'].includes(cur.stage) ? 'demo' : cur.stage; };
  const btn = h('button.btn.pri', { type: 'submit' }, 'Salvează în istoric');
  return h('form.card', { onsubmit: async e => {
    e.preventDefault(); const cur = S.companies.find(x => x.id === id), when = at.value || L.nowIso(), day = when.slice(0, 10), t = type.value;
    const p = { stage: stage.value, nextAction: na.value.trim(), nextDate: nd.value, updatedAt: L.nowIso(), updatedBy: S.user.email };
    if (L.CONTACT_TYPES.includes(t) || t === 'raspuns') { if (!cur.firstContact) p.firstContact = day; if (day > (cur.lastContact || '')) p.lastContact = day; if (p.stage === 'de_contactat') p.stage = 'contactat'; }
    const a = [act(t, text.value.trim(), when)]; if (p.stage !== cur.stage) a.push(act('sistem', `Etapă: ${L.STAGE[cur.stage]} → ${L.STAGE[p.stage]}`, when));
    if (await run(btn, () => store.saveCompany(id, p, a), 'Salvat.')) { text.value = ''; stage.value = p.stage; touched = false; at.value = L.nowIso(); if (dlg) dlg.dirty = false; }
  } }, h('h3', 'Adaugă în istoric'), h('div.f', lab('Ce ai făcut', type), lab('Când', at), lab('Detalii', text, 1), lab('Etapă', stage), lab('Dată următoare', nd), lab('Ce urmează', na, 1)), h('div', btn));
}

function editCompany(c, q = '') {
  const isNew = !c, v = c || L.blank(), adm = isAdmin();
  if (isNew && q) { if (/@/.test(q)) v.email = q; else if (/^[\d+\s()-]{7,}$/.test(q)) v.phone = q; else v.name = q; }
  const F = {}, inp = (k, t, a = {}, w) => lab(t, F[k] = h('input', { value: v[k] ?? '', ...a }), w), dl = (id, k) => h('datalist', { id }, uniq(k).map(x => h('option', { value: x })));
  F.notes = h('textarea', { value: v.notes || '' }); F.dnc = h('input', { type: 'checkbox', checked: v.dnc, disabled: v.dnc && !adm }); F.dncReason = h('input', { value: v.dncReason || '', disabled: v.dnc && !adm });
  F.stage = h('select', L.STAGES.map(([a, b]) => opt(a, b, v.stage)));
  F.owner = h('select', opt('', 'Nimeni', v.owner), team().map(e => opt(e, nameOf(e), v.owner)));
  const mine = h('input', { type: 'checkbox', checked: !adm }), warn = h('div', { role: 'status' }), btn = h('button.btn.pri', { type: 'submit' }, isNew ? 'Adaugă firma' : 'Salvează');
  const reason = lab('Motivul', F.dncReason, 1), tog = () => { reason.hidden = !F.dnc.checked; }; F.dnc.onchange = tog; tog();
  let block = false;
  const check = () => {
    const d = L.duplicates({ id: c?.id, name: F.name.value, email: F.email.value, phone: F.phone.value, website: F.website.value }, S.companies).slice(0, 5);
    block = isNew && d.some(x => x.sure); btn.disabled = block && !adm;
    warn.replaceChildren(...(d.length ? [h('div.banner.' + (d[0].sure ? 'bad' : 'warn'), h('p', d[0].sure ? 'Firma e deja în CRM:' : 'Vezi dacă nu e aceeași firmă:'), d.map(x => h('div', h('button.link', { type: 'button', onclick: () => openCompany(x.c.id) }, x.c.name), ` (${x.why}, ${x.c.dnc ? 'nu contacta' : (L.STAGE[x.c.stage] || '').toLowerCase()})`)))] : []));
  };
  const form = h('form.card', { onsubmit: async e => {
    e.preventDefault(); const name = F.name.value.trim(); if (!name) return;
    const p = Object.fromEntries(['name', 'vertical', 'city', 'person', 'phone', 'email', 'website', 'address', 'notes'].map(k => [k, F[k].value.trim()]));
    Object.assign(p, { stage: F.stage.value, dnc: F.dnc.checked, dncReason: F.dnc.checked ? F.dncReason.value.trim() : '', updatedAt: L.nowIso(), updatedBy: S.user.email });
    if (adm) { p.owner = F.owner.value; if (p.owner !== v.owner) p.ownerUntil = 0; }
    const id = c?.id || store.newId(), acts = [];
    if (isNew) { const own = adm ? p.owner : mine.checked ? S.user.email : ''; Object.assign(p, { ...L.blank(), ...p, owner: own, ownerUntil: own && !adm ? Date.now() + L.HOLD_DAYS * 864e5 : 0, source: 'Adăugat în CRM', createdBy: S.user.email, createdAt: L.nowIso() }); acts.push(act('sistem', 'Firmă adăugată')); }
    else { if (p.stage !== v.stage) acts.push(act('sistem', `Etapă: ${L.STAGE[v.stage]} → ${L.STAGE[p.stage]}`)); if (p.dnc !== v.dnc) acts.push(act('sistem', p.dnc ? 'Marcată „Nu contacta”. ' + p.dncReason : 'Scoasă de la „Nu contacta”')); if (adm && p.owner !== v.owner) acts.push(act('sistem', p.owner ? 'Responsabil: ' + nameOf(p.owner) : 'Fără responsabil')); }
    if (await run(btn, () => store.saveCompany(id, p, acts, isNew), isNew ? 'Firmă adăugată.' : 'Salvat.')) setTimeout(() => openCompany(id), 0);
  } }, h('div.f', inp('name', 'Nume', { required: true }, 1), inp('email', 'Email', { type: 'email' }), inp('phone', 'Telefon', { type: 'tel' }), inp('website', 'Site', {}, 1), h('div.w', warn), inp('person', 'Persoană de contact'),
    inp('city', 'Oraș', { list: 'dl-c' }), inp('vertical', 'Domeniu', { list: 'dl-v' }), inp('address', 'Adresă', {}, 1), lab('Etapă', F.stage), adm && lab('Responsabil', F.owner), lab('Note', F.notes, 1),
    isNew && !adm && h('label.chk.w', mine, 'Rezerv-o pentru mine 60 de zile'), h('label.chk.w', F.dnc, 'Nu contacta niciodată'), reason), dl('dl-c', 'city'), dl('dl-v', 'vertical'),
    h('div.acts', btn, !isNew && adm && h('button.btn.bad', { type: 'button', onclick: e => { const b = e.currentTarget; if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Apasă din nou ca să ștergi definitiv'; } else run(b, () => store.deleteCompany(c.id), 'Firmă ștearsă.').then(ok => ok && dlg?.close()); } }, 'Șterge firma')));
  for (const k of ['name', 'email', 'phone', 'website']) F[k].addEventListener('input', check);
  modal(isNew ? 'Firmă nouă' : 'Modifică firma', form); check();
}

const pct = x => new Intl.NumberFormat('ro-RO', { style: 'percent', maximumFractionDigits: 2 }).format(x);
function vDeals() {
  if (!priced()) return [h('h1', 'Vânzări'), h('div.banner.warn', isAdmin() ? 'Lipsesc prețurile și procentele. Importă fișierul de la Echipă.' : 'Bogdan nu a trecut încă prețurile.')];
  const adm = isAdmin(), k = L.commissions(S.deals), D = [...S.deals].sort((a, b) => b.signed.localeCompare(a.signed));
  const by = {}; for (const d of D) { const x = by[d.agent] ||= { n: new Set(), e: 0, p: 0, t: 0 }, m = k.get(d.id); x.n.add(d.companyId); x.e += m.earned; x.p += d.paidOut || 0; x.t += m.total; }
  const th = (...a) => h('thead', h('tr', a.map((t, i) => h(i > 1 ? 'th.r' : 'th', t))));
  return [h('div.head', h('h1', adm ? 'Vânzări' : 'Comisioanele mele'), adm && h('button.btn.pri', { onclick: () => editDeal() }, 'Trece o vânzare')),
    D.length > 0 && h('section.sec', h('h2', 'Comision pe colaborator'), h('div.list.tw', h('table', th('Colaborator', 'Clienți', 'Câștigat', 'Plătit', 'De plătit', 'Maxim în 12 luni'), h('tbody', Object.entries(by).map(([e, x]) => h('tr', h('td', nameOf(e)), h('td', x.n.size), [x.e, x.p, x.e - x.p, x.t].map(n => h('td.r.num', L.eur(n))))))))),
    h('section.sec', h('h2', 'Vânzări'), h('div.list', D.length ? D.map(d => { const m = k.get(d.id), kind = L.KINDS.find(x => x[0] === d.kind)[1];
      return h(adm ? 'button.row' : 'div.row', { onclick: adm ? () => editDeal(d) : null }, h('span.n', d.companyName), h('span.pill.num', L.eur(m.earned)),
        h('span.m', [d.pack, `${L.eur(d.setup)}${d.monthly ? ' + ' + L.eur(d.monthly) + '/lună' : ''}`, kind, nameOf(d.agent), 'semnat ' + L.fmt(d.signed)].join(' · ')),
        h('span.m', `Clientul ${m.pos} · ${pct(m.up)} din ${d.monthly ? 'configurare, ' + pct(m.mo) + ' din abonament' : 'plată'} · ${d.upfrontPaid ? 'plată inițială încasată' : 'plată inițială neîncasată'}${d.monthly ? `, ${d.monthsPaid || 0} luni plătite` : ''}`)); }) : h('p.empty', 'Nicio vânzare încă.'))),
    h('p.muted.small', 'Comisionul se calculează doar din banii încasați, din suma din contract, pentru primele 12 luni.')];
}
function editDeal(d, c) {
  const v = d || { companyId: c?.id || '', companyName: c?.name || '', agent: (c && L.heldBy(c)) || '', pack: 'AI Receptionist', kind: 'inchisa', setup: 490, monthly: 179, signed: L.today(), upfrontPaid: false, monthsPaid: 0, paidOut: 0, payout: 'lunar' };
  const num = (k, max) => h('input', { type: 'number', min: 0, max, step: max ? 1 : '0.01', inputmode: 'decimal', value: v[k] || 0 });
  const comp = h('select', { required: true }, opt('', 'Alege firma', v.companyId), S.companies.filter(x => !x.dnc || x.id === v.companyId).map(x => opt(x.id, x.name, v.companyId)));
  const agent = h('select', { required: true }, opt('', 'Alege', v.agent), [...new Set([...team(), ...(v.agent ? [v.agent] : [])])].map(e => opt(e, nameOf(e), v.agent)));
  const pack = h('select', L.PACKAGES.map(p => opt(p[0], p[0], v.pack))), kind = h('select', L.KINDS.map(k => opt(k[0], k[1], v.kind))), setup = num('setup'), monthly = num('monthly');
  const signed = h('input', { type: 'date', value: v.signed, required: true }), up = h('input', { type: 'checkbox', checked: v.upfrontPaid }), months = num('monthsPaid', 12), paid = num('paidOut'), payout = h('select', opt('lunar', 'Lunar', v.payout), opt('final', 'O dată, după 12 luni', v.payout));
  const note = h('div', { role: 'status' }), btn = h('button.btn.pri', { type: 'submit' }, 'Salvează'), ml = lab('Abonament pe lună, €', monthly), mp = lab('Luni plătite de client', months), pl = lab('Plata comisionului', payout);
  const check = () => { const p = L.PACKAGES.find(x => x[0] === pack.value), bad = []; if (+setup.value < p[1] || +setup.value > p[2]) bad.push(`plata inițială ar trebui să fie între ${L.eur(p[1])} și ${L.eur(p[2])}`); if (!p[5] && (+monthly.value < p[3] || +monthly.value > p[4])) bad.push(`abonamentul între ${L.eur(p[3])} și ${L.eur(p[4])}`);
    ml.hidden = mp.hidden = pl.hidden = !!p[5]; note.replaceChildren(...(bad.length ? [h('div.banner.warn', 'În afara listei de prețuri: ' + bad.join(', ') + '.')] : [])); };
  pack.onchange = () => { const p = L.PACKAGES.find(x => x[0] === pack.value); setup.value = p[1]; monthly.value = p[3]; if (p[5]) months.value = 0; check(); }; setup.oninput = monthly.oninput = check; check();
  modal(d ? 'Modifică vânzarea' : 'Vânzare nouă', h('form.card', { onsubmit: async e => {
    e.preventDefault(); const co = S.companies.find(x => x.id === comp.value), id = d?.id || store.newId();
    const x = { companyId: comp.value, companyName: co?.name || v.companyName, agent: agent.value, pack: pack.value, kind: kind.value, setup: +setup.value, monthly: +monthly.value, signed: signed.value, upfrontPaid: up.checked, monthsPaid: +months.value, paidOut: +paid.value, payout: payout.value };
    if (await run(btn, async () => { await store.put('deals', id, x); if (co && co.stage !== 'client') await store.saveCompany(co.id, { stage: 'client' }, [act('sistem', `Client nou: ${x.pack}`)]); }, 'Salvat.')) dlg?.close();
  } }, h('div.f', lab('Firma', comp, 1), lab('Cine a adus clientul', agent), lab('Fel', kind), lab('Pachet', pack), lab('Data semnării', signed), lab('Plată inițială, €', setup), ml, h('div.w', note), h('label.chk.w', up, 'Clientul a achitat plata inițială'), mp, pl, lab('Comision plătit deja, €', paid)),
    h('div.acts', btn, d && h('button.btn.bad', { type: 'button', onclick: e => { const b = e.currentTarget; if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Apasă din nou ca să ștergi'; } else run(b, () => store.remove('deals', d.id), 'Șters.').then(ok => ok && dlg?.close()); } }, 'Șterge'))));
}

function vTeam() {
  const adm = isAdmin(), me = h('div.card', h('p', 'Ești conectat ca ', h('b', S.user.email)), h('div', h('button.btn', { onclick: () => store.logout() }, 'Ieși din cont')));
  if (!adm) return [h('h1', 'Cont'), me];
  const em = h('input', { type: 'email', required: true, placeholder: 'nume@gmail.com' }), nm = h('input', { required: true }), ro = h('select', opt('agent', 'Colaborator', 'agent'), opt('admin', 'Admin', 'agent')), btn = h('button.btn.pri', { type: 'submit' }, 'Dă acces');
  const file = h('input', { type: 'file', accept: '.json,application/json' }), info = h('p.muted.small', { role: 'status' }, lastInfo || 'Firmele care există deja se completează, nu se dublează.');
  return [h('h1', 'Echipă'), h('section.sec', h('h2', 'Cine are acces'), h('div.list', [{ id: L.OWNER, name: 'Bogdan', role: 'admin', active: true, fix: true }, ...S.members.filter(m => m.id !== L.OWNER)].map(m => h('div.row', h('span.n', m.name), m.fix ? h('span.pill', 'Proprietar') : h('button.btn', { onclick: e => run(e.currentTarget, () => store.patch('members', m.id, { active: !m.active }), m.active ? 'Accesul a fost oprit.' : 'Are din nou acces.') }, m.active ? 'Oprește accesul' : 'Dă acces din nou'), h('span.m', `${m.id} · ${m.role === 'admin' ? 'Admin' : 'Colaborator'}${m.active ? '' : ' · fără acces'}`))))),
    h('form.card', { onsubmit: async e => { e.preventDefault(); const id = em.value.trim().toLowerCase(); if (await run(btn, () => store.put('members', id, { name: nm.value.trim(), role: ro.value, active: true, addedAt: L.nowIso() }), 'Are acces acum.')) { em.value = nm.value = ''; document.activeElement?.blur(); draw(true); } } }, h('h3', 'Adaugă pe cineva'), h('div.f', lab('Nume', nm), lab('Contul de Google', em), lab('Rol', ro)), h('p.muted.small', 'Colaboratorul vede toate firmele, dar doar comisioanele lui. Adminul vede și schimbă tot.'), h('div', btn)),
    h('section.card', h('h3', 'Date'), lab2('Importă firme (fișier .json)', file), info, h('div.acts', h('button.btn.pri', { onclick: e => run(e.currentTarget, async () => { busy = true; try { await doImport(file, info); lastInfo = info.textContent; } finally { busy = false; } }) }, 'Importă'), h('button.btn', { onclick: e => run(e.currentTarget, () => backup(info), 'Copia e descărcată.') }, 'Descarcă o copie'), h('button.btn', { onclick: exportCsv }, 'Descarcă CSV'))), me];
}
const lab2 = (t, el) => h('label.lab', t, el);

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
  save(`peaklogic-firme-${L.today()}.csv`, '\ufeff' + [cols.map(c => q(c[1])), ...S.companies.map(c => cols.map(([k]) => q(k === 'stage' ? L.STAGE[c.stage] : k === 'dnc' ? (c.dnc ? 'da' : '') : k === 'owner' ? nameOf(L.heldBy(c)) : c[k])))].map(r => r.join(',')).join('\r\n'), 'text/csv');
}

if (!store) loginView('CRM-ul e aproape gata. Mai trebuie legat de contul Firebase.');
else { loginView(); store.onUser(start); }
