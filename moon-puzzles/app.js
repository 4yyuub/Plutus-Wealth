// Moon Puzzles : navigation, écrans et partie. La découpe et le jeu sont dans engine.js.
{
const $ = id => document.getElementById(id), view = $('view');
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let lang = Prefs.get('lang', 'fr'), t = TXT[lang];
let saves = new Map(), photos = new Map(), done = Prefs.get('done', {});
const cats = CATALOG.categories, byId = new Map();
cats.forEach(c => c.puzzles.forEach((p, i) => byId.set(p.id, {...p, cat:c, i})));
// Fêtes : mêmes objets que les collections, mais visibles seulement pendant leur période (dates dans fetes.js)
const fests = FEST_DATA.map((f, n) => ({...f, n, fest:true}));
fests.forEach(f => f.puzzles.forEach((p, i) => typeof p === 'object' && byId.set(p.id, {...p, cat:f, i})));
fests.forEach(f => f.puzzles = f.puzzles.map(p => byId.get(p.id || p)));
let demo = null; // date d'aperçu (prototype)
const now = () => demo || new Date(), agenda = (d = now()) => festAgenda(d).map(w => ({...w, f:fests.find(f => f.id === w.id)})), live = () => agenda().filter(w => w.on).sort((a, b) => demo ? Math.abs(a.day - demo) - Math.abs(b.day - demo) : 0);
const SIZES = [12, 24, 48, 108, 192, 300, 500, 1000], ADVISED = {1:48, 2:192, 3:500, 4:1000, 5:1000};
const OWN_SIZES = [24, 50, 100, 250, 500, 1000];

const I = {
  back:'<path d="M15 5l-7 7 7 7"/>', x:'<path d="M6 6l12 12M18 6L6 18"/>', check:'<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  bin:'<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>', plus:'<path d="M12 5v14M5 12h14"/>', minus:'<path d="M5 12h14"/>',
  fit:'<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>', img:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 16l5-5 5 5 3-3 5 4"/>',
  ghost:'<rect x="3" y="4" width="18" height="16" rx="2" stroke-dasharray="3 4"/><circle cx="12" cy="12" r="3"/>',
  edges:'<rect x="3" y="4" width="18" height="16" rx="2"/><rect x="8" y="9" width="8" height="6" stroke-dasharray="2 3"/>',
  mix:'<path d="M3 7h4l9 10h5M3 17h4l3-3.3M14 9.300L16 7h5M18 4l3 3-3 3M18 14l3 3-3 3"/>',
  magic:'<path d="M5 19L15 9M13 7l4 4M18 3v4M16 5h4M6 4v3M4.500 5.500h3M19 14v3M17.500 15.500h3"/>', book:'<path d="M12 6C9 4 6 4 3 5v14c3-1 6-1 9 1 3-2 6-2 9-1V5c-3-1-6-1-9 1zM12 6v14"/>', cal:'<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M8 3v4M16 3v4M9 15l2 2 4-4"/>',
  hint:'<path d="M9 18h6M10 21h4M8.500 15A6 6 0 1 1 15.500 15c-.6.6-.5 1.500-.5 3H9c0-1.500.1-2.400-.5-3z"/>',
  on:'<path d="M4 9v6h4l5 4V5L8 9zM16.500 9a4 4 0 0 1 0 6M19 6.500a8 8 0 0 1 0 11"/>', off:'<path d="M4 9v6h4l5 4V5L8 9zM17 9.500l5 5M22 9.500l-5 5"/>',
  more:'<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.500"/><circle cx="8" cy="17" r="2.500"/>', dice:'<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M8.500 8.500h.01M15.500 8.500h.01M12 12h.01M8.500 15.500h.01M15.500 15.500h.01"/>', cam:'<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.500"/>',
up:'<path d="M12 15.500V4M7 8.500L12 3.500l5 5M4 14.500V19a1.500 1.500 0 0 0 1.500 1.500h13A1.500 1.500 0 0 0 20 19v-4.500"/>', gift:'<path d="M4.500 11.500V20h15v-8.500M3 7.500h18v4H3zM12 7.500V20M12 7.500C9 7.500 7 6.500 7 4.800 7 3.500 8 3 9 3c2 0 3 2.500 3 4.500zM12 7.500c3 0 5-1 5-2.700C17 3.500 16 3 15 3c-2 0-3 2.500-3 4.500z"/>',
  drop:'<path d="M12 3s7 7.500 7 12a7 7 0 0 1-14 0c0-4.500 7-12 7-12z"/>'
};
const ic = k => `<svg viewBox="0 0 24 24" aria-hidden="true">${I[k]}</svg>`;

/* ---------- forme de puzzle pour le menu, l'accueil et l'aperçu ---------- */
function rng(s){ return () => { s |= 0; s = s + 0x6D2B79F5 | 0; let x = Math.imul(s ^ s >>> 15, 1 | s); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 4294967296; }; }
// Bord avec tenon : liste de points de Bézier (0,0)->(L,0), k = sens et taille du tenon.
function edge(x0, y0, x1, y1, k, m){
  const L = Math.hypot(x1-x0, y1-y0), ux = (x1-x0)/L, uy = (y1-y0)/L;
  const P = (x, y) => { const a = x <= 0 ? 0 : x >= 1 ? L : L/2 + (x-.5)*m, b = y*m*k; return [x0+ux*a-uy*b, y0+uy*a+ux*b]; };
  return [P(0,0),P(.28,.03),P(.46,.05),P(.42,-.05),P(.36,-.16),P(.39,-.24),P(.5,-.24),P(.61,-.24),P(.64,-.16),P(.58,-.05),P(.54,.05),P(.72,.03),P(1,0)];
}
function jigsaw(cols, rows, w, h, seed = 7, down = 0){ // down : tous les tenons horizontaux vers le bas
  const r = rng(seed), cw = w/cols, ch = h/rows, m = Math.min(cw, ch), H = [], V = [];
  const sgn = () => r() < .5 ? -1 : 1;
  for (let y = 0; y <= rows; y++) for (let x = 0; x < cols; x++) H.push(y && y < rows ? edge(x*cw, y*ch, (x+1)*cw, y*ch, down || sgn(), m) : [[x*cw,y*ch],[(x+1)*cw,y*ch]]);
  for (let y = 0; y < rows; y++) for (let x = 0; x <= cols; x++) V.push(x && x < cols ? edge(x*cw, y*ch, x*cw, (y+1)*ch, sgn(), m) : [[x*cw,y*ch],[x*cw,(y+1)*ch]]);
  const f = n => n.toFixed(1), seg = p => p.length === 2 ? `L${p[1].map(f)}` : [1,4,7,10].map(i => 'C' + p.slice(i, i+3).map(q => q.map(f)).join(' ')).join('');
  return {cw, ch,
    piece: (x, y) => { const a = H[y*cols+x], b = V[y*(cols+1)+x+1], c = [...H[(y+1)*cols+x]].reverse(), d = [...V[y*(cols+1)+x]].reverse(); return `M${a[0].map(f)}${seg(a)}${seg(b)}${seg(c)}${seg(d)}Z`; },
    lines: () => [...H.slice(cols, -cols), ...V.filter((_, i) => i % (cols+1) && i % (cols+1) !== cols)].map(e => `M${e[0].map(f)}${seg(e)}`).join('')
  };
}
{ const j = jigsaw(3, 3, 78, 78, 5); $('logo').setAttribute('d', j.piece(1,1)); $('logo').setAttribute('transform', 'translate(-19 -19)'); }

/* ---------- aides d'affichage ---------- */
const title = p => p.own ? p.name : p[lang];
const thumbPos = (p, i = p.sh ? p.sh[1] : p.i) => `${i%5*25}% ${Math.floor(i/5)*100/9}%`; // planche de 5 x 10 vignettes
const mini = p => SOLO && !p.own ? `<img src="img/t/${p.id}.webp" loading="lazy" decoding="async" alt="">` : '';
const thumb = p => SOLO && !p.own ? '' : p.own ? `background-image:url(${p.thumbUrl})` : `background-image:url(img/thumbs-${p.sh ? p.sh[0] : p.cat.id}.webp);background-position:${thumbPos(p)}`;
// Certaines images sont empilées par deux ou quatre dans un fichier : on découpe la bonne au premier usage.
const cuts = new Map(), EMPTY = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
// SOLO (version GitHub) : une photo = un fichier, vignettes séparées et chargées au défilement.
const SOLO = !!window.MOON_SOLO;
const src = p => p.own ? p.url : SOLO ? `img/p/${p.id}.webp` : p.pack ? cuts.get(p.id) || EMPTY : `img/${p.id}.webp`;
async function ready(p){
  if (SOLO || !p.pack || cuts.has(p.id)) return;
  const r = await fetch(`img/pair-${String(p.pack[0]).padStart(2, '0')}.webp`); if (!r.ok) throw 0;
  const u = URL.createObjectURL(await r.blob()), im = await image(u), c = document.createElement('canvas'), h = im.naturalHeight/(p.pack[2] || 2);
  c.width = im.naturalWidth; c.height = h; c.getContext('2d').drawImage(im, 0, -p.pack[1]*h); URL.revokeObjectURL(u);
  cuts.set(p.id, URL.createObjectURL(await new Promise(ok => c.toBlob(ok, 'image/jpeg', .93))));
}
// Photo prête à jouer : le chargement commence dès que la fiche s'ouvre, et n'est fait qu'une fois.
const prep = new Map();
function photo(p){ let q = prep.get(p.id); if (!q){ q = ready(p).then(() => image(src(p))); prep.set(p.id, q); q.catch(() => prep.delete(p.id)); if (prep.size > 4) prep.delete(prep.keys().next().value); } return q; }
const find = id => byId.get(id) || photos.get(id);
const pct = s => Math.floor(s.placed/s.total*100);
const lv = n => `<span class="lv" aria-hidden="true">${[1,2,3,4,5].map(i => `<i class="${i<=n?'on':''}"></i>`).join('')}</span>`;
const clock = s => { const h = Math.floor(s/3600), m = Math.floor(s/60)%60, z = n => String(n).padStart(2,'0'); return h ? `${h}:${z(m)}:${z(s%60)}` : `${m}:${z(s%60)}`; };
function card(p){
  const s = saves.get(p.id), d = done[p.id];
  const sub = s ? `${s.total} ${t.pieces}, ${pct(s)} %` : p.own ? `${p.pieces} ${t.pieces}` : t['l'+p.level];
  return `<button class="card" data-p="${esc(p.id)}"><span class="th ${p.own?'own':''}" style="${thumb(p)}">${mini(p)}${s ? `<span class="st"><i style="width:${pct(s)}%"></i></span>` : ''}${d ? `<span class="ok" role="img" aria-label="${t.done}">${ic('check')}</span>` : ''}</span><b>${esc(title(p))}</b><small>${p.own ? '' : lv(p.level)}${sub}</small></button>`;
}
function toast(m){ const e = $('toast'); e.textContent = m; e.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('on'), 2800); }
function ask(q, txt, yes){
  return new Promise(res => { const d = $('ask'); let r = false;
    d.innerHTML = `<div class="in"><h2 id="askT">${esc(q)}</h2><p>${esc(txt)}</p><div class="acts"><button class="btn alt" id="askNo">${t.cancel}</button><button class="btn" id="askYes">${yes}</button></div></div>`;
    $('askNo').onclick = () => d.close(); $('askYes').onclick = () => { r = true; d.close(); };
    d.onclose = () => res(r); d.showModal(); });
}

