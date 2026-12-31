"use strict";
const KEY = "radverpflegung-v1";
// Eigene Gel-Chargen: Maltodextrin, Fructose, Gelgewicht
const RECIPES = [
  { n: "30.07.2026, 2:1", m: 233, f: 117, w: 576 },
  { n: "10.06.2026, 2:1", m: 234, f: 118, w: 616 },
  { n: "21.05.2026, 2:1", m: 233, f: 117, w: 616 },
  { n: "28.04.2026, 2:1", m: 233, f: 117, w: 620 },
  { n: "21.04.2026, 2:1", m: 200, f: 100, w: 532 },
  { n: "17.02.2026, 2:1", m: 200, f: 100, w: 475 }
];
const INT = ["Locker", "Mittel", "Hart"];
const FEEL = ["Gut", "Geht so", "Schlecht"];
const BOTTLES = [
  { id: "fl-500", name: "Flasche 500 ml", carbs: 0, parts: 4, ml: 500 },
  { id: "fl-750", name: "Flasche 750 ml", carbs: 0, parts: 6, ml: 750 }
];
const fresh = () => ({
  products: [
    { id: "gel-gross", name: "Große Gel-Flask", carbs: 69.9, parts: 3 },
    { id: "gel-klein", name: "Kleine Gel-Flask", carbs: 52.3, parts: 2 }
  ],
  draft: { dur: 180, intensity: 0, target: null, counts: {} },
  ride: null, history: [], garmin: [], garminAt: null,
  day: { weight: null, trainings: {}, meals: [
    { id: "m1", name: "Frühstück", time: "07:00", snack: false },
    { id: "m2", name: "Mittagessen", time: "12:30", snack: false },
    { id: "m3", name: "Snack", time: "15:30", snack: true },
    { id: "m4", name: "Abendessen", time: "19:00", snack: false }
  ] }
});
// Ergänzt die Flaschen einmalig auch in älteren Daten und Sicherungen.
function load(d) {
  const s = Object.assign(fresh(), d);
  if (!s.bottles) { s.products = BOTTLES.map(b => ({ ...b })).concat(s.products); s.bottles = true; }
  s.day.log = s.day.log || {}; s.day.pal = s.day.pal || 1.4;
  if (!s.day.foods) { // Schnellauswahl einmalig aus dem bisher Eingetragenen aufbauen
    s.day.foods = {};
    Object.keys(s.day.log).sort().forEach(k => s.day.log[k].forEach(x => { s.day.foods[x.name.toLowerCase()] = { name: x.name, g: x.g }; }));
  }
  s.draft.first = s.draft.first ?? 30; s.draft.every = s.draft.every ?? 20;
  return s;
}
let S, tab = "day", editId = null, recipe = 0, offset = 0, editHist = null, mealOpen = null, foodEdit = null, favList = false, add = null;
try { S = load(JSON.parse(localStorage.getItem(KEY)) || {}); }
catch (e) { S = load({}); }
if (S.ride) tab = "ride";

const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => "&#" + c.charCodeAt(0) + ";");
const num = s => { const n = parseFloat(String(s).replace(",", ".")); return isFinite(n) ? n : 0; };
const g = n => Math.round(n);
const dec = n => (Math.round(n * 10) / 10).toString().replace(".", ",");
const hm = min => Math.floor(min / 60) + ":" + String(Math.floor(min % 60)).padStart(2, "0");
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(S)); }
  catch (e) { alert("Speichern fehlgeschlagen. Sichere deine Daten unter Verlauf."); }
}
const target = () => S.draft.target ?? Plan.suggestTarget(S.draft.dur, S.draft.intensity);
const info = p => !p.ml ? dec(p.carbs) + " g KH" : p.carbs > 0 ? dec(p.carbs) + " g KH, " + dec(p.carbs / p.ml * 100) + " g pro 100 ml" : "nur Wasser";
const stepper = (act, id, val) => `<div class="step"><button data-a="${act}" data-id="${esc(id)}" data-d="-1" aria-label="weniger">−</button><b>${val}</b><button data-a="${act}" data-id="${esc(id)}" data-d="1" aria-label="mehr">+</button></div>`;

