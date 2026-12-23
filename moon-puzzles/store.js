// Stockage : préférences dans localStorage, parties et photos dans IndexedDB (repli en mémoire).
const Prefs = {
  get(k, d){ try { const v = localStorage.getItem('pm.'+k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v){ try { localStorage.setItem('pm.'+k, JSON.stringify(v)); } catch {} }
};
const Store = (() => {
  const mem = {saves:new Map(), photos:new Map()};
  const open = new Promise(res => {
    try {
      const q = indexedDB.open('pele-mele', 1);
      q.onupgradeneeded = () => { q.result.createObjectStore('saves',{keyPath:'id'}); q.result.createObjectStore('photos',{keyPath:'id'}); };
      q.onsuccess = () => res(q.result); q.onerror = q.onblocked = () => res(null);
    } catch { res(null); }
  });
  async function run(store, mode, fn){
    const db = await open; if (!db) return null;
    return new Promise((ok, ko) => { const t = db.transaction(store, mode), r = fn(t.objectStore(store));
      t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => ko(t.error); });
  }
  return {
    persistent: open.then(Boolean),
    async all(s){ const r = await run(s,'readonly',o=>o.getAll()).catch(()=>null); return r || [...mem[s].values()]; },
    async get(s,id){ const r = await run(s,'readonly',o=>o.get(id)).catch(()=>null); return r || mem[s].get(id); },
    async put(s,v){ mem[s].set(v.id, v); await run(s,'readwrite',o=>o.put(v)); },
    async del(s,id){ mem[s].delete(id); await run(s,'readwrite',o=>o.delete(id)).catch(()=>{}); }
  };
})();
