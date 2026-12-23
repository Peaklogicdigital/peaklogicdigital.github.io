export const OWNER = 'peaklogicdigital@gmail.com';
export const STAGES = [
  ['de_contactat', 'De contactat'], ['contactat', 'Contactat'], ['followup', 'Follow-up trimis'],
  ['raspuns', 'A răspuns'], ['demo', 'Demo'], ['oferta', 'Ofertă'], ['client', 'Client'],
  ['bounce', 'Email greșit'], ['pierdut', 'Nu e interesat']];
export const STAGE = Object.fromEntries(STAGES);
export const TYPES = [['apel', 'Apel'], ['email', 'Email'], ['whatsapp', 'WhatsApp'], ['intalnire', 'Întâlnire'],
  ['demo', 'Demo'], ['raspuns', 'Răspuns primit'], ['nota', 'Notă']];
export const TYPE = { ...Object.fromEntries(TYPES), bounce: 'Email întors', sistem: 'Modificare' };
export const CONTACT_TYPES = ['apel', 'email', 'whatsapp', 'intalnire', 'demo'];
export const HOLD_DAYS = 60;
// Prețurile și procentele stau în baza de date (settings/pricing), nu în cod, fiindcă pagina e publică.
export let PACKAGES = [], KINDS = [], LEVELS = [];
export function setPricing(p) {
  PACKAGES = (p?.packages || []).map(x => [x.name, x.setupMin, x.setupMax, x.monthMin, x.monthMax, !!x.once]);
  KINDS = (p?.kinds || []).map(x => [x.id, x.name, x.share]);
  LEVELS = (p?.levels || []).map(x => [x.upTo || Infinity, x.setup, x.monthly, x.once]);
}