const CHOICES = [
  { name: "Frühstück", time: "07:00", snack: false },
  { name: "Vormittagssnack", time: "10:00", snack: true },
  { name: "Mittagessen", time: "12:30", snack: false },
  { name: "Nachmittagssnack", time: "15:30", snack: true },
  { name: "Abendessen", time: "19:00", snack: false },
  { name: "Spätsnack", time: "21:00", snack: true },
  { name: "Eigene Mahlzeit", time: "12:00", snack: false }
];
// Alltag ohne Sport, PAL-Werte der Deutschen Gesellschaft für Ernährung
const PAL = [[1.4, "Sitzend"], [1.6, "Gemischt"], [1.8, "Stehend"]];
const LEVEL = ["Niedrig", "Mittel", "Hoch"];
function dateKey(add) {
  const d = new Date(); d.setDate(d.getDate() + add);
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}
const training = add => S.day.trainings[dateKey(add)] || { dur: 0, int: 0, start: "10:00" };
// Stimmt die geplante Fahrt mit dem Training von heute überein, gilt ihr Ziel pro Stunde.
function rideTarget(t) {
  const same = offset === 0 && S.draft.dur === t.dur && S.draft.intensity === t.int;
  return same ? target() : Plan.suggestTarget(t.dur, t.int);
}
const eaten = () => S.day.log[dateKey(offset)] || [];
const newId = () => "e" + Date.now() + Math.random().toString(36).slice(2, 6);
// Merkt sich ein Lebensmittel für die Schnellauswahl. Eine einfache Eingabe überschreibt keine gespeicherten Nährwerte.
function putFood(f) {
  const key = f.name.toLowerCase(), all = S.day.foods;
  if (!f.per && all[key] && all[key].per) return;
  if (f.code) Object.keys(all).forEach(k => { if (k !== key && Plan.sameCode(all[k].code, f.code)) delete all[k].code; });
  all[key] = f;
}
function addFood(meal, f) {
  const k = dateKey(offset), { code, ...entry } = f;
  (S.day.log[k] = S.day.log[k] || []).push({ id: newId(), meal, ...entry });
  putFood(f);
}
const uses = key => Object.values(S.day.log).flat().filter(x => x.name.toLowerCase() === key).length;
// Schnellauswahl: häufig Gegessenes zuerst, jeweils mit der zuletzt eingetragenen Menge.
function foods() {
  return Object.keys(S.day.foods).map(key => ({ key, ...S.day.foods[key], n: uses(key) })).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
}
// Liest Name und Gramm aus zwei Feldern. Bei Fehlern kommt null zurück.
function readFood(n, c) {
  const name = $(n).value.trim(), v = $(c).value.trim();
  if (name && /^\d+([.,]\d+)?$/.test(v)) return { name, g: num(v) };
  alert("Trag ein, was du gegessen hast und wie viel Gramm Kohlenhydrate."); return null;
}
const NUT = [["c", "KH", " g"], ["k", "kcal", ""], ["p", "Eiweiß", " g"], ["f", "Fett", " g"]];
const listing = v => v.filter(n => n[1] != null).map(n => (n[0] === "kcal" ? g(n[1]) + " kcal" : dec(n[1]) + " g " + n[0])).join(", ");
const valuesText = v => { const miss = NUT.filter(n => v[n[0]] == null).map(n => n[1]); return [listing(NUT.map(n => [n[1], v[n[0]]])), miss.length ? "ohne " + miss.join(", ") : ""].filter(Boolean).join(", "); };
function detail(x) {
  if (!x.per) return "nur KH bekannt";
  const v = Plan.nutrients(x), miss = NUT.filter(n => v[n[0]] == null).map(n => n[1]);
  return [dec(x.amt) + " g", v.k == null ? "" : g(v.k) + " kcal", miss.length ? "ohne " + miss.join(", ") : ""].filter(Boolean).join(", ");
}
function foodRow(kind, id, x) {
  if (!foodEdit || foodEdit.kind !== kind || foodEdit.id !== id) return `<div><span>${esc(x.name)}<small>${detail(x)}</small></span><b>${dec(x.g)} g</b><button data-a="foodedit" data-kind="${kind}" data-id="${esc(id)}">Ändern</button></div>`;
  if (x.per || foodEdit.full) return prodForm(x.per ? x : { name: x.name, per: {} }, `<button data-a="foodsave">Speichern</button><button class="stop" data-a="fooddel">Löschen</button><button data-a="foodcancel">Abbrechen</button>`);
  return `<div class="form flat"><label class="wide">Was<input id="qn" value="${esc(x.name)}" autocomplete="off"></label><label>g KH<input id="qg" inputmode="decimal" value="${dec(x.g)}"></label><button data-a="foodsave">Speichern</button><button class="stop" data-a="fooddel">Löschen</button><button data-a="foodcancel">Abbrechen</button><button class="link wide" data-a="foodfull">Menge und Nährwerte ergänzen</button></div>`;
}
const OFF = `<p class="src wide">Daten: <a href="https://world.openfoodfacts.org" target="_blank" rel="noopener">Open Food Facts</a>, Lizenz <a href="https://opendatacommons.org/licenses/odbl/1-0/" target="_blank" rel="noopener">ODbL</a>. Ehrenamtlich gepflegt, vergleiche mit der Packung.</p>`;
// Formular für ein Lebensmittel mit Menge und Werten pro 100 g. Dient zum Eintragen und zum Ändern.
function prodForm(x, buttons, note) {
  const f = (id, label, v) => `<label>${label}<input id="${id}" inputmode="decimal" autocomplete="off" value="${v == null ? "" : dec(v)}"></label>`;
  return `<div class="form flat prod">${note ? `<p class="wide">${note}</p>` : ""}<label class="wide">Was<input id="zn" value="${esc(x.name || "")}" autocomplete="off"></label>
  <label class="wide">Menge in g oder ml<input id="za" inputmode="decimal" autocomplete="off" value="${x.amt ? dec(x.amt) : ""}"></label><p class="wide calc" id="zres" aria-live="polite"></p>
  <b class="wide">Werte pro 100 g oder 100 ml</b>${f("zc", "KH in g", x.per.c)}${f("zk", "kcal", x.per.k)}${f("zp", "Eiweiß in g", x.per.p)}${f("zf", "Fett in g", x.per.f)}
  <p class="wide warn" id="zodd" hidden>Die Kalorien passen nicht zu den anderen Werten. Prüfe sie auf der Packung.</p>${buttons}${x.code ? OFF : ""}</div>`;
}
// Leeres Feld heißt unbekannt (null), ungültige Eingabe NaN.
const cell = s => { const v = $(s).value.trim(); return v === "" ? null : /^\d+([.,]\d+)?$/.test(v) ? num(v) : NaN; };
const readPer = () => ({ c: cell("#zc"), k: cell("#zk"), p: cell("#zp"), f: cell("#zf") });
function prodCalc() {
  if (!$("#zres")) return;
  const per = readPer(), amt = cell("#za");
  $("#zres").textContent = amt > 0 ? valuesText(Plan.portion(per, amt)) : "Trag die Menge ein.";
  $("#zodd").hidden = !Plan.odd(per);
}
function readProd() {
  const name = $("#zn").value.trim(), amt = cell("#za"), per = readPer();
  const fail = t => { alert(t); return null; };
  if (!name) return fail("Trag ein, was du gegessen hast.");
  if (!(amt > 0)) return fail("Trag die Menge in Gramm ein.");
  if (per.c == null) return fail("Trag die Kohlenhydrate pro 100 g ein. Sie stehen auf der Packung.");
  if (Object.values(per).some(v => Number.isNaN(v)) || Math.max(per.c, per.p, per.f) > 100 || per.k > 950) return fail("Prüfe die Werte pro 100 g.");
  return { name, g: Math.round(per.c * amt) / 100, amt, per };
}
const chipText = f => esc(f.name) + ", " + (f.per ? dec(f.amt) + " g" : dec(f.g) + " g KH");
const ownHits = q => { const w = Plan.words(q); return foods().filter(f => w.every(x => f.name.toLowerCase().includes(x))).slice(0, w.length ? 10 : 5); };
const ownList = q => { const l = ownHits(q); return l.length ? `<b>Schon benutzt</b>${l.map(f => `<button class="hit" data-a="again" data-id="${esc(f.key)}">${chipText(f)}</button>`).join("")}` : ""; };
function addView(id) {
  if (add && add.view === "prod") return prodForm(add.x, `<button data-a="addprod" data-id="${esc(id)}">Eintragen</button><button data-a="addclose">Abbrechen</button>`, add.note);
  if (add && add.view === "wait") return `<p aria-live="polite">Ich schlage die Nummer ${esc(add.code)} nach.</p><button data-a="addclose">Abbrechen</button>`;
  if (add) return `<div class="form flat"><label class="wide">Lebensmittel<input id="sq" type="search" enterkeyhint="search" value="${esc(add.q)}" placeholder="Magerquark" autocomplete="off"></label><button data-a="find">${add.busy ? "Sucht" : "Suchen"}</button><button data-a="addclose">Abbrechen</button></div>
  <div id="own">${ownList(add.q)}</div>${add.msg ? `<p aria-live="polite">${esc(add.msg)}</p>` : ""}
  ${add.hits.length ? `<b>Open Food Facts</b>${add.hits.map((h, i) => `<button class="hit" data-a="pick" data-id="${i}">${esc(h.name)}<small>${valuesText(h.per)}</small></button>`).join("")}` : ""}
  <button class="link" data-a="byhand">Nicht dabei, Werte selbst eintragen</button>${OFF}`;
  return `${favList ? foods().map(f => foodRow("fav", f.key, f)).join("") : `<div class="chips">${foods().slice(0, 8).map(f => `<button data-a="again" data-id="${esc(f.key)}">${chipText(f)}</button>`).join("")}</div>`}
  ${foods().length ? `<button class="link" data-a="favlist">${favList ? "Fertig" : "Schnellauswahl bearbeiten"}</button>` : ""}
  ${foodEdit ? "" : `<div class="two"><button data-a="scan">Barcode scannen</button><button data-a="search">Lebensmittel suchen</button></div>
  <div class="form flat"><label class="wide">Was<input id="fn" placeholder="Haferflocken mit Banane" autocomplete="off"></label><label>g KH<input id="fg" inputmode="decimal"></label><button data-a="eat" data-id="${esc(id)}">Eintragen</button></div>`}`;
}
// Öffnet das Formular, sofern der Nutzer inzwischen nicht woanders ist.
async function byCode(code) {
  const own = foods().find(f => Plan.sameCode(f.code, code));
  if (own) { add = { view: "prod", x: own }; return render(); }
  const me = add = { view: "wait", code };
  render();
  let x = null, note = "Diese Nummer kennt Open Food Facts nicht. Trag die Werte von der Packung ein, dann merkt sich die App das Produkt.";
  try {
    x = await Food.lookup(code);
    if (x) note = x.per.c == null ? "Die Kohlenhydrate fehlen bei Open Food Facts. Ergänze sie von der Packung." : "";
  } catch (e) { note = esc(e.message) + " Trag die Werte von der Packung ein."; }
  if (add !== me) return;
  add = { view: "prod", x: x || { name: "", per: {}, code }, note };
  render();
}
function nutrition() {
  const t = Plan.totals(eaten()), gaps = NUT.filter(n => t.gaps[n[0]]);
  if (!t.n) return "";
  return `<section class="nut"><p>Nährwerte aus Mahlzeiten</p><div class="sum">${NUT.map(([n, label, unit]) => `<div><b>${t.gaps[n] === t.n ? "offen" : g(t.sum[n]) + unit}</b><span>${t.gaps[n] && t.gaps[n] < t.n ? "mind. " : ""}${label}</span></div>`).join("")}</div>
  ${gaps.length ? `<p class="warn">Ohne Angabe: ${gaps.map(n => n[1] + " bei " + t.gaps[n[0]]).join(", ")} von ${t.n} ${t.n === 1 ? "Eintrag" : "Einträgen"}.</p>` : ""}
  ${rideCarbs() > 0 ? `<p class="src">Ohne die Verpflegung auf der Fahrt.</p>` : ""}</section>`;
}
const same = ms => { const d = new Date(ms), n = new Date(); n.setDate(n.getDate() + offset); return d.toDateString() === n.toDateString(); };
// Verbrauch durch Training: Garmin-Fahrten des Tages, sonst eine Schätzung aus Dauer und eigenem Durchschnitt.
function burned(base) {
  const rides = S.garmin.filter(r => same(r.start) && r.kcal);
  if (rides.length) return { kcal: rides.reduce((s, r) => s + Plan.rideNet(r.kcal, r.min, base), 0), src: "Garmin" };
  const min = Math.max(training(offset).dur, S.history.filter(h => same(h.date)).reduce((s, h) => s + h.min, 0)), rate = Plan.perHour(S.garmin);
  if (!min) return { kcal: 0, src: "" };
  return rate ? { kcal: Plan.rideNet(rate * min / 60, min, base), src: "geschätzt" } : { kcal: 0, src: "offen" };
}
function energy() {
  const d = S.day, base = Plan.basal(d.weight, d.height, new Date().getFullYear() - d.born, d.sex);
  if (base == null) return `<section><p>Für deinen Kalorienbedarf trag unten Größe, Geburtsjahr und Geschlecht ein.</p></section>`;
  const r10 = v => Math.round(v / 10) * 10, k = v => v.toLocaleString("de-DE") + " kcal", b = burned(base);
  const rest = r10(base), life = r10(base * (d.pal - 1)), sport = r10(b.kcal), need = rest + life + sport;
  const t = Plan.totals(eaten()), ride = r10(rideCarbs() * 4), ate = r10(t.sum.k) + ride; // 1 g Kohlenhydrate liefert 4 kcal
  const row = (n, v) => `<div class="part"><span>${n}</span><b>${v}</b></div>`;
  return `<section class="kcal"><div class="row"><span>Kalorienbedarf<small>Schätzung, hält dein Gewicht</small></span><b>${k(need)}</b></div>
  ${row("Grundumsatz", k(rest))}${row("Alltag", k(life))}${b.src ? row(b.src === "offen" ? "Training" : "Training, " + b.src, b.src === "offen" ? "offen" : k(sport)) : ""}
  ${offset <= 0 ? `<div class="row"><span>Gegessen${ride ? `<small>Davon Fahrt ungefähr ${k(ride)}</small>` : ""}</span><b>${t.gaps.k ? "mind. " : ""}${k(ate)}</b></div><progress max="${need}" value="${Math.min(need, ate)}"></progress>` : ""}
  ${b.src === "offen" ? `<p class="warn">Lade unter Verlauf deine Garmin-Fahrten. Ohne sie fehlt das Training im Bedarf.</p>` : ""}</section>`;
}
function rideCarbs() {
  return S.history.filter(h => same(h.date)).reduce((s, h) => s + h.got, 0) + (S.ride && same(S.ride.startedAt) ? Plan.taken(S.ride) : 0);
}
function mealLog(id) {
  const list = eaten().filter(x => x.meal === id), sum = list.reduce((s, x) => s + x.g, 0);
  if (offset > 0) return "";
  return `<div class="ate">${list.map(x => foodRow("log", x.id, x)).join("")}
  ${list.length > 1 ? `<div><span>Zusammen</span><b>${g(sum)} g</b></div>` : ""}
  <button class="link" data-a="openmeal" data-id="${esc(id)}">${mealOpen === id ? "Schließen" : "Gegessenes eintragen"}</button>
  ${mealOpen === id ? addView(id) : ""}</div>`;
}
function dayResult() {
  if (!S.day.weight) return `<section><p>Trag unten dein Gewicht ein. Dann rechnet die App deinen Tag aus.</p></section>`;
  if (!S.day.meals.length) return `<section><p>Leg unten mindestens eine Mahlzeit an.</p></section>`;
  const t = training(offset), n = training(offset + 1), p = Plan.dayPlan(S.day.weight, S.day.meals, t, n, rideTarget(t));
  const ate = eaten().reduce((s, x) => s + x.g, 0), rode = rideCarbs();
  const orphans = [...new Set(eaten().map(x => x.meal))].filter(id => !S.day.meals.some(m => m.id === id));
  return `<section class="sum"><div><b>${p.total} g</b><span>KH am Tag</span></div><div><b>${p.eat} g</b><span>in Mahlzeiten</span></div><div><b>${p.ride} g</b><span>im Training</span></div></section>
  ${offset <= 0 ? `<section><div class="row"><span>Gegessen<small>Mahlzeiten ${g(ate)} g, Fahrt ${g(rode)} g</small></span><b>${g(ate + rode)} von ${p.total} g</b></div><progress max="${p.total}" value="${Math.min(p.total, ate + rode)}"></progress></section>${nutrition()}` : ""}${energy()}
  <section><ol class="time">${p.meals.map(m => `<li><time>${esc(m.time)}</time><span>${esc(m.name)}${m.why ? `<small>${m.why}</small>` : ""}${m.split ? "<small>Viel auf einmal, teil es auf zwei Portionen auf</small>" : ""}</span>${m.level < 0 ? "" : `<i class="lv l${m.level}">${LEVEL[m.level]}</i><b class="gr">${m.g} g</b>`}${mealLog(m.id)}</li>`).join("")}${orphans.length ? `<li><time></time><span>Weitere</span>${orphans.map(id => `<div class="ate">${eaten().filter(x => x.meal === id).map(x => foodRow("log", x.id, x)).join("")}</div>`).join("")}</li>` : ""}</ol></section>
  ${p.noPre ? `<section><p>Vor dem Training liegt keine Mahlzeit. Iss 1 bis 4 Stunden vorher etwas mit Kohlenhydraten.</p></section>` : ""}`;
}
function viewDay() {
  const t = training(offset);
  return `<h1>Tagesplan</h1><div class="seg">${["Gestern", "Heute", "Morgen"].map((n, i) => `<button data-a="offset" data-id="${i - 1}" aria-pressed="${i - 1 === offset}">${n}</button>`).join("")}</div>
  <section><div class="row"><span>Training</span>${stepper("tdur", "", t.dur ? hm(t.dur) + " h" : "Keins")}</div>
  ${t.dur ? `<div class="seg">${INT.map((n, i) => `<button data-a="tint" data-id="${i}" aria-pressed="${i === t.int}">${n}</button>`).join("")}</div>
  <div class="row"><span>Start</span><input class="short" type="time" data-f="start" value="${esc(t.start)}" aria-label="Startzeit"></div>` : ""}</section>
  <div id="dayres">${dayResult()}</div>
  ${t.dur >= 60 ? `<button class="main" data-a="toride">Verpflegung für die Fahrt planen</button>` : ""}
  <h2>Deine Daten</h2><section><div class="row"><span>Gewicht in kg</span><input class="short" inputmode="decimal" data-f="weight" value="${S.day.weight ? dec(S.day.weight) : ""}" aria-label="Gewicht in kg"></div>
  <div class="row"><span>Größe in cm</span><input class="short" inputmode="decimal" data-f="height" value="${S.day.height ? dec(S.day.height) : ""}" aria-label="Größe in cm"></div>
  <div class="row"><span>Geburtsjahr</span><input class="short" inputmode="numeric" data-f="born" value="${S.day.born || ""}" aria-label="Geburtsjahr"></div>
  <div class="row"><span>Geschlecht<small>Für die Formel zum Grundumsatz</small></span></div><div class="seg">${[["m", "Mann"], ["w", "Frau"]].map(([v, n]) => `<button data-a="sex" data-id="${v}" aria-pressed="${S.day.sex === v}">${n}</button>`).join("")}</div>
  <div class="row"><span>Alltag ohne Sport<small>Büroarbeit ist Sitzend</small></span></div><div class="seg">${PAL.map(([v, n]) => `<button data-a="pal" data-id="${v}" aria-pressed="${S.day.pal === v}">${n}</button>`).join("")}</div></section>
  <h2>Essenszeiten</h2><section>
  ${S.day.meals.map(m => `<div class="meal"><input data-f="name" data-id="${esc(m.id)}" value="${esc(m.name)}" aria-label="Name"><input class="short" type="time" data-f="time" data-id="${esc(m.id)}" value="${esc(m.time)}" aria-label="Uhrzeit">
  <button data-a="snack" data-id="${esc(m.id)}">${m.snack ? "Klein" : "Groß"}</button><button data-a="delmeal" data-id="${esc(m.id)}" aria-label="Entfernen">×</button></div>`).join("")}
  <label class="add">Mahlzeit hinzufügen<select id="addmeal"><option value="">Bitte wählen</option>${CHOICES.map((c, i) => `<option value="${i}">${c.name}, ${c.time} Uhr</option>`).join("")}</select></label></section>`;
}
function setTraining(change) {
  const all = S.day.trainings, old = dateKey(-7);
  all[dateKey(offset)] = Object.assign({}, training(offset), change);
  Object.keys(all).forEach(k => { if (k < old) delete all[k]; });
}
// Speichert Eingaben, ohne das Feld neu zu zeichnen. Sonst schließt sich am iPhone die Uhrzeitauswahl.
function dayInput(el) {
  const f = el.dataset.f, m = S.day.meals.find(x => x.id === el.dataset.id);
  if (f === "weight") { const w = num(el.value); S.day.weight = w >= 30 && w <= 250 ? w : null; }
  if (f === "height") { const h = num(el.value); S.day.height = h >= 120 && h <= 230 ? h : null; }
  if (f === "born") { const y = num(el.value), a = new Date().getFullYear() - y; S.day.born = Number.isInteger(y) && a >= 18 && a <= 100 ? y : null; }
  if (f === "start" && el.value) setTraining({ start: el.value });
  if (f === "time" && el.value) m.time = el.value;
  if (f === "name" && el.value.trim()) m.name = el.value.trim();
  save(); $("#dayres").innerHTML = dayResult();
}

