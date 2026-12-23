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
  t.replaceChildren(m, ...(undo ? [h('button', { type: 'button', onclick: () => { t.classList.remove('on'); undo(); } }, 'Undo')] : []));
  t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), undo ? 7000 : 3500);
}
const ERR = [[/permission/, 'You are not allowed to change this.'], [/popup-closed|cancelled-popup/, 'You closed the sign-in window. Try again.'], [/popup-blocked/, 'Your browser blocked the sign-in window. Allow pop-ups and try again.'], [/unauthorized-domain/, 'This address is not on the Authorized domains list in Firebase.']];
const explain = e => ERR.find(([r]) => r.test(e?.code || e?.message || ''))?.[1] || 'Not saved. Check your internet connection and try again.';
async function run(btn, fn, ok) {
  if (btn.disabled) return false; btn.disabled = true;
  try { await fn(); if (ok) toast(ok); return true; } catch (e) { console.error(e); toast(explain(e)); return false; } finally { btn.disabled = false; }
}
const opt = (v, t, sel) => h('option', { value: v, selected: v === sel }, t);
const lab = (t, el) => h('label.f', t, el);
// Ștergerea cere a doua apăsare.
const sure = (text, ask, fn, cls = 'button.link.stop') => h(cls, { type: 'button', onclick: e => { const b = e.currentTarget; if (b.dataset.sure) fn(b); else { b.dataset.sure = 1; b.textContent = ask; } } }, text);

const PLURAL = [['nou', 'New'], ['contactat', 'Contacted'], ['discutie', 'In talks'], ['client', 'Clients']];
// În previzualizări adresa nu se poate schimba, dar butonul Înapoi trebuie să meargă.
const nav = (how, state, url) => { try { history[how](state, '', url); } catch { history[how](state, ''); } };
const store = createStore();
const F0 = { q: '', stage: '', city: '', vertical: '', owner: '' };
const S = { user: null, me: null, companies: [], members: [], deals: [], pricing: null, services: null, ready: {}, tab: 'today', f: { ...F0 }, limit: 50, allTasks: false };
let offs = [], dlg = null, pending = false, busy = false, lastInfo = '';
const isAdmin = () => S.user?.email === L.OWNER || !!(S.me?.active && S.me.role === 'admin');
const nameOf = e => !e ? '' : S.members.find(m => m.id === e)?.name || (e === L.OWNER ? 'Bogdan' : e.split('@')[0]);
const team = () => [...new Set([L.OWNER, ...S.members.filter(m => m.active).map(m => m.id)])];
// Cine e în legătură cu firma: cine a rezervat-o sau, dacă nu e nimeni, cine a vorbit ultimul.
const inTouch = c => L.heldBy(c) || c.lastBy || '';
const find = id => S.companies.find(c => c.id === id);
const stamp = () => ({ updatedAt: L.nowIso(), updatedBy: S.user.email });
const act = (type, text, at = L.nowIso()) => ({ id: L.hash(at + type + text + S.user.email + Math.random()), type, text, at, by: S.user.email });
const many = (n, one, more) => n === 1 ? '1 ' + one : `${n} ${more}`;

