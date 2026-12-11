// Parity check: node web/test.mjs
// Runs ../midi2nb.py (the version tested in a real 26.3 server) and core.js on the same MIDI files
// and fails unless notes, blocks and the schematic bytes are identical.
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const here = dirname(fileURLToPath(import.meta.url)), root = join(here, '..');
vm.runInThisContext(readFileSync(join(here, 'core.js'), 'utf8'));
const M = globalThis.MidiBlock;
assert.deepEqual(M.DATA, JSON.parse(readFileSync(join(root, 'nbdata.json'), 'utf8'), (k, v) => (k.startsWith('_') ? undefined : v)),
  'core.js DATA differs from nbdata.json');

const tmp = mkdtempSync(join(tmpdir(), 'midiblock-'));

// A hand-made file mido does not write itself: format 1, tempo change mid-song, running status
// (also right after a meta event), a sysex, two note-ons in one tick, and times that land on .5 ticks.
function vlq(n) { const b = [n & 127]; while ((n >>= 7)) b.unshift((n & 127) | 128); return b; }
function chunk(id, bytes) { return [...Buffer.from(id), (bytes.length >>> 24) & 255, (bytes.length >>> 16) & 255, (bytes.length >>> 8) & 255, bytes.length & 255, ...bytes]; }
const t0 = [0, 0xFF, 0x51, 3, 0x07, 0xA1, 0x20, ...vlq(960), 0xFF, 0x51, 3, 0x03, 0xD0, 0x90, 0, 0xFF, 0x2F, 0];   // 120 -> 240 bpm
const t1 = [0, 0xC0, 56, 0, 0x90, 60, 90, 0, 62, 90, ...vlq(48), 64, 90, 0, 0xFF, 0x01, 1, 65, 0, 65, 90,
  0, 0xF0, 2, 1, 0xF7, ...vlq(120), 0x90, 67, 90, ...vlq(120), 67, 0, ...vlq(600), 0x99, 36, 100, ...vlq(30), 42, 80,
  ...vlq(500), 0x90, 72, 90, 0, 0xFF, 0x2F, 0];
const hand = new Uint8Array([...chunk('MThd', [0, 1, 0, 2, 1, 0xE0]), ...chunk('MTrk', t0), ...chunk('MTrk', t1)]);
writeFileSync(join(tmp, 'hand.mid'), hand);