/* ---------- accueil ---------- */
function daily(){ const d = now(), n = Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())/864e5), L = live(), c = L.length ? L[n % L.length].f : cats[n % cats.length]; if (c.fest) return c.puzzles[n % c.puzzles.length]; return byId.get(c.puzzles[n*7 % c.puzzles.length].id); }
// Grande photo du jour : pleine largeur, son bord bas se défait en pièces.
function heroSvg(p, W, H){
  const cols = Math.max(4, Math.round(W/150)), rows = Math.max(3, Math.round(H/(W/cols))), j = jigsaw(cols, rows, W, H, 21), last = rows-1;
  // bas de l'image : pièces absentes (null) ou déplacées [dx, dy, angle], en unités de pièce
  const loose = [null, [.05,.2,-9], 0, [-.06,.3,12], 0, null, [.04,.22,8], 0, [.1,.26,-12], null];
  let fix = '', bits = '', pic = `<image href="${src(p)}" width="${W}" height="${H}" preserveAspectRatio="xMidYMid slice"`;
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++){
    const d = j.piece(x,y), o = y === last ? loose[x % loose.length] : 0;
    if (o === 0){ fix += d; continue; } if (!o) continue;
    const cx = (x+.5)*j.cw, cy = (y+.5)*j.ch, id = `hb${x}`;
    bits += `<g class="bit" style="transform-origin:${cx}px ${cy}px;transform:translate(${o[0]*j.cw}px,${o[1]*j.ch}px) rotate(${o[2]}deg)"><path d="${d}" fill="#0d0620" opacity=".5" transform="translate(4 8)"/><clipPath id="${id}"><path d="${d}"/></clipPath>${pic} clip-path="url(#${id})"/><path d="${d}" fill="none" stroke="#dcb35c" stroke-width="1.500"/></g>`;
  }
  return `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true"><clipPath id="hfix"><path d="${fix}"/></clipPath>${pic} clip-path="url(#hfix)"/>${bits}</svg>`;
}
let heroP = null, heroW = 0;
const heroSize = new ResizeObserver(() => { const e = $('hero'); if (e && Math.abs(e.clientWidth - heroW) > 1){ paintHero(); paintBoard(); paintSeams(); paintDuo(); } });
function paintHero(){ const e = $('hero'); if (!e || !heroP) return; heroW = e.clientWidth; e.innerHTML = heroSvg(heroP, heroW || 390, e.clientHeight || 420); }
// Rang du joueur : une image de 24 pièces se complète au fil des puzzles terminés.
const RANK = [0, 500, 3000, 10000, 30000], RANK_PIC = ['mountain', 'sea', 'castle', 'flowers', 'sky'], BC = 8, BR = 3;
function rank(){
  const pcs = Object.values(done).reduce((a, d) => a + Object.keys(d).reduce((x, n) => x + (+n || 0), 0), 0), r = RANK.filter(n => pcs >= n).length - 1, next = RANK[r+1];
  return {pcs, r, next, fin:Object.keys(done).length, on:next ? Math.floor((pcs-RANK[r])/(next-RANK[r])*BC*BR) : BC*BR};
}
function journey(){
  const k = rank(), num = n => n.toLocaleString(lang);
  return `<section class="wrap journey"><div><h2>${t.ranks[k.r]}</h2><p>${k.fin ? t.sum(k.fin, num(k.pcs)) : t.sum0}</p></div><div id="board" role="img" aria-label="${k.on} / ${BC*BR}"></div><p class="goal">${k.next ? t.goal(num(k.next-k.pcs), t.ranks[k.r+1]) : t.top}</p></section>`;
}
function paintBoard(){
  const e = $('board'), W = e.clientWidth, H = W*BR/BC, j = jigsaw(BC, BR, W, H, 12), k = rank(), i = cats.findIndex(c => c.id === RANK_PIC[k.r]), rnd = rng(90 + k.r);
  // comme en vrai : on commence par les bords
  const order = [...Array(BC*BR).keys()].map(n => { const x = n % BC, y = n/BC | 0; return [n, rnd() + (x && y && x < BC-1 && y < BR-1 ? 1 : 0)]; }).sort((a, b) => a[1]-b[1]).map(a => a[0]);
  const d = n => j.piece(n % BC, n/BC | 0), pic = SOLO ? `<svg width="${W}" height="${H}" viewBox="0 0 640 480" preserveAspectRatio="xMidYMid slice"><image href="img/c/${cats[i].id}.webp" width="640" height="480"/></svg>` : `<svg width="${W}" height="${H}" viewBox="${i%5*640} ${Math.floor(i/5)*480} 640 480" preserveAspectRatio="xMidYMid slice"><image href="img/covers.webp" width="3200" height="1920"/></svg>`;
  const set = order.slice(0, k.on).map(d).join(''), rest = order.slice(k.on).map(d).join(''), nx = order[k.on]; let hand = '';
  if (nx !== undefined){ const cx = (nx % BC + .5)*j.cw, cy = ((nx/BC | 0) + .5)*j.ch; hand = `<g style="transform-origin:${cx}px ${cy}px;transform:translate(${cx > W/2 ? -j.cw*.5 : j.cw*.5}px,${cy > H/2 ? -j.ch*.45 : j.ch*.45}px) rotate(${cx > W/2 ? -13 : 13}deg)"><path d="${d(nx)}" fill="#0d0620" opacity=".55" transform="translate(3 6)"/><g clip-path="url(#bn)">${pic}</g><path d="${d(nx)}" fill="none" stroke="#e6c273" stroke-width="1.500"/></g>`; }
  e.innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true"><rect width="${W}" height="${H}" rx="3" fill="#130926"/><path d="${rest}" fill="none" stroke="#6b539c" stroke-width="1"/>${set ? `<clipPath id="bs"><path d="${set}"/></clipPath><g clip-path="url(#bs)">${pic}</g><path d="${set}" fill="none" stroke="#130926" stroke-width="1" opacity=".55"/>` : ''}${nx !== undefined ? `<clipPath id="bn"><path d="${d(nx)}"/></clipPath>` : ''}${hand}</svg>`;
}
// Bord de section découpé comme un puzzle : la section suivante s'emboîte dans la précédente.
function paintSeams(){
  document.querySelectorAll('.seam').forEach((e, q) => { const W = e.clientWidth, n = Math.max(3, Math.round(W/150)), L = W/n, m = Math.min(L, 120), y = m*.27; let d = `M0 ${y}`;
    for (let i = 0; i < n; i++){ const p = edge(i*L, y, (i+1)*L, y, (i+q) % 2 ? 1 : -1, m); d += [1,4,7,10].map(s => 'C' + p.slice(s, s+3).map(v => v.map(z => z.toFixed(1))).join(' ')).join(''); }
    e.innerHTML = `<svg width="${W}" height="${2*y}" viewBox="0 0 ${W} ${2*y}" aria-hidden="true"><path d="${d}V${2*y+1}H0Z" fill="currentColor"/></svg>`; });
}
// Les deux raccourcis sont deux pièces emboîtées
function paintDuo(){
  const e = $('duo'), W = e.clientWidth, H = e.clientHeight, s = e.firstElementChild, p = edge(W/2, 0, W/2, H, 1, Math.min(H, 92)), f = v => v.map(z => z.toFixed(1)), c = [1,4,7,10].map(i => 'C' + p.slice(i, i+3).map(f).join(' ')).join(''), r = 16;
  s.setAttribute('viewBox', `0 0 ${W} ${H}`); s.innerHTML = `<path d="M${W/2-12} 0H${W-r}q${r} 0 ${r} ${r}V${H-r}q0 ${r} ${-r} ${r}H${W/2-12}Z" fill="#4b3486"/><path d="M${W/2} 0${c}H${r}q${-r} 0 ${-r} ${-r}V${r}q0 ${-r} ${r} ${-r}Z" fill="#d3a64f"/>`;
}
const head = (h, list) => `<header class="sec"><h2>${h}</h2><p>${t.nCol(list.length, list.reduce((a, c) => a + c.puzzles.length, 0))}</p></header>`;
const doneIn = c => c.puzzles.filter(p => done[p.id]).length;
// Vignette de collection : découpe la case de la planche covers.webp (5 colonnes, images de 640 x 480)
const cover = i => `<svg viewBox="${i%5*640} ${Math.floor(i/5)*480} 640 480" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><image href="img/covers.webp" width="3200" height="1920"/></svg>`;
const coverOf = c => SOLO ? `<img class="cvi" src="img/c/${c.id}.webp" loading="lazy" decoding="async" alt="">` : c.fest ? `<svg viewBox="${c.n%5*640} ${Math.floor(c.n/5)*480} 640 480" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><image href="img/covers-fete.webp" width="3200" height="960"/></svg>` : cover(cats.indexOf(c));
const day = (d, y) => d.toLocaleDateString(lang === 'fr' ? 'fr-FR' : 'en-GB', {day:'numeric', month:'long', ...(y ? {year:'numeric'} : {})}).replace(/^1 /, lang === 'fr' ? '1er ' : '1 ');
const wait = (w, d = now()) => { const n = Math.round((w.from - midnight(d))/864e5); return t.inDays(n); };
// Bandeau d'une fête en cours, en haut de l'accueil
const festBand = w => `<section class="fest" style="--c:${w.color}"><div class="seam"></div><div class="wrap"><header class="sec"><h2>${esc(w.f[lang])}</h2><p>${t.until(day(w.to))}</p></header><div class="row">${w.f.puzzles.slice(0, 8).map(card).join('')}</div><a class="btn" href="#${w.id}">${t.seeAll(w.f.puzzles.length)}</a></div></section>`;
function nextFest(){ const w = agenda().find(w => !w.on); return `<a class="nextf" href="#fetes">${ic('cal')}<span><b>${t.nextF(esc(w.f[lang]))}</b><small>${wait(w)}</small></span><em>${t.calF}</em></a>`; }
const demoBar = () => demo ? `<div class="demo"><span>${t.demoOn(day(demo, 1))}</span><button data-demo="0">${t.demoOff}</button></div>` : '';
function calendar(){
  const L = agenda(new Date()); // toujours à partir d'aujourd'hui, même pendant un aperçu
  view.innerHTML = `<div class="wrap head"><a class="back" href="#accueil">${ic('back')}${t.back}</a><h1>${t.calF}</h1><p class="lead">${t.calTxt}</p>${demoBar()}</div>
  <div class="wrap"><ol class="cal">${L.map(w => { const in_ = `<span class="cv">${coverOf(w.f)}</span><span class="tx"><b>${esc(w.f[lang])}</b><span>${w.h ? t.around(day(w.day, 1)) : day(w.day, 1)}</span><small>${w.on ? t.until(day(w.to)) : `${t.range(day(w.from), day(w.to))} (${wait(w, new Date())})`}</small></span>`;
    return `<li class="${w.on ? 'on' : ''}" style="--c:${w.color}">${w.on ? `<a href="#${w.id}">${in_}<i class="btn">${t.play}</i></a>` : `<button data-demo="${+w.day}">${in_}<i class="btn alt">${t.preview}</i></button>`}</li>`; }).join('')}</ol><p class="note foot">${t.hijri}</p><p class="note foot">${t.demoTxt}</p></div>`;
}
function tile(c, wide){ const i = cats.indexOf(c), n = doneIn(c), m = c.puzzles.length;
  return `<a class="edge ${wide ? 'wide' : ''}" href="#${c.id}">${coverOf(c)}<span class="t">${esc(c[lang])}</span><span class="n">${n ? t.nDone(n, m) : `${m} ${t.puzzles}`}</span>${n ? `<span class="st"><i style="width:${n/m*100}%"></i></span>` : ''}</a>`; }