function viewPlan() {
  const d = S.draft, t = target(), sug = Plan.suggestTarget(d.dur, d.intensity);
  const need = Plan.needed(d.dur, t), have = Plan.packed(S.products, d.counts), gap = need - have;
  const list = Plan.schedule(S.products, d.counts, d.dur, d.first, d.every);
  return `<h1>Fahrt planen</h1>
  <section><div class="row"><span>Dauer</span>${stepper("dur", "", hm(d.dur) + " h")}</div>
  <div class="seg">${INT.map((n, i) => `<button data-a="int" data-id="${i}" aria-pressed="${i === d.intensity}">${n}</button>`).join("")}</div>
  <div class="row"><span>Ziel pro Stunde</span>${stepper("target", "", t + " g")}</div>
  ${t !== sug ? `<button class="link" data-a="sug">Vorschlag ${sug} g übernehmen</button>` : ""}
  </section>
  <section class="sum"><div><b>${g(need)} g</b><span>Bedarf</span></div><div><b>${g(have)} g</b><span>eingepackt</span></div>
  <div><b>${Math.abs(g(need) - g(have))} g</b><span>${g(need) > g(have) ? "fehlen" : "Reserve"}</span></div></section>
  <h2>Einpacken</h2><section>
  ${S.products.map(p => `<div class="row"><span>${esc(p.name)}<small>${info(p)}</small></span>${stepper("count", p.id, d.counts[p.id] || 0)}</div>
  ${p.ml && d.counts[p.id] ? `<div class="row sub"><span>KH pro Flasche</span>${stepper("mix", p.id, dec(p.carbs) + " g")}</div>` : ""}
  ${!p.ml && Plan.fillCount(gap, p.carbs) > 0 ? `<button class="link" data-a="fill" data-id="${esc(p.id)}">Lücke damit füllen: ${Plan.fillCount(gap, p.carbs)} dazu</button>` : ""}`).join("") || "<p>Lege zuerst unter Vorrat ein Produkt an.</p>"}
  </section>
  <h2>Takt</h2><section><div class="row"><span>Erste Portion nach</span>${stepper("first", "", d.first + " min")}</div><div class="row"><span>Danach alle</span>${stepper("every", "", d.every + " min")}</div></section>
  ${list.length ? `<h2>Zeitplan</h2><section><ol class="time">${list.map(u => `<li><time>${hm(u.t)}</time><span>${esc(u.name)}<small>${u.part}</small></span><b>${g(u.g)} g</b></li>`).join("")}</ol></section>` : ""}
  ${S.ride ? `<button class="main" data-a="goride">Zur laufenden Fahrt</button>` : `<button class="main" data-a="start">Fahrt starten</button>`}`;
}
const pending = r => r.plan.filter(u => !u.status);
// Alle Portionen, die zum selben Zeitpunkt dran sind.
function nextGroup(r) { const p = pending(r); return p.filter(u => u.t === p[0].t); }
const clock = m => m == null ? "" : String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");
const current = () => tab === "ride" ? S.ride : S.history[editHist];

