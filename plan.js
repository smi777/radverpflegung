// Rechenlogik ohne Oberfläche, damit sie sich einzeln testen lässt.
(function (root) {
  // Vorschlag in g pro Stunde. Rahmen: 30 bis 60 g bei 1 bis 2,5 h, rund 90 g darüber
  // (Sekundärquelle zum UCI-Positionspapier 2026). Die Abstufung nach Intensität ist eine Annahme.
  function suggestTarget(durationMin, intensity) {
    if (durationMin < 60) return 0;
    const row = durationMin <= 150 ? [30, 45, 60] : [60, 75, 90];
    return row[intensity];
  }
  const needed = (durationMin, target) => (target * durationMin) / 60;
  const packed = (products, counts) =>
    products.reduce((s, p) => s + p.carbs * (counts[p.id] || 0), 0);

  // Wie viele Portionen eines Produkts schließen die Lücke am besten?
  function fillCount(gap, carbs) {
    return carbs > 0 && gap > 0 ? Math.round(gap / carbs) : 0;
  }
  // Verteilt alle Teilportionen auf einen festen Takt: erste Portion nach "first" Minuten, dann alle "every".
  function schedule(products, counts, durationMin, first = 30, every = 20) {
    const units = [];
    products.forEach((p, pi) => {
      const n = p.carbs > 0 ? counts[p.id] || 0 : 0, total = n * p.parts; // reines Wasser zählt nicht
      for (let k = 0; k < total; k++) {
        units.push({
          name: p.name + (n > 1 ? " Nr. " + (Math.floor(k / p.parts) + 1) : ""),
          part: p.parts > 1 ? "Teil " + ((k % p.parts) + 1) + " von " + p.parts + (p.ml ? ", " + Math.round(p.ml / p.parts) + " ml" : "") : "ganz",
          g: p.carbs / p.parts, drink: !!p.ml, order: (k + 0.5) / total, pi
        });
      }
    });
    units.sort((a, b) => a.order - b.order || a.pi - b.pi);
    const sum = units.reduce((s, u) => s + u.g, 0), slots = [];
    for (let t = Math.min(first, Math.floor(durationMin / 2)); !slots.length || t <= durationMin - 10; t += every) slots.push(t);
    let before = 0;
    return units.map(u => {
      const at = Math.min(slots.length - 1, Math.floor(((before + u.g / 2) / sum) * slots.length));
      before += u.g;
      return { name: u.name, part: u.part, g: u.g, drink: u.drink, t: slots[at] };
    });
  }
  // Minute, in der eine Portion genommen wurde. Ältere Fahrten kennen nur den Zeitstempel.
  function minuteOf(h, u) {
    if (u.m != null) return u.m;
    return u.at ? Math.max(0, Math.round((u.at - (h.startedAt || h.date)) / 60000)) : u.t ?? null;
  }
  function rhythm(h) {
    const m = [...new Set([...h.plan.filter(u => u.status === "taken"), ...h.extras].map(u => minuteOf(h, u)).filter(x => x != null))].sort((a, b) => a - b);
    return m.length ? { first: m[0], gap: m.length > 1 ? Math.round((m[m.length - 1] - m[0]) / (m.length - 1)) : null } : null;
  }
  function gelPer100(malto, fructose, gelWeight) {
    return gelWeight > 0 ? ((malto + fructose) / gelWeight) * 100 : 0;
  }
  function elapsedMin(ride, now) {
    const end = ride.endedAt || ride.pausedAt || now;
    return Math.max(0, (end - ride.startedAt - ride.pausedMs) / 60000);
  }
  function taken(ride) {
    return ride.plan.filter(u => u.status === "taken").reduce((s, u) => s + u.g, 0) +
      ride.extras.reduce((s, x) => s + x.g, 0);
  }
  // Tagesbedarf in g pro kg. Rahmen aus dem Positionspapier "Nutrition and Athletic Performance"
  // (ACSM, Academy of Nutrition and Dietetics, Dietitians of Canada, 2016): leicht 3 bis 5,
  // etwa 1 h 5 bis 7, 1 bis 3 h 6 bis 10, über 4 bis 5 h 8 bis 12.
  // Die genauen Stufen darin und die Verteilung auf die Mahlzeiten sind Annahmen.
  function perKg(t) {
    if (!t || !t.dur) return 3;
    const row = t.dur < 45 ? [3.5, 4, 5] : t.dur <= 75 ? [4, 5, 6] : t.dur <= 180 ? [5, 6.5, 8] : t.dur <= 270 ? [6, 8, 9] : [7, 9, 10];
    return row[t.int];
  }
  const isKey = t => !!t && (t.dur >= 90 || (t.dur >= 60 && t.int > 0));
  const isLong = t => !!t && (t.dur >= 150 || (t.dur >= 120 && t.int > 0));
  const mins = s => { const p = String(s).split(":"); return p[0] * 60 + +p[1]; };

  function dayPlan(weight, meals, training, next, rideTarget) {
    const t = training && training.dur ? training : null, key = isKey(t);
    const ride = t ? Math.round(needed(t.dur, rideTarget)) : 0;
    const start = t ? mins(t.start) : 0, end = t ? start + t.dur : 0;
    const list = meals.map(m => ({ id: m.id, name: m.name, time: m.time, min: mins(m.time), base: m.snack ? 0.4 : 1, snack: m.snack, add: 0, why: "" }))
      .sort((a, b) => a.min - b.min);
    list.forEach(m => { m.w = m.base; if (t && m.min > start - 30 && m.min < end) { m.w = 0; m.why = "Fällt in das Training"; } });
    const open = list.filter(m => m.w > 0);
    let pre = null;
    if (key) {
      pre = open.filter(m => m.min >= start - 240 && m.min <= start - 60).pop();
      const post = open.find(m => m.min >= end && m.min <= end + 180);
      if (pre) { pre.w *= 1.5; pre.why = "Vor dem Training"; }
      if (post) { post.w *= 1.5; post.why = "Nach dem Training"; }
    }
    if (isLong(next)) {
      const m = open.filter(x => !x.snack).pop() || open[open.length - 1];
      if (m) { m.add = weight; m.why = (m.why ? m.why + ", " : "") + "Vorrat für morgen"; }
    }
    const food = Math.max(2 * weight, perKg(t) * weight - ride);
    const sum = open.reduce((s, m) => s + m.w, 0);
    list.forEach(m => {
      m.g = m.w ? Math.round((food * m.w / sum + m.add) / 5) * 5 : 0;
      const rel = m.g / weight / m.base;
      m.level = !m.w ? -1 : rel < 1 ? 0 : rel < 1.6 ? 1 : 2;
      m.split = m.g > 2 * weight;
    });
    const eat = list.reduce((s, m) => s + m.g, 0);
    return { ride, eat, total: ride + eat, meals: list, noPre: key && !pre };
  }
  // Ordnet jeder gespeicherten Fahrt die Garmin-Fahrt mit der größten zeitlichen Überschneidung zu.
  // Bedingung: mindestens die Hälfte der kürzeren Aufzeichnung, jede Garmin-Fahrt nur einmal.
  function matchRides(history, rides) {
    const pairs = [];
    history.forEach((h, hi) => rides.forEach(r => {
      const hEnd = h.end || h.date + h.min * 60000, rEnd = r.start + r.total * 60000;
      const both = Math.min(hEnd, rEnd) - Math.max(h.date, r.start);
      const short = Math.min(hEnd - h.date, rEnd - r.start);
      if (h.garminId === r.id) pairs.push({ hi, r, both: Infinity });
      else if (!h.garminId && short > 0 && both >= short / 2) pairs.push({ hi, r, both });
    }));
    pairs.sort((a, b) => b.both - a.both);
    const out = {}, used = new Set();
    pairs.forEach(p => { if (!(p.hi in out) && !used.has(p.r.id)) { out[p.hi] = p.r; used.add(p.r.id); } });
    return out;
  }
  // Nährwerte: per = Werte pro 100 g als { c, k, p, f } für Kohlenhydrate, kcal, Eiweiß, Fett. null heißt unbekannt, nie 0.
  const NUTS = ["c", "k", "p", "f"];
  const known = v => typeof v === "number" && isFinite(v);
  const portion = (per, amt) => Object.fromEntries(NUTS.map(n => [n, known(per[n]) ? per[n] * amt / 100 : null]));
  // Einträge ohne per kennen nur Kohlenhydrate (g).
  const nutrients = x => x.per && x.amt > 0 ? { ...portion(x.per, x.amt), c: x.g } : { c: x.g, k: null, p: null, f: null };
  function totals(list) {
    const sum = { c: 0, k: 0, p: 0, f: 0 }, gaps = { c: 0, k: 0, p: 0, f: 0 };
    list.forEach(x => { const v = nutrients(x); NUTS.forEach(n => { if (known(v[n])) sum[n] += v[n]; else gaps[n]++; }); });
    return { sum, gaps, n: list.length };
  }
  // Übernimmt ein Produkt von Open Food Facts. Unmögliche Werte gelten als unbekannt.
  function fromOFF(p) {
    const n = p.nutriments || {}, r = v => Math.round(v * 100) / 100;
    const val = (k, max) => { const v = n[k + "_100g"], x = v == null || v === "" ? NaN : +v; return x >= 0 && x <= max ? r(x) : null; };
    let k = val("energy-kcal", 950);
    if (k == null) { const kj = val("energy-kj", 3975); if (kj != null) k = r(kj / 4.184); }
    const brand = String([].concat(p.brands || [])[0] || "").split(",")[0].replace(/^[a-z]{2}:/, "").replace(/-/g, " ").trim();
    const name = String(p.product_name_de || p.product_name || "").trim(), big = brand.charAt(0).toUpperCase() + brand.slice(1);
    return { code: String(p.code || ""), name: name && brand && !name.toLowerCase().includes(brand.toLowerCase()) ? name + " (" + big + ")" : name || big,
      per: { c: val("carbohydrates", 100), k, p: val("proteins", 100), f: val("fat", 100) } };
  }
  // Grobe Prüfung: Passen die Kalorien zu KH, Eiweiß und Fett? Ballaststoffe und Alkohol erklären kleine Abweichungen.
  function odd(per) {
    if (!NUTS.every(n => known(per[n]))) return false;
    return per.c + per.p + per.f > 102 || Math.abs(4 * per.c + 4 * per.p + 9 * per.f - per.k) > Math.max(50, per.k * 0.25);
  }
  const words = s => (String(s).toLowerCase().match(/[\p{L}\p{N}]+/gu) || []).filter(w => !["and", "or", "not"].includes(w)).slice(0, 4);
  // Der Suchdienst findet Marke und Produktname nur getrennt. Deshalb darf jedes Wort auch die Marke sein.
  function offQuery(w) {
    if (w.length < 2) return w.join(" ");
    const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
    return ["(" + w.join(" AND ") + ")"].concat(w.map((b, i) => "(" + w.filter((_, j) => j !== i).join(" AND ") + ` AND (brands:"xx:${b}" OR brands:"xx:${cap(b)}"))`)).join(" OR ");
  }
  // Beste Treffer zuerst: passende Wörter, dann vollständige Nährwerte. Doppelte fallen weg.
  function rank(list, w) {
    const seen = new Set(), score = x => w.filter(q => x.name.toLowerCase().includes(q)).length * 10 + NUTS.filter(n => known(x.per[n])).length;
    return list.filter(x => { const k = x.name.toLowerCase() + JSON.stringify(x.per); if (!x.name || seen.has(k)) return false; seen.add(k); return true; })
      .map((x, i) => ({ x, i, s: score(x) })).sort((a, b) => b.s - a.s || a.i - b.i).map(o => o.x);
  }
  function eanOk(s) {
    if (!/^(\d{8}|\d{12}|\d{13})$/.test(s)) return false;
    const sum = [...s].reverse().reduce((t, d, i) => t + d * (i % 2 ? 3 : 1), 0);
    return sum % 10 === 0;
  }
  const sameCode = (a, b) => !!a && !!b && a.replace(/^0+/, "") === b.replace(/^0+/, "");
  // Grundumsatz in kcal pro Tag nach Mifflin-St Jeor (1990). Fehlt eine Angabe, kommt null zurück.
  function basal(weight, height, age, sex) {
    if (!(weight > 0 && height > 0 && age > 0) || (sex !== "m" && sex !== "w")) return null;
    return 10 * weight + 6.25 * height - 5 * age + (sex === "m" ? 5 : -161);
  }
  // Garmin zählt den Ruheumsatz während der Fahrt mit. Er steckt schon im Tagesbedarf und wird deshalb abgezogen.
  const rideNet = (kcal, min, base) => Math.max(0, kcal - base * min / 1440);
  // Eigener Verbrauch pro Stunde aus den letzten Garmin-Fahrten, null ohne Daten.
  function perHour(rides) {
    const r = rides.filter(x => x.kcal && x.min >= 20).sort((a, b) => b.start - a.start).slice(0, 10);
    return r.length ? r.reduce((s, x) => s + x.kcal, 0) / r.reduce((s, x) => s + x.min, 0) * 60 : null;
  }
  const api = { basal, rideNet, perHour, portion, nutrients, totals, fromOFF, odd, words, offQuery, rank, eanOk, sameCode, minuteOf, rhythm, matchRides, perKg, isLong, dayPlan, suggestTarget, needed, packed, fillCount, schedule, gelPer100, elapsedMin, taken };
  if (typeof module !== "undefined") module.exports = api; else root.Plan = api;
})(this);
