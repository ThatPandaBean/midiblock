// MidiBlock sheet reader (test version): a picture of printed numbered notation (jianpu) -> jianpu-ly text for the
// Type numbered notation box. Runs on the visitor's device; no downloads. Steps: ink shapes -> digits (matched
// against digits drawn in common fonts) -> rows of notes -> the marks around each digit (octave dots, underlines,
// dashes, dots, sharps and flats, bar lines, part brackets) -> text. The text is a draft to check, not a promise.
(function (g) {
'use strict';

// ---------- ink shapes ----------
function ink(img) {                                   // ImageData -> Uint8Array, 1 = dark (Otsu threshold)
  const { data, width: W, height: H } = img, gray = new Uint8Array(W * H), hist = new Array(256).fill(0);
  for (let i = 0; i < W * H; i++) {
    const a = data[4 * i + 3] / 255;                  // transparent counts as white paper
    const v = Math.round((0.299 * data[4 * i] + 0.587 * data[4 * i + 1] + 0.114 * data[4 * i + 2]) * a + 255 * (1 - a));
    gray[i] = v; hist[v]++;
  }
  let sum = 0, sumB = 0, wB = 0, best = 0, t = 128;
  for (let v = 0; v < 256; v++) sum += v * hist[v];
  for (let v = 0; v < 256; v++) {
    wB += hist[v]; if (!wB) continue;
    const wF = W * H - wB; if (!wF) break;
    sumB += v * hist[v];
    const between = wB * wF * (sumB / wB - (sum - sumB) / wF) ** 2;
    if (between > best) { best = between; t = v; }
  }
  t = Math.min(200, t + 0.35 * (255 - t));              // a little past Otsu: small grey dots in small pictures stay ink
  const out = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) out[i] = gray[i] <= t ? 1 : 0;
  return out;
}

function shapes(bits, W, H) {                         // connected ink (8 neighbours) -> boxes
  const label = new Int32Array(W * H).fill(-1), out = [], stack = [];
  for (let s = 0; s < W * H; s++) {
    if (!bits[s] || label[s] >= 0) continue;
    const id = out.length;
    let x0 = W, y0 = H, x1 = -1, y1 = -1, n = 0;
    label[s] = id; stack.push(s);
    while (stack.length) {
      const p = stack.pop(), x = p % W, y = (p - x) / W;
      n++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const q = ny * W + nx;
        if (bits[q] && label[q] < 0) { label[q] = id; stack.push(q); }
      }
    }
    out.push({ id, x0, y0, x1, y1, w: x1 - x0 + 1, h: y1 - y0 + 1, n, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 });
  }
  return { list: out, label };
}

// ---------- recognising a shape by comparing it with characters drawn in common fonts ----------
const GW = 16, GH = 22;
function grid(get, w, h) {                            // area-average a w x h ink box into GW x GH, zero mean, unit length
  const v = new Float32Array(GW * GH);
  for (let gy = 0; gy < GH; gy++) for (let gx = 0; gx < GW; gx++) {
    const xa = gx * w / GW, xb = (gx + 1) * w / GW, ya = gy * h / GH, yb = (gy + 1) * h / GH;
    let s = 0, c = 0;
    for (let y = Math.floor(ya); y < Math.ceil(yb); y++) for (let x = Math.floor(xa); x < Math.ceil(xb); x++) { s += get(x, y); c++; }
    v[gy * GW + gx] = c ? s / c : 0;
  }
  let m = 0; for (const a of v) m += a; m /= v.length;
  let l = 0; for (let i = 0; i < v.length; i++) { v[i] -= m; l += v[i] * v[i]; }
  l = Math.sqrt(l) || 1; for (let i = 0; i < v.length; i++) v[i] /= l;
  return v;
}
const FONTS = ['Arial', 'Helvetica', 'Liberation Sans', 'DejaVu Sans', 'Segoe UI', 'Tahoma', 'Verdana', 'Microsoft YaHei', 'SimHei',
  'Times New Roman', 'Georgia', 'Courier New', 'sans-serif', 'serif'];