// Nachbearbeitung, gleich nach der Fahrt und später im Verlauf.
function editor(h) {
  const names = [...new Set(h.plan.map(u => u.name))];
  return `<h2>Was hast du genommen?</h2><p>Die Zeit zählt ab dem Start der Fahrt.</p>${names.map(n => {
    const us = h.plan.map((u, i) => ({ u, i })).filter(x => x.u.name === n), all = us.reduce((s, x) => s + x.u.g, 0);
    const got = us.reduce((s, x) => s + (x.u.status === "taken" ? x.u.g : 0), 0);
    return `<section><div class="row"><span><b>${esc(n)}</b><small>${g(got)} von ${g(all)} g</small></span>${all - got > 0.01 ? `<button data-a="whole" data-id="${esc(n)}">Ganz genommen</button>` : ""}</div>
    ${us.map(({ u, i }) => { const on = u.status === "taken"; return `<div class="port"><button data-a="toggle" data-id="${i}" aria-pressed="${on}">${on ? "Genommen" : "Nein"}</button><span>${u.part}<small>${g(u.g)} g</small></span>${on ? `<input class="short" type="time" data-p="${i}" value="${clock(Plan.minuteOf(h, u))}" aria-label="Zeit seit Start">` : ""}</div>`; }).join("")}</section>`;
  }).join("")}
  <section>${h.extras.map((x, i) => `<div class="port"><span>${esc(x.name)}<small>${g(x.g)} g</small></span><input class="short" type="time" data-x="${i}" value="${clock(Plan.minuteOf(h, x))}" aria-label="Zeit seit Start"><button data-a="delextra" data-id="${i}" aria-label="Entfernen">×</button></div>`).join("")}
  <div class="form flat"><label class="wide">Sonst noch<input id="en" placeholder="Banane" autocomplete="off"></label><label>g KH<input id="eg" inputmode="decimal"></label><label>Zeit seit Start<input id="et" type="time"></label><button data-a="addextra">Hinzufügen</button></div></section>
  <h2>Wie war der Magen?</h2><div class="seg">${FEEL.map((n, i) => `<button data-a="feel" data-id="${i}" aria-pressed="${h.feel === i}">${n}</button>`).join("")}</div>
  <label>Notiz<textarea id="note" rows="3">${esc(h.note || "")}</textarea></label>`;
}
function viewRide() {
  const r = S.ride;
  if (!r) return `<h1>Fahrt</h1><section><p>Keine Fahrt aktiv. Plane zuerst und tippe dann auf Fahrt starten.</p></section>`;
  if (r.endedAt) {
    const min = Plan.elapsedMin(r), got = Plan.taken(r);
    return `<h1>Fahrt beendet</h1><section class="sum"><div><b>${hm(min)}</b><span>Stunden</span></div><div><b>${g(got)} g</b><span>aufgenommen</span></div><div><b>${min >= 1 ? g(got / min * 60) : 0} g</b><span>pro Stunde</span></div></section>
    ${editor(r)}<button class="main" data-a="store">Speichern</button><button class="link" data-a="resume">Doch weiterfahren</button>`;
  }
  const next = nextGroup(r);
  const last = r.plan.some(u => u.status) || r.extras.length;
  return `<div class="clock"><time id="clock"></time><button data-a="pause">${r.pausedAt ? "Weiter" : "Pause"}</button></div>
  <section class="next" id="next">${next.length ? `<span id="due"></span>${next.map(u => `<h1>${esc(u.name)}</h1><p>${u.part}, ${g(u.g)} g</p>`).join("")}
  <button class="main" data-a="take">${next.length > 1 ? "Alles genommen" : next[0].drink ? "Getrunken" : "Gegessen"}</button><button class="main all" data-a="catchup" id="catch" hidden>Bis jetzt alles nach Plan genommen</button><button class="link" data-a="skip">Auslassen</button>` : `<h1>Plan erledigt</h1><p>Weitere Portionen trägst du unten ein.</p>`}</section>
  <section class="sum"><div><b>${g(Plan.taken(r))} g</b><span>aufgenommen</span></div><div><b id="soll"></b><span>Soll bis jetzt</span></div><div><b>${r.target} g</b><span>Ziel pro Stunde</span></div></section>
  ${last ? `<button class="link" data-a="undo">Letzte Eingabe zurücknehmen</button>` : ""}
  <h2>Etwas anderes genommen</h2><section class="form"><label>Was<input id="xn" placeholder="Banane" autocomplete="off"></label><label>g KH<input id="xg" inputmode="decimal"></label><button data-a="extra">Eintragen</button></section>
  <h2>Noch offen</h2><section><ol class="time">${r.plan.filter(u => !u.status && !next.includes(u)).map(u => `<li><time>${hm(u.t)}</time><span>${esc(u.name)}<small>${u.part}</small></span><b>${g(u.g)} g</b></li>`).join("") || "<li>Nichts mehr</li>"}</ol></section>
  <button class="stop" data-a="end">Fahrt beenden</button>`;
}
function tick() {
  const r = S.ride;
  if (tab !== "ride" || !r || r.endedAt || !$("#clock")) return;
  const min = Plan.elapsedMin(r, Date.now()), next = pending(r)[0];
  $("#clock").textContent = hm(min);
  $("#soll").textContent = g(r.plan.filter(u => u.t <= min).reduce((s, u) => s + u.g, 0)) + " g";
  if (next) {
    const left = Math.ceil(next.t - min);
    $("#due").textContent = left > 0 ? "In " + left + " min" : left > -1 ? "Jetzt" : "Seit " + -left + " min fällig";
    $("#next").classList.toggle("now", left <= 0);
    $("#catch").hidden = new Set(pending(r).filter(u => u.t <= min).map(u => u.t)).size < 2;
  }
}
function viewStock() {
  const p = S.products.find(x => x.id === editId), r = RECIPES[recipe];
  return `<h1>Vorrat</h1><section>${S.products.map(x => `<div class="row"><span>${esc(x.name)}<small>${info(x)}, ${x.parts === 1 ? "am Stück" : "in " + x.parts + " Teilen"}</small></span><button data-a="edit" data-id="${esc(x.id)}">Ändern</button></div>`).join("") || "<p>Noch nichts angelegt.</p>"}</section>
  <h2>${p ? "Produkt ändern" : "Produkt anlegen"}</h2><section class="form">
  <label class="wide">Name<input id="pn" value="${p ? esc(p.name) : ""}" placeholder="Riegel" autocomplete="off"></label>
  <label>g KH pro Portion<input id="pc" inputmode="decimal" value="${p ? dec(p.carbs) : ""}"></label>
  <label>Teile pro Portion<input id="pp" inputmode="numeric" value="${p ? p.parts : 1}"></label>
  <button data-a="saveprod">Speichern</button>${p ? `<button data-a="delprod">Entfernen</button><button data-a="noedit">Abbrechen</button>` : ""}</section>
  <h2>Gel-Charge umrechnen</h2><section class="form"><label class="wide">Rezept<select id="rec">${RECIPES.map((x, i) => `<option value="${i}" ${i === recipe ? "selected" : ""}>${x.n}</option>`).join("")}</select></label>
  <label>Maltodextrin g<input id="gm" inputmode="decimal" value="${r.m}"></label><label>Fructose g<input id="gf" inputmode="decimal" value="${r.f}"></label>
  <label>Gel gesamt g<input id="gw" inputmode="decimal" value="${r.w}"></label><label>Gel pro Flask g<input id="gp" inputmode="decimal" value="115"></label>
  <p class="wide" id="gres"></p><button data-a="savegel">Als Produkt anlegen</button></section>`;
}
function gelCalc() {
  if (!$("#gres")) return 0;
  const per = Plan.gelPer100(num($("#gm").value), num($("#gf").value), num($("#gw").value));
  const c = per * num($("#gp").value) / 100;
  $("#gres").textContent = dec(per) + " g KH pro 100 g Gel, " + dec(c) + " g KH pro Flask";
  return Math.round(c * 10) / 10;
}
function compare(h, r) {
  const min = r ? r.min : h.min, plan = (h.plan || []).reduce((s, u) => s + u.g, 0);
  const beat = Plan.rhythm({ plan: h.plan || [], extras: h.extras || [], date: h.date });
  const rate = min >= 1 ? g(h.got / min * 60) : 0;
  const row = (n, a, b) => `<tr><th scope="row">${n}</th><td>${a}</td><td>${b}</td></tr>`;
  const info = r ? [r.watt ? "Schnitt " + g(r.watt) + " W" : "", r.np ? "NP " + g(r.np) + " W" : "", r.kcal ? g(r.kcal) + " kcal" : ""].filter(Boolean).join(", ") : "";
  return `<table><tr><td></td><th scope="col">Plan</th><th scope="col">Ist</th></tr>
  ${row("Dauer", h.dur ? hm(h.dur) + " h" : "offen", hm(min) + " h")}${row("KH", plan ? g(plan) + " g" : "offen", g(h.got) + " g")}${row("KH pro Stunde", h.target ? h.target + " g" : "offen", rate + " g")}</table>
  ${plan ? `<p>Du hast ${g(h.got / plan * 100)} % der geplanten Menge genommen.</p>` : ""}
  ${beat ? `<p>Erste Portion nach ${hm(beat.first)} h${beat.gap ? ", danach im Schnitt alle " + beat.gap + " min" : ""}.</p>` : ""}
  <p class="src">${r ? "Garmin: " + esc(r.name) + (info ? ", " + info : "") : "Keine passende Garmin-Fahrt geladen. Die Dauer stammt aus der App."}</p>`;
}
function viewHist() {
  if (editHist != null) {
    const h = S.history[editHist];
    return `<h1>Fahrt bearbeiten</h1><p>${new Date(h.date).toLocaleDateString("de-DE")}, insgesamt ${g(h.got)} g KH</p>${editor(h)}<button class="main" data-a="donehist">Fertig</button>`;
  }
  const m = Plan.matchRides(S.history, S.garmin), used = new Set(Object.values(m).map(r => r.id));
  const open = S.garmin.filter(r => !used.has(r.id)).sort((a, b) => b.start - a.start).slice(0, 10);
  const day = t => new Date(t).toLocaleDateString("de-DE");
  return `<h1>Verlauf</h1>${S.history.map((h, i) => `<section><div class="row"><h2>${day(h.date)}</h2><button data-a="edithist" data-id="${i}">Bearbeiten</button><button data-a="delhist" data-id="${i}">Löschen</button></div>${compare(h, m[i])}
  ${h.feel != null ? `<p>Magen: ${FEEL[h.feel]}</p>` : ""}${h.note ? `<p>${esc(h.note)}</p>` : ""}</section>`).join("") || "<section><p>Noch keine Fahrt gespeichert.</p></section>"}
  <h2>Garmin</h2><section><p>${S.garmin.length ? S.garmin.length + " Fahrten geladen, Stand " + new Date(S.garminAt).toLocaleString("de-DE", { dateStyle: "short", timeStyle: "short" }) : "Noch keine Fahrten geladen."}</p><label class="file">Garmin-Fahrten laden<input type="file" id="gar" accept=".json,application/json"></label></section>
  ${open.length ? `<h2>Garmin-Fahrten ohne Verzehr</h2><section>${open.map(r => `<div class="late"><span>${day(r.start)}<small>${esc(r.name)}, ${hm(r.min)} h</small></span><input class="short" inputmode="decimal" id="late-${esc(r.id)}" placeholder="g KH" aria-label="g KH"><button data-a="late" data-id="${esc(r.id)}">Nachtragen</button></div>`).join("")}</section>` : ""}
  <h2>Datensicherung</h2><section><p>Deine Daten liegen nur auf diesem Gerät.</p><button data-a="export">Sicherung speichern</button> <label class="file">Sicherung laden<input type="file" id="imp" accept=".json,application/json"></label></section>`;
}
function loadGarmin(d) {
  if (!d || d.quelle !== "garmin" || !Array.isArray(d.fahrten)) throw 0;
  const val = x => (isFinite(x) && x > 0 ? +x : null), all = new Map(S.garmin.map(r => [r.id, r]));
  d.fahrten.forEach(f => {
    const start = val(f.start), min = val(f.min);
    if (f.id && start && min) all.set(String(f.id), { id: String(f.id), name: String(f.name || "Radfahrt"), start, min, total: val(f.gesamtMin) || min, watt: val(f.watt), np: val(f.np), kcal: val(f.kcal) });
  });
  S.garmin = [...all.values()]; S.garminAt = Date.now();
}
function render() {
  $("main").innerHTML = { day: viewDay, plan: viewPlan, ride: viewRide, stock: viewStock, hist: viewHist }[tab]();
  document.querySelectorAll("nav button").forEach(b => b.setAttribute("aria-current", b.dataset.id === tab ? "page" : "false"));
  tick(); gelCalc(); prodCalc();
}
const toMin = z => { const p = z.split(":"); return p[0] * 60 + +p[1]; };
function recount(h) { if (h !== S.ride) h.got = Plan.taken(h); }
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const A = {
  tab(id) { tab = id; editId = null; editHist = null; mealOpen = null; foodEdit = null; add = null; scrollTo(0, 0); },
  offset(id) { offset = +id; mealOpen = null; foodEdit = null; add = null; },
  openmeal(id) { mealOpen = mealOpen === id ? null : id; foodEdit = null; favList = false; add = null; },
  eat(id) { const f = readFood("#fn", "#fg"); if (!f) return false; addFood(id, f); },
  // Lebensmittel mit Nährwerten öffnen das Formular mit der letzten Menge, einfache Einträge gehen direkt ins Protokoll.
  again(key) {
    const f = S.day.foods[key];
    if (f.per) add = { view: "prod", x: f }; else { addFood(mealOpen, { name: f.name, g: f.g }); add = null; }
    foodEdit = null;
  },
  scan() { Food.scan(byCode); return false; },
  search() { add = { view: "search", q: "", hits: [], msg: "" }; foodEdit = null; },
  addclose() { add = null; },
  byhand() { add = { view: "prod", x: { name: $("#sq").value.trim(), per: {} } }; },
  pick(i) { const x = add.hits[i]; add = { view: "prod", x, note: x.per.c == null ? "Die Kohlenhydrate fehlen bei Open Food Facts. Ergänze sie von der Packung." : "" }; },
  find() {
    const q = $("#sq").value.trim();
    if (add.busy || !q) return false;
    const me = add = { view: "search", q, hits: [], msg: "Ich suche.", busy: true };
    Food.search(q).then(h => { me.hits = h; me.msg = h.length ? "" : "Nichts gefunden. Versuch ein einzelnes Wort."; }, e => { me.msg = e.message; })
      .then(() => { me.busy = false; if (add === me) { if ($("#sq")) me.q = $("#sq").value; render(); } });
  },
  addprod(id) {
    const f = readProd();
    if (!f) return false;
    if (add.x.code) f.code = add.x.code;
    addFood(id, f); add = null;
  },
  favlist() { favList = !favList; foodEdit = null; },
  foodedit(id, _, b) { foodEdit = { kind: b.dataset.kind, id }; add = null; },
  foodfull() { foodEdit.full = true; },
  foodcancel() { foodEdit = null; },
  foodsave() {
    const f = $("#za") ? readProd() : readFood("#qn", "#qg");
    if (!f) return false;
    const key = f.name.toLowerCase(), all = S.day.foods;
    if (foodEdit.kind === "fav") {
      const old = all[foodEdit.id];
      if (key !== foodEdit.id && all[key] && !confirm("Diesen Namen gibt es schon. Den anderen Eintrag ersetzen?")) return false;
      delete all[foodEdit.id]; delete all[key];
      putFood(old.code ? { ...f, code: old.code } : f);
    } else {
      const x = eaten().find(e => e.id === foodEdit.id), old = x.name.toLowerCase(), code = (all[old] || {}).code;
      Object.assign(x, f);
      if (old !== key && !uses(old)) delete all[old]; // Tippfehler nicht in der Schnellauswahl behalten
      const c = f.per ? code || (all[key] || {}).code : null;
      putFood(c ? { ...f, code: c } : { ...f });
    }
    foodEdit = null;
  },
  fooddel() {
    if (foodEdit.kind === "fav") { if (!confirm("Aus der Schnellauswahl entfernen? Eingetragene Mahlzeiten bleiben erhalten.")) return false; delete S.day.foods[foodEdit.id]; }
    else { if (!confirm("Eintrag löschen?")) return false; S.day.log[dateKey(offset)] = eaten().filter(x => x.id !== foodEdit.id); }
    foodEdit = null;
  },
  tdur(_, d) { const t = training(offset); setTraining({ dur: clamp(t.dur + d * 15, 0, 720) }); },
  sex(id) { S.day.sex = id; },
  pal(id) { S.day.pal = +id; },
  tint(id) { setTraining({ int: +id }); },
  snack(id) { const m = S.day.meals.find(x => x.id === id); m.snack = !m.snack; },
  delmeal(id) { S.day.meals = S.day.meals.filter(x => x.id !== id); },
  addmeal(i) {
    const c = CHOICES[i], list = S.day.meals, at = list.findIndex(m => m.time > c.time);
    const meal = { id: "m" + Date.now() + Math.random().toString(36).slice(2, 6), name: c.name, time: c.time, snack: c.snack };
    list.splice(at < 0 ? list.length : at, 0, meal);
  },
  toride() {
    const t = training(offset);
    if (S.draft.dur !== t.dur || S.draft.intensity !== t.int) Object.assign(S.draft, { dur: t.dur, intensity: t.int, target: null });
    A.tab("plan");
  },
  dur(_, d) { S.draft.dur = clamp(S.draft.dur + d * 15, 30, 720); },
  int(id) { S.draft.intensity = +id; },
  target(_, d) { S.draft.target = clamp(target() + d * 5, 0, 150); },
  first(_, d) { S.draft.first = clamp(S.draft.first + d * 5, 5, 90); },
  every(_, d) { S.draft.every = clamp(S.draft.every + d * 5, 10, 60); },
  sug() { S.draft.target = null; },
  count(id, d) { S.draft.counts[id] = clamp((S.draft.counts[id] || 0) + d, 0, 30); },
  mix(id, d) { const p = S.products.find(x => x.id === id); p.carbs = clamp(p.carbs + d * 5, 0, 200); },
  fill(id) {
    const p = S.products.find(x => x.id === id);
    const gap = Plan.needed(S.draft.dur, target()) - Plan.packed(S.products, S.draft.counts);
    S.draft.counts[id] = (S.draft.counts[id] || 0) + Plan.fillCount(gap, p.carbs);
  },
  goride() { A.tab("ride"); },
  start() {
    S.ride = { startedAt: Date.now(), pausedMs: 0, pausedAt: null, endedAt: null, target: target(), dur: S.draft.dur,
      plan: Plan.schedule(S.products, S.draft.counts, S.draft.dur, S.draft.first, S.draft.every), extras: [] };
    A.tab("ride");
  },
  pause() {
    const r = S.ride;
    if (r.pausedAt) { r.pausedMs += Date.now() - r.pausedAt; r.pausedAt = null; } else r.pausedAt = Date.now();
  },
  mark(status, units, planned) {
    const now = Date.now(), m = Math.round(Plan.elapsedMin(S.ride, now));
    units.forEach(u => { u.status = status; u.at = now; u.m = planned ? u.t : m; });
  },
  take() { A.mark("taken", nextGroup(S.ride)); }, skip() { A.mark("skipped", nextGroup(S.ride)); },
  catchup() { const min = Plan.elapsedMin(S.ride, Date.now()); A.mark("taken", pending(S.ride).filter(u => u.t <= min), true); },
  extra() {
    const c = num($("#xg").value);
    if (c <= 0) { alert("Trag die Gramm Kohlenhydrate ein."); return false; }
    S.ride.extras.push({ name: $("#xn").value.trim() || "Sonstiges", g: c, at: Date.now(), m: Math.round(Plan.elapsedMin(S.ride, Date.now())) });
  },
  undo() {
    const r = S.ride, last = Math.max(...r.plan.concat(r.extras).map(u => u.at || 0));
    if (r.extras.some(x => x.at === last)) r.extras = r.extras.filter(x => x.at !== last);
    else r.plan.forEach(u => { if (u.at === last) { delete u.status; delete u.at; delete u.m; } });
  },
  toggle(i) {
    const h = current(), u = h.plan[i];
    if (u.status === "taken") { u.status = "skipped"; delete u.m; delete u.at; } else { u.status = "taken"; u.m = u.t; u.at = Date.now(); }
    recount(h);
  },
  whole(name) {
    const h = current();
    h.plan.forEach(u => { if (u.name === name && u.status !== "taken") { u.status = "taken"; u.m = u.t; u.at = Date.now(); } });
    recount(h);
  },
  addextra() {
    const h = current(), c = num($("#eg").value), z = $("#et").value;
    if (c <= 0) { alert("Trag die Gramm Kohlenhydrate ein."); return false; }
    h.extras.push({ name: $("#en").value.trim() || "Sonstiges", g: c, m: z ? toMin(z) : null });
    recount(h);
  },
  delextra(i) { const h = current(); h.extras.splice(i, 1); recount(h); },
  edithist(i) {
    const h = S.history[i];
    if (!h.plan.length && !h.extras.length && h.got > 0) h.extras.push({ name: "Nachtrag", g: h.got, m: null });
    editHist = +i; scrollTo(0, 0);
  },
  donehist() { editHist = null; scrollTo(0, 0); },
  end() { if (!confirm("Fahrt beenden?")) return false; S.ride.endedAt = S.ride.pausedAt || Date.now(); scrollTo(0, 0); },
  resume() { const r = S.ride; r.pausedMs += Date.now() - r.endedAt; r.endedAt = r.pausedAt = null; },
  feel(id) { const h = current(); h.note = $("#note").value; h.feel = +id; },
  store() {
    const r = S.ride;
    S.history.unshift({ date: r.startedAt, end: r.endedAt, dur: r.dur || null, min: Plan.elapsedMin(r), got: Plan.taken(r), target: r.target,
      feel: r.feel ?? null, note: $("#note").value.trim(), plan: r.plan, extras: r.extras });
    S.ride = null; S.draft.counts = {}; A.tab("hist");
  },
  delhist(i) {
    if (!confirm("Eintrag vom " + new Date(S.history[i].date).toLocaleDateString("de-DE") + " löschen? Das lässt sich nicht rückgängig machen.")) return false;
    S.history.splice(i, 1);
  },
  late(id) {
    const r = S.garmin.find(x => x.id === id), v = document.getElementById("late-" + id).value.trim(), got = num(v);
    if (!/^\d+([.,]\d+)?$/.test(v)) { alert("Trag die Gramm Kohlenhydrate ein. 0 geht auch."); return false; }
    S.history.push({ date: r.start, min: r.min, got, target: null, feel: null, note: "", plan: [], extras: [], garminId: id });
    S.history.sort((a, b) => b.date - a.date);
  },
  edit(id) { editId = id; },
  noedit() { editId = null; },
  saveprod() {
    const name = $("#pn").value.trim(), carbs = num($("#pc").value), parts = clamp(Math.round(num($("#pp").value)), 1, 10);
    const old = S.products.find(x => x.id === editId);
    if (!name || carbs < 0 || (!carbs && !(old && old.ml))) { alert("Name und Kohlenhydrate fehlen."); return false; }
    const p = S.products.find(x => x.id === editId);
    if (p) Object.assign(p, { name, carbs, parts }); else S.products.push({ id: "p" + Date.now() + Math.random().toString(36).slice(2, 6), name, carbs, parts });
    editId = null;
  },
  delprod() {
    if (!confirm("Produkt entfernen?")) return false;
    S.products = S.products.filter(x => x.id !== editId); delete S.draft.counts[editId]; editId = null;
  },
  savegel() {
    const carbs = gelCalc(), w = num($("#gp").value);
    if (carbs <= 0) { alert("Prüfe die Mengen."); return false; }
    S.products.push({ id: "p" + Date.now() + Math.random().toString(36).slice(2, 6), name: "Gel " + RECIPES[recipe].n.slice(0, 6) + " " + dec(w) + " g", carbs, parts: 3 });
    scrollTo(0, 0);
  },
  export() {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(S, null, 1)], { type: "application/json" }));
    a.download = "radverpflegung-" + new Date().toISOString().slice(0, 10) + ".json"; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    return false;
  }
};
document.addEventListener("click", e => {
  const b = e.target.closest("[data-a]");
  if (!b) return;
  if (A[b.dataset.a](b.dataset.id, +b.dataset.d, b) === false) return;
  save(); render();
});
document.addEventListener("input", e => { if (/^z[ackpf]$/.test(e.target.id)) prodCalc(); if (e.target.id === "sq") $("#own").innerHTML = ownList(e.target.value); if (/^g[mfwp]$/.test(e.target.id)) gelCalc(); if (e.target.id === "note") { current().note = e.target.value; save(); } });
document.addEventListener("change", async e => {
  if (e.target.dataset.f) dayInput(e.target);
  const u = e.target.dataset.p ? current().plan[e.target.dataset.p] : e.target.dataset.x ? current().extras[e.target.dataset.x] : null;
  if (u && e.target.value) { u.m = toMin(e.target.value); save(); }
  if (e.target.id === "addmeal" && e.target.value !== "") { A.addmeal(+e.target.value); save(); render(); }
  if (e.target.id === "rec") { recipe = +e.target.value; const r = RECIPES[recipe]; $("#gm").value = r.m; $("#gf").value = r.f; $("#gw").value = r.w; gelCalc(); }
  if (e.target.id === "gar" && e.target.files[0]) {
    try { loadGarmin(JSON.parse(await e.target.files[0].text())); save(); }
    catch (x) { alert("Diese Datei enthält keine Garmin-Fahrten."); }
    render();
  }
  if (e.target.id === "imp" && e.target.files[0]) {
    try {
      const d = JSON.parse(await e.target.files[0].text());
      if (!Array.isArray(d.products) || !Array.isArray(d.history) || !d.draft) throw 0;
      if (confirm("Die Sicherung ersetzt alle Daten auf diesem Gerät. Fortfahren?")) { S = load(d); save(); }
    } catch (x) { alert("Diese Datei ist keine gültige Sicherung."); }
    render();
  }
});
document.addEventListener("keydown", e => { if (e.key === "Enter" && e.target.id === "sq") { e.target.blur(); $("[data-a=find]").click(); } });
setInterval(tick, 1000);
document.addEventListener("visibilitychange", tick);
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");
render();