function home(){
  const L = live(), p = heroP = daily(), going = [...saves.values()].filter(s => find(s.id)).sort((a,b) => b.at - a.at), art = c => c.puzzles[0].lic === 'art';
  view.innerHTML = `<button class="pic" id="hero" data-p="${p.id}" aria-label="${esc(title(p))}"></button>
  <div class="wrap today"><div><h1>${t.daily}</h1><p>${esc(title(p))}, ${ADVISED[p.level]} ${t.pieces}</p></div><button class="btn" data-p="${p.id}">${saves.has(p.id) ? t.resume : t.play}</button></div>
  ${demo ? `<div class="wrap">${demoBar()}</div>` : ''}${L.map(festBand).join('')}
  <div class="${L.length ? 'afterf' : ''}">${L.length ? '<div class="seam"></div>' : ''}${journey()}</div>
  <div class="wrap"><nav id="duo"><svg preserveAspectRatio="none" aria-hidden="true"></svg><a href="#mes-puzzles">${ic('up')}<span>${t.photoTile}</span></a><a href="#surprise">${ic('gift')}<span>${t.surprise}</span></a></nav>${nextFest()}${going.length ? `<header class="sec"><h2>${t.going}</h2></header><div class="row">${going.map(s => card(find(s.id))).join('')}</div>` : ''}</div>
  <div id="jig"><section class="sheet1"><div class="seam"></div><div class="wrap">${head(t.sPhotos, cats.filter(c => !art(c)))}<div class="tiles">${cats.filter(c => !art(c)).map((c, i) => tile(c, [0, 5, 10, 15].includes(i))).join('')}</div></div></section>
  <section class="sheet2"><div class="seam"></div><div class="wrap">${head(t.sDraw, cats.filter(art))}<div class="tiles">${cats.filter(art).map(c => tile(c, true)).join('')}</div><p class="foot"><a href="#credits">${t.credits}</a></p></div></section></div>`;
  paintBoard(); paintSeams(); paintDuo();
  paintHero(); if (p.pack && !cuts.has(p.id)) ready(p).then(paintHero, () => {});
  heroSize.disconnect(); heroSize.observe($('hero'));
}

