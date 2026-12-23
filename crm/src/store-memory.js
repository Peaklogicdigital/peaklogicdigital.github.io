// Doar pentru test local. Nu intră în varianta publicată.
export function createStore() {
  const T = window.__TEST__, db = { companies: {}, members: {}, deals: {}, settings: {} }, act = {}, subs = [], asubs = [];
  for (const { activity = [], id, ...c } of T.seed?.companies || []) { db.companies[id] = c; act[id] = Object.fromEntries(activity.map((a, i) => ['i' + i, { by: '', ...a }])); }
  if (T.seed) db.settings.pricing = T.seed.settings.pricing;
  let userCb, n = 0;
  const list = o => Object.entries(o).map(([id, v]) => ({ ...v, id }));
  const fire = () => { subs.forEach(s => s.cb(list(db[s.name]).filter(x => !s.mine || x.agent === s.mine))); asubs.forEach(s => s.cb(list(act[s.id] || {}))); };
  Object.assign(window, { __db: db, __act: act });
  return {
    onUser: cb => { userCb = cb; setTimeout(() => cb(T.user), 10); }, login: async () => userCb(T.loginAs), logout: async () => userCb(null),
    watch: (name, mine, cb) => { const s = { name, mine, cb }; subs.push(s); setTimeout(() => cb(list(db[name]).filter(x => !mine || x.agent === mine)), 5); return () => subs.splice(subs.indexOf(s), 1); },
    watchActivity: (id, cb) => { const s = { id, cb }; asubs.push(s); setTimeout(() => cb(list(act[id] || {})), 5); return () => asubs.splice(asubs.indexOf(s), 1); },
    newId: () => 'n' + ++n,
    async saveCompany(id, p, a = [], isNew) { if (T.fail) throw new Error('permission-denied'); const { id: _, activity, ...x } = p; db.companies[id] = isNew ? x : { ...db.companies[id], ...x }; for (const y of a) { const { id: i, ...z } = y; (act[id] ||= {})[i] = z; } fire(); },
    async deleteActivity(c, i) { delete act[c][i]; fire(); }, async deleteCompany(i) { delete db.companies[i]; delete act[i]; fire(); },
    async put(c, i, d) { const { id, ...x } = d; db[c][i] = x; fire(); }, async patch(c, i, d) { Object.assign(db[c][i], d); fire(); }, async remove(c, i) { delete db[c][i]; fire(); },
    async allActivity(ids) { return Object.fromEntries(ids.map(i => [i, list(act[i] || {})])); }
  };
}