let TEMPLATES = null;
function templates() {                                // [{ ch, v, aspect }] for digits, key letters, sharp, flat, natural
  if (TEMPLATES) return TEMPLATES;
  TEMPLATES = [];
  const c = document.createElement('canvas'); c.width = c.height = 96;
  const x = c.getContext('2d', { willReadFrequently: true });
  for (const font of FONTS) for (const weight of ['bold', 'normal']) for (const ch of '0123456789ABCDEFG♯♭♮#b') {
    x.fillStyle = '#fff'; x.fillRect(0, 0, 96, 96); x.fillStyle = '#000';
    x.font = `${weight} 60px "${font}"`; x.textBaseline = 'middle'; x.fillText(ch, 18, 48);
    const d = x.getImageData(0, 0, 96, 96).data;
    let x0 = 96, y0 = 96, x1 = -1, y1 = -1;
    for (let p = 0; p < 96 * 96; p++) if (d[4 * p] < 128) { const px = p % 96, py = (p - px) / 96; x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py); }
    if (x1 < 0) continue;
    const w = x1 - x0 + 1, h = y1 - y0 + 1;
    TEMPLATES.push({ ch: ch === '#' ? '♯' : ch === 'b' ? '♭' : ch, v: grid((px, py) => (d[4 * ((y0 + py) * 96 + x0 + px)] < 128 ? 1 : 0), w, h), aspect: w / h });
  }
  return TEMPLATES;
}
function recognise(s, label, W, allowed) {           // -> { ch, score }
  const v = grid((px, py) => (label[(s.y0 + py) * W + s.x0 + px] === s.id ? 1 : 0), s.w, s.h), a = s.w / s.h;
  let best = { ch: null, score: -9 };
  for (const t of templates()) {
    if (!allowed.includes(t.ch)) continue;
    let d = 0; for (let i = 0; i < v.length; i++) d += v[i] * t.v[i];
    const score = d - 0.35 * Math.abs(Math.log(a / t.aspect));
    if (score > best.score) best = { ch: t.ch, score };
  }
  return best;
}