/* ---------- catégorie ---------- */
let filter = 0;
function category(c){
  const list = c.puzzles.map((p, i) => c.fest ? p : {...p, cat:c, i}).filter(p => !filter || p.level === filter).sort((a, b) => a.level - b.level);
  view.innerHTML = `<div class="wrap"><div class="ban">${coverOf(c)}<a class="ic round" href="#accueil" aria-label="${t.back}">${ic('back')}</a><h1>${esc(c[lang])}</h1><p>${doneIn(c) ? t.nDone(doneIn(c), c.puzzles.length) : `${c.puzzles.length} ${t.puzzles}`}</p></div><div class="chips">${[0,1,2,3,4,5].map(n => `<button id="f${n}" data-f="${n}" aria-pressed="${filter===n}">${n ? t['l'+n] : t.all}</button>`).join('')}</div></div>
  <div class="wrap grid">${list.map(card).join('')}</div>`;
}

/* ---------- crédits photo ---------- */
// Lien vers le texte de la licence d'une photo.
function licence(l, src){
  const m = l.match(/^CC-(BY(?:-SA)?)(?:-([\d.]+))?$/), a = (u, n) => `<a href="${u}" target="_blank" rel="noopener">${n}</a>`;
  if (m) return a(m[2] ? `https://creativecommons.org/licenses/${m[1].toLowerCase()}/${m[2]}/` : `https://creativecommons.org/licenses/`, `CC ${m[1]}${m[2] ? ' ' + m[2] : ''}`);
  return l === 'CC0' ? a('https://creativecommons.org/publicdomain/zero/1.0/', 'CC0') : l === 'Unsplash' ? a('https://unsplash.com/license', 'Unsplash') : l === 'Wikimedia' ? a(src || 'https://commons.wikimedia.org/', 'Wikimedia Commons') : l === 'Pixabay' ? a('https://pixabay.com/service/license-summary/', 'Pixabay') : l === 'Pexels' ? a('https://www.pexels.com/license/', 'Pexels') : t.pd;
}
const credit = p => p.lic === '3D' ? t.render : p.lic === 'art' ? t.drawn : p.lic === 'Wikimedia' && p.by === 'Wikimedia Commons' ? `${t.photoBy} : ${licence(p.lic, p.src)}` : `${t.photoBy} : ${esc(p.by)}, ${licence(p.lic, p.src)}`;
function credits(){
  view.innerHTML = `<div class="wrap head"><a class="back" href="#accueil">${ic('back')}${t.back}</a><h1>${t.credits}</h1></div><div class="band"><div class="wrap cred"><p>${t.cut}</p>${[...cats, ...fests].map(c => `<h2>${esc(c[lang])}</h2><ul>${c.puzzles.filter(p => !c.fest || p.cat === c).map(p => `<li><b>${esc(p[lang])}</b> ${credit(p)}</li>`).join('')}</ul>`).join('')}</div></div>`;
}