const py = `
import sys, json, gzip, base64, tempfile, os
sys.path.insert(0, ${JSON.stringify(root)})
import midi2nb as m, test_midi2nb as t
tmp = ${JSON.stringify(tmp)}
t.make_test_midi(os.path.join(tmp, 'song.mid'))
t.make_test_nbs(os.path.join(tmp, 'song.nbs'))
t.make_test_nbs(os.path.join(tmp, 'old.nbs'), 0)
open(os.path.join(tmp, 'song.txt'), 'w', encoding='utf-8').write(t.JIANPU)
t.make_test_musicxml(os.path.join(tmp, 'score.musicxml'))
t.make_test_musicxml(os.path.join(tmp, 'score.mxl'), True)
out = []
for name, rules, tr, row, arm, hz, sus, swap, keep, cuts, dd, lay, blk, loop, compact, level in json.loads(sys.argv[1]):
    m.set_blocks(*blk)
    try:
        steps, rep = m.read_notes(os.path.join(tmp, name), rules, tr, hz, sus, swap, keep, cuts, dd, level)
        if lay == 'track':
            b = m.build_track(steps, hz, arm)
        else:
            dropped = m.budget(steps, 2 * arm)
            if dropped: rep['dropped (beat full)'] = dropped
            b = m.build_song(steps, hz, row, arm, loop, compact)
        f = os.path.join(tmp, 'o.schem'); m.write_schem(b, f)
        key = lambda d: {f'{x},{y},{z}': v for (x, y, z), v in d.items()}
        out.append({'rep': dict(rep), 'blocks': key(b.blocks), 'fire': key(b.fire), 'gt': key(b.note_gt),
                    'mcf': m.mcfunction(b), 'mat': list(m.materials(b).items()), 'period': getattr(b, 'loop_period', None), 'repeat': key(getattr(b, 'repeat', {})), 'rings': getattr(b, 'rings', []),
                    'nbt': base64.b64encode(gzip.decompress(open(f, 'rb').read())).decode()})
    except SystemExit as e:
        out.append({'error': str(e)})
print(json.dumps(out))
`;
const cases = [                                       // name, rules, transpose, row, arm, hz, sustain, swap
  ['song.mid', {}, 0, 32, 7, 10, 0, false],             // the original behaviour
  ['song.mid', {}, 0, 32, 7, 20, 0.5, true],            // the defaults: two snakes, sustain, swapping
  ['song.mid', {}, 5, 16, 3, 20, 0.5, true],            // too dense to turn: both must refuse
  ['song.mid', {}, 7, 40, 5, 20, 0.3, true],
  ['song.mid', { ch1: 'banjo', prog57: 'bell', ch10: 'off' }, -12, 48, 13, 20, 0.5, false],
  ['song.mid', {}, 0, 32, 1, 10, 0, true],              // tiny arms: the quietest notes are dropped
  ['hand.mid', {}, 0, 32, 7, 20, 0.5, true],
  ['hand.mid', { ch10: 'cow_bell' }, 0, 8, 2, 10, 1, true],
].map(c => [...c, null, [], false]);
cases.push(                                            // cutting: keep a range, remove sections, held notes across cuts
  ['song.mid', {}, 0, 32, 7, 20, 0.5, true, [4, 30], [[10, 12], [20, 21.5]]],
  ['song.mid', {}, 0, 32, 7, 10, 0.5, true, [0, 1000], [[34.5, 36.2]]],
  ['song.mid', {}, 0, 32, 7, 20, 0.5, true, [35, 41], []],
  ['hand.mid', {}, 0, 32, 7, 20, 0.5, true, [0.2, 3], [[0.5, 0.9]]],
  ['song.mid', {}, 0, 32, 7, 20, 0.5, true, [50, 60], []],     // nothing left: both must refuse
);
for (const c of cases.slice(-5)) c.push(false);
const FOLD = { ...M.DATA.swap, harp: ['bell'] };          // the website's detected-audio table
cases.push(
  ['song.mid', {}, 0, 32, 7, 20, 0.5, FOLD, null, [], true],   // folding with doublings dropped
  ['song.mid', {}, -12, 32, 7, 10, 0, FOLD, [3, 40], [[10, 11]], true],
);
for (const c of cases) c.push('snake');
cases.push(                                            // the minecart track layout
  ['song.mid', {}, 0, 0, 4, 20, 0.5, true, null, [], false, 'track'],
  ['song.mid', {}, 0, 0, 4, 10, 0, true, null, [], false, 'track'],
  ['song.mid', {}, 5, 0, 2, 20, 0.5, FOLD, [3, 40], [[10, 11]], true, 'track'],
  ['song.mid', {}, 0, 0, 1, 20, 0.5, true, null, [], false, 'track'],      // tiny arms: chords spill into many lanes
  ['hand.mid', {}, 0, 0, 4, 20, 0.5, true, null, [], false, 'track'],
);
for (const c of cases) c.push([null, null, null]);
cases.push(                                            // swapped building blocks, both layouts
  ['song.mid', {}, 0, 0, 4, 20, 0.5, true, null, [], false, 'track', ['cobblestone', 'quartz_block', 'blue_concrete']],
  ['song.mid', {}, 0, 32, 7, 20, 0.5, true, null, [], false, 'snake', ['stone_bricks', 'red_concrete', 'terracotta']],
);
for (const c of cases) c.push(false);
const INST = { bass: 'cherry_planks', snare: 'gravel', hat: 'red_stained_glass', guitar: 'blue_wool', trumpet: 'waxed_cut_copper' };
cases.push(                                            // the loop lever (both ways back), glass floors, instrument blocks
  ['song.mid', {}, 0, 32, 7, 20, 0.5, true, null, [], false, 'snake', ['glass', null, null, INST], true],
  ['song.mid', {}, 0, 20, 7, 10, 0, true, null, [], false, 'snake', [null, null, null], true],
  ['song.mid', {}, 0, 2000, 4, 20, 0.5, true, [0, 12], [], false, 'snake', ['tinted_glass', null, null], true],
  ['hand.mid', {}, 0, 32, 7, 20, 0.5, true, null, [], false, 'snake', [null, null, null], true],
  ['song.mid', {}, 0, 32, 1, 20, 0, true, null, [], false, 'snake', [null, null, null], true],     // tiny arms
  ['song.mid', {}, 0, 0, 4, 20, 0.5, true, null, [], false, 'track', ['pink_stained_glass', 'quartz_block', null, INST], false],
);
for (const c of cases) c.push(false);
cases.push(                                            // reuse repeats: rings for sections played back to back
  ['song.mid', {}, 0, 32, 7, 10, 0, true, null, [], false, 'snake', [null, null, null], false, true],
  ['song.mid', {}, 0, 32, 7, 10, 0.5, true, null, [], false, 'snake', ['glass', null, null], true, true],
  ['song.mid', {}, 0, 20, 4, 10, 0, true, [0, 30], [], false, 'snake', [null, null, null], false, true],
  ['song.mid', {}, 0, 32, 7, 20, 0.5, true, null, [], false, 'snake', [null, null, null], false, true],   // two snakes: no rings
  ['hand.mid', {}, 0, 32, 7, 10, 0, true, null, [], false, 'snake', [null, null, null], false, true],
);
for (const c of cases) c.push('advanced');
cases.push(                                            // levels: fewer instruments, same pitches
  ['song.mid', {}, 0, 32, 7, 20, 0.5, true, null, [], false, 'snake', [null, null, null], false, false, 'beginner'],
  ['song.mid', {}, 0, 32, 7, 20, 0.5, true, null, [], false, 'snake', [null, null, null], false, false, 'intermediate'],
  ['song.mid', {}, 0, 0, 4, 20, 0.5, true, null, [], false, 'track', [null, null, null], false, false, 'beginner'],
  ['song.mid', { ch1: 'banjo' }, -5, 32, 7, 10, 0.5, true, null, [], false, 'snake', [null, null, null], false, false, 'beginner'],   // your pick wins
  ['song.mid', {}, 0, 32, 7, 20, 0.5, FOLD, null, [], true, 'snake', [null, null, null], false, false, 'beginner'],   // detected audio
  ['hand.mid', {}, 3, 32, 7, 20, 0.5, false, null, [], false, 'snake', [null, null, null], false, false, 'intermediate'],
  // Note Block Studio songs (.nbs)
  ['song.nbs', {}, 0, 32, 7, 10, 0, false, null, [], false, 'snake', [null, null, null], false, false, 'advanced'],
  ['song.nbs', {}, 0, 32, 7, 20, 0.5, true, null, [], false, 'snake', [null, null, null], false, false, 'advanced'],
  ['song.nbs', { ch2: 'banjo', ch3: 'off' }, 2, 32, 7, 20, 0.5, true, [0.5, 3], [[1, 1.5]], false, 'snake', [null, null, null], false, false, 'beginner'],
  ['song.nbs', {}, 0, 0, 4, 20, 0.5, true, null, [], false, 'track', [null, null, null], false, false, 'intermediate'],
  ['old.nbs', {}, 0, 32, 7, 10, 0.5, true, null, [], false, 'snake', [null, null, null], false, false, 'advanced'],
  // numbered notation and MusicXML
  ['song.txt', {}, 0, 32, 7, 20, 0.5, true, null, [], false, 'snake', [null, null, null], false, false, 'advanced'],
  ['song.txt', { ch1: 'flute' }, 0, 0, 4, 20, 0.5, true, [1, 12], [[3, 4]], false, 'track', [null, null, null], false, false, 'beginner'],
  ['score.musicxml', {}, 0, 32, 7, 20, 0.5, true, null, [], false, 'snake', [null, null, null], false, false, 'advanced'],
  ['score.mxl', { ch10: 'off' }, -3, 32, 7, 10, 0.3, false, null, [], false, 'snake', [null, null, null], true, false, 'intermediate'],
);
const ref = JSON.parse(execFileSync('python', ['-c', py, JSON.stringify(cases)], { encoding: 'utf8', maxBuffer: 1 << 28 }));

