// MidiBlock core: a line-for-line port of ../midi2nb.py (the version tested in a real 26.3 server).
// Classic script so index.html works when opened straight from disk. test.mjs checks it matches Python.
(function (g) {
'use strict';
// Copy of ../nbdata.json. test.mjs fails if the two drift apart.
const DATA = {
  data_version: 5023,
  instruments: {
    harp: { block: 'dirt', low: 54 },
    bass: { block: 'oak_planks', low: 30 },
    basedrum: { block: 'stone', low: null, note: 6 },
    snare: { block: 'sand', low: null, note: 12, falls: true },
    hat: { block: 'glass', low: null, note: 18 },
    bell: { block: 'gold_block', low: 78 },
    flute: { block: 'clay', low: 66 },
    chime: { block: 'packed_ice', low: 78 },
    guitar: { block: 'white_wool', low: 42 },
    xylophone: { block: 'bone_block[axis=y]', low: 78 },
    iron_xylophone: { block: 'iron_block', low: 54 },
    cow_bell: { block: 'soul_sand', low: 66 },
    didgeridoo: { block: 'pumpkin', low: 30 },
    bit: { block: 'emerald_block', low: 54 },
    banjo: { block: 'hay_block[axis=y]', low: 54 },
    pling: { block: 'glowstone', low: 54 },
    trumpet: { block: 'waxed_copper_block', low: 54 },
    trumpet_exposed: { block: 'waxed_exposed_copper', low: 54 },
    trumpet_weathered: { block: 'waxed_weathered_copper', low: 42 },
    trumpet_oxidized: { block: 'waxed_oxidized_copper', low: 42 },
  },
  programs: [
    [0, 7, 'harp'], [8, 9, 'bell'], [10, 10, 'chime'], [11, 11, 'iron_xylophone'],
    [12, 13, 'xylophone'], [14, 14, 'bell'], [15, 15, 'banjo'], [16, 23, 'bit'],
    [24, 31, 'guitar'], [32, 39, 'bass'], [40, 41, 'flute'], [42, 42, 'guitar'],
    [43, 43, 'bass'], [44, 46, 'harp'], [47, 47, 'basedrum'], [48, 54, 'flute'],
    [55, 55, 'bit'], [56, 56, 'trumpet'], [57, 57, 'trumpet_weathered'],
    [58, 58, 'trumpet_oxidized'], [59, 59, 'trumpet_exposed'], [60, 63, 'trumpet'],
    [64, 70, 'flute'], [71, 71, 'bit'], [72, 79, 'flute'], [80, 87, 'bit'],
    [88, 103, 'pling'], [104, 107, 'banjo'], [108, 108, 'chime'], [109, 109, 'didgeridoo'],
    [110, 111, 'flute'], [112, 112, 'bell'], [113, 113, 'cow_bell'],
    [114, 114, 'iron_xylophone'], [115, 119, 'basedrum'], [120, 127, 'off'],
  ],
  drums: [
    [35, 36, 'basedrum', 4], [37, 37, 'snare', 16], [38, 38, 'snare', 12],
    [39, 39, 'snare', 20], [40, 40, 'snare', 12], [41, 41, 'basedrum', 8],
    [42, 42, 'hat', 18], [43, 43, 'basedrum', 10], [44, 44, 'hat', 14],
    [45, 45, 'basedrum', 12], [46, 46, 'hat', 22], [47, 47, 'basedrum', 14],
    [48, 48, 'basedrum', 16], [49, 49, 'hat', 24], [50, 50, 'basedrum', 18],
    [51, 51, 'hat', 20], [52, 52, 'hat', 24], [53, 53, 'hat', 20],
    [54, 54, 'hat', 22], [55, 55, 'hat', 24], [56, 56, 'cow_bell', 12],
    [57, 57, 'hat', 24], [59, 59, 'hat', 20],
  ],
  drum_default: ['hat', 16],
  swap: {
    harp: ['guitar', 'bass', 'bell'], pling: ['guitar', 'bass', 'chime'], banjo: ['guitar', 'bass'],
    guitar: ['bass', 'harp', 'bell'], bass: ['guitar', 'harp'], didgeridoo: ['trumpet_weathered', 'trumpet'],
    bell: ['iron_xylophone', 'harp'], chime: ['flute', 'harp'], xylophone: ['iron_xylophone'],
    iron_xylophone: ['xylophone', 'guitar', 'bass'], flute: ['bit', 'harp', 'chime'], bit: ['bass', 'flute'],
    trumpet: ['trumpet_weathered', 'didgeridoo', 'flute'], trumpet_exposed: ['trumpet_oxidized', 'didgeridoo', 'flute'],
    trumpet_weathered: ['didgeridoo', 'trumpet'], trumpet_oxidized: ['didgeridoo', 'trumpet_exposed'],
  },
  sustained: ['flute', 'didgeridoo', 'bit', 'trumpet', 'trumpet_exposed', 'trumpet_weathered', 'trumpet_oxidized'],
  build_blocks: ['smooth_stone', 'stone', 'cobblestone', 'stone_bricks', 'polished_andesite', 'polished_diorite', 'polished_granite',
    'deepslate_bricks', 'polished_deepslate', 'cobbled_deepslate', 'bricks', 'mud_bricks', 'sandstone', 'quartz_block',
    'white_concrete', 'light_gray_concrete', 'gray_concrete', 'black_concrete', 'brown_concrete', 'red_concrete', 'orange_concrete',
    'yellow_concrete', 'lime_concrete', 'green_concrete', 'cyan_concrete', 'light_blue_concrete', 'blue_concrete',
    'purple_concrete', 'magenta_concrete', 'pink_concrete', 'white_terracotta', 'terracotta'],
  glass_floor: [
    'glass', 'tinted_glass', 'white_stained_glass', 'light_gray_stained_glass', 'gray_stained_glass',
    'black_stained_glass', 'brown_stained_glass', 'red_stained_glass', 'orange_stained_glass', 'yellow_stained_glass',
    'lime_stained_glass', 'green_stained_glass', 'cyan_stained_glass', 'light_blue_stained_glass', 'blue_stained_glass',
    'purple_stained_glass', 'magenta_stained_glass', 'pink_stained_glass'],
  instrument_blocks: {
    harp: [
      'dirt', 'coarse_dirt', 'rooted_dirt', 'podzol', 'mud', 'moss_block'],
    bass: [
      'oak_planks', 'spruce_planks', 'birch_planks', 'jungle_planks', 'acacia_planks', 'dark_oak_planks',
      'mangrove_planks', 'cherry_planks', 'pale_oak_planks', 'bamboo_planks', 'crimson_planks', 'warped_planks'],
    basedrum: [
      'stone', 'smooth_stone', 'cobblestone', 'stone_bricks', 'polished_andesite', 'polished_diorite', 'polished_granite',
      'deepslate_bricks', 'polished_deepslate', 'cobbled_deepslate', 'bricks', 'mud_bricks', 'sandstone', 'quartz_block',
      'white_concrete', 'light_gray_concrete', 'gray_concrete', 'black_concrete', 'brown_concrete', 'red_concrete',
      'orange_concrete', 'yellow_concrete', 'lime_concrete', 'green_concrete', 'cyan_concrete', 'light_blue_concrete',
      'blue_concrete', 'purple_concrete', 'magenta_concrete', 'pink_concrete', 'white_terracotta', 'terracotta'],
    snare: [
      'sand', 'red_sand', 'gravel', 'white_concrete_powder', 'light_gray_concrete_powder', 'gray_concrete_powder',
      'black_concrete_powder', 'brown_concrete_powder', 'red_concrete_powder', 'orange_concrete_powder',
      'yellow_concrete_powder', 'lime_concrete_powder', 'green_concrete_powder', 'cyan_concrete_powder',
      'light_blue_concrete_powder', 'blue_concrete_powder', 'purple_concrete_powder', 'magenta_concrete_powder',
      'pink_concrete_powder'],
    hat: [
      'glass', 'tinted_glass', 'white_stained_glass', 'light_gray_stained_glass', 'gray_stained_glass',
      'black_stained_glass', 'brown_stained_glass', 'red_stained_glass', 'orange_stained_glass', 'yellow_stained_glass',
      'lime_stained_glass', 'green_stained_glass', 'cyan_stained_glass', 'light_blue_stained_glass', 'blue_stained_glass',
      'purple_stained_glass', 'magenta_stained_glass', 'pink_stained_glass'],
    guitar: [
      'white_wool', 'light_gray_wool', 'gray_wool', 'black_wool', 'brown_wool', 'red_wool', 'orange_wool', 'yellow_wool',
      'lime_wool', 'green_wool', 'cyan_wool', 'light_blue_wool', 'blue_wool', 'purple_wool', 'magenta_wool', 'pink_wool'],
    trumpet: [
      'waxed_copper_block', 'waxed_cut_copper', 'waxed_chiseled_copper'],
    trumpet_exposed: [
      'waxed_exposed_copper', 'waxed_exposed_cut_copper', 'waxed_exposed_chiseled_copper'],
    trumpet_weathered: [
      'waxed_weathered_copper', 'waxed_weathered_cut_copper', 'waxed_weathered_chiseled_copper'],
    trumpet_oxidized: [
      'waxed_oxidized_copper', 'waxed_oxidized_cut_copper', 'waxed_oxidized_chiseled_copper'],
  },
};
const INSTR = DATA.instruments, INSTR_ORDER = Object.keys(INSTR);
let FLOOR = 'smooth_stone', STEP = 'white_concrete', ARM = 'light_gray_concrete', START = 'white_concrete';
let INST_BLOCK = {};                                     // instrument -> block under its note blocks, when not the default
// swap the building blocks (same as midi2nb.set_blocks): floor under the redstone, beat + start blocks, arm blocks
function setBlocks(floor = null, beat = null, arm = null, instruments = {}) {
  if (floor !== null && !DATA.build_blocks.includes(floor) && !DATA.glass_floor.includes(floor)) throw new Error(`${floor} can't be used as the floor.`);
  for (const v of [beat, arm]) if (v !== null && !DATA.build_blocks.includes(v)) throw new Error(`${v} can't be used as a building block.`);
  for (const [inst, v] of Object.entries(instruments)) if (!DATA.instrument_blocks[inst]?.includes(v)) throw new Error(`${v} can't go under ${inst} note blocks.`);
  FLOOR = floor || 'smooth_stone'; STEP = beat || 'white_concrete'; ARM = arm || 'light_gray_concrete'; START = STEP;
  INST_BLOCK = { ...instruments };
}
const blocks = () => ({ floor: FLOOR, beat: STEP, arm: ARM, instruments: { ...INST_BLOCK } });
const DIRS = { '1,0': 'east', '-1,0': 'west', '0,1': 'south', '0,-1': 'north' };
const dirName = d => DIRS[d[0] + ',' + d[1]];

// Python's round(): halves go to the even number, so ticks match the Python version exactly.
function pyRound(x) {
  const f = Math.floor(x), r = x - f;
  return r > 0.5 ? f + 1 : r < 0.5 ? f : (f % 2 === 0 ? f : f + 1);
}

// ---------- MIDI file -> messages with times in seconds (same order and float math as mido) ----------

// ---------- Note Block Studio songs (.nbs), same as ../midi2nb.py read_nbs ----------
const NBS_INSTRUMENTS = ['harp', 'bass', 'basedrum', 'snare', 'hat', 'guitar', 'flute', 'bell', 'chime', 'xylophone',
  'iron_xylophone', 'cow_bell', 'didgeridoo', 'bit', 'banjo', 'pling', 'trumpet', 'trumpet_exposed', 'trumpet_weathered', 'trumpet_oxidized'];

// .nbs bytes (format versions 0 to 6, https://noteblock.studio/nbs) -> { msgs, title }. Each instrument the song uses
// gets its own channel (msgs.nbs: channel -> instrument); keys keep their exact note, drums their click count.
function parseNbs(buf) {
  const v = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let pos = 0;
  const i8 = () => v.getUint8(pos++), i16 = () => { const r = v.getInt16(pos, true); pos += 2; return r; };
  const i32 = () => { const r = v.getInt32(pos, true); pos += 4; return r; };
  const text = () => { const n = i32(); const r = new TextDecoder().decode(buf.subarray(pos, pos + n)); pos += n; return r; };
  const first = i16();
  let version = 0, vanilla = 10;
  if (first === 0) { version = i8(); vanilla = i8(); if (version >= 3) i16(); }
  const layerCount = i16();
  const title = text(); text(); const original = text(); text();
  const tempo = i16() / 100 || 10;
  i8(); i8(); i8();
  for (let k = 0; k < 5; k++) i32();
  text();
  if (version >= 4) { i8(); i8(); i16(); }
  const raw = [];
  let tick = -1, jump;
  while ((jump = i16()) !== 0) {
    tick += jump;
    let layer = -1, lj;
    while ((lj = i16()) !== 0) {
      layer += lj;
      const inst = i8(), key = i8();
      let vel = 100, pitch = 0;
      if (version >= 4) { vel = i8(); i8(); pitch = i16(); }
      raw.push([tick, layer, inst, key, vel, pitch]);
    }
  }
  const volume = new Map();
  let customKeys = [];
  try {
    for (let l = 0; l < layerCount; l++) { text(); if (version >= 4) i8(); volume.set(l, i8()); if (version >= 2) i8(); }
    customKeys = new Array(i8()).fill(null);
    for (let c = 0; c < customKeys.length; c++) { text(); text(); customKeys[c] = i8(); i8(); }
  } catch { customKeys = []; }                          // layers and custom instruments are optional
  const channels = new Map(), events = [];
  for (const [tk, layer, inst, key0, vel, pitch] of raw) {
    let key = key0 + pyRound(pitch / 100), name;
    if (inst < vanilla && inst < NBS_INSTRUMENTS.length) name = NBS_INSTRUMENTS[inst];
    else {                                              // a custom sound: piano at its own key
      const ci = inst - vanilla;
      if (ci >= 0 && ci < customKeys.length && customKeys[ci] !== null) key += customKeys[ci] - 45;
      name = 'harp';
    }
    if (!channels.has(name)) channels.set(name, Math.min(channels.size, 15));
    const ch = channels.get(name), n = key - 33;
    const velocity = Math.max(1, Math.min(127, pyRound(vel * (volume.has(layer) ? volume.get(layer) : 100) / 100 * 127 / 100)));
    const msg = INSTR[name].low === null
      ? { type: 'note_on', time: 0, channel: ch, note: 60, velocity, inst: name, drumNote: n + 12 * ((n < 0) * -Math.floor(n / 12) - (n > 24) * Math.floor((n - 13) / 12)) }
      : { type: 'note_on', time: 0, channel: ch, note: INSTR[name].low + n, velocity, inst: name, drumNote: null };
    events.push([tk / tempo, msg], [tk / tempo, { ...msg, type: 'note_off', velocity: 0 }]);
  }
  events.sort((a, b) => a[0] - b[0]);                  // stable: each note-on keeps its note-off after it
  let prev = 0;
  const msgs = events.map(([at, m]) => { const r = { ...m, time: at - prev }; prev = at; return r; });
  msgs.nbs = new Map([...channels].map(([name, ch]) => [ch, name]));
  return { msgs, title: title ? (original ? original + ' - ' : '') + title : null };
}

// ---------- written music: numbered notation (jianpu) and MusicXML, same as ../midi2nb.py ----------
const STEPS = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }, MAJOR = [0, 2, 4, 5, 7, 9, 11];

// notes: [channel, start beat, length in beats, MIDI note, velocity, instrument or null] (beats are quarter notes);
// tempos: [beat, quarter notes per minute], 120 until the first; programs: Map channel -> General MIDI program.
// -> messages with times in seconds, as a MIDI file gives (notes_to_messages)
function notesToMessages(notes, tempos, programs = new Map()) {
  tempos = [...tempos].sort((a, b) => a[0] - b[0]);
  const sec = b => {
    let t = 0, pb = 0, q = 120;
    for (const [tb, tq] of tempos) { if (tb > b) break; t += (tb - pb) * 60 / q; pb = tb; q = tq; }
    return t + (b - pb) * 60 / q;
  };
  const events = [...programs].sort((a, b) => a[0] - b[0]).map(([ch, pr]) => [0, { type: 'program_change', channel: ch, program: pr, time: 0 }]);
  for (const [ch, start, length, note, vel, inst] of notes) {
    const on = { type: 'note_on', time: 0, channel: ch, note, velocity: vel, inst };
    events.push([sec(start), on], [sec(start + length), { ...on, type: 'note_off', velocity: 0 }]);
  }
  events.sort((a, b) => a[0] - b[0]);                  // stable
  let prev = 0;
  return events.map(([at, m]) => { const r = { ...m, time: at - prev }; prev = at; return r; });
}

// numbered notation typed in the jianpu-ly text style -> { msgs, names: Map channel -> part name } (read_jianpu)
function parseJianpu(text) {
  const notes = [], tempos = [], names = new Map([[0, 'Part 1']]);
  let tonic = 60, part = 0, pos = 0, last = null, tie = false, keep = false, keepDur = 1, inst = null, skipping = false;
  const channel = p => (p < 9 ? p : p + 1);
  text.split('\n').forEach((line, idx) => {
    const ln = idx + 1, s = line.split('%')[0].trim();
    const bad = tok => new Error(`line ${ln}: can't read "${tok}"`);
    if (skipping) { skipping = !!s; return; }
    if (s === 'L:' || s === 'H:') { skipping = true; return; }
    if (/^[LH]:/.test(s)) return;
    let m = /^([A-Za-z][A-Za-z ]*)=(.*)$/.exec(s);
    if (m) {
      if (m[1].trim().toLowerCase() === 'instrument') {
        const val = m[2].trim().toLowerCase().replace(/ /g, '_'), name = val === 'piano' ? 'harp' : val;
        inst = INSTR[name] ? name : null;
      }
      return;
    }
    for (const tok of s.split(/\s+/).filter(Boolean)) {
      if (/^[|:]+$/.test(tok) || tok === '(' || tok === ')' || tok.startsWith('\\') || tok.startsWith('^"') || tok.startsWith('_"')) continue;
      if (tok === 'NextPart') {
        part++; pos = 0; last = null; tie = false; inst = null; keep = false; keepDur = 1;
        if (channel(part) > 15) throw new Error(`line ${ln}: more than 15 parts`);
        names.set(channel(part), `Part ${part + 1}`);
        continue;
      }
      if (tok === 'KeepLength') { keep = true; continue; }
      if (/^\d+\/\d+(,\d+)?$/.test(tok)) continue;
      if ((m = /^([1-7])=([A-Ga-g])([#b]?)$/.exec(tok))) {
        const pc = (((STEPS[m[2].toUpperCase()] + ({ '#': 1, b: -1, '': 0 })[m[3]] - MAJOR[+m[1] - 1]) % 12) + 12) % 12;
        tonic = pc < 6 ? 60 + pc : 48 + pc;
        continue;
      }
      if ((m = /^(\d+)=(\d+)$/.exec(tok))) { tempos.push([pos, parseInt(m[2]) * 4 / parseInt(m[1])]); continue; }
      if (tok === '-') { for (const n of last || []) n[2] += 1; pos += 1; continue; }
      if (tok === '~') { tie = true; continue; }
      const items = [];                                 // a note, chord, rest or drum beat
      let acc = 0, octv = 0, letter = null, slashes = 0, dots = 0, left = [...tok].filter(c => '0123456789x'.includes(c)).length;
      for (const c of tok) {
        if ('0123456789x'.includes(c)) { items.push([c, acc, octv]); acc = octv = 0; left--; }
        else if (c === '#' || c === 'b') {
          if (left) acc += c === '#' ? 1 : -1;
          else if (items.length) items[items.length - 1][1] += c === '#' ? 1 : -1;
          else throw bad(tok);
        } else if (c === "'" || c === ',') {
          if (items.length) items[items.length - 1][2] += c === "'" ? 1 : -1;
          else octv += c === "'" ? 1 : -1;
        } else if ('qsdhc'.includes(c) && letter === null) letter = c;
        else if (c === '\\') slashes++;
        else if (c === '.') dots++;
        else throw bad(tok);
      }
      if (!items.length || (items.length > 1 && items.some(i => '0x'.includes(i[0]))) || ('0x'.includes(items[0][0]) && (items[0][1] || items[0][2]))) throw bad(tok);
      let base = ({ q: 0.5, s: 0.25, d: 0.125, h: 0.0625, c: 1 })[letter] ?? 1;
      base *= 0.5 ** slashes;
      if (keep) { if (letter || slashes) keepDur = base; else base = keepDur; }
      const dur = base * (2 - 0.5 ** dots);
      if (items[0][0] === '0') { last = null; tie = false; }
      else if (items[0][0] === 'x') { last = [[9, pos, dur, 38, 100, null]]; tie = false; notes.push(...last); names.set(9, 'Beats'); }
      else {
        const pitches = items.map(([d, a, o]) => { const k = +d - 1; return tonic + MAJOR[k % 7] + 12 * Math.floor(k / 7) + a + 12 * o; });
        if (!pitches.every(q => q >= 0 && q <= 127)) throw new Error(`line ${ln}: "${tok}" is out of range`);
        const sorted = a => [...a].sort((x, y) => x - y).join();
        if (tie && last && sorted(last.map(n => n[3])) === sorted(pitches)) for (const n of last) n[2] += dur;
        else { last = pitches.map(q => [channel(part), pos, dur, q, 100, inst]); notes.push(...last); }
        tie = false;
      }
      pos += dur;
    }
  });
  return { msgs: notesToMessages(notes, tempos), names };
}

// a small XML reader for MusicXML (the tests run this file in Node, which has no DOMParser). Each element:
// { tag, attrs, children, text } where text is what comes before the first child, as Python's ElementTree has it.
function parseXml(src) {
  const doc = { tag: '#doc', attrs: {}, children: [], text: '' }, stack = [doc];
  const decode = s => s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, e) => e[0] === '#'
    ? String.fromCodePoint(/^#x/i.test(e) ? parseInt(e.slice(2), 16) : +e.slice(1)) : { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }[e.toLowerCase()]);
  const tagRe = /<(\/?)([^\s/>]+)((?:\s+[^\s=/>]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/y, attrRe = /([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let i = 0;
  const bad = () => new Error('that is not a readable MusicXML file');
  while (i < src.length) {
    const lt = src.indexOf('<', i), top = stack[stack.length - 1];
    if (!top.children.length) top.text += decode(src.slice(i, lt < 0 ? src.length : lt));
    if (lt < 0) break;
    let end;
    if (src.startsWith('<!--', lt)) end = src.indexOf('-->', lt) + 3;
    else if (src.startsWith('<![CDATA[', lt)) { const e = src.indexOf(']]>', lt); if (e < 0) throw bad(); if (!top.children.length) top.text += src.slice(lt + 9, e); end = e + 3; }
    else if (src.startsWith('<?', lt)) end = src.indexOf('?>', lt) + 2;
    else if (src.startsWith('<!', lt)) {                // <!DOCTYPE ...>, maybe with [ ... ]
      let j = lt + 2, depth = 0;
      for (; j < src.length; j++) { if (src[j] === '[') depth++; else if (src[j] === ']') depth--; else if (src[j] === '>' && depth <= 0) break; }
      end = j + 1;
    } else {
      tagRe.lastIndex = lt;
      const m = tagRe.exec(src);
      if (!m) throw bad();
      if (m[1]) { if (stack.length < 2 || top.tag !== m[2]) throw bad(); stack.pop(); }
      else {
        const el = { tag: m[2], attrs: {}, children: [], text: '' };
        for (const a of m[3].matchAll(attrRe)) el.attrs[a[1]] = decode(a[2] ?? a[3]);
        top.children.push(el);
        if (!m[4]) stack.push(el);
      }
      end = tagRe.lastIndex;
    }
    if (end < lt + 2) throw bad();
    i = end;
  }
  if (stack.length !== 1 || !doc.children.length) throw bad();
  return doc.children[0];
}
const xChild = (el, tag) => el.children.find(c => c.tag === tag) || null;
const xText = (el, tag) => { const c = xChild(el, tag); return c ? c.text : null; };
function* xIter(el, tag) { if (el.tag === tag) yield el; for (const c of el.children) yield* xIter(c, tag); }
const xFirst = (el, tag) => { for (const c of el.children) { const f = xIter(c, tag).next().value; if (f) return f; } return null; };

// a .mxl is a zip: read its files with the browser's own decompression -> Map name -> bytes
async function unzip(buf) {
  const v = new DataView(buf.buffer, buf.byteOffset, buf.byteLength), files = new Map();
  let e = buf.length - 22;
  while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('that .mxl file is damaged');
  let p = v.getUint32(e + 16, true);
  for (let k = v.getUint16(e + 10, true); k > 0; k--) {
    if (v.getUint32(p, true) !== 0x02014b50) throw new Error('that .mxl file is damaged');
    const method = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), nl = v.getUint16(p + 28, true);
    const name = new TextDecoder().decode(buf.subarray(p + 46, p + 46 + nl)), off = v.getUint32(p + 42, true);
    const data = buf.subarray(off + 30 + v.getUint16(off + 26, true) + v.getUint16(off + 28, true)).subarray(0, size);
    files.set(name, method === 0 ? data
      : new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()));
    p += 46 + nl + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  return files;
}

// MusicXML bytes (.musicxml/.xml or compressed .mxl) -> { msgs, names } (read_musicxml)
async function parseMusicXml(buf) {
  if (buf[0] === 0x50 && buf[1] === 0x4b) {             // "PK": a zip
    const files = await unzip(buf);
    let path = null;
    if (files.has('META-INF/container.xml')) { const rf = xFirst(parseXml(new TextDecoder().decode(files.get('META-INF/container.xml'))), 'rootfile'); path = rf ? rf.attrs['full-path'] ?? null : null; }
    path = path || [...files.keys()].find(f => /\.(xml|musicxml)$/i.test(f) && !f.startsWith('META-INF')) || null;
    if (!path || !files.has(path)) throw new Error('there is no score inside that .mxl file');
    buf = files.get(path);
  }
  const enc = buf[0] === 0xff && buf[1] === 0xfe ? 'utf-16le' : buf[0] === 0xfe && buf[1] === 0xff ? 'utf-16be' : 'utf-8';
  const root = parseXml(new TextDecoder(enc).decode(buf));
  if (root.tag === 'score-timewise') throw new Error('that MusicXML is written measure by measure (timewise); export it part by part (partwise)');
  if (root.tag !== 'score-partwise') throw new Error('that is not a MusicXML score');
  const info = new Map();
  for (const sp of xIter(root, 'score-part')) {
    const prog = xFirst(sp, 'midi-program'), chan = xFirst(sp, 'midi-channel'), unp = new Map();
    for (const mi of xIter(sp, 'midi-instrument')) if (xText(mi, 'midi-unpitched')) unp.set(mi.attrs.id, parseInt(xText(mi, 'midi-unpitched')) - 1);
    info.set(sp.attrs.id, [(xText(sp, 'part-name') || '').trim(), prog && prog.text ? parseInt(prog.text) - 1 : 0, !!(chan && chan.text) && parseInt(chan.text) === 10, unp]);
  }
  const notes = [], tempos = [], programs = new Map(), names = new Map();
  let count = 0;
  for (const part of root.children.filter(c => c.tag === 'part')) {
    const [name, prog, drums, unp] = info.get(part.attrs.id) || ['', 0, false, new Map()];
    let ch;
    if (drums) ch = 9;
    else {
      ch = count < 9 ? count : count + 1;
      count++;
      if (ch > 15) throw new Error('that score has more than 15 parts');
      programs.set(ch, prog);
    }
    if (!names.has(ch)) names.set(ch, name || `Part ${names.size + 1}`);
    let div = 1, pos = 0, trans = 0, lastStart = 0, bar = null, startOfBar = 0;
    const ties = new Map();
    for (const measure of part.children.filter(c => c.tag === 'measure')) {
     pos = startOfBar;
     let top = startOfBar;                                // the furthest any voice got in this bar
     for (const el of measure.children) {
      top = Math.max(top, pos);
      if (el.tag === 'attributes') {
        if (xText(el, 'divisions')) div = parseFloat(xText(el, 'divisions'));
        const time = xChild(el, 'time');
        if (time && xText(time, 'beats') && xText(time, 'beat-type'))   // 4/4, or 3+2/8
          bar = xText(time, 'beats').split('+').reduce((a, b) => a + parseInt(b), 0) * 4 / parseInt(xText(time, 'beat-type'));
        const tr = xChild(el, 'transpose');
        if (tr) trans = parseInt(xText(tr, 'chromatic') || 0) + 12 * parseInt(xText(tr, 'octave-change') || 0);
      } else if (el.tag === 'backup') pos -= parseFloat(xText(el, 'duration')) / div;
      else if (el.tag === 'forward') pos += parseFloat(xText(el, 'duration')) / div;
      else if (el.tag === 'direction' || el.tag === 'sound') {
        const snd = el.tag === 'sound' ? el : xChild(el, 'sound');
        if (snd && snd.attrs.tempo) tempos.push([pos, parseFloat(snd.attrs.tempo)]);
      } else if (el.tag === 'note') {
        if (xChild(el, 'grace') || xChild(el, 'cue')) continue;
        const dur = parseFloat(xText(el, 'duration') || 0) / div;
        let start;
        if (xChild(el, 'chord')) start = lastStart;
        else { start = lastStart = pos; pos += dur; }
        const p = xChild(el, 'pitch'), u = xChild(el, 'unpitched');
        if (xChild(el, 'rest') || (!p && !u)) continue;
        let nch, note;
        if (p) { nch = ch; note = (parseInt(xText(p, 'octave')) + 1) * 12 + STEPS[xText(p, 'step').trim()] + pyRound(parseFloat(xText(p, 'alter') || 0)) + trans; }
        else { const ins = xChild(el, 'instrument'), id = ins ? ins.attrs.id : undefined; nch = 9; note = unp.has(id) ? unp.get(id) : 38; }
        const kinds = el.children.filter(c => c.tag === 'tie').map(c => c.attrs.type), key = `${nch},${note}`;
        let n;
        if (kinds.includes('stop') && ties.has(key) && Math.abs(ties.get(key)[1] + ties.get(key)[2] - start) < 1e-6) { n = ties.get(key); n[2] += dur; }
        else { n = [nch, start, dur, note, 100, null]; notes.push(n); }
        if (kinds.includes('start')) ties.set(key, n); else ties.delete(key);
      }
     }
     // the next bar starts one time signature later (see read_musicxml)
     top = Math.max(top, pos);
     startOfBar += bar && measure.attrs.implicit !== 'yes' ? bar : top - startOfBar;
    }
  }
  return { msgs: notesToMessages(notes, tempos, programs), names };
}

function parseMidi(buf) {
  const bad = () => { throw new Error('this is not a MIDI file, or it is damaged.'); };
  if (buf.length < 14 || String.fromCharCode(...buf.subarray(0, 4)) !== 'MThd') bad();
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const format = dv.getUint16(8), tpb = dv.getInt16(12);
  if (format === 2) throw new Error('MIDI format 2 (separate songs in one file) is not supported.');
  if (tpb <= 0) throw new Error('this MIDI file uses SMPTE timing, which is not supported.');
  let p = 8 + dv.getUint32(4);
  const all = [];                                       // every message of every track, track by track
  while (p + 8 <= buf.length) {
    const id = String.fromCharCode(...buf.subarray(p, p + 4)), len = dv.getUint32(p + 4);
    p += 8;
    const end = Math.min(p + len, buf.length);
    if (id !== 'MTrk') { p = end; continue; }
    let tick = 0, running = 0;                           // running status: only channel messages set it (as mido)
    const byte = () => (p < end ? buf[p++] : bad());
    const vlq = () => { let v = 0, b; do { b = byte(); v = v * 128 + (b & 127); } while (b & 128); return v; };
    while (p < end) {
      tick += vlq();
      let status = running;
      if (buf[p] & 0x80) status = byte(); else if (!running) bad();
      if (status === 0xFF) {
        const type = byte(), l = vlq();
        if (p + l > end) bad();
        if (type === 0x51 && l >= 3) all.push({ tick, type: 'set_tempo', tempo: (buf[p] << 16) | (buf[p + 1] << 8) | buf[p + 2] });
        else all.push({ tick, type: type === 0x2F ? 'end_of_track' : 'meta' });
        p += l;
      } else if (status === 0xF0 || status === 0xF7) {
        const l = vlq(); p += l;
        all.push({ tick, type: 'sysex' });
      } else if (status >= 0xF0) {
        bad();
      } else {
        running = status;
        const kind = status & 0xF0, channel = status & 0x0F;
        const a = byte(), b = kind === 0xC0 || kind === 0xD0 ? 0 : byte();
        if (kind === 0x90) all.push({ tick, type: 'note_on', channel, note: a, velocity: b });
        else if (kind === 0x80) all.push({ tick, type: 'note_off', channel, note: a });
        else if (kind === 0xC0) all.push({ tick, type: 'program_change', channel, program: a });
        else all.push({ tick, type: 'other' });
      }
    }
    p = end;
  }
  // mido.merge_tracks: stable sort by absolute tick, then drop all but the last end_of_track,
  // adding the dropped message's delta onto the next one
  all.sort((x, y) => x.tick - y.tick);
  const msgs = [];
  let prev = 0, carry = 0;
  for (const m of all) {
    const delta = m.tick - prev; prev = m.tick;
    if (m.type === 'end_of_track') { carry += delta; continue; }
    msgs.push({ ...m, delta: delta + carry }); carry = 0;
  }
  // mido.MidiFile.__iter__: delta ticks -> seconds with the tempo in force before the message
  let tempo = 500000;
  for (const m of msgs) {
    m.time = m.delta > 0 ? m.delta * (tempo * 1e-6 / tpb) : 0;
    if (m.type === 'set_tempo') tempo = m.tempo;
  }
  return msgs;
}

// ---------- messages -> note block steps ----------

function fit(inst, pitch) {
  let n = pitch - INSTR[inst].low;
  const shifted = !(n >= 0 && n <= 24);
  while (n < 0) n += 12;
  while (n > 24) n -= 12;
  return [n, shifted];
}

// [instrument, note, how]: how is null, 'swapped instrument' or 'octave-shifted'
function placePitch(inst, pitch, swap = true) {
  const n = pitch - INSTR[inst].low;
  if (n >= 0 && n <= 24) return [inst, n, null];
  const chain = swap === true ? DATA.swap[inst] : swap ? swap[inst] : null;   // swap may be a custom table
  for (const alt of chain || []) {
    const m = pitch - INSTR[alt].low;
    if (m >= 0 && m <= 24) return [alt, m, 'swapped instrument'];
  }
  return [inst, fit(inst, pitch)[0], 'octave-shifted'];
}

function autoInstrument(channel, program) {
  if (channel === 9) return 'drums';
  return DATA.programs.find(([lo, hi]) => lo <= program && program <= hi)[2];
}

// rules: { ch3: 'banjo', prog57: 'trumpet', ch10: 'off' } like the Python overrides file (1-based).
// steps: Map(tick of 1/hz s -> Map('inst|note' -> [inst, note, priority]))
// Levels (same as ../midi2nb.py LEVELS): fewer different instruments, every note still at its own pitch
const LEVELS = {
  beginner: { family: {}, base: 'harp', swap: { harp: ['bass', 'xylophone'] }, detect: { harp: ['xylophone'] } },
  intermediate: {
    family: { harp: 'harp', bass: 'bass', didgeridoo: 'bass', guitar: 'guitar', banjo: 'guitar', flute: 'flute', trumpet: 'flute',
      trumpet_exposed: 'flute', trumpet_weathered: 'flute', trumpet_oxidized: 'flute', bit: 'harp', pling: 'harp', iron_xylophone: 'harp',
      bell: 'bell', chime: 'bell', cow_bell: 'bell', xylophone: 'xylophone' },
    base: 'harp',
    swap: { harp: ['bass', 'bell'], bass: ['harp', 'bell'], guitar: ['bass', 'harp', 'bell'], flute: ['harp', 'bass', 'bell'],
      bell: ['harp', 'bass'], xylophone: ['harp', 'bass'] },
    detect: { harp: ['bell'] },
  },
};

function readNotes(msgs, rules = {}, transpose = 0, hz = 10, sustain = 0, swap = true, dropDoubled = false, level = 'advanced') {
  const lv = LEVELS[level], ownSwap = swap;            // parts you set yourself keep the usual swapping
  if (lv && swap) swap = swap === true ? lv.swap : lv.detect;   // the level's instruments, keeping every pitch
  const prog = new Array(16).fill(0);
  const rep = {};
  const add1 = (k, v = 1) => { rep[k] = (rep[k] || 0) + v; };
  const channels = new Map();                           // channel -> first program heard, for the UI
  const held = new Map(), hits = [];                    // hits: [start s, end s, inst, note, velocity]
  let t = 0;
  for (const msg of msgs) {
    t += msg.time;
    if (msg.type === 'program_change') prog[msg.channel] = msg.program;
    if (msg.type === 'note_off' || (msg.type === 'note_on' && msg.velocity === 0)) {
      const q = held.get(msg.channel + ',' + msg.note);
      if (q && q.length) hits[q.shift()][1] = t;
      continue;
    }
    if (msg.type !== 'note_on') continue;
    const ch = msg.channel;
    if (!channels.has(ch)) channels.set(ch, prog[ch]);
    let inst = rules['ch' + (ch + 1)] || rules['prog' + (prog[ch] + 1)] || null, note, how = null;
    const auto = inst === null;
    let heldLong = false;
    if (inst === null && msg.inst) inst = msg.inst;     // a Note Block Studio song names its instrument
    if (inst === null && ch === 9) {
      [inst, note] = DATA.drum_default;
      for (const [lo, hi, i, n] of DATA.drums) if (lo <= msg.note && msg.note <= hi) { inst = i; note = n; }
      if (lv && INSTR[inst].low !== null) [inst, note, how] = placePitch(lv.family[inst] || lv.base, INSTR[inst].low + note, swap);   // a pitched drum sound
    } else {
      if (inst === null) inst = DATA.programs.find(([lo, hi]) => lo <= prog[ch] && prog[ch] <= hi)[2];
      if (inst === 'off') { add1('dropped (off)'); continue; }
      if (INSTR[inst].low === null) note = msg.drumNote == null || !auto ? INSTR[inst].note : msg.drumNote;   // (an .nbs drum keeps its clicks)
      else {
        if (lv && auto) { heldLong = DATA.sustained.includes(inst); inst = lv.family[inst] || lv.base; }   // held notes still re-strike
        [inst, note, how] = placePitch(inst, msg.note + transpose, auto ? swap : ownSwap);
        if (how) add1(how);
      }
    }
    add1('notes');
    const key = ch + ',' + msg.note;
    if (!held.has(key)) held.set(key, []);
    held.get(key).push(hits.length);
    hits.push([t, t, inst, note, msg.velocity, how === 'octave-shifted', heldLong || DATA.sustained.includes(inst)]);
  }
  let kept = hits;
  if (dropDoubled) {                                    // a folded note is left out while the same note sounds unmoved
    const sounding = new Map();
    for (const h of hits) if (!h[5]) { const k = h[2] + '|' + h[3]; if (!sounding.has(k)) sounding.set(k, []); sounding.get(k).push([h[0], h[1]]); }
    kept = hits.filter(h => !h[5] || !(sounding.get(h[2] + '|' + h[3]) || []).some(([a, b]) => a <= h[0] && h[0] <= Math.max(a, b)));
    if (kept.length < hits.length) rep['dropped (doubled after folding)'] = hits.length - kept.length;
  }
  const steps = new Map();
  const add = (when, inst, note, prio) => {
    const tick = pyRound(when * hz), key = inst + '|' + note;
    if (!steps.has(tick)) steps.set(tick, new Map());
    const s = steps.get(tick);
    if (s.has(key)) add1('merged (same tick, same note)');
    s.set(key, [inst, note, Math.max(prio, s.has(key) ? s.get(key)[2] : 0)]);
  };
  for (const [start, end, inst, note, vel, , sustains] of kept) {
    add(start, inst, note, vel);
    if (sustain > 0 && sustains) {
      for (let k = 1; start + k * sustain < end - 0.05; k++) { add(start + k * sustain, inst, note, vel / 2); add1('sustain repeats'); }
    }
  }
  return { steps, rep, channels };
}

const noteOrder = (p, q) => INSTR_ORDER.indexOf(p[0]) - INSTR_ORDER.indexOf(q[0]) || p[1] - q[1];

// keep at most cap notes per beat, quietest dropped first; returns how many were dropped
function budget(steps, cap) {
  let dropped = 0;
  for (const [tick, notes] of steps) {
    if (notes.size <= cap) continue;
    const keep = [...notes].sort((a, b) => b[1][2] - a[1][2] || noteOrder(a[1], b[1])).slice(0, cap);
    dropped += notes.size - cap;
    steps.set(tick, new Map(keep));
  }
  return dropped;
}

// ---------- cutting: keep [a, b] seconds, remove the sections in cuts, close the gaps (same as midi2nb.cut) ----------

function cutter(a, b, cuts) {
  const inside = cuts.map(([x, y]) => [Math.max(x, a), Math.min(y, b)]).filter(([x, y]) => y > x).sort((p, q) => p[0] - q[0]);
  const isOut = t => t < a || t > b || inside.some(([x, y]) => t >= x && t < y);
  const time = t => {                                  // original time -> time in the cut song
    t = Math.min(Math.max(t, a), b);
    let out = t - a;
    for (const [x, y] of inside) { if (t >= y) out -= y - x; else if (t > x) out -= t - x; }
    return out;
  };
  // the same messages, notes in the removed parts left out (with their note-offs), times moved to close the gaps
  const apply = list => {
    const kept = [], open = new Map();                 // channel,note -> queue of "was its note-on kept?"
    let t = 0;
    for (const m of list) {
      t += m.time;
      const key = m.channel + ',' + m.note;
      if (m.type === 'note_on' && m.velocity > 0) {
        const keep = !isOut(t);
        if (!open.has(key)) open.set(key, []);
        open.get(key).push(keep);
        if (keep) kept.push([time(t), m]);
      } else if (m.type === 'note_off' || m.type === 'note_on') {
        if ((open.get(key) || []).shift()) kept.push([time(t), m]);
      } else kept.push([time(t), m]);                  // program and tempo changes stay
    }
    kept.sort((p, q) => p[0] - q[0]);                  // stable, so same-time order is kept
    let prev = 0;
    const out = kept.map(([at, m]) => { const r = { ...m, time: at - prev }; prev = at; return r; });
    out.detected = list.detected;
    return out;
  };
  return { inside, isOut, time, apply };
}

// ---------- layout ----------

class Build {
  constructor() { this.blocks = new Map(); this.fire = new Map(); this.noteGt = new Map(); this.stepOf = new Map(); this.repeat = new Map(); this.rings = []; this.nudged = 0; }
  put(x, y, z, state) {
    const k = x + ',' + y + ',' + z, old = this.blocks.get(k);
    if (old !== undefined && old !== state) throw Object.assign(new Error(`layout bug: ${k} is ${old}, tried ${state}`), { overlap: true });
    this.blocks.set(k, state);
  }
}

function wire(...dirs) {
  const sides = new Set(dirs.map(dirName));
  if (sides.size === 1) sides.add(dirName([-dirs[0][0], -dirs[0][1]]));   // one connection draws as a line
  return 'redstone_wire[' + ['east', 'north', 'south', 'west'].map(s => `${s}=${sides.has(s) ? 'side' : 'none'}`).join(',') + ',power=0]';
}

// must: indexes that have to be repeaters (straight cells)
function fill(cells, d, must = []) {
  const n = cells.length;
  const straight = cells.map(c => c[2][0] === c[3][0] && c[2][1] === c[3][1]);
  if (!straight[n - 1] || must.some(i => !straight[i])) return null;
  const mustSet = new Set(must), rep = new Set([n - 1, ...must]);
  let run = 0;
  for (let i = 0; i < n - 1; i++) {
    if (mustSet.has(i)) run = 0;
    else if (straight[i] && run >= 14) { rep.add(i); run = 0; } else run += 1;   // signal fades after 15 dust
    if (run > 15) return null;
  }
  const spare = [];
  for (let i = n - 2; i >= 0; i--) if (straight[i] && !rep.has(i)) spare.push(i);
  while (4 * rep.size < d) {
    if (!spare.length) return null;
    rep.add(spare.shift());
  }
  if (rep.size > d) return null;
  const order = [...rep].sort((a, b) => a - b), delays = new Map();
  order.forEach((i, k) => delays.set(i, Math.floor(d / order.length) + (k < d % order.length ? 1 : 0)));
  return cells.map((c, i) => [...c, delays.get(i) || 0]);
}

function placePath(b, cells, y = 0) {
  for (const [x, z, din, dout, delay] of cells) {
    b.put(x, y, z, FLOOR);
    if (delay) b.put(x, y + 1, z, `repeater[delay=${delay},facing=${dirName([-dout[0], -dout[1]])},locked=false,powered=false]`);
    else b.put(x, y + 1, z, wire([-din[0], -din[1]], dout));
  }
}

// a beat block with one arm toward +z, holding up to 2 * maxArm notes; returns how far the arm reaches
function placeStep(b, x, z, notes, maxArm, tick, fire) {
  b.put(x, 0, z, FLOOR);
  b.put(x, 1, z, STEP);
  notes = [...notes].sort(noteOrder);
  if (notes.length > 2 * maxArm) throw new Error(`${notes.length} notes in one beat, but one beat holds ${2 * maxArm} with arm length ${maxArm}. Raise the arm length or thin out the MIDI.`);
  const cells = 1 + Math.ceil(notes.length / 2);       // first arm cell is a spacer, no notes
  for (let k = 1; k <= cells; k++) {
    b.put(x, 0, z + k, ARM);
    b.put(x, 1, z + k, wire([0, -1]));
  }
  notes.forEach(([inst, note], i) => {
    const az = z + 2 + Math.floor(i / 2), nx = x + (i % 2 === 0 ? 1 : -1);
    b.put(nx, 0, az, `note_block[instrument=${inst},note=${note},powered=false]`);
    b.fire.set(nx + ',0,' + az, fire);
    b.stepOf.set(nx + ',0,' + az, tick);
    b.put(nx, -1, az, INST_BLOCK[inst] || INSTR[inst].block);
    if (INSTR[inst].falls) b.put(nx, -2, az, FLOOR);
  });
  return cells;
}

const RING_MIN = 14;      // redstone ticks: shortest section a ring can repeat (the stop needs this much room)

// Sections played two or more times back to back (same as ../midi2nb.py find_repeats). steps: Map(redstone tick ->
// notes). A copy may be up to tol ticks off per beat: it is moved onto the exact repeat. Returns [steps with copies
// moved, Map(first tick -> loop {beats, k, P, next}), beats moved]. The loop starts after the section's longest gap.
function findRepeats(steps, tol = 0, minGain = 6, maxBeats = 32) {
  const ticks = [...steps.keys()].sort((a, b) => a - b), n = ticks.length;
  const key = ticks.map(t => steps.get(t).map(([i, nt]) => i + '|' + nt).sort().join(','));
  const size = ticks.map(t => new Set(steps.get(t).map(([i, nt]) => i + '|' + nt)).size);
  const moved = new Map(), loops = new Map();
  let i = 0;
  while (i < n) {
    let best = null;
    for (let m = 1; m <= Math.min(maxBeats, Math.floor((n - i) / 2)); m++) {
      const P = ticks[i + m] - ticks[i];
      if (P < RING_MIN) continue;
      let k = 1;
      const same = c => { for (let r = 0; r < m; r++) if (key[i + c * m + r] !== key[i + r] || Math.abs(ticks[i + c * m + r] - ticks[i + r] - c * P) > tol) return false; return true; };
      while (i + (k + 1) * m <= n && same(k)) k++;
      if (k < 2 || i + k * m >= n) continue;               // a ring needs a beat after it
      const gaps = [P - (ticks[i + m - 1] - ticks[i])];
      for (let r = 1; r < m; r++) gaps.push(ticks[i + r] - ticks[i + r - 1]);
      let r = 0;
      for (let q = 1; q < m; q++) if (gaps[q] > gaps[r]) r = q;   // seam after the longest gap
      const copies = r === 0 ? k : k - 1;
      let notes = 0;
      for (let q = 0; q < m; q++) notes += size[i + q];
      const gain = (copies - 1) * notes;
      if (copies >= 2 && gain >= minGain && (!best || gain > best[0])) best = [gain, m, k, P, r, copies];
    }
    if (!best) { i++; continue; }
    const [, m, k, P, r, copies] = best;
    const nw = [];
    for (let q = 0; q < k * m; q++) nw.push(q < m ? ticks[i + q] : ticks[i + q % m] + Math.floor(q / m) * P);
    if (nw.some((v, q) => q && v <= nw[q - 1]) || (i + k * m < n && nw.at(-1) >= ticks[i + k * m])) { i++; continue; }
    for (let q = 0; q < k * m; q++) moved.set(ticks[i + q], nw[q]);
    loops.set(nw[r], { beats: nw.slice(r, r + m), k: copies, P, next: r === 0 ? ticks[i + k * m] : nw[r + copies * m] });
    i += k * m;
  }
  const out = new Map([...steps].map(([t, v]) => [moved.has(t) ? moved.get(t) : t, v]));
  let count = 0;
  for (const [a2, b2] of moved) if (a2 !== b2) count++;
  return [out, loops, count];
}

// A repeated section built as a ring that plays loop.k times (same as ../midi2nb.py place_ring): path -> S (dust) ->
// repeater -> J (dust) -> gate -> first half of the beats -> up the right column -> second half back along the top,
// arms outward -> down the left column into J. The bypass leaves S, goes round outside and carries the song on;
// two branches of it (one 4 ticks later) join into a wire back under the ring that locks the gate from below with a
// 14-tick pulse, just as lap k+1 would start. Returns the new layout state, or null if it can't be built here.
function placeRing(b, x, z, dx, prev, prefix, loop, steps, maxArm) {
  const { beats, k, P, next: nxt } = loop, nbeat = beats.length;
  if (nbeat < 2) return null;
  const T1 = beats[0], ts = T1 - 3;                     // S; injection repeater, gate, beat feed: 1 tick each
  if (ts - prev < 1) return null;
  let nb = Math.ceil(nbeat / 2);
  for (let q = nb + 1; q < nbeat; q++) if (beats[q] - beats[q - 1] > beats[nb] - beats[nb - 1]) nb = q;
  const t = new Build();
  const straight = (x0, zz, d, n, from = 1) => { const c = []; for (let i = from; i < from + n; i++) c.push([x0 + d * i, zz, [d, 0], [d, 0]]); return c; };
  const m = Math.max(2, Math.ceil((ts - prev) / 4));
  const pre = fill([...prefix, ...straight(x, z, dx, m)], ts - prev);
  if (pre === null) return null;
  placePath(t, pre);
  const xs = x + dx * (m + 1), xj = xs + 2 * dx, rp = (f, dl = 1) => `repeater[delay=${dl},facing=${f},locked=false,powered=false]`;
  t.put(xs, 0, z, FLOOR); t.put(xs, 1, z, wire([-dx, 0], [dx, 0], [0, 1]));              // S
  t.put(xs + dx, 0, z, FLOOR); t.put(xs + dx, 1, z, rp(dirName([-dx, 0])));
  t.put(xj, 0, z, FLOOR); t.put(xj, 1, z, wire([-dx, 0], [dx, 0], [0, 1]));              // J
  t.put(xj + dx, 0, z, FLOOR); t.put(xj + dx, 1, z, rp(dirName([-dx, 0])));             // the gate
  const beat = (bx, zz, tick) => {
    const before = new Set(t.fire.keys());
    const r = placeStep(t, bx, zz, steps.get(tick), maxArm, tick, 2 * tick);
    for (const p of t.fire.keys()) if (!before.has(p)) t.repeat.set(p, [2 * P, k]);
    return r;
  };
  let bx = xj + dx, reach = 0, cur = T1 - 1;
  for (let q = 0; q < nb; q++) {
    const d = beats[q] - cur, mm = q === 0 ? 1 : Math.max(2, Math.ceil(d / 4));
    const seg = fill(straight(bx, z, dx, mm), d);
    if (seg === null) return null;
    placePath(t, seg);
    bx += dx * (mm + 1);
    reach = Math.max(reach, beat(bx, z, beats[q]));
    cur = beats[q];
  }
  const zt = z + Math.max(reach + 2, 4), xc = bx + 4 * dx;
  const up = [...straight(bx, z, dx, 3), [xc, z, [dx, 0], [0, 1]]];
  for (let zz = z + 1; zz < zt; zz++) up.push([xc, zz, [0, 1], [0, 1]]);
  up.push([xc, zt, [0, 1], [-dx, 0]], [xc - dx, zt, [-dx, 0], [-dx, 0]], [xc - 2 * dx, zt, [-dx, 0], [-dx, 0]]);
  let seg = fill(up, beats[nb] - cur);
  if (seg === null) return null;
  placePath(t, seg);
  let tx = xc - 3 * dx, top = beat(tx, zt, beats[nb]);
  cur = beats[nb];
  for (let q = nb + 1; q < nbeat; q++) {
    const d = beats[q] - cur, mm = Math.max(2, Math.ceil(d / 4));
    seg = fill(straight(tx, zt, -dx, mm), d);
    if (seg === null) return null;
    placePath(t, seg);
    tx -= dx * (mm + 1);
    top = Math.max(top, beat(tx, zt, beats[q]));
    cur = beats[q];
  }
  if (dx * (tx - xj) < 3) return null;
  const down = [];
  for (let xx = tx - dx; xx !== xj; xx -= dx) down.push([xx, zt, [-dx, 0], [-dx, 0]]);
  down.push([xj, zt, [-dx, 0], [0, -1]]);
  for (let zz = zt - 1; zz > z; zz--) down.push([xj, zz, [0, -1], [0, -1]]);
  const back = P - (cur - T1) - 2;                       // back into J: J -> beat 1 takes 2
  seg = back === 0 && down.length + 1 <= 15 ? down.map(c => [...c, 0]) : back > 0 ? fill(down, back) : null;   // 0: plain dust from the last beat
  if (seg === null) return null;
  placePath(t, seg);
  const xb = xc + 4 * dx, zb = zt + top + 2, A = (T1 - 2) + k * P;   // A: the pulse reaches J for lap k+1
  const under = [];
  for (let xx = xb; xx !== xj + dx; xx -= dx) under.push([xx, z - 2, [-dx, 0], [-dx, 0]]);
  under.push([xj + dx, z - 2, [-dx, 0], [0, 1]], [xj + dx, z - 1, [0, 1], [0, 1]]);   // ... and L, locking the gate
  // paths that start next to a dust junction begin with a repeater: dust after dust starts 1 weaker
  let umin = null;
  for (let u = 1; u <= 4 * under.length && umin === null; u++) if (fill(under, u, [0])) umin = u;
  if (umin === null) return null;
  const tc = Math.min(A - 3 - umin, nxt - 7), U = A - 3 - tc;   // lock window [tc+1+U, tc+15+U) = [A-2, A+12)
  const useg = fill(under, U, [0]);
  if (useg === null || tc - ts < 1) return null;
  const by = [];
  for (let zz = z + 1; zz < zb; zz++) by.push([xs, zz, [0, 1], [0, 1]]);
  by.push([xs, zb, [0, 1], [dx, 0]]);
  for (let xx = xs + dx; xx !== xb; xx += dx) by.push([xx, zb, [dx, 0], [dx, 0]]);
  by.push([xb, zb, [dx, 0], [0, -1]]);
  for (let zz = zb - 1; zz > z; zz--) by.push([xb, zz, [0, -1], [0, -1]]);
  seg = fill(by, tc - ts, [0]);
  if (seg === null) return null;
  placePath(t, seg);
  placePath(t, useg);
  t.put(xb, 0, z, FLOOR); t.put(xb, 1, z, wire([0, 1], [dx, 0]));                       // corner
  t.put(xb + dx, 0, z, FLOOR); t.put(xb + dx, 1, z, wire([-dx, 0], [dx, 0], [0, -1]));    // branch 1
  t.put(xb + 2 * dx, 0, z, FLOOR); t.put(xb + 2 * dx, 1, z, rp(dirName([-dx, 0]), 4));
  t.put(xb + 3 * dx, 0, z, FLOOR); t.put(xb + 3 * dx, 1, z, wire([-dx, 0], [dx, 0], [0, -1]));   // branch 2
  t.put(xb + 4 * dx, 0, z, FLOOR); t.put(xb + 4 * dx, 1, z, rp(dirName([-dx, 0])));     // the song carries on
  for (const [xx, zz, st] of [[xb + dx, z - 1, rp('south')], [xb + 3 * dx, z - 1, rp('south')], [xb + 3 * dx, z - 2, wire([0, 1], [-dx, 0])],
    [xb + 2 * dx, z - 2, wire([dx, 0], [-dx, 0])], [xb + dx, z - 2, wire([0, 1], [dx, 0], [-dx, 0])]]) { t.put(xx, 0, zz, FLOOR); t.put(xx, 1, zz, st); }
  if (!(A - P + 11 <= tc + 1 + U && A >= tc + 3 + U && A + 10 <= tc + 13 + U)) throw new Error('layout bug: ring lock timing');
  const mm = Math.max(2, Math.ceil((nxt - tc - 5) / 4));
  if (fill(straight(xb, z, dx, mm, 5), nxt - tc - 5) === null) return null;   // the song could not carry on
  for (const [kk, st] of t.blocks) if (b.blocks.has(kk) && b.blocks.get(kk) !== st) return null;
  for (const [kk, st] of t.blocks) { const [px, py, pz] = kk.split(',').map(Number); b.put(px, py, pz, st); }
  for (const [kk, v] of t.fire) b.fire.set(kk, v);
  for (const [kk, v] of t.stepOf) b.stepOf.set(kk, v);
  for (const [kk, v] of t.repeat) b.repeat.set(kk, v);
  return { x: xb + 4 * dx, prev: tc + 5, prefix: [], reach: zb - z };
}

// One snake. steps: Map(redstone tick -> [[inst, note], ...]). The start block is powered at redstone tick `start`.
// loops: Map(first tick -> loop) from findRepeats, built as rings.
function layout(steps, row = 32, maxArm = 7, start = null, button = true, loops = new Map()) {
  if (!steps.size) throw new Error('no notes found in the MIDI file.');
  const b = new Build();
  let reach = 0;                                     // how far the current row's arms reach toward +z
  b.put(0, 0, 0, FLOOR); b.put(0, 1, 0, START);
  if (button) b.put(0, 2, 0, 'stone_button[face=floor,facing=east,powered=false]');
  let x = 0, z = 0, dx = 1, rowX0 = 0, cum = 0, prefix = [];
  const skip = new Set();                            // ticks a ring plays
  const ticks = [...steps.keys()].sort((a, c) => a - c);
  let prev = start === null ? ticks[0] - 1 : start;
  for (const tick of ticks) {
    if (skip.has(tick)) continue;
    if (loops.has(tick) && Math.abs(x - rowX0) < row) {
      const lp = loops.get(tick), got = placeRing(b, x, z, dx, prev, prefix, lp, steps, maxArm);
      if (got) {
        for (const t of lp.beats) for (let j = 0; j < lp.k; j++) skip.add(t + j * lp.P);
        ({ x, prev, prefix } = got);
        cum = prev;
        reach = Math.max(reach, got.reach);
        b.rings.push([lp.k, lp.beats.reduce((n, t) => n + new Set(steps.get(t).map(([i, nt]) => i + '|' + nt)).size, 0)]);
        continue;
      }
    }
    const d = tick - prev;
    prev = tick;
    let path = null;
    if (Math.abs(x - rowX0) >= row) {                // time to turn
      path = fill([...prefix, ...turnCells(x, z, dx, 3, reach + 4)[0]], d);   // 3 empty blocks past the row's widest arm
      if (path) { z += reach + 4; reach = 0; dx = -dx; rowX0 = x; }
      else if (Math.abs(x - rowX0) > 4 * row) throw new Error(`no pause of 0.2 s or more to turn the snake about ${(tick / 10).toFixed(1)} s in. Try a longer row.`);
    }
    if (!path) {
      const m = Math.max(2, Math.ceil(d / 4)), cells = [...prefix];
      for (let i = 1; i <= m; i++) cells.push([x + dx * i, z, [dx, 0], [dx, 0]]);
      path = fill(cells, d);
      x += dx * (m + 1);
    }
    prefix = [];
    placePath(b, path);
    for (const c of path) cum += c[4];
    reach = Math.max(reach, placeStep(b, x, z, steps.get(tick), maxArm, tick, 2 * cum));
  }
  b.end = [x, z, dx, 2 * cum];                       // last beat block and when it is powered, for the loop
  return b;
}

const SWAP_DIR = { east: 'west', west: 'east', north: 'south', south: 'north' };
// odd-delay starter (see ../midi2nb.py gadget): input is the powered block at (ox,1,oz); it powers (ox-2,1,oz-6),
// or (ox-2,1,oz+6) when flipped to extend toward +z
function gadget(b, ox = 0, oz = 0, flip = false) {
  const put = (x, y, z, state) => {
    if (flip) state = state.replace(/facing=(north|south)/, (_, d) => 'facing=' + SWAP_DIR[d]);
    b.put(ox + x, y, oz + (flip ? -z : z), state);
  };
  for (const [x, z] of [[-1, 0], [-2, 0], [-2, -1], [-2, -2], [-2, -3], [-2, -4], [-2, -5], [0, -1], [0, -2], [0, -3], [0, -4], [-1, -5]]) put(x, 0, z, FLOOR);
  put(-1, 1, 0, 'repeater[delay=2,facing=east,locked=false,powered=false]');
  put(-2, 1, 0, 'sticky_piston[facing=north,extended=false]');
  put(-2, 1, -1, 'oak_log[axis=y]');
  put(-2, 1, -3, 'oak_leaves[distance=7,persistent=true,waterlogged=false]');
  put(-2, 1, -4, 'observer[facing=south,powered=false]');
  put(-2, 1, -5, 'repeater[delay=1,facing=south,locked=true,powered=false]');
  for (const z of [-1, -2, -3]) put(0, 1, z, 'redstone_wire[east=none,north=side,south=side,west=none,power=0]');
  put(0, 1, -4, 'stone');
  put(0, 1, -5, 'redstone_wall_torch[facing=north,lit=true]');
  put(-1, 1, -5, 'repeater[delay=1,facing=east,locked=false,powered=true]');
}

const GADGET_GT = 11, PAIR_OFFSET = 18;   // PAIR_OFFSET: 20 Hz snake's first note, game ticks after the press
const notesOf = m => [...m.values()].map(([i, n]) => [i, n]);

// steps keyed by ticks of 1/hz s -> a Build whose note blocks all play at the right time
// loop: add a lever that makes the song start again after its last note
// compact: build sections played back to back as rings (one snake only, so 10 Hz or no odd-tick notes)
function buildSong(steps, hz = 20, row = 32, maxArm = 7, loop = false, compact = false) {
  if (!steps.size) throw new Error('no notes found in the MIDI file.');
  const t0 = Math.min(...steps.keys()), scale = 20 / hz;
  const rel = new Map([...steps].map(([t, v]) => [(t - t0) * scale, notesOf(v)]));
  const odd = [...rel].filter(([g]) => g % 2), even = [...rel].filter(([g]) => !(g % 2));
  if (!odd.length) {
    let lsteps = new Map([...rel].map(([g, v]) => [Math.floor(g / 2) + 1, v])), loops = new Map(), nudged = 0;
    if (compact) [lsteps, loops, nudged] = findRepeats(lsteps, hz === 10 ? 1 : 0);   // a copy may be 1 song tick off (10 Hz)
    const b = layout(lsteps, row, maxArm, 0, true, loops);
    b.nudged = nudged;
    for (const [p, k] of b.stepOf) b.noteGt.set(p, (k - 1) * 2);
    if (loop) addLoop(b, maxArm);
    return b;
  }
  const A = new Map(even.map(([g, v]) => [(PAIR_OFFSET + g) / 2, v]));
  const B = new Map(odd.map(([g, v]) => [(PAIR_OFFSET + g - GADGET_GT) / 2, v]));
  // rebuild with the row widths the last layout really had until every gap is 3 (same as ../midi2nb.py)
  let guess = {}, best = null;
  for (let tries = 0; tries < 8; tries++) {
    let b;
    try { b = pairLayout(A, B, row, maxArm, guess); } catch (e) {
      if (e.overlap) { guess = Object.fromEntries(Object.entries(guess).map(([r, v]) => [r, v + 1])); continue; }
      if (!best) throw e;
      break;
    }
    const slack = Object.entries(b.guessed).map(([r, v]) => v - (b.reach[r] || 0)), total = slack.reduce((p, q) => p + q, 0);
    if (slack.every(g => g >= 0) && (!best || total < best[0])) best = [total, b];
    if (best && best[0] === 0) break;
    guess = Object.fromEntries(Object.keys(b.guessed).map(r => [r, b.reach[r] || 0]));
  }
  const b = best[1];
  if (loop) addLoop(b, maxArm);
  return b;
}

// s straight cells after the beat at (x, z), a turn column `length` long toward +z, then 3 cells back
function turnCells(x, z, dx, s, length) {
  const xc = x + dx * (s + 1), cells = [];
  for (let i = 1; i <= s; i++) cells.push([x + dx * i, z, [dx, 0], [dx, 0]]);
  cells.push([xc, z, [dx, 0], [0, 1]]);
  for (let i = 1; i < length; i++) cells.push([xc, z + i, [0, 1], [0, 1]]);
  cells.push([xc, z + length, [0, 1], [-dx, 0]]);
  for (const i of [1, 2, 3]) cells.push([xc - dx * i, z + length, [-dx, 0], [-dx, 0]]);
  return [cells, xc];
}

// 20 Hz snake: two snakes side by side (same as ../midi2nb.py pair_layout). At each turn the snake on the outside
// (top row of the pair) bends around the inside one, so it may only turn once that one has. Every row's arms point
// to +z and the next row starts 3 empty blocks past them; guess = {row: reach} for rows still filling up then.
function pairLayout(even, odd, row = 32, maxArm = 7, guess = {}) {
  const b = new Build();
  const widest = Math.max(...[...even.values(), ...odd.values()].map(v => 1 + Math.ceil(v.length / 2)));
  const lanes = [
    { steps: even, x: 0, z: 0, dx: 1, row: 0, rowX0: 0, prev: 0, cum: 0, lead: [], gt0: 0, col: {}, done: !even.size },
    { steps: odd, x: -2, z: 0, dx: 1, row: 1, rowX0: -2, prev: 0, cum: 0, lead: [], gt0: GADGET_GT, col: {}, done: !odd.size }];
  const zr = { 0: 0 }, owner = { 0: 0, 1: 1 };
  b.reach = {}; b.guessed = {};
  const reach = r => {                                        // how far row r's arms reach, exact once it is finished
    const lane = lanes[owner[r]];
    if (lane.done || lane.row !== r) return b.reach[r] || 0;
    return (b.guessed[r] = guess[r] ?? widest);
  };
  b.put(0, 0, 0, FLOOR); b.put(0, 1, 0, START);
  b.put(0, 2, 0, 'stone_button[face=floor,facing=east,powered=false]');
  gadget(b, 0, 0, true);                                      // powers (-2, 1, 6)
  b.put(-2, 0, 6, FLOOR); b.put(-2, 1, 6, START);
  zr[1] = Math.max(reach(0) + 4, 7);                          // clear of the starter
  lanes[1].z = zr[1];
  for (let z = 7; z < zr[1]; z++) lanes[1].lead.push([-2, z, [0, 1], [0, 1]]);
  lanes[1].lead.push([-2, zr[1], [0, 1], [1, 0]]);
  const events = [];
  lanes.forEach((L, i) => { for (const t of L.steps.keys()) events.push([L.gt0 + 2 * t, i, t]); });
  events.sort((p, q) => p[0] - q[0] || p[1] - q[1] || p[2] - q[2]);
  const left = lanes.map(L => L.steps.size), lane = new Map();
  for (const [, i, tick] of events) {
    const L = lanes[i], M = lanes[1 - i];
    let { x, z, dx } = L, path = null;
    const d = tick - L.prev;
    L.prev = tick;
    if (L.lead.length) {                                      // first beat of snake B
      let m = Math.max(2, Math.ceil(d / 4));
      const straight = n => { const c = []; for (let k = 1; k <= n; k++) c.push([x + dx * k, z, [dx, 0], [dx, 0]]); return c; };
      while ((path = fill([...L.lead, ...straight(m)], d)) === null) if (++m > d + 64) throw new Error('layout bug: could not start the second snake.');
      L.lead = [];
      x += dx * (m + 1);
    } else if (Math.abs(x - L.rowX0) >= row) {               // time to turn
      const k = Math.floor(L.row / 2), outer = L.row % 2 === 0, mk = Math.floor(M.row / 2);
      let lim = null, rows = outer ? 3 : 1;
      if (M.done && mk < k) rows = 1;                         // the other snake ended behind: nothing to go around
      else if (outer && mk > k) lim = M.col[k] + 3 * dx;      // go around the inside snake's turn
      else if (outer && M.done) { lim = M.front + 3 * dx; rows = 2; }   // go around where the inside snake ended
      const wait = outer && !M.done && mk <= k;
      if (!wait) {
        const nr = L.row + rows, zn = zr[nr - 1] + reach(nr - 1) + 4;
        const [cells, xc] = turnCells(x, z, dx, lim === null ? 3 : Math.max(3, dx * (lim - x) - 1), zn - z);
        path = fill(cells, d);
        if (path) { L.col[k] = xc; L.row = nr; zr[nr] = zn; owner[nr] = i; z = zn; x = xc - 4 * dx; dx = -dx; L.rowX0 = x; }
      }
      if (!path && Math.abs(x - L.rowX0) > 4 * row) throw new Error(`no pause long enough to turn the snakes about ${((L.gt0 + 2 * tick - PAIR_OFFSET) / 20).toFixed(1)} s in. Try a longer row.`);
    }
    if (!path) {
      const m = Math.max(2, Math.ceil(d / 4)), cells = [];
      for (let k = 1; k <= m; k++) cells.push([x + dx * k, z, [dx, 0], [dx, 0]]);
      path = fill(cells, d);
      x += dx * (m + 1);
    }
    placePath(b, path);
    for (const c of path) L.cum += c[4];
    const before = new Set(b.fire.keys());
    const arm = placeStep(b, x, z, L.steps.get(tick), maxArm, tick, L.gt0 + 2 * L.cum);
    b.reach[L.row] = Math.max(b.reach[L.row] || 0, arm);
    for (const p of b.fire.keys()) if (!before.has(p)) lane.set(p, i);
    Object.assign(L, { x, z, dx, front: x + dx });
    L.done = --left[i] === 0;
  }
  for (const [p, t] of b.stepOf) b.noteGt.set(p, lanes[lane.get(p)].gt0 + 2 * t - PAIR_OFFSET);
  // the loop wire leaves from the snake on the later row: nothing lies ahead of it on its row
  const [A, B] = lanes, src = B.steps.size && Math.floor(B.row / 2) > Math.floor(A.row / 2) ? B : A;
  b.end = [src.x, src.z, src.dx, src.gt0 + 2 * src.cum];
  return b;
}

const LOOP_GAP = 20;       // game ticks of silence between the last note and the next round's first note (at least)

// A wire from the last beat block around the outside of the build back into the start block, through a repeater
// that a lever unlocks (lever off: the song plays once). Same as ../midi2nb.py add_loop. Sets b.loopPeriod.
function addLoop(b, maxArm) {
  const [x, z, dx, tEnd] = b.end;
  const [mn, size] = bounds(b);
  const edge = dx === 1 ? mn[0] + size[0] + 2 : Math.min(mn[0], -3) - 3, zt = Math.min(mn[2], -2) - 3;
  const pos = [[x, z]];
  for (const [px, pz] of [[edge, z], [edge, zt], [0, zt], [0, -3]]) {
    while (pos.at(-1)[0] !== px || pos.at(-1)[1] !== pz) {
      const [cx, cz] = pos.at(-1);
      pos.push([cx + Math.sign(px - cx), cz + Math.sign(pz - cz)]);
    }
  }
  pos.push([0, -2]);                                 // the lever's gate
  const cells = pos.slice(1, -1).map(([cx, cz], i) => [cx, cz, [cx - pos[i][0], cz - pos[i][1]], [pos[i + 2][0] - cx, pos[i + 2][1] - cz]]);
  const fires = [...b.fire.values()], first = Math.min(...fires);
  const last = Math.max(...[...b.fire].map(([p, f]) => f + (b.repeat.has(p) ? b.repeat.get(p)[0] * (b.repeat.get(p)[1] - 1) : 0)));
  // the start block is powered again tEnd + 2*d + 4 game ticks after the first time (gate and feed: 2 each)
  let d = Math.max(1, Math.ceil((last + LOOP_GAP - first - tEnd - 4) / 2)), path;
  while ((path = fill(cells, d)) === null) if (++d > 4 * cells.length) throw new Error('could not time the loop wire.');
  placePath(b, path);
  b.loopPeriod = tEnd + 2 * d + 4;
  b.put(0, 0, -2, FLOOR); b.put(0, 1, -2, 'repeater[delay=1,facing=north,locked=true,powered=false]');
  b.put(0, 0, -1, FLOOR); b.put(0, 1, -1, 'repeater[delay=1,facing=north,locked=false,powered=false]');
  b.put(-1, 0, -2, FLOOR); b.put(-1, 1, -2, 'repeater[delay=1,facing=west,locked=false,powered=true]');
  b.put(-2, 1, -2, 'redstone_wall_torch[facing=east,lit=true]');
  b.put(-3, 0, -2, FLOOR); b.put(-3, 1, -2, START);
  b.put(-3, 2, -2, 'lever[face=floor,facing=north,powered=false]');
}


// ---------- straight out-and-back track with a minecart (same as ../midi2nb.py build_track) ----------
// Measured in a real 26.3 server: 0.4 blocks per game tick from tick 13, ~3 ticks for the U-turn, same speed back.
const CART_START = [0.5, 0.5, 0.52, 0.5992, 0.7352, 0.9258, 1.1688, 1.462, 1.7436, 2.0138, 2.2733, 2.5823, 2.939, 3.339];
const TRACK_OFFSET = 24, TRACK_MAX_LANES = 24;

// [x, side] of the cart tau game ticks after the button; side -1 = going out, +1 = coming back
function cartPos(tau, L) {
  const tOut = 13 + Math.floor((L - 2) * 5 / 2);
  if (tau <= 13) return [CART_START[Math.max(tau, 0)], -1];
  if (tau <= tOut) return [3.339 + 0.4 * (tau - 13), -1];
  const tBack = tOut + 3;
  if (tau < tBack + 2) return [L + 1.4, tau >= tBack ? 1 : -1];
  return [L + 1.7652 - 0.4 * (tau - tBack), 1];
}

function placeArmStep(b, x, z, notes, side, fire, tick, y = 0) {
  b.put(x, y, z, FLOOR);
  b.put(x, y + 1, z, STEP);
  notes = [...notes].sort(noteOrder);
  for (let k = 1; k < 2 + Math.ceil(notes.length / 2); k++) {
    b.put(x, y, z + side * k, ARM);
    b.put(x, y + 1, z + side * k, wire([0, -side]));
  }
  notes.forEach(([inst, note], i) => {
    const az = z + side * (2 + Math.floor(i / 2)), nx = x + (i % 2 === 0 ? 1 : -1);
    b.put(nx, y, az, `note_block[instrument=${inst},note=${note},powered=false]`);
    b.fire.set(nx + ',' + y + ',' + az, fire);
    b.stepOf.set(nx + ',' + y + ',' + az, tick);
    b.put(nx, y - 1, az, INST_BLOCK[inst] || INSTR[inst].block);
    if (INSTR[inst].falls) b.put(nx, y - 2, az, FLOOR);
  });
}

const LEVEL = 4, PER_LEVEL = 2;                          // track: blocks between stacked levels, lanes per level

// where a feeder runs (same as ../midi2nb.py stack_points): taps[t] = z of each lane on level t. Level t runs -z in
// column ca (t even) or +z in column cb, next to it (t odd), and stops at its last lane, unless it climbs a staircase
// to the next level: then it stops where the stairs land just past every lane of that level
function stackPoints(start, taps, ca, cb) {
  const pts = [start], n = taps.length;
  let [, y, z] = start;
  for (let t = 0; t < n; t++) {
    const down = t % 2 === 0, [col, other, dz] = down ? [ca, cb, -1] : [cb, ca, 1];
    const end = down ? (t === n - 1 ? Math.min(...taps[t]) : Math.min(Math.min(...taps[t]), Math.min(...taps[t + 1]) + LEVEL - 1))
      : (t === n - 1 ? Math.max(...taps[t]) : Math.max(Math.max(...taps[t]), Math.max(...taps[t + 1]) - LEVEL + 1));
    while (z !== end) { z += dz; pts.push([col, y, z]); }
    if (t === n - 1) break;
    for (let i = 0; i < LEVEL; i++) { y++; z += dz; pts.push([col, y, z]); }
    pts.push([other, y, z]);
  }
  return pts;
}

// dust with connections [[dx, dz], 'side' | 'up'], one connection draws as a straight line through
function wire3(conns) {
  const sides = new Map(conns.map(([d, v]) => [dirName(d), v]));
  if (sides.size === 1) { const d = conns[0][0], o = dirName([-d[0], -d[1]]); if (!sides.has(o)) sides.set(o, 'side'); }
  return 'redstone_wire[' + ['east', 'north', 'south', 'west'].map(n => `${n}=${sides.get(n) || 'none'}`).join(',') + ',power=0]';
}

// dust along 3D pts (may climb), a 1-tick repeater whenever the signal would fade (flat straight non-tap cells only);
// taps: Map('x,y,z' -> side the lane leaves by); returns Map(tap -> redstone ticks after the source is powered)
// dust cells that touch without being path neighbours join in Minecraft, so the signal skips the stretch between
// them: leave it out unless a lane taps it (cut_shortcuts)
function cutShortcuts(b, pts, taps) {
  const key = p => p.join(',');
  for (;;) {
    const where = new Map(pts.map((p, i) => [key(p), i]));
    const solid = new Set([...pts.map(([x, y, z]) => key([x, y - 1, z])), ...b.blocks.keys()]);
    let best = null;
    pts.forEach(([x, y, z], i) => {
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (const dy of [0, 1]) {
        const j = where.get(key([x + dx, y + dy, z + dz]));
        if (j === undefined || Math.abs(i - j) === 1) continue;
        if (dy && (solid.has(key([x, y + 1, z])) || where.has(key([x, y + 1, z])))) continue;
        const lo = Math.min(i, j), hi = Math.max(i, j);
        if (pts.slice(lo + 1, hi).some(q => taps.has(key(q)))) continue;
        if (!best || hi - lo > best[1] - best[0]) best = [lo, hi];
      }
    });
    if (!best) return pts;
    pts = [...pts.slice(0, best[0] + 1), ...pts.slice(best[1])];
  }
}

function placeStackFeeder(b, pts, din, taps) {
  pts = cutShortcuts(b, pts, taps);
  const n = pts.length, key = p => p.join(',');
  const d = pts.map((p, i) => i < n - 1 ? [pts[i + 1][0] - p[0], pts[i + 1][2] - p[2]] : null);
  const dirin = [din, ...d.slice(0, -1)], same = (u, v) => u && v && u[0] === v[0] && u[1] === v[1];
  const ok = pts.map((p, i) => 0 < i && i < n - 1 && pts[i - 1][1] === p[1] && p[1] === pts[i + 1][1] && same(dirin[i], d[i]) && !taps.has(key(p)));
  // dust cells that touch without being path neighbours join in Minecraft: no repeater on or between them
  const where = new Map(pts.map((p, i) => [key(p), i]));
  const solid = new Set([...pts.map(([x, y, z]) => key([x, y - 1, z])), ...b.blocks.keys()]);
  const extra = pts.map(() => []);
  pts.forEach(([x, y, z], i) => {
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (const dy of [0, 1]) {
      const j = where.get(key([x + dx, y + dy, z + dz]));
      if (j === undefined || Math.abs(i - j) === 1) continue;
      if (dy && (solid.has(key([x, y + 1, z])) || where.has(key([x, y + 1, z])))) continue;
      extra[i].push([[dx, dz], dy ? 'up' : 'side']);
      extra[j].push([[-dx, -dz], 'side']);
      for (let k = Math.min(i, j); k <= Math.max(i, j); k++) ok[k] = false;
    }
  });
  const nxt = new Array(n).fill(n);
  for (let i = n - 1, j = n; i >= 0; i--) { nxt[i] = j; if (ok[i]) j = i; }
  let run = 0, delay = 0;
  const out = new Map();
  pts.forEach(([x, y, z], i) => {
    b.put(x, y - 1, z, FLOOR);
    if (ok[i] && run + nxt[i] - i >= 15) {
      b.put(x, y, z, `repeater[delay=1,facing=${dirName([-d[i][0], -d[i][1]])},locked=false,powered=false]`);
      run = 0; delay++;
      return;
    }
    if (++run > 15) throw new Error('layout bug: a feeder fades out');
    const conns = [[[-dirin[i][0], -dirin[i][1]], 'side']];
    if (d[i]) conns.push([d[i], pts[i + 1][1] > y ? 'up' : 'side']);
    if (taps.has(key([x, y, z]))) { conns.push([taps.get(key([x, y, z])), 'side']); out.set(key([x, y, z]), delay); }
    for (const [dd, v] of extra[i]) if (!conns.some(c => same(c[0], dd))) conns.push([dd, v]);
    b.put(x, y, z, wire3(conns));
  });
  return out;
}

function fillFrom(cells, d) {                           // fill(), but the first cell must be a repeater
  if (!cells.length || cells[0][2][0] !== cells[0][3][0] || cells[0][2][1] !== cells[0][3][1]) return null;
  for (const first of [1, 2, 3, 4]) {
    const rest = cells.length > 1 ? fill(cells.slice(1), d - first) : (d === first ? [] : null);
    if (rest !== null) return [[...cells[0], first], ...rest];
  }
  return null;
}

// lanes on high levels have long feeders: if one can't reach its first beat in time, the first note plays 0.2 s
// later and the build is tried again (b.track.offset: game ticks from the button to the first note)
function buildTrack(steps, hz = 20, maxArm = 4) {
  if (!steps.size) throw new Error('no notes found in the MIDI file.');
  for (let offset = TRACK_OFFSET; offset < TRACK_OFFSET + 200; offset += 4) {
    try { return trackAt(steps, hz, maxArm, offset); } catch (e) { if (!String(e.message).startsWith('layout bug')) throw e; }
  }
  throw new Error("layout bug: the track's feeders could not reach the first notes.");
}

function trackAt(steps, hz, maxArm, offset) {
  const t0 = Math.min(...steps.keys()), scale = 20 / hz, cap = 2 * maxArm;
  const beats = [];
  for (const t of [...steps.keys()].sort((a, c) => a - c)) {
    const tau = offset + (t - t0) * scale, notes = notesOf(steps.get(t)).sort(noteOrder);
    for (let i = 0; i < notes.length; i += cap) beats.push([tau, tau % 2, notes.slice(i, i + cap)]);
  }
  const last = beats.at(-1)[0];
  let L = Math.max(8, Math.ceil((0.4 * last - 2.1652) / 2) + 2);
  L += L % 2;
  const sp = maxArm + 5, turnX = k => L + 3 + 2 * k;        // widest lane pitch while dealing out beats
  // lanes stack in levels of PER_LEVEL: even lanes fill the lowest levels, odd lanes the ones above them.
  // Z[k] / ZB[k]: |z| of lane k's line going out / coming back on its own level (null while dealing: widest pitch)
  let dealE = null, Z = null, ZB = null;
  const slot = k => (dealE === null || k < dealE ? k : k - dealE) % PER_LEVEL;
  const zl = k => Z === null ? 3 + slot(k) * sp : Z[k];
  const spot = tau => { const [x, side] = cartPos(tau, L); return [Math.min(Math.max(Math.trunc(x), 1), L - 1), side]; };
  const range = (a, b2, st) => { const r = []; for (let v = a; st > 0 ? v < b2 : v > b2; v += st) r.push(v); return r; };
  const path = (lane, k, x, side) => {
    const z = zl(k), zb = Z === null ? z : ZB[k], lx = lane.x, ls = lane.side;
    if (ls === side) {
      if (side < 0) return x - lx < 3 ? null : range(lx + 1, x, 1).map(xx => [xx, -z, [1, 0], [1, 0]]);
      return lx - x < 3 ? null : range(lx - 1, x, -1).map(xx => [xx, zb, [-1, 0], [-1, 0]]);
    }
    if (ls < 0 && side > 0) {
      const tx = turnX(k), cells = range(lx + 1, tx, 1).map(xx => [xx, -z, [1, 0], [1, 0]]);
      cells.push([tx, -z, [1, 0], [0, 1]]);
      for (const zz of range(-z + 1, zb, 1)) cells.push([tx, zz, [0, 1], [0, 1]]);
      cells.push([tx, zb, [0, 1], [-1, 0]]);
      for (const xx of range(tx - 1, x, -1)) cells.push([xx, zb, [-1, 0], [-1, 0]]);
      return cells;
    }
    return null;
  };
  const lanes = [[], []];
  for (const parity of [0, 1]) {
    const k0 = parity ? lanes[0].length : 0, group = lanes[parity];
    for (const [tau, p, notes] of beats) {
      if (p !== parity) continue;
      const [x, side] = spot(tau);
      let chosen = null;
      for (let j = 0; j < group.length; j++) {
        const lane = group[j];
        if (tau - lane.tau < 2) continue;
        const cells = path(lane, k0 + j, x, side);
        if (cells !== null && fill(cells, Math.floor((tau - lane.tau) / 2)) !== null) { chosen = j; break; }
      }
      if (chosen === null) {
        if (lanes[0].length + group.length + (parity ? 0 : lanes[1].length) >= TRACK_MAX_LANES)
          throw new Error(`the song needs more than ${TRACK_MAX_LANES} lanes around ${((tau - offset) / 20).toFixed(2)} s; thin out the notes or use the snake layout.`);
        group.push({ beats: [] });
        chosen = group.length - 1;
      }
      const lane = group[chosen];
      lane.beats.push([tau, x, side, notes]);
      Object.assign(lane, { tau, x, side });
    }
    dealE = lanes[0].length;
  }
  const E = lanes[0].length, je = Math.ceil(E / PER_LEVEL);  // je: first level of the odd lanes
  const level = k => k < E ? Math.floor(k / PER_LEVEL) : je + Math.floor((k - E) / PER_LEVEL);
  const construct = () => {
  const b = new Build();
  b.put(0, 0, 0, FLOOR);                               // under the start block; the rest of the middle row stays empty
  b.put(-1, 0, -1, FLOOR); b.put(-1, 1, -1, START);
  b.put(0, 0, -1, FLOOR); b.put(0, 1, -1, 'powered_rail[shape=east_west,powered=false,waterlogged=false]');
  b.put(1, 0, -1, FLOOR); b.put(1, 1, -1, 'rail[shape=east_west,waterlogged=false]');
  b.put(0, 1, 0, START); b.put(0, 2, 0, 'stone_button[face=floor,facing=east,powered=false]');
  b.put(-1, 0, 1, FLOOR); b.put(-1, 1, 1, START);
  for (const x of [0, 1]) { b.put(x, 0, 1, FLOOR); b.put(x, 1, 1, 'rail[shape=east_west,waterlogged=false]'); }
  const sources = new Set();                           // one redstone block powers 17 rails, so one under every 17th
  for (let x = 10; x < L + 9; x += 17) sources.add(Math.min(x, L));
  for (const z of [-1, 1]) for (let x = 2; x < L + 1; x++) {
    b.put(x, 0, z, sources.has(x) ? 'redstone_block' : FLOOR);
    b.put(x, 1, z, 'powered_rail[shape=east_west,powered=true,waterlogged=false]');
  }
  b.put(L + 1, 0, -1, FLOOR); b.put(L + 1, 1, -1, 'rail[shape=south_west,waterlogged=false]');
  b.put(L + 1, 0, 0, FLOOR); b.put(L + 1, 1, 0, 'rail[shape=north_south,waterlogged=false]');
  b.put(L + 1, 0, 1, FLOOR); b.put(L + 1, 1, 1, 'rail[shape=north_west,waterlogged=false]');
  b.put(-1, 0, 0, FLOOR); b.put(-1, 1, 0, 'repeater[delay=1,facing=east,locked=false,powered=false]');
  b.put(-2, 0, 0, FLOOR); b.put(-2, 1, 0, START);
  // feeders: one per parity, climbing a staircase to each of its levels; a lane starts one block +x of its tap
  const arrive = new Map(), x0 = new Map();
  const stack = (ks, start, din, ca, cb, prefix = []) => {
    const levels = [...new Set(ks.map(level))].sort((p, q) => p - q);
    const pts = [...prefix, ...stackPoints(start, levels.map(lv => ks.filter(k => level(k) === lv).map(k => -zl(k))), ca, cb)];
    const col = k => (level(k) - levels[0]) % 2 === 0 ? ca : cb, ytap = k => start[1] + LEVEL * (level(k) - levels[0]);
    const taps = new Map(ks.map(k => [[col(k), ytap(k), -zl(k)].join(','), [1, 0]]));
    const got = placeStackFeeder(b, pts, din, taps);
    for (const k of ks) { arrive.set(k, got.get([col(k), ytap(k), -zl(k)].join(','))); x0.set(k, col(k) + 1); }
  };
  if (E) {
    stack(range(0, E, 1), [-2, 1, -1], [0, -1], -2, -3);
    for (let k = 0; k < E; k++) arrive.set(k, arrive.get(k) + 1);   // G is powered one redstone tick after the button
  }
  if (lanes[1].length) {
    gadget(b, -2, 0, true);                                  // odd lanes start 11 game ticks after G
    b.put(-4, 0, 6, FLOOR); b.put(-4, 1, 6, START);          // the gadget powers this block
    // the odd lanes' first level is above the even ones: climb there in a zigzag beside the starter (flights of
    // LEVEL steps, a 3-block landing for a repeater, then back the other way in the next column)
    const prefix = [[-4, 1, 7], [-5, 1, 7], [-6, 1, 7]];
    let x = -6, y = 1, z = 7, dz = 1;
    for (let f = 0; f < je; f++) {
      for (let i = 0; i < LEVEL; i++) { y++; z += dz; prefix.push([x, y, z]); }
      for (let i = 0; i < 3; i++) { z += dz; prefix.push([x, y, z]); }
      if (f < je - 1 || x === -6) { x = -13 - x; dz = -dz; prefix.push([x, y, z]); }   // other column (end in -7, heading -z)
    }
    if (x === -6) prefix.push([-7, y, z]);                   // no climb at all: step over to column -7
    stack(range(E, E + lanes[1].length, 1), prefix.pop(), [0, 1], -7, -6, prefix);
  }
  for (const parity of [0, 1]) {
    lanes[parity].forEach((lane, j) => {
      const k = j + (parity ? E : 0), z = zl(k), y = LEVEL * level(k);
      const startGt = (parity ? 2 + GADGET_GT : 0) + 2 * arrive.get(k), xs = x0.get(k);
      let prev = { x: xs - 1, side: -1, tau: startGt }, first = true, cum = startGt;
      for (const [tau, x, side, notes] of lane.beats) {
        const cells = path(first ? { x: xs - 1, side: -1 } : prev, k, x, side);
        const filled = cells ? (first ? fillFrom(cells, Math.floor((tau - startGt) / 2)) : fill(cells, Math.floor((tau - prev.tau) / 2))) : null;
        if (filled === null) throw new Error(`layout bug: lane ${k} cannot reach the beat at tick ${tau}`);
        placePath(b, filled, y);
        for (const c of filled) cum += 2 * c[4];
        const before = new Set(b.fire.keys());
        placeArmStep(b, x, side < 0 ? -z : ZB[k], notes, side, cum, tau, y);
        for (const pos of b.fire.keys()) if (!before.has(pos)) b.noteGt.set(pos, tau - offset);
        prev = { x, side, tau }; first = false;
      }
    });
  }
  b.track = { L, lanes: E + lanes[1].length, even: E, odd: lanes[1].length, far: null, offset, levels: level(E + lanes[1].length - 1) + 1 };
  return b;
  };
  // pack the lanes of each level on each side: 3 empty blocks between a lane's outermost note block (or its line)
  // and the next lane's line on the same level
  const pack = side => {
    const tips = [...lanes[0], ...lanes[1]].map(lane => Math.max(0, ...lane.beats.filter(bt => bt[2] === side).map(bt => 1 + Math.ceil(bt[3].length / 2))));
    const out = [];
    let far = 0;
    tips.forEach((tip, k) => { out.push(k === 0 || level(k) !== level(k - 1) ? 3 : out.at(-1) + tips[k - 1] + 4); far = Math.max(far, out.at(-1) + tip); });
    return [out, far];
  };
  const [[po, farO], [pb, farB]] = [pack(-1), pack(1)], wide = Array.from({ length: TRACK_MAX_LANES }, (_, k) => 3 + slot(k) * sp);
  Z = [...po, ...wide.slice(po.length)]; ZB = [...pb, ...wide.slice(pb.length)];
  try {
    const b = construct();
    b.track.far = Math.max(farO, farB);
    return b;
  } catch (e) {
    if (!String(e.message).startsWith('layout bug')) throw e;
    Z = wide; ZB = [...wide];
    const b = construct();
    b.track.far = Math.max(...Z.slice(0, b.track.lanes)) + 1 + maxArm;
    return b;
  }
}

function bounds(build) {
  const keys = [...build.blocks.keys()].map(k => k.split(',').map(Number));
  const mn = [0, 1, 2].map(i => Math.min(...keys.map(k => k[i])));
  return [mn, [0, 1, 2].map(i => Math.max(...keys.map(k => k[i])) - mn[i] + 1)];
}

function mcfunction(build) {
  const [mn, size] = bounds(build);
  const lines = ['# MidiBlock build for Minecraft Java 26.3. Run it from a datapack function while standing where',
    `# the build's lowest corner should go. It fills ${size[0]} x ${size[1]} x ${size[2]} blocks toward +x, +y, +z.`,
    '# Builds over 65536 blocks need: /gamerule max_command_sequence_length 1000000',
    "# Redstone stops when you are farther away than the server's simulation distance, so the music stalls.",
    `# To keep it all running, run this from the same spot: /forceload add ~ ~ ~${size[0] - 1} ~${size[2] - 1}`];
  const all = [...build.blocks].map(([k, s]) => [k.split(',').map(Number), s]).sort((a, b) => a[0][1] - b[0][1]);
  for (const [[x, y, z], s] of all) lines.push(`setblock ~${x - mn[0]} ~${y - mn[1]} ~${z - mn[2]} minecraft:${s}`);
  return lines.join('\n') + '\n';
}

function materials(build) {
  const count = new Map();
  for (const s of build.blocks.values()) { const id = s.split('[')[0]; count.set(id, (count.get(id) || 0) + 1); }
  return new Map([...count].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)));
}

// ---------- Sponge schematic v3 (uncompressed NBT; gzip it to save) ----------

function nbt(build) {
  const [mn, [w, h, l]] = bounds(build);
  if (Math.max(w, h, l) > 65535) throw new Error('the build is too big for a schematic.');
  const palette = new Map([['minecraft:air', 0]]), data = [];
  for (let y = 0; y < h; y++) for (let z = 0; z < l; z++) for (let x = 0; x < w; x++) {
    const state = 'minecraft:' + (build.blocks.get((x + mn[0]) + ',' + (y + mn[1]) + ',' + (z + mn[2])) || 'air');
    if (!palette.has(state)) palette.set(state, palette.size);
    let i = palette.get(state);
    for (;;) { const byte = i & 0x7F; i >>>= 7; data.push(byte | (i ? 0x80 : 0)); if (!i) break; }
  }
  const out = [], enc = new TextEncoder();
  const u8 = v => out.push(v & 255), u16 = v => out.push((v >> 8) & 255, v & 255);
  const i32 = v => out.push((v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255);
  const str = s => { const b = enc.encode(s); u16(b.length); for (const c of b) out.push(c); };
  const tag = (type, name) => { u8(type); str(name); };
  u8(10); str(''); tag(10, 'Schematic');
  tag(3, 'Version'); i32(3);
  tag(3, 'DataVersion'); i32(DATA.data_version);
  tag(2, 'Width'); u16(w); tag(2, 'Height'); u16(h); tag(2, 'Length'); u16(l);
  tag(11, 'Offset'); i32(3); i32(0); i32(0); i32(0);
  tag(10, 'Blocks');
  tag(10, 'Palette');
  for (const [k, v] of palette) { tag(3, k); i32(v); }
  u8(0);
  tag(7, 'Data'); i32(data.length); for (const c of data) out.push(c);
  u8(0); u8(0); u8(0);
  return { bytes: new Uint8Array(out), size: [w, h, l], min: mn };
}

async function gzip(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

g.MidiBlock = { setBlocks, blocks, buildTrack, cartPos, TRACK_OFFSET, cutter, DATA, INSTR, INSTR_ORDER, parseMidi, parseNbs, parseJianpu, parseMusicXml, readNotes, budget, layout, buildSong, nbt, gzip, mcfunction, materials, fit, placePitch, autoInstrument, pyRound };
})(globalThis);