/* ---------- mes puzzles ---------- */
let draft = null;
function mine(){
  const list = [...photos.values()].sort((a,b) => b.at - a.at);
  view.innerHTML = `<div class="wrap head"><a class="back" href="#accueil">${ic('back')}${t.back}</a><h1>${t.makeH}</h1></div>
  <div class="band"><div class="wrap"><div id="maker"></div><h2>${t.mine}</h2>${list.length ? `<div class="grid">${list.map(p => `<div class="own-w">${card(p)}<button class="del" data-del="${esc(p.id)}" aria-label="${t.del} ${esc(p.name)}">${ic('bin')}</button></div>`).join('')}</div>` : `<p class="note">${t.none}</p>`}</div></div>`;
  maker();
}
function maker(){
  const m = $('maker');
  if (!draft){
    m.innerHTML = `<label class="drop" id="drop" style="margin-bottom:36px"><svg viewBox="-19 -19 78 78" aria-hidden="true"><path d="${$('logo').getAttribute('d')}" transform="translate(-19 -19)"/></svg><b>${t.drop}</b><span>${t.dropSub}</span><span>${t.local}</span><input type="file" id="file" accept="image/*" aria-label="${t.drop}"></label>`;
    $('file').onchange = e => e.target.files[0] && load(e.target.files[0]);
    const d = $('drop'); d.ondragover = e => { e.preventDefault(); d.classList.add('over'); }; d.ondragleave = () => d.classList.remove('over');
    d.ondrop = e => { e.preventDefault(); d.classList.remove('over'); e.dataTransfer.files[0] && load(e.dataTransfer.files[0]); };
    return;
  }
  m.innerHTML = `<div class="maker"><div class="prev"><img src="${draft.url}" alt="">${'<svg preserveAspectRatio="none"></svg>'}</div><div class="form"><label for="pname">${t.name}<input type="text" id="pname" maxlength="60" placeholder="${t.namePh}" value="${esc(draft.name)}"></label>
   <div><label for="pcount">${t.count}</label><div class="big"><span id="pnum"></span><small>${t.pieces}</small></div><input type="range" id="pcount" min="12" max="1000" value="${draft.pieces}"><div class="sizes">${OWN_SIZES.map(n => `<button data-n="${n}">${n}</button>`).join('')}</div></div>
   <div class="acts"><button class="btn" id="mPlay">${t.savePlay}</button><button class="btn alt" id="mSave">${t.save}</button><button class="btn alt" id="mOther">${t.other}</button></div><p class="note">${t.local}</p></div></div>`;
  const upd = n => { draft.want = n; const g = JigsawGame.gridFor(n, draft.w/draft.h); draft.pieces = g.cols*g.rows; $('pnum').textContent = draft.pieces; overlay(m.querySelector('.prev svg'), g, draft.w, draft.h);
    m.querySelectorAll('[data-n]').forEach(b => b.setAttribute('aria-pressed', +b.dataset.n === n)); };
  upd(draft.want || 100); $('pcount').value = draft.want;
  $('pcount').oninput = e => upd(+e.target.value); $('pname').oninput = e => draft.name = e.target.value;
  m.querySelectorAll('[data-n]').forEach(b => b.onclick = () => { $('pcount').value = b.dataset.n; upd(+b.dataset.n); });
  const save = async play => { const rec = {id:'own-'+Date.now().toString(36), own:true, name:draft.name.trim() || t.untitled, pieces:draft.pieces, w:draft.w, h:draft.h, at:Date.now(), blob:draft.blob, thumbBlob:draft.thumbBlob};
    $('mPlay').disabled = $('mSave').disabled = true;
    try { await Store.put('photos', rec); if (!await Store.persistent) throw 0; toast(t.saved); } catch { toast(t.saveFail); }
    photos.set(rec.id, hydrate(rec)); draft = null; mine(); if (play) start(photos.get(rec.id), rec.pieces); };
  $('mPlay').onclick = () => save(true); $('mSave').onclick = () => save(false); $('mOther').onclick = () => { draft = null; maker(); };
}
function hydrate(r){ return {...r, url:URL.createObjectURL(r.blob), thumbUrl:URL.createObjectURL(r.thumbBlob)}; }
async function load(file){
  try {
    const img = await image(URL.createObjectURL(file)), W = img.naturalWidth, H = img.naturalHeight; if (!W) throw 0;
    const blob = async max => { const s = Math.min(1, max/Math.max(W,H)), c = document.createElement('canvas'); c.width = Math.round(W*s); c.height = Math.round(H*s);
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0,0,c.width,c.height); g.drawImage(img,0,0,c.width,c.height); const b = await new Promise(r => c.toBlob(r,'image/jpeg',.88)); return {b, w:c.width, h:c.height}; };
    const big = await blob(2000), sm = await blob(480);
    draft = {blob:big.b, thumbBlob:sm.b, w:big.w, h:big.h, url:URL.createObjectURL(big.b), name:file.name.replace(/\.[^.]+$/,'').replace(/[_-]+/g,' ').slice(0,60), want:100, pieces:100};
    if (/^(img|dsc|pxl|image|photo|screenshot)?[\s\d]*$/i.test(draft.name)) draft.name = '';
    maker();
  } catch { toast(t.badImg); }
}
function overlay(svg, g, w, h){ svg.setAttribute('viewBox', `0 0 ${w} ${h}`); svg.innerHTML = `<path vector-effect="non-scaling-stroke" opacity="${Math.min(1, .22 + 90/(g.cols*g.rows)).toFixed(2)}" d="${jigsaw(g.cols, g.rows, w, h, 11).lines()}"/>`; }

