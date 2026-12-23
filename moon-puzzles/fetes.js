// Calendrier des fêtes. Chaque fête : jour principal, jours avant / après, couleur du bandeau.
// Durées : 4 jours au plus, 2 pour les Aïds et le Mawlid ; Noël + Nouvel An = 15 jours (20 décembre au 3 janvier).
// h:[mois, jour] = date du calendrier hégirien, calculée chaque année (calendrier Umm al-Qura ; un jour d'écart possible selon le pays).
const FEST_RULES = [
  {id:'noel',      on:y => new Date(y, 11, 25), before:5, after:1, color:'#6a1a2d'},
  {id:'nouvelan',  on:y => new Date(y, 0, 1),   before:5,  after:2, color:'#1d2f6b'},
  {id:'valentin',  on:y => new Date(y, 1, 14),  before:2,  after:0, color:'#7c1f48'},
  {id:'paques',    on:easter,                   before:2, after:1, color:'#2f5a35'},
  {id:'halloween', on:y => new Date(y, 9, 31),  before:3, after:0, color:'#6b310d'},
  {id:'thanks',    on:y => new Date(y, 10, 1 + (11 - new Date(y, 10, 1).getDay()) % 7 + 21), before:0, after:3, color:'#5e3a16'},
  {id:'ramadan',   h:[9, 1],   before:0, after:3, color:'#12414d'},
  {id:'fitr',      h:[10, 1],  before:0, after:1,  color:'#15523f'},
  {id:'adha',      h:[12, 10], before:0, after:1,  color:'#4a4a18'},
  {id:'mawlid',    h:[3, 12],  before:0, after:1,  color:'#0f4d46'}
];
const midnight = d => new Date(d.getFullYear(), d.getMonth(), d.getDate()), plus = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
function easter(y){ const a = y%19, b = y/100|0, c = y%100, d = (19*a + b - (b/4|0) - ((b - ((b+8)/25|0) + 1)/3|0) + 15)%30, e = (32 + 2*(b%4) + 2*(c/4|0) - d - c%4)%7, m = d + e - 7*((a + 11*d + 22*e)/451|0) + 114; return new Date(y, (m/31|0) - 1, m%31 + 1); }
const hijriFmt = (() => { try { const f = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', {day:'numeric', month:'numeric', timeZone:'UTC'}); return f.resolvedOptions().calendar === 'islamic-umalqura' ? f : null; } catch { return null; } })();
function hijri(d){ // -> [mois, jour]
  if (hijriFmt){ const p = hijriFmt.formatToParts(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), 12)), g = k => +p.find(x => x.type === k).value; return [g('month'), g('day')]; }
  let l = Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())/864e5) + 2440588 - 1948440 + 10632; const n = Math.floor((l-1)/10631); l = l - 10631*n + 354; // calcul de secours
  const j = Math.floor((10985-l)/5316)*Math.floor(50*l/17719) + Math.floor(l/5670)*Math.floor(43*l/15238); l = l - Math.floor((30-j)/15)*Math.floor(17719*j/50) - Math.floor(j/16)*Math.floor(15238*j/43) + 29;
  const m = Math.floor(24*l/709); return [m, l - Math.floor(709*m/24)];
}
const festCache = {};
// Prochaine période de chaque fête à partir d'une date, triée ; on = fête en cours.
function festAgenda(date){
  const today = midnight(date), key = +today; if (festCache[key]) return festCache[key];
  const lunar = {}; for (let i = -35; i < 400; i++){ const d = plus(today, i), [m, j] = hijri(d); (lunar[m + '/' + j] ||= []).push(d); }
  return festCache[key] = FEST_RULES.map(r => {
    const days = r.h ? lunar[r.h.join('/')] : [-1, 0, 1].map(k => r.on(today.getFullYear() + k)), day = days.find(d => plus(d, r.after) >= today), from = plus(day, -r.before), to = plus(day, r.after);
    return {id:r.id, h:!!r.h, color:r.color, day, from, to, on:from <= today};
  }).sort((a, b) => a.from - b.from);
}
