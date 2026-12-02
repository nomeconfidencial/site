{
  // ---------- Spectrum waterfall (illustrative, not real captures) ----------
  const F0 = 700, F1 = 2500; // MHz shown across the width
  const canvas = document.getElementById('wf');
  const labels = document.getElementById('wfLabels');
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const TAGS = [
    { f: 806, name: 'LTE B20', sub: '791–821 MHz' },
    { f: 868, name: 'ISM / LoRa', sub: '868 MHz' },
    { f: 947, name: 'GSM 900', sub: 'BCCH carriers' },
    { f: 1575.42, name: 'GPS L1', sub: '1575.42 MHz' },
    { f: 1842, name: 'LTE B3', sub: '1805–1880 MHz' },
    { f: 2140, name: 'UMTS / LTE B1', sub: '2110–2170 MHz' },
    { f: 2441, name: 'Wi-Fi + BLE', sub: '2.4 GHz ISM' }
  ];

  // labels start at their frequency (or end at it near the right edge) and stagger in three rows
  labels.innerHTML = TAGS.map((t, i) => {
    const pct = (t.f - F0) / (F1 - F0) * 100;
    const side = pct > 75 ? 'r' : 'l';
    return `<span class="wf-tag ${side}" style="left:${pct.toFixed(2)}%;top:${14 + (i % 3) * 54}px">${t.name}<small>${t.sub}</small></span>`;
  }).join('');

  // seeded random so the picture is the same on every load
  let seed = 1337;
  const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;

  // colour map: black -> deep red -> stamp red -> salmon -> white
  const STOPS = [[0, 5, 4, 4], [0.35, 70, 0, 6], [0.6, 212, 0, 15], [0.82, 255, 120, 100], [1, 255, 245, 240]];
  const LUT = new Uint8ClampedArray(256 * 3);
  for (let i = 0; i < 256; i++) {
    const v = i / 255;
    let k = 0;
    while (k < STOPS.length - 2 && v > STOPS[k + 1][0]) k++;
    const a = STOPS[k], b = STOPS[k + 1], u = (v - a[0]) / (b[0] - a[0]);
    for (let c = 0; c < 3; c++) LUT[i * 3 + c] = a[c + 1] + (b[c + 1] - a[c + 1]) * u;
  }

  const edge = (f, lo, hi, soft) => Math.max(0, Math.min(1, (f - lo) / soft, (hi - f) / soft));

  // a BLE hop and Wi-Fi burst state that changes over time
  let ble = 2402, bleLeft = 0, wifiLeft = 0, gsmPhase = 0;

  function power(f, t) {
    let p = 0.1 + rnd() * 0.13;                                     // noise floor
    p += 0.42 * edge(f, 791, 821, 2) * (0.85 + rnd() * 0.3);       // LTE B20
    if (Math.abs(f - 868) < 1.2 && (t % 40) < 9) p += 0.5;          // LoRa bursts
    for (const c of [937.4, 941.8, 946.2, 951.0, 955.6]) {          // GSM carriers
      if (Math.abs(f - c) < 0.9) p += c === 946.2 ? 0.55 : 0.3 + 0.25 * ((gsmPhase + c) % 2 < 1);
    }
    if (Math.abs(f - 1575.42) < 1.5) p += 0.06;                      // GPS: below the noise, as in reality
    p += 0.36 * edge(f, 1805, 1880, 3) * (0.8 + rnd() * 0.35);     // LTE B3
    p += 0.3 * edge(f, 2110, 2130, 2) * (0.8 + rnd() * 0.3);       // UMTS
    p += 0.38 * edge(f, 2140, 2160, 2) * (0.8 + rnd() * 0.3);      // LTE B1
    if (wifiLeft > 0) p += 0.5 * edge(f, 2427, 2447, 1.5);          // Wi-Fi ch 6 frame
    if (bleLeft > 0 && Math.abs(f - ble) < 1.4) p += 0.6;            // BLE hop
    return Math.min(1, p);
  }

  const ctx = canvas.getContext('2d', { willReadFrequently: false });
  let W = 0, H = 0, row = null, t = 0, timer = 0;

  function step() {
    // update bursty emitters
    if (--bleLeft <= 0 && rnd() < 0.25) { ble = 2402 + Math.floor(rnd() * 40) * 2; bleLeft = 2; }
    if (--wifiLeft <= 0 && rnd() < 0.08) wifiLeft = 3 + Math.floor(rnd() * 10);
    if (t % 6 === 0) gsmPhase = rnd() * 2;
  }

  function drawRow(y) {
    const d = row.data;
    for (let x = 0; x < W; x++) {
      const f = F0 + (x + 0.5) / W * (F1 - F0);
      const i = Math.round(power(f, t) * 255) * 3, o = x * 4;
      d[o] = LUT[i]; d[o + 1] = LUT[i + 1]; d[o + 2] = LUT[i + 2]; d[o + 3] = 255;
    }
    ctx.putImageData(row, 0, y);
  }

  function fill() {
    W = canvas.clientWidth; H = canvas.clientHeight;
    if (!W || !H) return;
    canvas.width = W; canvas.height = H;
    row = ctx.createImageData(W, 1);
    seed = 1337; t = 0;
    for (let y = H - 1; y >= 0; y--) { step(); drawRow(y); t++; }
  }

  function tick() {
    ctx.drawImage(canvas, 0, 0, W, H - 1, 0, 1, W, H - 1);
    step(); drawRow(0); t++;
  }

  let lastW = 0;
  const ro = new ResizeObserver(() => {
    if (canvas.clientWidth === lastW) return;
    lastW = canvas.clientWidth;
    fill();
  });
  ro.observe(canvas);

  if (!reduce) {
    const io = new IntersectionObserver(([e]) => {
      clearInterval(timer);
      if (e.isIntersecting) timer = setInterval(tick, 50);
    });
    io.observe(canvas);
  }

  // ---------- Contact form: drafts an email, sends nothing itself ----------
  const form = document.getElementById('brief');
  const note = document.getElementById('formNote');
  const TO = 'contact@nomeconfidencial.com';

  form.addEventListener('submit', e => {
    e.preventDefault();
    const name = form.elements.name, msg = form.elements.msg;
    let ok = true;
    for (const el of [name, msg]) {
      const bad = !el.value.trim();
      el.classList.toggle('invalid', bad);
      el.setAttribute('aria-invalid', bad);
      if (bad) ok = false;
    }
    if (!ok) { note.textContent = 'Please add your name and a short description.'; return; }
    const org = form.elements.org.value.trim();
    const area = form.elements.area.value;
    const subject = `Briefing request: ${area}${org ? ' / ' + org : ''}`;
    const body = `Name: ${name.value.trim()}\nCompany: ${org || '-'}\nArea: ${area}\n\n${msg.value.trim()}`;
    window.location.href = `mailto:${TO}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    note.textContent = `Your email app should now open with this message. If it did not, write to ${TO}.`;
  });

  document.getElementById('yr').textContent = new Date().getFullYear();
}