const pad = n => String(n).padStart(2, '0');
export const today = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const nowIso = (d = new Date()) => `${today(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
export const addDays = (s, n) => { const [y, m, d] = s.split('-').map(Number); return today(new Date(y, m - 1, d + n)); };
const MON = ['ian', 'feb', 'mar', 'apr', 'mai', 'iun', 'iul', 'aug', 'sep', 'oct', 'nov', 'dec'];
export const fmt = s => { if (!s) return ''; const [y, m, d] = s.slice(0, 10).split('-').map(Number);
  return `${d} ${MON[m - 1]}${y === new Date().getFullYear() ? '' : ' ' + y}`; };
export const eur = n => new Intl.NumberFormat('ro-RO', { style: 'currency', currency: 'EUR' }).format(n || 0);

export const fold = s => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export const phoneKey = p => { const d = (p || '').replace(/\D/g, ''); return d.length >= 9 ? d.slice(-9) : ''; };
const FREE = /^(gmail|yahoo|hotmail|outlook|icloud|live|msn)\./;
const SHARED = new Set(['remax.ro', 'remax.es', 'imobiliare.ro', 'olx.ro', 'facebook.com', 'instagram.com', 'iadespana.es', 'lacasa.net', 'asisadental.es', 'google.com', 'linktr.ee']);
const okDom = d => d && !FREE.test(d) && !SHARED.has(d) ? d : '';
export const siteDomain = w => { try { return okDom(new URL(/^https?:/i.test(w) ? w : 'https://' + w).hostname.toLowerCase().replace(/^www\./, '')); } catch { return ''; } };
export const mailKey = e => { const [a, b] = (e || '').trim().toLowerCase().split('@'); return b ? (b === 'gmail.com' ? a.replace(/\./g, '') : a) + '@' + b : ''; };
const mailDomain = e => okDom((e || '').trim().toLowerCase().split('@')[1] || '');
const STOP = new Set('clinica clinic dental dent stomatologica stomatologie inmobiliaria imobiliare imobiliara agentie agentia agencia real estate barcelona bucuresti bucharest service auto taller talleres tallers srl sl the la el de en si and group grup grupo'.split(' '));
const words = n => fold(n).split(/[^a-z0-9]+/).filter(w => w.length > 2 && !STOP.has(w));

// Firme care par aceleași cu cea introdusă. sure = același email, telefon sau site.
export function duplicates(input, list) {
  const e = mailKey(input.email), p = phoneKey(input.phone), n = fold(input.name).trim(), w = words(input.name);
  const doms = new Set([siteDomain(input.website || ''), mailDomain(input.email)].filter(Boolean));
  const out = [];
  for (const c of list) {
    if (c.id === input.id) continue;
    let why = '', sure = true;
    if (e && mailKey(c.email) === e) why = 'același email';
    else if (p && phoneKey(c.phone) === p) why = 'același telefon';
    else if ([siteDomain(c.website || ''), mailDomain(c.email)].some(d => d && doms.has(d))) why = 'același site';
    else if (n && fold(c.name).trim() === n) why = 'același nume';
    else if (w.length) { const cw = words(c.name); if (w.every(x => cw.includes(x))) { why = 'nume asemănător'; sure = false; } }
    if (why) out.push({ c, why, sure });
  }
  return out.sort((a, b) => b.sure - a.sure);
}
export function matches(c, q) {
  if (!q) return true;
  const digits = q.replace(/\D/g, '');
  if (digits.length >= 5 && !/[a-z@]/i.test(q)) return (c.phone || '').replace(/\D/g, '').includes(digits.replace(/^(0034|34|0040|40|0)(?=\d{8,})/, ''));
  const hay = fold([c.name, c.email, c.website, c.person, c.address, c.notes].join(' '));
  return fold(q).split(/\s+/).filter(Boolean).every(t => hay.includes(t));
}
export const heldBy = c => c.owner && (!c.ownerUntil || c.ownerUntil > Date.now()) ? c.owner : '';

// Comisioane: după propunerea de colaborare din decembrie 2026.
// Un client contează la nivel când a plătit prima factură; contactul simplu nu contează.
export function commissions(deals) {
  const res = new Map(), groups = {};
  if (!LEVELS.length) return res;
  const paid = d => d.upfrontPaid || d.monthsPaid > 0;
  for (const d of deals) (groups[d.agent + '|' + (d.signed || '').slice(0, 4)] ||= []).push(d);
  for (const g of Object.values(groups)) {
    g.sort((a, b) => (a.signed + a.id).localeCompare(b.signed + b.id));
    const seen = [];
    for (const d of g) {
      let pos = seen.indexOf(d.companyId) + 1;
      if (!pos) { pos = seen.length + 1; if (d.kind !== 'contact' && paid(d)) seen.push(d.companyId); }
      const [, setupP, monthP, onceP] = LEVELS.find(l => pos <= l[0]);
      const k = KINDS.find(x => x[0] === d.kind)?.[2] || 0;
      const once = !!PACKAGES.find(p => p[0] === d.pack)?.[5];
      const up = (once ? onceP : setupP) * k, mo = monthP * k;
      const months = Math.min(12, d.monthsPaid || 0);
      res.set(d.id, { pos, up, mo, earned: (d.upfrontPaid ? up * d.setup : 0) + mo * d.monthly * months, total: up * d.setup + mo * d.monthly * 12 });
    }
  }
  return res;
}
export const blank = () => ({ name: '', vertical: '', city: '', person: '', phone: '', email: '', website: '', address: '', maps: '',
  rating: null, reviews: null, stage: 'de_contactat', owner: '', ownerUntil: 0, dnc: false, dncReason: '', nextAction: '', nextDate: '',
  notes: '', source: '', firstContact: '', lastContact: '' });
export const hash = s => { let a = 5381, b = 52711; for (let i = 0; i < s.length; i++) { a = (a * 33) ^ s.charCodeAt(i); b = (b * 31) ^ s.charCodeAt(i); } return (a >>> 0).toString(36) + (b >>> 0).toString(36); };