/* ---------- choix de la difficulté ---------- */
function sheet(p){
  const d = $('sheet'), s = saves.get(p.id), aspect = p.own ? p.w/p.h : 4/3, sizes = p.own ? [...new Set([...OWN_SIZES, p.pieces])].sort((a,b) => a-b) : SIZES;
  let n = s ? s.total : p.own ? p.pieces : ADVISED[p.level]; if (!sizes.includes(n)) n = p.own ? p.pieces : ADVISED[p.level];
  d.innerHTML = `<div class="in"><div class="hd"><h2 id="shTitle">${esc(title(p))}</h2><button class="ic" id="shX" aria-label="${t.close}">${ic('x')}</button></div><div class="prev"><span class="th ${p.own?'own':''}" style="${thumb(p)}">${mini(p)}</span><img class="full" src="${p.own ? esc(src(p)) : EMPTY}" alt="" style="max-height:38vh;${p.own ? '' : 'aspect-ratio:4/3;width:calc(38vh*4/3)'}"><svg preserveAspectRatio="none"></svg></div>
   ${s ? `<button class="btn" id="shRes">${t.resume} (${s.total} ${t.pieces}, ${pct(s)} %)</button>` : ''}<b>${t.count}</b><div class="sizes">${sizes.map(k => `<button data-n="${k}">${k}</button>`).join('')}</div>${p.own ? '' : `<p class="note">${t.advised(ADVISED[p.level])}<br>${credit(p)}</p>`}<button class="btn ${s ? 'alt' : ''}" id="shGo"></button></div>`;
  const upd = k => { n = k; const g = JigsawGame.gridFor(k, aspect); overlay(d.querySelector('.prev svg'), g, 1200*Math.sqrt(aspect), 1200/Math.sqrt(aspect)); d.querySelectorAll('[data-n]').forEach(b => b.setAttribute('aria-pressed', +b.dataset.n === k)); $('shGo').textContent = `${s ? t.restart : t.play} (${g.cols*g.rows} ${t.pieces})`; };
  // Les pièces sont découpées à l'avance, pendant que la fiche est ouverte.
  let cut = null; const drop = () => { cut?.cancel(); cut = null; }, take = () => { const c = cut; cut = null; return c; };
  const precut = () => photo(p).then(img => { if (!d.open || d.p !== mark) return; drop(); const own = s && n === s.total, g = own ? s.state : JigsawGame.gridFor(n, img.naturalWidth/img.naturalHeight); cut = JigsawGame.prepare({image:img, cols:g.cols, rows:g.rows, seed:own ? s.state.seed : Math.random()*1e9 | 0}); }).catch(() => {});
  const mark = d.p = {}; d.onclose = () => { if (d.p === mark) d.p = null; drop(); }; let wait; const later = () => { clearTimeout(wait); wait = setTimeout(precut, 120); };
  photo(p).then(() => { const im = d.querySelector('.prev .full'); if (im && d.open) im.src = src(p); }, () => toast(t.loadFail));
  upd(n); d.querySelectorAll('[data-n]').forEach(b => b.onclick = () => { upd(+b.dataset.n); later(); }); later();
  $('shX').onclick = () => d.close(); if (s) $('shRes').onclick = () => { const c = take(); d.close(); start(p, s.total, s, c); };
  $('shGo').onclick = async () => { if (s && !await ask(t.restartQ, t.restartTxt, t.restart)) return; const c = take(); d.close(); start(p, n, null, c); };
  d.onclick = e => { if (e.target === d) d.close(); }; d.showModal();
}

/* ---------- partie ---------- */
let G = null, tick = 0, from = '#accueil', wake = 0;
const TABLES = [['#2f1d57','#1f1140'],['#b98d3f','#99712c'],['#150b28','#241643'],['#d9cfec','#c3b6de']];
let table = Prefs.get('table', 0), sound = Prefs.get('sound', true), au;
const theme = () => ({table:TABLES[table][0], board:TABLES[table][1], outline:table % 2 ? '#1c1035' : '#cf9f45'});
function beep(k){ if (!sound || k === 'pick') return; try { au ||= new (window.AudioContext || window.webkitAudioContext)(); au.resume();
  (k === 'done' ? [523,659,784,1047] : [620]).forEach((f, i) => { const o = au.createOscillator(), g = au.createGain(), s = au.currentTime + i*.11; o.type = 'triangle'; o.frequency.setValueAtTime(f, s); o.frequency.exponentialRampToValueAtTime(f*(k === 'done' ? 1 : .6), s+.08); g.gain.setValueAtTime(.16, s); g.gain.exponentialRampToValueAtTime(.001, s + (k === 'done' ? .4 : .1)); o.connect(g).connect(au.destination); o.start(s); o.stop(s+.45); }); } catch {} }