for (const [i, [name, rules, tr, row, arm, hz, sus, swap, keep, cuts, dd, lay, blk, loop, compact, level]] of cases.entries()) {
  const r = ref[i];
  let mine;
  M.setBlocks(...blk);
  try {
    const bytes = new Uint8Array(readFileSync(join(tmp, name)));
    let msgs = name.endsWith('.nbs') ? M.parseNbs(bytes).msgs : name.endsWith('.txt') ? M.parseJianpu(new TextDecoder().decode(bytes)).msgs
      : /\.(musicxml|mxl)$/.test(name) ? (await M.parseMusicXml(bytes)).msgs : M.parseMidi(bytes);
    if (keep || cuts.length) msgs = M.cutter(...(keep || [0, Infinity]), cuts).apply(msgs);
    const { steps, rep } = M.readNotes(msgs, rules, tr, hz, sus, swap, dd, level);
    let b;
    if (lay === 'track') b = M.buildTrack(steps, hz, arm);
    else {
      const dropped = M.budget(steps, 2 * arm);
      if (dropped) rep['dropped (beat full)'] = dropped;
      b = M.buildSong(steps, hz, row, arm, loop, compact);
    }
    mine = { rep, blocks: Object.fromEntries(b.blocks), fire: Object.fromEntries(b.fire), gt: Object.fromEntries(b.noteGt),
      mcf: M.mcfunction(b), mat: [...M.materials(b)], period: b.loopPeriod ?? null, repeat: Object.fromEntries(b.repeat || []), rings: b.rings || [], nbt: Buffer.from(M.nbt(b).bytes).toString('base64') };
  } catch (e) {
    mine = { error: e.message };
  }
  if (r.error || mine.error) {
    assert.ok(r.error && mine.error, `case ${i}: python ${r.error ? 'refused' : 'built'} but js ${mine.error ? 'refused: ' + mine.error : 'built'}`);
    console.log(`case ${i} ${name}: both refuse ("${mine.error}")`);
    continue;
  }
  assert.deepEqual(mine.rep, r.rep, `case ${i}: note report differs`);
  assert.deepEqual(mine.blocks, r.blocks, `case ${i}: blocks differ`);
  assert.deepEqual(mine.fire, r.fire, `case ${i}: firing times differ`);
  assert.deepEqual(mine.gt, r.gt, `case ${i}: song times differ`);
  assert.equal(mine.mcf, r.mcf, `case ${i}: .mcfunction differs`);
  assert.deepEqual(mine.mat, r.mat, `case ${i}: materials differ`);
  assert.equal(mine.nbt, r.nbt, `case ${i}: schematic bytes differ`);
  assert.equal(mine.period, r.period, `case ${i}: loop period differs`);
  assert.deepEqual(mine.repeat, r.repeat, `case ${i}: repeating note blocks differ`);
  assert.deepEqual(mine.rings, r.rings, `case ${i}: rings differ`);
  const snakes = Object.values(mine.blocks).some(s => s.startsWith('sticky_piston')) ? 2 : 1;
  console.log(`case ${i} ${name} ${hz} Hz: identical (${Object.keys(mine.blocks).length} blocks, ${Object.keys(mine.fire).length} note blocks, ${snakes} snake(s), report ${JSON.stringify(r.rep)})`);
}
const gz = await M.gzip(M.nbt(M.buildSong(M.readNotes(M.parseMidi(hand)).steps)).bytes);
assert.equal(gz[0], 0x1f); assert.equal(gz[1], 0x8b);
console.log('ok');
