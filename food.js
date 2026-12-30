// Open Food Facts und Barcode-Scan. Alles hier braucht nur beim Nachschlagen Netz, der Scan selbst läuft auf dem Gerät.
(function (root) {
  const FIELDS = "code,product_name,product_name_de,brands,nutriments";
  // Limits von Open Food Facts pro Minute: 15 Produktabfragen, 10 Suchen. Wir bleiben knapp darunter.
  const calls = { product: [], search: [] }, LIMIT = { product: 14, search: 9 };
  async function get(kind, url) {
    const now = Date.now();
    calls[kind] = calls[kind].filter(t => now - t < 60000);
    if (calls[kind].length >= LIMIT[kind]) throw Error("Zu viele Abfragen in kurzer Zeit. Warte eine Minute.");
    calls[kind].push(now);
    const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 12000);
    try {
      const r = await fetch(url, { signal: stop.signal });
      if (r.status === 404) return null;
      if (!r.ok) throw Error("Open Food Facts antwortet gerade nicht. Versuch es später noch einmal.");
      return await r.json();
    } catch (e) {
      if (/^(Zu viele|Open Food)/.test(e.message)) throw e;
      throw Error("Keine Verbindung zu Open Food Facts. Gespeicherte Lebensmittel und die Eingabe von Hand gehen trotzdem.");
    } finally { clearTimeout(timer); }
  }
  async function lookup(code) {
    const d = await get("product", "https://world.openfoodfacts.org/api/v3/product/" + code + ".json?lc=de&fields=" + FIELDS);
    return d && d.product ? { ...Plan.fromOFF(d.product), code } : null;
  }
  async function search(text) {
    const ask = async q => ((await get("search", "https://search.openfoodfacts.org/search?langs=de&page_size=40&fields=" + FIELDS + "&q=" + encodeURIComponent(q))) || {}).hits || [];
    const words = Plan.words(text);
    if (!words.length) return [];
    let hits = await ask(Plan.offQuery(words));
    if (!hits.length && words.length > 1) hits = await ask([...words].sort((a, b) => b.length - a.length)[0]);
    return Plan.rank(hits.map(Plan.fromOFF), words).slice(0, 20);
  }

  let lib = null;
  const loadLib = () => lib = lib || new Promise((ok, bad) => {
    const s = document.createElement("script"); s.src = "zxing.js"; s.onload = ok; s.onerror = bad; document.head.append(s);
  }).then(() => ZXingWASM.prepareZXingModule({ overrides: { locateFile: (p, pre) => p.endsWith(".wasm") ? "zxing_reader.wasm" : pre + p }, fireImmediately: true }))
    .catch(e => { lib = null; throw e; });
  async function decode(img) {
    const r = await ZXingWASM.readBarcodes(img, { formats: ["EAN13", "EAN8", "UPCA"], tryHarder: true, maxNumberOfSymbols: 1 });
    return r.length && Plan.eanOk(r[0].text) ? r[0].text : null;
  }

  let box = null, done = null, stream = null, run = 0;
  const say = t => { box.querySelector("#scanmsg").textContent = t; };
  function halt() { run++; if (stream) stream.getTracks().forEach(t => t.stop()); stream = null; }
  function close(code) { halt(); if (box) box.remove(); box = null; const f = done; done = null; if (code && f) f(code); }
  async function camera() {
    halt();
    const me = run, video = box.querySelector("video");
    say("Kamera startet.");
    try { await loadLib(); } catch (e) { if (me === run) say("Der Scanner ließ sich nicht laden. Gib die Nummer von Hand ein."); return; }
    if (me !== run) return;
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } } });
      if (me !== run) { s.getTracks().forEach(t => t.stop()); return; }
      stream = s; video.srcObject = s; await video.play();
    } catch (e) {
      if (me === run) say("Die Kamera startet nicht. Erlaube den Zugriff, nimm ein Foto oder gib die Nummer ein.");
      return;
    }
    if (me !== run) return;
    say("Halte den Barcode gerade vor die Kamera.");
    const c = document.createElement("canvas"), x = c.getContext("2d", { willReadFrequently: true }), t0 = Date.now();
    let hint = false;
    while (me === run) {
      if (video.videoWidth) {
        c.width = video.videoWidth; c.height = video.videoHeight; x.drawImage(video, 0, 0);
        const code = await decode(x.getImageData(0, 0, c.width, c.height)).catch(() => null);
        if (me !== run) return;
        if (code) return close(code);
      }
      if (!hint && Date.now() - t0 > 12000) { hint = true; say("Noch nichts erkannt. Geh etwas weiter weg, sorge für Licht oder nimm ein Foto."); }
      await new Promise(r => setTimeout(r, 150));
    }
  }
  async function photo(file) {
    halt(); const me = run; say("Ich lese das Foto.");
    try {
      await loadLib();
      const code = await decode(file);
      if (me !== run) return;
      if (code) close(code); else say("Kein Barcode im Foto erkannt. Nimm ein neues Foto oder gib die Nummer ein.");
    } catch (e) { if (me === run) say("Das Foto ließ sich nicht lesen. Gib die Nummer von Hand ein."); }
  }
  function manual() {
    const code = box.querySelector("#ean").value.replace(/\s/g, "");
    if (Plan.eanOk(code)) close(code); else say("Diese Nummer stimmt nicht. Prüfe die 8 oder 13 Ziffern unter dem Barcode.");
  }
  function scan(cb) {
    close(); done = cb;
    box = document.createElement("div"); box.className = "scan";
    box.setAttribute("role", "dialog"); box.setAttribute("aria-label", "Barcode scannen");
    box.innerHTML = `<video playsinline muted autoplay></video><p id="scanmsg" aria-live="polite"></p>
      <label class="file">Foto vom Barcode<input type="file" accept="image/*" capture="environment"></label>
      <div class="form flat"><label>Nummer unter dem Barcode<input id="ean" inputmode="numeric" autocomplete="off"></label><button data-s="ok">Nummer suchen</button></div>
      <button class="stop" data-s="no">Abbrechen</button>`;
    box.addEventListener("click", e => { const s = e.target.dataset.s; if (s === "ok") manual(); if (s === "no") close(); });
    box.addEventListener("keydown", e => { if (e.key === "Enter" && e.target.id === "ean") manual(); if (e.key === "Escape") close(); });
    box.addEventListener("change", e => { if (e.target.type === "file" && e.target.files[0]) { photo(e.target.files[0]); e.target.value = ""; } });
    document.body.append(box); camera();
  }
  // Im Hintergrund friert das Kamerabild am iPhone oft ein. Deshalb aus und bei Rückkehr neu starten.
  document.addEventListener("visibilitychange", () => { if (!box) return; if (document.hidden) { if (stream) { halt(); box.dataset.again = "1"; } } else if (box.dataset.again) { delete box.dataset.again; camera(); } });
  root.Food = { lookup, search, scan };
})(this);