// ---------- reading the page ----------
function readJianpu(img) {
  const W = img.width, Hh = img.height, bits = ink(img), { list, label } = shapes(bits, W, Hh);
  // the digit height: the most common height among digit-like shapes
  const hist = new Map();
  for (const s of list) if (s.h >= 8 && s.h <= 300 && s.w / s.h > 0.15 && s.w / s.h < 0.95) hist.set(s.h, (hist.get(s.h) || 0) + 1);
  let H = 0, top = 0;
  for (const [h, c] of hist) { const near = c + (hist.get(h - 1) || 0) + (hist.get(h + 1) || 0); if (near > top) { top = near; H = h; } }
  if (!H) return { head: {}, parts: [], text: '', rows: 0 };
  // digits of the note rows
  const digits = [];
  for (const s of list) {
    if (Math.abs(s.h - H) > 0.2 * H || s.w > 0.95 * H || s.w < 0.12 * H) continue;
    const r = recognise(s, label, W, '01234567');
    if (r.score > 0.55) digits.push({ ...s, d: r.ch, score: r.score });
  }
  // rows: digits whose centres line up
  digits.sort((a, b) => a.cy - b.cy);
  const rows = [];
  for (const d of digits) {
    const row = rows.find(r => Math.abs(r.cy - d.cy) < 0.45 * H);
    if (row) { row.digits.push(d); row.cy = row.digits.reduce((a, x) => a + x.cy, 0) / row.digits.length; }
    else rows.push({ cy: d.cy, digits: [d] });
  }
  // a row of music has more digits than letter-sized other shapes (a line of text, like a footer, does not)
  const digitIds = new Set(digits.map(d => d.id));
  const letters = r => list.filter(s => !digitIds.has(s.id) && Math.abs(s.cy - r.cy) < 0.4 * H && s.h > 0.6 * H && s.h < 1.4 * H && s.w > 0.25 * H).length;
  // a digit with another digit right under it is part of a chord; a row made only of those sits on top of a row
  const under = d => digits.find(o => o !== d && Math.abs(o.cx - d.cx) < 0.4 * H && o.y0 > d.y1 - 0.1 * H && o.y0 - d.y1 < 0.7 * H);
  const barLine = r => list.some(s => s.h >= 1.05 * H && s.w <= 0.3 * H && s.y0 <= r.cy && s.y1 >= r.cy && s.n / (s.w * s.h) > 0.75);
  const noteRows = rows.filter(r => r.digits.length >= 4 && letters(r) < r.digits.length / 2 && r.digits.filter(under).length < 0.8 * r.digits.length && barLine(r))
    .sort((a, b) => a.cy - b.cy);
  for (const r of noteRows) {
    r.digits.sort((a, b) => a.x0 - b.x0);
    r.top = median(r.digits.map(d => d.y0)); r.bot = median(r.digits.map(d => d.y1));
    r.x0 = r.digits[0].x0; r.x1 = r.digits[r.digits.length - 1].x1;
    for (const d of r.digits) d.stack = [];
  }
  const inRows = new Set(noteRows.flatMap(r => r.digits.map(d => d.id)));
  for (const d of digits.filter(d => !inRows.has(d.id)).sort((a, b) => b.cy - a.cy)) {   // from the bottom up
    for (const r of noteRows) {
      const base = r.digits.find(n => Math.abs(n.cx - d.cx) < 0.4 * H && (n.stack.length ? n.stack[n.stack.length - 1] : n).y0 - d.y1 >= -0.1 * H
        && (n.stack.length ? n.stack[n.stack.length - 1] : n).y0 - d.y1 < 0.7 * H);
      if (base) { base.stack.push(d); break; }
    }
  }
  const used = new Set(digits.map(d => d.id));
  // the marks around each row
  for (const r of noteRows) {
    r.marks = [];
    for (const s of list) {
      if (used.has(s.id) || s.y1 < r.top - 1.3 * H || s.y0 > r.bot + 1.5 * H || s.x1 < r.x0 - 1.5 * H) continue;
      r.marks.push(s);
    }
  }
  // part brackets: a tall line left of the rows joining two or more of them
  const joins = (s, r) => s.y0 <= r.bot + 0.5 * H && s.y1 >= r.top - 0.5 * H && s.x1 < r.x0;
  const brackets = list.filter(s => s.w <= 0.35 * H && s.h > 2.2 * H && noteRows.filter(r => joins(s, r)).length >= 2);
  const systems = [];
  for (const r of noteRows) {
    const b = brackets.find(b => joins(b, r));
    const sys = b && systems.find(x => x.bracket === b);
    if (sys) sys.rows.push(r); else systems.push({ bracket: b || null, rows: [r] });
  }
  const partCount = Math.max(...systems.map(s => s.rows.length));
  const parts = Array.from({ length: partCount }, () => []);
  for (const sys of systems) sys.rows.forEach((r, i) => parts[i].push(rowTokens(r, H, label, W, bits)));
  const head = header(list, label, W, H, noteRows[0]);
  return { head, parts, text: toText([{ head, parts }]), rows: noteRows.length };
}
// one or more read pages -> jianpu-ly text; the key and tempo come from the first page that shows them,
// and each page's rows join the same part
function toText(pages) {
  const head = pages.find(p => p.head.key)?.head || {}, tempo = pages.find(p => p.head.tempo)?.head.tempo;
  const parts = [];
  for (const p of pages) p.parts.forEach((rows, i) => (parts[i] = parts[i] || []).push(...rows));
  const out = [(head.key ? `${head.degree}=${head.key}` : '1=C') + (tempo ? ` 4=${tempo}` : '')];
  parts.forEach((rows, i) => { if (i) out.push('NextPart'); out.push(...rows); });
  return out.join('\n');
}
const median = a => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };

function rowTokens(r, H, label, W, bits) {
  const items = [];                                    // sorted left to right: notes, dashes, bars
  const notes = r.digits.map(d => ({ kind: 'note', x: d.cx, x0: d.x0, x1: d.x1, d, up: 0, down: 0, lines: underlines(d, r, H, W, bits), dots: 0, acc: null, tie: false }));
  const nearest = (x, maxDx) => { let best = null; for (const n of notes) if (Math.abs(n.x - x) <= maxDx && (!best || Math.abs(n.x - x) < Math.abs(best.x - x))) best = n; return best; };
  for (const s of r.marks) {
    const small = s.w <= 0.45 * H && s.h <= 0.45 * H, mid = (r.top + r.bot) / 2;
    if (s.h >= 1.05 * H && s.w <= 0.3 * H && s.y0 <= mid && s.y1 >= mid && s.n / (s.w * s.h) > 0.75) { items.push({ kind: 'bar', x: s.cx }); continue; }   // solid: not a natural sign
    if (s.h <= 0.3 * H && s.w >= 0.3 * H && s.w >= 2 * s.h && s.y0 > r.bot - 0.1 * H && s.y0 < r.bot + 0.9 * H) continue;   // underlines (long, not round): counted by underlines()
    if (s.w >= 0.8 * H && s.h <= 0.9 * H && s.y1 < r.top + 0.1 * H && s.y1 > r.top - 1.3 * H && s.w / s.h > 2) {   // an arc: a tie when it joins two notes side by side
      const a = notes.filter(n => Math.abs(n.x - s.x0) < 0.7 * H).sort((p, q) => Math.abs(p.x - s.x0) - Math.abs(q.x - s.x0))[0];
      const b = notes.filter(n => Math.abs(n.x - s.x1) < 0.7 * H).sort((p, q) => Math.abs(p.x - s.x1) - Math.abs(q.x - s.x1))[0];
      if (a && b && notes.indexOf(b) === notes.indexOf(a) + 1) a.tie = true;
      continue;
    }
    if (s.h <= 0.22 * H && s.w >= 0.3 * H && s.w <= 1.3 * H && s.cy > r.top + 0.25 * H && s.cy < r.bot - 0.25 * H) { items.push({ kind: 'dash', x: s.cx }); continue; }
    if (small && s.w / s.h < 2.5 && s.h / s.w < 2.5) {
      if (s.cy < r.top) { const n = nearest(s.cx, 0.5 * H); if (n && s.y1 > r.top - 1.2 * H) n.up++; continue; }
      if (s.cy > r.bot) { const n = nearest(s.cx, 0.5 * H); if (n) n.down++; continue; }
      const left = notes.filter(n => n.x1 <= s.x0 + 1).sort((a, b) => b.x1 - a.x1)[0];   // a dot after a note: dotted
      if (left && s.x0 - left.x1 < 0.8 * H) left.dots++;
      continue;
    }
    if (s.h >= 0.45 * H && s.h <= 1.6 * H && s.w <= 0.75 * H && s.cy < r.bot + 0.3 * H && s.y1 > r.top + 0.25 * H) {   // sharp, flat, natural: level with a note, just left
      const n = notes.filter(n => n.x0 >= s.x1 - 1 && n.x0 - s.x1 < 0.6 * H).sort((a, b) => a.x0 - b.x0)[0];
      if (n) { const a = recognise(s, label, W, '♯♭♮'); if (a.score > 0.15) n.acc = a.ch; }
    }
  }
  items.push(...notes);
  items.sort((a, b) => a.x - b.x);
  const toks = [];
  let bar = new Map();                                 // a sharp or flat lasts to the end of its bar
  for (const it of items) {
    if (it.kind === 'bar') { if (toks.length && toks[toks.length - 1] !== '|') toks.push('|'); bar = new Map(); continue; }
    if (it.kind === 'dash') { toks.push('-'); continue; }
    const key = `${it.d.d}${it.up - it.down}`;
    if (it.acc) bar.set(key, it.acc);
    const acc = it.d.d === '0' ? '' : ({ '♯': '#', '♭': 'b', '♮': '' })[bar.get(key)] || '';
    const len = ['', 'q', 's', 'd', 'h'][Math.min(it.lines, 4)];
    const stack = it.d.d === '0' ? '' : it.d.stack.filter(m => m.d !== '0').map(m => m.d).join('');   // chord notes above, bottom to top
    toks.push(len + acc + it.d.d + "'".repeat(it.d.d === '0' ? 0 : it.up) + ','.repeat(it.d.d === '0' ? 0 : it.down) + stack + '.'.repeat(it.dots));
    if (it.tie) toks.push('~');
  }
  return toks.join(' ');
}