function loginView(msg, wrong) {
  root.replaceChildren(h('main.login', h('img', { src: 'mark.png', alt: 'PeakLogic Digital', width: 150, height: 160 }), h('h1', 'PeakLogic CRM'),
    h('p.mute', { role: msg ? 'alert' : null }, msg || 'Only invited people can sign in. Use the Google account you gave Bogdan.'),
    store && !wrong && h('button.btn.pri.full', { onclick: e => run(e.currentTarget, () => store.login()) }, 'Sign in with Google'),
    wrong && h('button.btn.full', { onclick: () => store.logout() }, 'Try another account')));
}
function stop() { offs.forEach(f => f()); offs = []; if (dlg) { dlg.dirty = false; kill(); } Object.assign(S, { companies: [], members: [], deals: [], pricing: null, services: null, ready: {}, me: null }); }
function start(user) {
  stop(); S.user = user; if (!user) return loginView();
  root.replaceChildren(h('p.boot', 'Loading companies…'));
  const denied = e => { console.error(e); if (/permission/.test(e.code || '')) { stop(); loginView(`${user.email} does not have access. Send this address to Bogdan and he can add you.`, true); } else toast(explain(e)); };
  let off = null, mode = ''; offs.push(() => off?.());
  offs.push(store.watch('members', null, r => {
    S.members = r; S.me = r.find(m => m.id === user.email); S.ready.members = true;
    const m = isAdmin() ? 'all' : 'mine';
    if (m !== mode) { off?.(); mode = m; off = store.watch('deals', m === 'all' ? null : user.email, d => { S.deals = d; refresh(); }, denied); }
    refresh();
  }, denied));
  offs.push(store.watch('settings', null, r => { S.pricing = r.find(x => x.id === 'pricing') || null; S.services = r.find(x => x.id === 'services') || null; L.setPricing(S.pricing); refresh(); }, denied));
  offs.push(store.watch('companies', null, r => { S.companies = r.sort((a, b) => a.name.localeCompare(b.name, 'ro')); S.ready.companies = true; refresh(); }, denied));
}
function refresh() {
  if (!S.ready.members || !S.ready.companies) return;
  if (!$('header.top')) { shell(); const [, t, id] = location.hash.match(/^#(\w+)(?:\/(.+))?$/) || []; if (TABS[t]) S.tab = t; draw(true); if (t === 'company' && find(id)) { nav('replaceState', null, '#' + S.tab); openCompany(id); } return; }
  if (dlg) { pending = true; dlg.sync?.(); return; }
  draw();
}

const TABS = { today: ['Today', vToday], companies: ['Companies', vCompanies], services: ['Services', vServices], commissions: ['Commissions', vDeals], account: ['', vTeam] };
function shell() {
  root.replaceChildren(h('a.skip', { href: '#main', onclick: e => { e.preventDefault(); $('main').focus(); } }, 'Skip to content'),
    h('header.top', h('div.brand', { translate: 'no' }, h('img', { src: 'mark.png', alt: '', width: 150, height: 160 }), 'PeakLogic'),
      h('nav.tabs', { 'aria-label': 'Sections' }, ['today', 'companies', 'services', 'commissions'].map(k => h('button', { 'data-t': k, onclick: () => go(k) }, TABS[k][0]))),
      h('button.me', { 'data-t': 'account', onclick: () => go('account') }, isAdmin() ? 'Team' : 'Account')), h('main', { id: 'main', tabindex: -1 }));
}
function go(t, f) { S.tab = t; if (f) S.f = { ...F0, ...f }; S.limit = 50; nav('replaceState', null, '#' + t); draw(true); scrollTo(0, 0); }
function draw(force) {
  document.querySelectorAll('header.top [data-t]').forEach(b => b.dataset.t === S.tab ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  const m = $('main'), ae = document.activeElement;
  if (!force && S.tab === 'companies') return results(); // nu deranjăm pe cine scrie în căutare
  if (!force && S.tab === 'account' && (busy || m.contains(ae) && /INPUT|SELECT/.test(ae.tagName))) return;
  m.replaceChildren(...TABS[S.tab][1]().filter(Boolean));
  if (S.tab === 'companies') results();
}

const place = c => [c.vertical, c.city].filter(Boolean).join(', ');
function status(c) { // ce scrie în dreapta firmei
  const own = L.heldBy(c);
  if (c.dnc) return ['stop', 'Do not contact'];
  if (c.stage === 'nou') return ['nou', own ? 'Claimed' : 'Free'];
  return [c.stage, L.STAGE[c.stage], c.lastContact && L.fmt(c.lastContact)];
}
const whoLine = c => inTouch(c) ? (c.dnc ? 'Last contact by ' : 'In touch: ') + nameOf(inTouch(c)) : 'In touch: nobody yet';
const claimable = c => !c.dnc && c.stage === 'nou' && !c.firstContact && !L.heldBy(c);
// Preia firma pentru 60 de zile; dacă altcineva a luat-o între timp, serverul refuză.
async function claim(b, id) {
  const set = (p, t) => store.saveCompany(id, { ...p, ...stamp() }, [act('sistem', t)]);
  if (await run(b, () => set({ owner: S.user.email, ownerUntil: Date.now() + L.HOLD_DAYS * 864e5 }, 'Claimed for 60 days'))) toast(`${find(id)?.name || 'It'} is yours for 60 days.`, () => run(b, () => set({ owner: '', ownerUntil: 0 }, 'Claim cancelled'), 'Claim cancelled.'));
}
function row(c) { return claimable(c) ? h('div.free', rowBody(c), h('button.btn.pri.claim', { 'aria-label': 'Claim ' + c.name, onclick: e => claim(e.currentTarget, c.id) }, 'Claim')) : rowBody(c); }
function rowBody(c) { const [k, t, s] = status(c); return h('button.row', { onclick: () => openCompany(c.id) }, h('span.n', c.name), h('span.d', place(c)), h('span.d.who', whoLine(c)), !claimable(c) && h('span.r.st-' + k, t, s && h('small', s))); }
function taskRow(c) {
  const t = L.today(), d = c.nextDate, late = d <= t;
  return h('button.row.task', { onclick: () => openCompany(c.id) }, h(late ? 'span.day.late' : 'span.day', d === t ? h('span', h('b', { style: 'font-size:17px' }, 'Today')) : [h('b.num', +d.slice(8)), h('span', L.MON[+d.slice(5, 7) - 1])]),
    h('span.n', c.name), h('span.d', (d < t ? 'Late. ' : '') + (c.nextAction || 'Get back to them')), h('span.d.who', whoLine(c)));
}
const count = k => S.companies.filter(c => !c.dnc && c.stage === k).length;

function vToday() {
  const mine = c => isAdmin() || inTouch(c) === S.user.email;
  const T = S.companies.filter(c => !c.dnc && c.nextDate && mine(c)).sort((a, b) => a.nextDate.localeCompare(b.nextDate)), show = S.allTasks ? T : T.slice(0, 6);
  return [h('section.sec', h('h1', 'Have a company in mind?'), h('p.mute', 'First check if someone has already contacted it.'), h('button.find', { onclick: () => { go('companies', {}); $('#q').focus(); } }, icon(LENS), 'Search name, phone or email')),
    S.companies.length === 0 && isAdmin() && h('div.say.warn', 'The list is empty. Open Team and import the companies.'),
    h('section.sec', h('h2', 'To do'), show.length ? h('div.rows', show.map(taskRow)) : h('p.none', 'Nothing planned. When you note a conversation, you also choose when to get back.'), T.length > show.length && h('button.btn', { onclick: () => { S.allTasks = true; draw(true); } }, `Show all (${T.length})`)),
    h('section.sec', h('h2', 'Where companies stand'), h('div.climb',
      h('div', { 'aria-hidden': 'true', html: '<svg viewBox="0 0 400 84" preserveAspectRatio="none" fill="none" stroke-width="12" stroke-linecap="round"><g vector-effect="non-scaling-stroke"><path vector-effect="non-scaling-stroke" stroke="#0482C3" d="M250 44C290 44 300 12 350 12"/><path vector-effect="non-scaling-stroke" stroke="#2561E7" d="M150 62C200 62 200 44 250 44"/><path vector-effect="non-scaling-stroke" stroke="#0D172A" d="M12 74C80 74 90 62 150 62"/></g></svg>' }), h('div.top', { 'aria-hidden': 'true' }),
      h('ol', PLURAL.map(([k, t]) => h('li', h('button', { onclick: () => go('companies', { stage: k }) }, h('b.num', count(k)), h('span', t)))))))];
}

const uniq = k => [...new Set(S.companies.map(c => c[k]).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ro'));
const inStage = (c, s) => !s || (s === 'stop' ? c.dnc : !c.dnc && c.stage === s);
function vCompanies() {
  const f = S.f, q = h('input', { id: 'q', type: 'search', name: 'cauta', autocomplete: 'off', spellcheck: 'false', enterkeyhint: 'search', placeholder: 'Name, phone or email', 'aria-label': 'Search for a company', value: f.q, oninput: e => { f.q = e.target.value; S.limit = 50; results(); } });
  const sel = (k, t, all, o) => lab(t, h('select', { onchange: e => { f[k] = e.target.value; results(); } }, opt('', all, f[k]), o.map(([v, x]) => opt(v, x, f[k]))));
  return [h('section.sec', h('div.head', h('h1', 'Companies'), h('button.btn.pri', { onclick: () => editCompany() }, 'Add company')), h('div.find', icon(LENS), q),
    h('div.chips', { role: 'group', 'aria-label': 'Stage' }, [['', 'All'], ...PLURAL, ['stop', 'Do not contact']].map(([k, t]) => h('button.chip', { 'data-s': k, onclick: () => { f.stage = k; S.limit = 50; results(); } }, t))),
    h('details', { open: !!(f.city || f.vertical || f.owner) }, h('summary', 'Filter by city, industry or person'), h('div.sec', sel('city', 'City', 'All cities', uniq('city').map(x => [x, x])), sel('vertical', 'Industry', 'All industries', uniq('vertical').map(x => [x, x])), sel('owner', 'Who is in touch', 'Everyone', team().map(e => [e, nameOf(e)]))))),
  h('section.sec', { id: 'res' })];
}
function results() {
  const f = S.f, q = f.q.trim(), box = $('#res');
  const base = S.companies.filter(c => (!f.city || c.city === f.city) && (!f.vertical || c.vertical === f.vertical) && (!f.owner || inTouch(c) === f.owner) && L.matches(c, q)), a = base.filter(c => inStage(c, f.stage));
  document.querySelectorAll('.chip[data-s]').forEach(b => b.setAttribute('aria-pressed', b.dataset.s === f.stage));
  const other = base.length - a.length, all = () => { S.f = { ...F0, q: f.q }; draw(true); };
  box.replaceChildren(...[h('p.mute', { role: 'status' }, a.length ? many(a.length, 'company', 'companies') : other ? 'Nothing here, but there is a match in another stage.' : q ? `“${q}” is not on the list.` : 'No companies here.'),
    a.length > 0 && h('div.rows', a.slice(0, S.limit).map(row)), a.length > S.limit && h('button.btn', { onclick: () => { S.limit += 100; results(); } }, 'Show more'),
    !a.length && other > 0 && h('button.btn', { onclick: all }, 'Search all stages'),
    !a.length && !other && (f.city || f.vertical || f.owner) && h('button.btn', { onclick: all }, 'Clear filters'),
    !base.length && q && !(f.city || f.vertical || f.owner) && h('div.say.free', h('b', 'This company is new'), 'Add it before you contact them, so everyone knows.', h('button.btn', { onclick: () => editCompany(null, q) }, 'Add company'))].filter(Boolean));
}

// Un singur panou deschis. Butonul Înapoi al telefonului îl închide.
function kill() { const d = dlg; if (!d) return; dlg = null; document.body.append($('#toast')); d.off?.(); d.close(); d.remove(); }
function sheet(label, content, back) {
  $('#toast').classList.remove('on'); const had = !!dlg, from = had ? dlg.from : document.activeElement; kill();
  const keep = h('div'), d = h('dialog', { 'aria-label': label }, h('div.bar', h('button.back', { type: 'button', onclick: () => leave(() => back ? back() : history.back()) }, icon(BACK, 20), 'Back'), keep), h('div.body', content));
  const leave = then => d.dirty ? ask(then) : then();
  const ask = then => { keep.replaceChildren(h('div.keep', { role: 'alert' }, 'You have not saved what you wrote.', h('div.acts', h('button.btn', { type: 'button', onclick: () => keep.replaceChildren() }, 'Stay here'), h('button.link.stop', { type: 'button', onclick: () => { d.dirty = false; then(); } }, 'Discard')))); d.scrollTo(0, 0); };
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
const intl = c => { const d = (c.phone || '').replace(/[^\d+]/g, ''); if (d.startsWith('+')) return d; if (d.startsWith('00')) return '+' + d.slice(2); if (c.city === 'Bucharest' || /^0\d{9}$/.test(d)) return '+4' + d; return /^[6789]\d{8}$/.test(d) ? '+34' + d : d; };
const until = c => c.ownerUntil ? ' until ' + L.fmt(L.today(new Date(c.ownerUntil))) : '';

function openCompany(id, note) {
  const c0 = find(id); if (!c0) return;
  let acts = null, all = false; const top = h('div.sec'), mid = h('div'), low = h('div.sec');
  top.style.gap = low.style.gap = '26px';
  const btn = h('button.btn.pri.full', { onclick: () => showLog() }, 'Note what happened');
  const showLog = () => { mid.replaceChildren(logForm(id, () => mid.replaceChildren(btn))); mid.querySelector('.chip').focus(); };
  mid.append(btn);
  const d = sheet(c0.name, [top, mid, low]); nav('replaceState', { sheet: 1 }, '#company/' + id);
  const save = (b, p, a, ok) => run(b, () => store.saveCompany(id, { ...p, ...stamp() }, a), ok);
  const move = async (b, to) => {
    const c = find(id), was = c.stage; if (to === was) return;
    const swap = (s, x, u) => save(b, { stage: s }, [act('sistem', `${L.STAGE[x]} → ${L.STAGE[s]}`)]).then(ok => ok && toast(`Moved to “${L.STAGE[s]}”.`, u && (() => swap(x, s))));
    swap(to, was, true);
  };
  const paint = () => {
    const c = find(id); if (!c) return history.back();
    const own = L.heldBy(c), me = S.user.email, adm = isAdmin(), tel = intl(c), site = web(c.website), map = web(c.maps), free = !own && !c.firstContact;
    const say = c.dnc ? h('div.say.stop', h('b', 'Do not contact this company'), c.dncReason)
      : own === me ? h('div.say', h('b', 'It is yours' + until(c)))
      : own ? h('div.say.warn', h('b', `${nameOf(own)} is in touch with them${until(c)}`), 'Talk to each other before you contact them.')
      : free ? h('div.say.free', h('b', 'This company is free'), 'Nobody has contacted it yet.', h('button.btn', { onclick: e => claim(e.currentTarget, id) }, 'Claim this company'))
      : h(adm ? 'div.say' : 'div.say.warn', h('b', `Already contacted on ${L.fmt(c.firstContact)}`), !adm && `Talk to ${nameOf(inTouch(c)) || 'Bogdan'} before you contact them.`);
    const links = c.dnc ? [] : [c.phone && h('a.btn', { href: 'tel:' + tel }, 'Call'), c.phone && /^\+(407|34[67])/.test(tel) && h('a.btn', { href: 'https://wa.me/' + tel.slice(1), target: '_blank', rel: 'noopener' }, 'WhatsApp'), c.email && !c.badEmail && h('a.btn', { href: 'mailto:' + c.email }, 'Email')].filter(Boolean);
    const at = L.STAGES.findIndex(s => s[0] === c.stage);
    top.replaceChildren(...[h('div', h('h1', c.name), h('p.mute', place(c))), say,
      !c.dnc && h('ol.path', { 'aria-label': 'Company stage' }, L.STAGES.map(([k, t], i) => h(i <= at ? 'li.on' : 'li', h('button', { 'aria-current': i === at ? 'step' : null, onclick: e => move(e.currentTarget, k) }, h('i'), t)))),
      h('div.touch', h('span.av', { 'aria-hidden': 'true' }, (nameOf(inTouch(c)) || '?')[0].toUpperCase()), h('div', h('b', inTouch(c) ? (c.dnc ? 'Last contact by ' : '') + nameOf(inTouch(c)) + (c.dnc ? '' : ' is in touch') : 'Nobody is in touch yet'), c.person && h('p.mute.sm', 'Speaks with ' + c.person), h('p.mute.sm', c.lastContact ? 'Last contact ' + L.fmt(c.lastContact) : 'No contact so far'))),
      links.length > 0 && h('div.go', links), !c.dnc && c.badEmail && h('p.none', 'This email does not work. Call them or find another address.'),
      !c.dnc && (c.nextDate || c.nextAction) && h('div', h('h3', 'Next step'), h('p', [c.nextDate && L.fmt(c.nextDate), c.nextAction].filter(Boolean).join(', ')))].filter(Boolean));
    mid.hidden = c.dnc;
    const link = (u, t) => h('a', { href: u, target: '_blank', rel: 'noopener noreferrer' }, t);
    const A = acts && (all ? acts : acts.slice(0, 5));
    low.replaceChildren(h('section.sec', h('h2', 'History'), !A ? h('p.none', 'Loading…') : A.length ? h('ol.tl', A.map(a => h('li', h('p', a.text || L.TYPE[a.type]), h('p.mute.sm', `${L.TYPE[a.type] || a.type}, ${L.fmt(a.at)}${a.by ? ', ' + nameOf(a.by) : ''}`),
        (adm || a.by === me) && a.type !== 'sistem' && a.by && sure('Delete', 'Press again to delete', b => run(b, () => store.deleteActivity(id, a.id), 'Deleted.'), 'button.link.stop.sm')))) : h('p.none', 'Nothing noted yet.'), acts?.length > 5 && !all && h('button.btn', { onclick: () => { all = true; paint(); } }, 'Show full history')),
      h('section.sec', h('h2', 'Contact details'), h('dl', [['Contact person', c.person], ['Phone', c.phone], ['Email', c.email], ['Website', site && link(site, new URL(site).hostname.replace(/^www\./, ''))], ['Address', c.address && (map ? link(map, c.address) : c.address)], ['Notes', c.notes]].filter(x => x[1]).map(([k, v]) => h('div', h('dt', k), h('dd', v)))), h('div', h('button.btn', { onclick: () => editCompany(c) }, 'Edit details'))),
      h('div.acts', adm && !c.dnc && S.pricing && h('button.link', { onclick: () => editDeal(null, c) }, 'Add a sale'),
        own === me && h('button.link', { onclick: e => save(e.currentTarget, { owner: '', ownerUntil: 0 }, [act('sistem', 'Claim cancelled')], 'The company is free again.') }, 'Give up this company'),
        !c.dnc ? h('button.link.stop', { onclick: () => closeCompany(c) }, 'Stop contacting this company') : adm && sure('Allow contact again', 'Sure? Press again', b => save(b, { dnc: false, dncReason: '' }, [act('sistem', 'Can be contacted again')], 'Can be contacted again.'), 'button.link')));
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
  const c = find(id), t = L.today(), type = pick('What happened?', 'tip', L.TYPES, () => { err.textContent = ''; });
  const text = h('textarea', { name: 'detalii', placeholder: 'In short, what you talked about' }), when = h('input', { type: 'date', name: 'data', value: t, max: t }), nd = h('input', { type: 'date', name: 'revin', min: t }), na = h('input', { name: 'urmeaza', autocomplete: 'off', placeholder: 'For example, call again' });
  const who = isAdmin() && team().length > 1 && h('select', team().map(e => opt(e, nameOf(e), S.user.email))), pers = h('input', { name: 'persoana', autocomplete: 'off', value: c.person || '', placeholder: 'Name and role' });
  const more = h('div.sec', { hidden: true }, lab('Date', nd), lab('What you need to do', na)), err = h('p', { role: 'alert', style: 'color:var(--rust);font-weight:600' });
  const next = pick('When will you get back to them?', 'revin', [[1, 'Tomorrow'], [7, 'In a week'], [30, 'In a month'], ['alta', 'Another day'], [0, 'No need']], v => { more.hidden = v === 0; if (v > 0) nd.value = L.addDays(t, v); if (v === 'alta') { nd.value = ''; nd.focus(); } });
  const btn = h('button.btn.pri', { type: 'submit' }, 'Save');
  return h('form', { onsubmit: async e => {
    e.preventDefault(); const k = type.get(), cur = find(id), day = when.value || t, at = day === t ? L.nowIso() : day + 'T12:00', p = stamp(), n = next.get(), by = who ? who.value : S.user.email;
    if (!k) { err.textContent = 'Choose what happened.'; type.el.querySelector('.chip').focus(); return; }
    if (k === 'nota' && !text.value.trim()) { err.textContent = 'Write a few words.'; text.focus(); return; }
    if (n === 'alta' && !nd.value) { err.textContent = 'Choose the day you will get back to them.'; nd.focus(); return; }
    if (k !== 'nota') { p.lastBy = by; if (!cur.firstContact) p.firstContact = day; if (day > (cur.lastContact || '')) p.lastContact = day; }
    if (['raspuns', 'intalnire'].includes(k) && ['nou', 'contactat'].includes(cur.stage)) p.stage = 'discutie'; else if (k !== 'nota' && cur.stage === 'nou') p.stage = 'contactat';
    if (pers.value.trim() !== (cur.person || '')) p.person = pers.value.trim();
    if (n !== null) Object.assign(p, n === 0 ? { nextDate: '', nextAction: '' } : { nextDate: nd.value, nextAction: na.value.trim() });
    if (await run(btn, () => store.saveCompany(id, p, [{ ...act(k, text.value.trim(), at), by }]))) { if (dlg) dlg.dirty = false; done(); toast(p.stage ? `Saved. The company is now in “${L.STAGE[p.stage]}”.` : 'Saved.'); }
  } }, type.el, who && lab('Who from our team', who), lab('Who you spoke to', pers), lab('Details', text), lab('When it happened', when), next.el, more, (c.nextDate || c.nextAction) && h('p.mute.sm', `Planned now: ${[c.nextDate && L.fmt(c.nextDate), c.nextAction].filter(Boolean).join(', ')}. It stays like this if you choose nothing.`), err, h('div.acts', btn, h('button.link', { type: 'button', onclick: () => { dlg.dirty = false; done(); } }, 'Discard')));
}
function closeCompany(c) {
  const err = h('p', { role: 'alert', style: 'color:var(--rust);font-weight:600' }), why = pick('Why?', 'motiv', [['They said no', 'They said no'], ['They asked us to stop writing', 'They asked us to stop writing'], ['', 'Another reason']]), txt = h('input', { name: 'motiv', autocomplete: 'off' }), btn = h('button.btn.pri', { type: 'submit' }, 'Stop contacting them');
  sheet('Stop contacting this company', h('form', { onsubmit: async e => { e.preventDefault(); if (why.get() === null) { err.textContent = 'Choose a reason.'; return; } const r = [why.get(), txt.value.trim()].filter(Boolean).join('. ');
    if (await run(btn, () => store.saveCompany(c.id, { dnc: true, dncReason: r, nextDate: '', nextAction: '', ...stamp() }, [act('sistem', 'Marked as do not contact. ' + r)]))) openCompany(c.id, 'Saved. The whole team can see not to contact them.'); } },
    h('div', h('h1', c.name), h('p.mute', 'It stays on the list, marked “Do not contact”. Only an admin can change this.')), why.el, lab('Details (optional)', txt), err, h('div', btn)), () => openCompany(c.id));
}
function editCompany(c, q = '') {
  const isNew = !c, v = c ? { ...c } : L.blank(), adm = isAdmin(), F = {};
  if (isNew && q) { if (/@/.test(q)) v.email = q; else if (/^[\d+\s()-]{7,}$/.test(q)) v.phone = q; else v.name = q; }
  const inp = (k, t, a = {}) => lab(t, F[k] = h('input', { name: k, autocomplete: 'off', value: v[k] ?? '', ...a })), dl = (id, k) => h('datalist', { id }, uniq(k).map(x => h('option', { value: x })));
  F.notes = h('textarea', { name: 'note', value: v.notes || '' }); F.owner = h('select', opt('', 'Nobody', v.owner), team().map(e => opt(e, nameOf(e), v.owner)));
  const mine = h('input', { type: 'checkbox', checked: true }), warn = h('div', { role: 'status' }), btn = h('button.btn.pri', { type: 'submit' }, isNew ? 'Add company' : 'Save');
  let twin = null;
  const check = () => {
    const d = L.duplicates({ id: c?.id, name: F.name.value, email: F.email.value, phone: F.phone.value, website: F.website.value }, S.companies).slice(0, 4); twin = isNew && d.find(x => x.sure);
    warn.replaceChildren(...(d.length ? [h('div.say' + (d[0].sure ? '.stop' : '.warn'), h('b', d[0].sure ? 'This company is already on the list' : 'Is it one of these?'), h('div', d.map(x => h('button.link', { type: 'button', style: 'display:block;color:inherit', onclick: () => { dlg.dirty = false; openCompany(x.c.id); } }, `${x.c.name} (${x.why})`))))] : []));
  };
  const form = h('form', { onsubmit: async e => {
    e.preventDefault(); if (twin && !adm) { warn.scrollIntoView({ block: 'center' }); return; }
    const p = { ...Object.fromEntries(['name', 'vertical', 'city', 'person', 'phone', 'email', 'website', 'address', 'notes'].map(k => [k, F[k].value.trim()])), ...stamp() }; if (!p.name) return F.name.focus();
    if (p.email !== v.email) p.badEmail = false; if (adm && !isNew && F.owner.value !== v.owner) Object.assign(p, { owner: F.owner.value, ownerUntil: 0 });
    const id = c?.id || store.newId(), acts = [];
    if (isNew) { const own = mine.checked ? S.user.email : ''; Object.assign(p, { ...L.blank(), ...p, owner: own, ownerUntil: own ? Date.now() + L.HOLD_DAYS * 864e5 : 0, source: 'Added in the CRM', createdBy: S.user.email, createdAt: L.nowIso() }); acts.push(act('sistem', 'Company added')); }
    else if (p.owner !== undefined) acts.push(act('sistem', p.owner ? nameOf(p.owner) + ' is now in touch with them' : 'Nobody is assigned'));
    if (await run(btn, () => store.saveCompany(id, p, acts, isNew))) { dlg.dirty = false; openCompany(id, isNew ? 'Company added.' : 'Saved.'); }
  } }, h('h1', isNew ? 'New company' : 'Edit details'), inp('name', 'Company name', { required: true }), inp('phone', 'Phone', { type: 'tel' }), inp('email', 'Email', { type: 'email', spellcheck: 'false' }), warn, inp('city', 'City', { list: 'dl-c' }), inp('vertical', 'Industry', { list: 'dl-v' }),
    h('details', { open: !isNew }, h('summary', 'More details'), h('div.sec', { style: 'gap:20px' }, inp('person', 'Contact person'), inp('website', 'Website', { spellcheck: 'false' }), inp('address', 'Address'), lab('Notes', F.notes), adm && !isNew && lab('Who is in touch', F.owner))),
    isNew && h('label.chk', mine, 'Claim it for me, for 60 days'), dl('dl-c', 'city'), dl('dl-v', 'vertical'),
    h('div.acts', btn, !isNew && adm && sure('Delete company', 'Press again, this cannot be undone', b => run(b, () => store.deleteCompany(c.id), 'Company deleted.').then(ok => { if (ok && dlg) { dlg.dirty = false; history.back(); } }))));
  for (const k of ['name', 'email', 'phone', 'website']) F[k].addEventListener('input', check);
  sheet(isNew ? 'New company' : 'Edit details', form, c && (() => openCompany(c.id))); check();
}

const pct = x => new Intl.NumberFormat('en-IE', { style: 'percent', maximumFractionDigits: 2 }).format(x);
function vDeals() {
  const adm = isAdmin(), D = [...S.deals].sort((a, b) => b.signed.localeCompare(a.signed)), k = L.commissions(S.deals), by = {};
  if (!S.pricing) return [h('h1', 'Commissions'), h('p.none', adm ? 'Prices are missing. Open Team and import the file.' : 'Bogdan has not added the prices yet.')];
  for (const d of D) { const x = by[d.agent] ||= { e: 0, p: 0 }; x.e += k.get(d.id).earned; x.p += d.paidOut || 0; }
  return [h('div.head', h('h1', 'Commissions'), adm && h('button.btn.pri', { onclick: () => editDeal() }, 'Add a sale')),
    ...Object.entries(by).map(([e, x]) => h('div.money', h('span', adm ? `To pay ${nameOf(e)}` : 'You will receive'), h('b.num', L.eur(x.e - x.p)), h('span.mute', `Earned in total ${L.eur(x.e)}, already paid ${L.eur(x.p)}`))),
    h('section.sec', h('h2', 'Sales'), D.length ? h('div.rows', D.map(d => { const m = k.get(d.id); return h(adm ? 'button.row' : 'div.row', { onclick: adm ? () => editDeal(d) : null }, h('span.n', d.companyName), h('span.d', `${d.pack}, ${L.fmt(d.signed)}${adm ? ', ' + nameOf(d.agent) : ''}. ${pct(m.up)} of the setup payment${d.monthly ? ` and ${pct(m.mo)} of ${many(Math.min(12, d.monthsPaid || 0), 'paid month', 'paid months')}` : ''}.`), h('span.r.num', L.eur(m.earned))); })) : h('p.none', 'No sales yet.')),
    D.length > 0 && h('p.mute.sm', 'Commission counts only what the client has actually paid, for the first 12 months.')];
}
function editDeal(d, c) {
  const v = d || { companyId: c?.id || '', companyName: c?.name || '', agent: (c && L.heldBy(c)) || '', pack: L.PACKAGES[0][0], kind: L.KINDS[0][0], setup: L.PACKAGES[0][1], monthly: L.PACKAGES[0][3], signed: L.today(), upfrontPaid: false, monthsPaid: 0, paidOut: 0, payout: 'lunar' };
  const num = (k, max) => h('input', { type: 'number', name: k, min: 0, max, step: max ? 1 : '0.01', inputmode: 'decimal', value: v[k] || 0 });
  const comp = h('select', { required: true }, opt('', 'Choose the company', v.companyId), S.companies.filter(x => !x.dnc || x.id === v.companyId).map(x => opt(x.id, x.name, v.companyId))), agent = h('select', { required: true }, opt('', 'Choose', v.agent), [...new Set([...team(), v.agent].filter(Boolean))].map(e => opt(e, nameOf(e), v.agent)));
  const pack = h('select', L.PACKAGES.map(p => opt(p[0], p[0], v.pack))), kind = h('select', L.KINDS.map(k => opt(k[0], k[1], v.kind))), setup = num('setup'), monthly = num('monthly'), signed = h('input', { type: 'date', value: v.signed, required: true }), up = h('input', { type: 'checkbox', checked: v.upfrontPaid }), months = num('monthsPaid', 12), paid = num('paidOut'), payout = h('select', opt('lunar', 'Every month', v.payout), opt('final', 'Once, after 12 months', v.payout));
  const note = h('div', { role: 'status' }), btn = h('button.btn.pri', { type: 'submit' }, 'Save'), sub = [lab('Monthly payment (€)', monthly), lab('Months the client has paid', months), lab('Commission is paid', payout)];
  const P = () => L.PACKAGES.find(x => x[0] === pack.value), check = () => { const p = P(), bad = []; if (+setup.value < p[1] || +setup.value > p[2]) bad.push(`the setup payment is between ${L.eur(p[1])} and ${L.eur(p[2])}`); if (!p[5] && (+monthly.value < p[3] || +monthly.value > p[4])) bad.push(`the monthly payment is between ${L.eur(p[3])} and ${L.eur(p[4])}`); sub.forEach(x => { x.hidden = p[5]; }); note.replaceChildren(...(bad.length ? [h('div.say.warn', 'In the price list, ' + bad.join(', and ') + '.')] : [])); };
  pack.onchange = () => { const p = P(); setup.value = p[1]; monthly.value = p[3]; if (p[5]) months.value = 0; check(); }; setup.oninput = monthly.oninput = check; check();
  sheet(d ? 'Edit sale' : 'New sale', h('form', { onsubmit: async e => {
    e.preventDefault(); const co = find(comp.value), id = d?.id || store.newId(), x = { companyId: comp.value, companyName: co?.name || v.companyName, agent: agent.value, pack: pack.value, kind: kind.value, setup: +setup.value, monthly: +monthly.value, signed: signed.value, upfrontPaid: up.checked, monthsPaid: +months.value, paidOut: +paid.value, payout: payout.value };
    if (await run(btn, async () => { await store.put('deals', id, x); if (co && co.stage !== 'client') await store.saveCompany(co.id, { stage: 'client', ...stamp() }, [act('sistem', 'New client, ' + x.pack)]); }, 'Saved.')) { dlg.dirty = false; history.back(); }
  } }, h('h1', d ? 'Edit sale' : 'New sale'), lab('Company', comp), lab('Who brought the client', agent), lab('How they brought it', kind), lab('Service', pack), lab('Date signed', signed), lab('Setup or one-time payment (€)', setup), sub[0], note, h('label.chk', up, 'The client has paid this'), sub[1], sub[2], lab('Commission already paid (€)', paid),
    h('div.acts', btn, d && sure('Delete sale', 'Press again to delete', b => run(b, () => store.remove('deals', d.id), 'Deleted.').then(ok => { if (ok) { dlg.dirty = false; history.back(); } })))));
}

function vServices() {
  const items = S.services?.items || [], groups = [...new Set(items.map(x => x.group))];
  if (!items.length) return [h('h1', 'Services'), h('p.none', isAdmin() ? 'Services are missing. Open Team and import the file.' : 'Bogdan has not added the services yet.')];
  return [h('section.sec', h('h1', 'Our services'), h('p.mute', 'What we offer and what it costs. Prices are in euros, excluding VAT.')),
    ...groups.map(g => h('section.sec', h('h2', g), h('div.svcs', items.filter(x => x.group === g).map((x, i) => h('details.svc', { open: g === groups[0] && i === 0 }, h('summary', h('span.n', x.name), h('span.d', x.short), h('span.price', x.price)),
      h('div.sec', h('ul.inc', x.included.map(t => h('li', t))), h('dl', h('div', h('dt', 'Good for'), h('dd', x.goodFor)), h('div', h('dt', 'Highest price you can agree'), h('dd', x.upTo)), x.note && h('div', h('dt', 'Good to know'), h('dd', x.note))))))))),
    h('section.sec', h('h2', 'When you talk to a client'), h('ul.inc', ['Agree any price between the two shown. Never go below the first one.', 'Clients can stop a monthly plan at any time, and their accounts and data stay with them.', 'Never promise a number of clients or first place on Google.', 'If they ask how a service is built, tell them Bogdan will answer that.'].map(t => h('li', t))))];
}
function vTeam() {
  const adm = isAdmin(), me = h('section.sec', h('p.mute', `You are signed in as ${S.user.email}.`), h('div', h('button.btn', { onclick: () => store.logout() }, 'Sign out')));
  if (!adm) return [h('h1', 'Account'), me];
  const em = h('input', { type: 'email', name: 'email', autocomplete: 'off', spellcheck: 'false', required: true, placeholder: 'name@gmail.com' }), nm = h('input', { name: 'nume', autocomplete: 'off', required: true }), ro = h('input', { type: 'checkbox' }), btn = h('button.btn.pri', { type: 'submit' }, 'Give access');
  const file = h('input', { type: 'file', accept: '.json,application/json' }), info = h('p.mute', { role: 'status' }, lastInfo || 'Companies already on the list are completed, never duplicated.');
  return [h('h1', 'Team'), h('div.rows', [{ id: L.OWNER, name: 'Bogdan', role: 'admin', active: true, fix: true }, ...S.members.filter(m => m.id !== L.OWNER)].map(m => h('div.row', h('span.n', m.name), h('span.d', m.id), h('span.r', m.fix ? 'Owner' : h('button.link', { onclick: e => run(e.currentTarget, () => store.patch('members', m.id, { active: !m.active }), m.active ? `${m.name} no longer has access.` : `${m.name} has access again.`) }, m.active ? 'Remove access' : 'Give access again'))))),
    h('form', { onsubmit: async e => { e.preventDefault(); const id = em.value.trim().toLowerCase(), n = nm.value.trim(); if (await run(btn, () => store.put('members', id, { name: n, role: ro.checked ? 'admin' : 'agent', active: true, addedAt: L.nowIso() }), `${n} now has access.`)) { document.activeElement?.blur(); draw(true); } } }, h('h2', 'Add someone'), lab('Name', nm), lab('Their Google account', em), h('label.chk', ro, 'Admin, can change everything'), h('p.mute.sm', 'A partner sees every company, but only their own commissions.'), h('div', btn)),
    h('details', h('summary', 'Import and backup'), h('div.sec', lab('Companies file (.json)', file), info, h('div.acts', h('button.btn.pri', { onclick: e => run(e.currentTarget, async () => { busy = true; try { await doImport(file, info); lastInfo = info.textContent; } finally { busy = false; } }) }, 'Import'), h('button.btn', { onclick: e => run(e.currentTarget, () => backup(info), 'Backup downloaded.') }, 'Download backup'), h('button.btn', { onclick: exportCsv }, 'Download for Excel')))), me];
}

async function doImport(input, info) {
  const f = input.files[0]; if (!f) { info.textContent = 'Choose the file first.'; return; }
  let data; try { data = JSON.parse(await f.text()); } catch { info.textContent = 'This file cannot be read.'; return; }
  if (!Array.isArray(data.companies)) { info.textContent = 'There are no companies in this file.'; return; }
  const byId = new Map(S.companies.map(c => [c.id, c])), byMail = new Map(S.companies.filter(c => c.email).map(c => [L.mailKey(c.email), c]));
  for (const k of ['pricing', 'services']) if (data.settings?.[k]) await store.put('settings', k, data.settings[k]);
  let add = 0, upd = 0, n = 0; const total = data.companies.length, jobs = [];
  for (const x of data.companies) {
    const old = byId.get(x.id) || byMail.get(L.mailKey(x.email)), acts = (x.activity || []).map(a => ({ by: '', ...a, id: a.id || 'i' + L.hash(a.at + a.type + a.text) }));
    if (!old) { const { activity, ...c } = x; jobs.push([x.id || store.newId(), { ...L.blank(), ...c, ownerUntil: +c.ownerUntil || 0, createdBy: c.createdBy || S.user.email, createdAt: c.createdAt || L.nowIso() }, acts, true]); add++; }
    else {
      // Actualizare: istoricul se adaugă, câmpurile goale se completează. Cu "set" se schimbă explicit.
      const p = { ...(x.set || {}) }; for (const k of ['phone', 'website', 'address', 'person', 'maps', 'email']) if (!old[k] && x[k]) p[k] = x[k];
      if (x.lastBy) p.lastBy = x.lastBy;
      if (acts.length) { const c = acts.filter(a => L.CONTACT_TYPES.includes(a.type) || a.type === 'raspuns').map(a => a.at.slice(0, 10)).sort(); if (c.length) { if (!old.firstContact || c[0] < old.firstContact) p.firstContact = c[0]; if (c.at(-1) > (old.lastContact || '')) p.lastContact = c.at(-1); } }
      if (Object.keys(p).length || acts.length) { jobs.push([old.id, { updatedAt: L.nowIso(), ...p }, acts, false]); upd++; }
    }
  }
  for (let i = 0; i < jobs.length; i += 15) { await Promise.all(jobs.slice(i, i + 15).map(j => store.saveCompany(...j))); n = Math.min(i + 15, jobs.length); info.textContent = `${n} of ${jobs.length}…`; }
  input.value = ''; info.textContent = `Done. Added: ${add}. Updated: ${upd}. In the file: ${total}.`;
}
const save = (name, text, type) => { const u = URL.createObjectURL(new Blob([text], { type })), a = h('a', { href: u, download: name }); a.click(); setTimeout(() => URL.revokeObjectURL(u), 5000); };
async function backup(info) { const A = await store.allActivity(S.companies.map(c => c.id), n => { info.textContent = `Preparing the backup: ${n} of ${S.companies.length}`; }); save(`peaklogic-crm-${L.today()}.json`, JSON.stringify({ version: 1, companies: S.companies.map(c => ({ ...c, activity: A[c.id] || [] })), settings: { pricing: S.pricing, services: S.services }, deals: S.deals, members: S.members }), 'application/json'); info.textContent = ''; }
function exportCsv() {
  const cols = [['name', 'Name'], ['vertical', 'Industry'], ['city', 'City'], ['person', 'Contact person'], ['phone', 'Phone'], ['email', 'Email'], ['website', 'Website'], ['stage', 'Stage'], ['dnc', 'Do not contact'], ['owner', 'Who is in touch'], ['firstContact', 'First contact'], ['lastContact', 'Last contact'], ['nextDate', 'Next date'], ['nextAction', 'Next step'], ['notes', 'Notes']];
  const q = s => { s = String(s ?? ''); if (/^[=@\t\r]|^[+-](?![\d\s()]+$)/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
  save(`peaklogic-companies-${L.today()}.csv`, '\ufeff' + [cols.map(c => q(c[1])), ...S.companies.map(c => cols.map(([k]) => q(k === 'stage' ? (c.dnc ? '' : L.STAGE[c.stage]) : k === 'dnc' ? (c.dnc ? 'yes' : '') : k === 'owner' ? nameOf(inTouch(c)) : c[k])))].map(r => r.join(',')).join('\r\n'), 'text/csv');
}

if (!store) loginView('The CRM is almost ready. It still needs to be connected.');
else { loginView(); store.onUser(start); }