function image(u){ return new Promise((ok, ko) => { const i = new Image(); i.onload = () => i.decode ? i.decode().then(() => ok(i), () => ok(i)) : ok(i); i.onerror = ko; i.src = u; }); }
// Écran d'attente de la partie : la vignette s'affiche immédiatement.
function waiting(p){ const w = $('wait'); w.hidden = !p; $('game').classList.toggle('waiting', !!p); if (p) $('gBack').innerHTML = ic('back'); w.innerHTML = p ? `<span class="th ${p.own?'own':''}" style="${thumb(p)}">${mini(p)}</span><p>${t.loading}</p>` : ''; }
async function start(p, pieces, save, cut){
  if (G) stop();
  const token = ++wake; waiting(p); $('win').hidden = $('peek').hidden = true; $('game').hidden = false; $('gTitle').textContent = title(p); $('gProg').textContent = t.loading;
  let img; try { img = await photo(p); } catch { if (token === wake){ waiting(); $('game').hidden = true; } return toast(t.loadFail); }
  if (token !== wake) return cut?.cancel();
  if (location.hash !== '#partie') from = location.hash || '#accueil';
  const g = save ? {cols:save.state.cols, rows:save.state.rows} : JigsawGame.gridFor(pieces, img.naturalWidth/img.naturalHeight), total = g.cols*g.rows;
  $('win').hidden = true; $('peek').hidden = true; $('peek').firstElementChild.src = img.src; $('game').hidden = false; document.body.style.overflow = 'hidden'; document.title = title(p);
  G = {p, img, total, placed:save ? save.placed : 0, sec:save ? save.sec : 0, paid:!!(save && save.paid), ghost:false, edges:false, over:false}; paintGame();
  await new Promise(r => requestAnimationFrame(() => setTimeout(r)));
  if (cut){ if (cut.cols !== g.cols || cut.rows !== g.rows || (save && cut.seed !== save.state.seed)){ cut.cancel(); cut = null; } else { cut.hurry = true; await cut.done; } }
  if (token !== wake || !G){ cut?.cancel(); return waiting(); }
  G.game = new JigsawGame($('cv'), {image:img, cols:g.cols, rows:g.rows, prepared:cut, seed:save ? save.state.seed : cut ? cut.seed : Math.random()*1e9 | 0, state:save && save.state, theme:theme(), onSound:beep,
    onProgress:o => { if (!G) return; G.placed = o.placed; progress(); }, onChange:() => keep(), onComplete:() => win()});
  if (location.hash !== '#partie') location.hash = 'partie';
  waiting(); progress(); $('gBack').focus({preventScroll:true});
  clearInterval(tick); tick = setInterval(() => { if (G && !G.over && !document.hidden && !document.querySelector('dialog[open]')){ G.sec++; progress(); } }, 1000);
}
async function keep(){
  if (!G || !G.game || G.over) return; const s = {id:G.p.id, total:G.total, placed:G.placed, sec:G.sec, paid:G.paid, at:Date.now(), state:G.game.getState()};
  saves.set(s.id, s); try { await Store.put('saves', s); } catch { if (!keep.told){ keep.told = 1; toast(t.saveFail); } }
}
function progress(){ if (!G) return; $('gProg').textContent = `${G.placed} / ${G.total}, ${clock(G.sec)}`; $('gMeter').style.width = G.placed/G.total*100 + '%'; }
function paintGame(){
  if (!G) return; $('gTitle').textContent = title(G.p); $('game').style.setProperty('--table', TABLES[table][0]);
  const b = (id, i, l, on, cost) => { const e = $(id); e.innerHTML = ic(i) + (e.classList.contains('ic') ? '' : `<span>${l}</span>`) + (cost ? `<em>${cost}</em>` : ''); e.setAttribute('aria-label', cost ? `${l}, ${cost} ${t.tokens}` : l); e.title = l; if (on !== undefined) e.setAttribute('aria-pressed', on); };
  b('gBack','back',t.quit); b('gMore','more',t.more); b('gSound',sound ? 'on' : 'off',t.sound,sound); b('gTable','drop',t.table); b('zIn','plus',t.zin); b('zOut','minus',t.zout); b('zFit','fit',t.fit);
  b('tPeek','img',t.peek,!$('peek').hidden); b('tGhost','ghost',t.ghost,G.ghost,G.paid ? 0 : COST.ghost); b('tEdges','edges',t.edges,G.edges); b('tMix','mix',t.mix); b('tHint','hint',t.hint,undefined,COST.hint); b('tMagic','magic',t.magic,undefined,COST.magic); progress();
}
// Pluie de pièces à la fin d'une partie
function fall(){ const d = $('logo').getAttribute('d'), c = ['#ecd08a','#c9973a','#a884f0','#ff9ab8','#7fd8d0']; return `<div class="fall" aria-hidden="true">${Array.from({length:22}, (_, i) => `<svg viewBox="-19 -19 78 78" style="left:${(i*37)%100}%;width:${20+i*7%22}px;animation-delay:${(i*.17)%2.2}s;--r:${i%2 ? 300 : -260}deg"><path d="${d}" fill="${c[i%5]}" transform="translate(-19 -19)"/></svg>`).join('')}</div>`; }
function win(){
  if (!G || G.over) return; G.over = true; clearInterval(tick); beep('done'); const p = G.p, total = G.total;
  done[p.id] = {...done[p.id], [total]:Math.min(G.sec, done[p.id]?.[total] ?? 1e9)}; Prefs.set('done', done); saves.delete(p.id); Store.del('saves', p.id);
  const gain = Math.max(2, Math.min(40, Math.round(total/25))); setTokens(tokens + gain);
  const set = fests.find(f => '#' + f.id === from && f.puzzles.some(q => q.id === p.id)) || p.cat, nx = p.own ? null : byId.get(set.puzzles[(set.puzzles.findIndex(q => q.id === p.id) + 1) % set.puzzles.length].id), w = $('win');
  w.innerHTML = `${fall()}<h1>${t.won}</h1><img src="${esc(src(p))}" alt="${esc(title(p))}"><p>${t.wonTxt(total, clock(G.sec))}</p><p class="gain">${COIN}${t.got(gain)}</p><div class="acts">${nx ? `<button class="btn" id="wNext">${t.next}</button>` : ''}<button class="btn ${nx ? 'alt' : ''}" id="wAgain">${t.again}</button><button class="btn alt" id="wHome">${t.home}</button></div>`;
  w.hidden = false; if (nx) photo(nx).catch(() => {}); if (nx) $('wNext').onclick = () => start(nx, ADVISED[nx.level]); $('wAgain').onclick = () => start(p, total); $('wHome').onclick = () => { from = '#accueil'; leave(); };
  w.querySelector('button').focus();
}
function stop(){ if (!G) return; keep(); clearInterval(tick); G.game?.destroy(); G = null; }
function leave(){ location.hash = from === '#partie' || from === '#surprise' ? '#accueil' : from; }

$('gBack').onclick = () => { if ($('wait').hidden) return leave(); wake++; waiting(); $('game').hidden = true; }; $('zIn').onclick = () => G?.game?.zoomBy(1.4); $('zOut').onclick = () => G?.game?.zoomBy(1/1.4); $('zFit').onclick = () => G?.game?.fit();
$('gSound').onclick = () => { sound = !sound; Prefs.set('sound', sound); paintGame(); };
const more = on => { $('more').hidden = !on; $('gMore').setAttribute('aria-expanded', on); };
$('gMore').onclick = () => more($('more').hidden); $('game').addEventListener('pointerdown', e => { if (!e.target.closest('#more,#gMore')) more(false); }, true);
$('gTable').onclick = () => { table = (table+1) % TABLES.length; Prefs.set('table', table); G?.game?.setTheme(theme()); paintGame(); };
$('tPeek').onclick = () => { $('peek').hidden = !$('peek').hidden; paintGame(); };
$('tGhost').onclick = () => { const go = () => { G.paid = true; G.ghost = !G.ghost; G.game?.setGhost(G.ghost); paintGame(); keep(); }; G.paid ? go() : spend(COST.ghost, go); };
$('tEdges').onclick = () => { G.edges = !G.edges; G.game?.setEdgesOnly(G.edges); paintGame(); };
$('tMix').onclick = () => G.game?.shuffle(); $('tHint').onclick = () => help(1, COST.hint); $('tMagic').onclick = () => help(5, COST.magic);