function bottomBar(s, label, W) {                     // ink along the bottom fifth, right half: E yes, F no
  let ink = 0, all = 0;
  for (let y = s.y1 - Math.max(1, Math.round(s.h / 5)); y <= s.y1; y++) for (let x = s.x0 + Math.round(s.w / 2); x <= s.x1; x++) { all++; if (label[y * W + x] === s.id) ink++; }
  return ink / all > 0.3;
}

// underlines under a digit: separate strokes straight down from its middle that are wider than a dot
function underlines(d, r, H, W, bits) {
  let count = 0, inRun = false;
  const x = Math.round(d.cx), Hh = bits.length / W;
  for (let y = Math.max(d.y1, r.bot) + 1; y < Math.min(Hh, r.bot + 1.1 * H); y++) {
    const dark = bits[y * W + x] || bits[y * W + x - 1] || bits[y * W + x + 1];
    if (dark && !inRun) {
      let a = x, b = x;
      while (a > 0 && bits[y * W + a - 1]) a--;
      while (b < W - 1 && bits[y * W + b + 1]) b++;
      if (b - a + 1 >= Math.max(0.3 * H, 0.6 * d.w)) count++;
      else if (count) break;                            // a dot under the lines: done
    }
    inRun = !!dark;
  }
  return count;
}

// 1=C (or 1=bE, 1=#F, 6=A) and the tempo (= 90), above the first note row
function header(list, label, W, H, first) {
  const res = { key: null, tempo: null };
  if (!first) return res;
  const above = list.filter(s => s.y1 < first.top - 0.2 * H && s.y0 > first.top - 8 * H);
  const bars = above.filter(s => s.h <= 0.25 * H && s.w >= 0.25 * H && s.w <= 1.2 * H);
  const pairs = [];                                    // '=': two short lines one above the other
  for (const a of bars) for (const b of bars) if (b.y0 > a.y1 && b.y0 - a.y1 < 0.6 * H && Math.abs(a.cx - b.cx) < 0.25 * H) pairs.push([a, b]);
  for (const [a, b] of pairs) {
    const right = above.filter(s => s !== a && s !== b && s.x0 > a.x1 && s.x0 - a.x1 < 3 * H && s.y1 > a.y0 - 0.8 * H && s.y0 < b.y1 + 0.8 * H).sort((p, q) => p.x0 - q.x0);
    if (!right.length || right[0].x0 - a.x1 > 1.2 * H) continue;
    const r0 = recognise(right[0], label, W, 'ABCDEFG♯♭0123456789');
    if ('ABCDEFG♯♭'.includes(r0.ch) && !res.key) {
      let acc = '', letterShape = right[0], rest = right.slice(1);
      if (r0.ch === '♯' || r0.ch === '♭') { acc = r0.ch === '♯' ? '#' : 'b'; letterShape = rest[0]; rest = rest.slice(1); }
      else if (rest[0] && rest[0].x0 - right[0].x1 < 0.7 * H) { const a2 = recognise(rest[0], label, W, '♯♭'); if (a2.score > 0.5 && rest[0].h < 2 * right[0].h) acc = a2.ch === '♯' ? '#' : 'b'; }
      let letter = letterShape ? recognise(letterShape, label, W, 'ABCDEFG').ch : 'C';
      if (letter === 'E' || letter === 'F') letter = bottomBar(letterShape, label, W) ? 'E' : 'F';   // E has a long bottom stroke, F a foot
      const left = above.filter(s => s.x1 < a.x0 && a.x0 - s.x1 < 1.2 * H && s.y1 > a.y0 - 0.8 * H && s.y0 < b.y1 + 0.8 * H).sort((p, q) => q.x1 - p.x1)[0];
      const deg = left ? recognise(left, label, W, '1234567') : null;
      res.degree = deg && deg.score > 0.5 ? deg.ch : '1';
      res.key = letter + acc;
    } else if (!res.tempo) {
      let num = '', last = a.x1;
      for (const s of right) { if (s.x0 - last > 0.6 * H) break; const d = recognise(s, label, W, '0123456789'); if (d.score < 0.4) break; num += d.ch; last = s.x1; }
      if (num.length >= 2 && +num >= 30 && +num <= 300) res.tempo = num;
    }
  }
  return res;
}

g.MidiBlockSheet = { readJianpu, toText };
})(globalThis);