/* ---------- jetons et publicités ---------- */
// Prototype : la pub est une démonstration. Dans l'appli finale, showAd() appellera la régie (vidéo avec récompense).
const COST = {hint:10, ghost:20, magic:40}, AD_GAIN = 30, AD_TIME = 10, START = 100;
const COIN = '<svg class="coin" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="#9c6c22"/><circle cx="12" cy="12" r="10" fill="#e2b85f"/><circle cx="12" cy="12" r="8.200" fill="#c9973a"/><path d="M6 8.500A7 7 0 0 1 14 5.300" stroke="#fbeec2" stroke-width="1.300" fill="none" stroke-linecap="round"/><path d="M8 9h2.600a1.700 1.700 0 1 1 2.800 0H16v2.600a1.700 1.700 0 1 0 0 2.800V17H8z" fill="#5e3d0e"/></svg>';
let tokens = Prefs.get('tokens', START);
function setTokens(n){ tokens = n; Prefs.set('tokens', n); paintTokens(); }
function paintTokens(){ for (const id of ['tok', 'gTok']){ $(id).innerHTML = COIN + `<b>${tokens}</b>`; $(id).setAttribute('aria-label', `${tokens} ${t.tokens}`); } }
function spend(n, go){ if (tokens < n) return bank(n); setTokens(tokens - n); go(); }
let busy = 0;
function help(count, cost){
  if (!G || !G.game || G.over || busy || G.placed >= G.total) return;
  spend(cost, () => { busy = 1; const g = G; let k = 0;
    const step = () => { if (G !== g || g.over || k >= count || g.placed >= g.total){ busy = 0; return; } k++; g.game.hint(); setTimeout(step, 720); }; step(); });
}
function bank(need = 0){
  const d = $('bank');
  d.innerHTML = `<div class="in"><div class="hd"><h2 id="bankT">${t.tokH}</h2><button class="ic" id="bkX" aria-label="${t.close}">${ic('x')}</button></div><div class="sum">${COIN}<b>${tokens}</b></div>${need ? `<p><b>${t.short(need)}</b></p>` : ''}<p class="note">${t.tokTxt(COST.hint, COST.magic, COST.ghost)}</p><button class="btn" id="bkAd">${t.watch(AD_GAIN)}</button></div>`;
  $('bkX').onclick = () => d.close(); $('bkAd').onclick = () => { d.close(); showAd(); }; d.onclick = e => { if (e.target === d) d.close(); };
  if (!d.open) d.showModal();
}
function showAd(){
  const d = $('ad'), i = Math.random()*cats.length | 0, c = cats[i], p = c.puzzles[Math.random()*c.puzzles.length | 0]; let left = AD_TIME, won = false;
  d.innerHTML = `<div class="adbox"><img src="${src(p)}" alt=""><div class="adtop"><span>${t.adTag}</span><button class="ic" id="adX" aria-label="${t.close}">${ic('x')}</button></div><div class="adbot"><h2 id="adT">${esc(t.adTxt(c[lang]))}</h2><div class="meter"><i id="adM"></i></div><button class="btn" id="adGo" disabled></button></div></div>`;
  const draw = () => { $('adM').style.width = (AD_TIME-left)/AD_TIME*100 + '%'; $('adGo').textContent = left > 0 ? t.adWait(left) : t.claim(AD_GAIN); $('adGo').disabled = left > 0; };
  const tm = setInterval(() => { if (document.hidden || left <= 0) return; left--; draw(); }, 1000);
  $('adX').onclick = () => d.close(); $('adGo').onclick = () => { won = true; d.close(); };
  d.onclose = () => { clearInterval(tm); if (won || left <= 0){ setTokens(tokens + AD_GAIN); toast(t.got(AD_GAIN)); } else toast(t.adLost); };
  ready(p).then(() => { const im = d.querySelector('img'); if (im) im.src = src(p); }, () => {});
  draw(); d.showModal();
}
$('tok').onclick = $('gTok').onclick = () => bank();

/* ---------- navigation ---------- */
function route(){
  const h = location.hash.slice(1);
  if (h === 'partie'){ if (!G) location.replace('#accueil'); return; }
  if (h === 'du-jour'){ history.replaceState(null, '', '#accueil'); route(); return sheet(daily()); }
  if (h === 'surprise'){ const L = live(), all = [...byId.values()].filter(p => !p.cat.fest || L.some(w => w.f === p.cat)), fresh = all.filter(p => !done[p.id]), l = fresh.length ? fresh : all; history.replaceState(null, '', '#accueil'); if (!$('jig')) render(); return sheet(l[Math.random()*l.length | 0]); }
  if (G || !$('game').hidden){ wake++; stop(); $('game').hidden = true; }
  document.body.style.overflow = ''; document.title = 'Moon Puzzles'; $('sheet').open && $('sheet').close();
  render(); if (route.last !== h){ filterReset(h); scrollTo(0, 0); } route.last = h;
}
function filterReset(){ if (filter){ filter = 0; render(); } }
function render(){ const h = location.hash.slice(1); document.body.classList.toggle('home', h !== 'mes-puzzles' && h !== 'credits' && h !== 'fetes' && !cats.some(c => c.id === h) && !fests.some(c => c.id === h)); $('tabLib').toggleAttribute('aria-current', h !== 'mes-puzzles'); $('tabMine').toggleAttribute('aria-current', h === 'mes-puzzles'); const c = cats.find(c => c.id === h) || live().find(w => w.id === h)?.f; c ? category(c) : h === 'fetes' || fests.some(c => c.id === h) ? calendar() : h === 'mes-puzzles' ? mine() : h === 'credits' ? credits() : home(); }
function setLang(l){ lang = l; t = TXT[l]; Prefs.set('lang', l); document.documentElement.lang = l; $('lfr').setAttribute('aria-pressed', l === 'fr'); $('len').setAttribute('aria-pressed', l === 'en'); $('navMine').textContent = t.mine; $('tabLib').innerHTML = ic('book') + t.library; $('tabDay').innerHTML = ic('cal') + t.dailyTab; $('tabMine').innerHTML = ic('img') + t.mine; paintTokens(); }
$('lfr').onclick = () => { setLang('fr'); render(); }; $('len').onclick = () => { setLang('en'); render(); };
view.addEventListener('click', async e => {
  const del = e.target.closest('[data-del]'), f = e.target.closest('[data-f]'), p = e.target.closest('[data-p]'), q = e.target.closest('[data-demo]');
  if (e.target.closest('.cal a')) demo = null;
  if (q){ demo = +q.dataset.demo ? new Date(+q.dataset.demo) : null; location.hash === '#accueil' || !location.hash ? render() : location.hash = 'accueil'; scrollTo(0, 0); }
  else if (del){ const o = photos.get(del.dataset.del); if (await ask(t.delQ(o.name), t.delTxt, t.del)){ photos.delete(o.id); saves.delete(o.id); await Store.del('photos', o.id); await Store.del('saves', o.id); mine(); } }
  else if (f){ filter = +f.dataset.f; render(); $('f'+filter).focus(); }
  else if (p) sheet(find(p.dataset.p));
});
addEventListener('hashchange', route);
document.addEventListener('visibilitychange', () => document.hidden && keep());
addEventListener('pagehide', () => keep());

setLang(lang);
(async () => {
  for (const s of await Store.all('saves')) saves.set(s.id, s);
  for (const r of await Store.all('photos')) try { photos.set(r.id, hydrate(r)); } catch {}
  route();
})();
}
