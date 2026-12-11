"""Self-check: python test_midi2nb.py  (builds a test MIDI, lays it out, and checks the build)."""
import gzip
import struct
import tempfile
from pathlib import Path

import mido

import midi2nb as m


def make_test_midi(path):
    """Piano scale and chords, a 1-tick run, a trumpet line, drums, a long gap, an 18-note chord."""
    mid = mido.MidiFile(ticks_per_beat=480)       # 120 bpm default: 1 beat = 0.5 s = 5 redstone ticks
    tr = mido.MidiTrack()
    mid.tracks.append(tr)
    tr.append(mido.Message("program_change", channel=1, program=56))
    events = []                                   # (beat, channel, pitch)
    for i, p in enumerate([60, 62, 64, 65, 67, 69, 71, 72, 24, 108]):   # last two out of range
        events.append((i, 0, p))
    for i in range(10, 30, 2):
        events += [(i, 0, p) for p in (48, 52, 55, 60, 64, 67)]
        events += [(i + 1, 1, 60 + (i % 7))]
        events += [(i, 9, 36), (i + 1, 9, 38), (i + 0.5, 9, 42)]
    for i in range(20):                           # 0.1 s apart (beat/5)
        events.append((30 + i / 5, 0, 72 + i % 12))
    events += [(45 + 0.0, 0, p) for p in range(48, 66)]   # long gap, then a big chord
    for i in range(46, 90):                       # long tail to force several snake turns
        events.append((i * 0.4 + 30, 0, 60 + i % 12))
    tr.append(mido.Message("program_change", channel=2, program=73))      # flute: held notes for sustain
    events = [(b, c, p, 90) for b, c, p in events]
    for i in range(4):                            # 3-beat (1.5 s) notes with real note-offs
        events += [(70 + 4 * i, 2, 72 + i, 100), (73 + 4 * i, 2, 72 + i, 0)]
    events.sort()
    t_prev = 0
    for beat, ch, p, vel in events:
        t = round(beat * 480)
        tr.append(mido.Message("note_on", channel=ch, note=p, velocity=vel, time=t - t_prev))
        t_prev = t
    tr.append(mido.Message("note_off", channel=0, note=60, velocity=0, time=480))
    mid.save(path)


def read_schem(path):
    raw = gzip.decompress(Path(path).read_bytes())
    pos = 0

    def take(fmt):
        nonlocal pos
        v = struct.unpack_from(fmt, raw, pos)
        pos += struct.calcsize(fmt)
        return v[0]

    def string():
        nonlocal pos
        n = take(">H")
        pos += n
        return raw[pos - n:pos].decode()

    def payload(t):
        nonlocal pos
        if t == 2: return take(">H")
        if t == 3: return take(">i")
        if t == 7:
            n = take(">i"); pos += n; return raw[pos - n:pos]
        if t == 8: return string()
        if t == 11: return [take(">i") for _ in range(take(">i"))]
        if t == 10:
            out = {}
            while (tt := take(">b")) != 0:
                name = string()          # read the name before the value
                out[name] = payload(tt)
            return out
        raise ValueError(t)

    assert take(">b") == 10 and string() == ""
    s = payload(10)["Schematic"]
    assert s["Version"] == 3 and s["DataVersion"] == m.DATA["data_version"]
    pal = {v: k for k, v in s["Blocks"]["Palette"].items()}
    w, h, l = s["Width"], s["Height"], s["Length"]
    data, i, out = s["Blocks"]["Data"], 0, {}
    for idx in range(w * h * l):
        v = shift = 0
        while True:
            byte = data[i]; i += 1
            v |= (byte & 0x7F) << shift; shift += 7
            if byte < 0x80: break
        if pal[v] != "minecraft:air":
            out[(idx % w, idx // (w * l), (idx // w) % l)] = pal[v][len("minecraft:"):]
    assert i == len(data)
    return out


def dead_ends(b):
    """Dust with at most one working connection that isn't an arm tip (arm tips feed note blocks)."""
    bl, out = b.blocks, []
    face = {"north": (0, -1), "south": (0, 1), "east": (1, 0), "west": (-1, 0)}
    for (x, y, z), s in bl.items():
        if not s.startswith("redstone_wire") or bl.get((x, y - 1, z)) == m.ARM:
            continue
        n = 0
        for dx, dz in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            q = bl.get((x + dx, y, z + dz), "")
            if q.startswith("redstone_wire") or q in (m.STEP, m.START, "stone") or q.startswith("stone_button"):
                n += 1
            elif q.startswith("repeater") and face[q.split("facing=")[1].split(",")[0]] in ((dx, dz), (-dx, -dz)):
                n += 1
            n += bl.get((x + dx, y + 1, z + dz), "").startswith("redstone_wire") and (x, y + 1, z) not in bl
            n += bl.get((x + dx, y - 1, z + dz), "").startswith("redstone_wire") and (x + dx, y, z + dz) not in bl
        if n <= 1:
            out.append((x, y, z))
    return out


def run_checks(b, steps):
    bl = b.blocks
    # 1. timing: summing the placed repeaters (plus the gadget), every note block fires a fixed
    #    time before its place in the song, so relative timing is exact
    assert set(b.fire) == set(b.note_gt) == {p for p, s in bl.items() if s.startswith("note_block")}
    offsets = {b.fire[p] - b.note_gt[p] for p in b.fire}
    assert len(offsets) == 1, sorted(offsets)
    # 2. every note block: right instrument block under it, air above, powered only by its own arm
    notes = 0
    for (x, y, z), s in bl.items():
        if not s.startswith("note_block"):
            continue
        notes += 1
        inst = s.split("instrument=")[1].split(",")[0]
        assert bl.get((x, y - 1, z)) == m.INST_BLOCK.get(inst, m.INSTR[inst]["block"]), (x, y, z)
        assert (x, y + 1, z) not in bl, f"block above note at {(x, y, z)}"
        side = [bl.get((x + dx, y, z + dz)) for dx, dz in ((1, 0), (-1, 0), (0, 1), (0, -1))]
        assert side.count(m.ARM) == 1, (x, y, z, side)
        assert all(n in (None, m.ARM) or n.startswith("note_block") for n in side), (x, y, z, side)
    plays = notes + sum(k - 1 for _, k in getattr(b, "repeat", {}).values())   # a ring's note blocks play k times
    assert plays == sum(len(v) for v in steps.values()), (plays, sum(len(v) for v in steps.values()))
    # 3. no two dust pieces touch unless they are meant to connect (dust always joins neighbours)
    for (x, y, z), s in bl.items():
        if s.startswith("redstone_wire"):
            for (dx, dz), name in m.DIRS.items():
                n = bl.get((x + dx, y, z + dz), "")
                if n.startswith("redstone_wire"):
                    assert f"{name}=side" in s, f"stray dust contact at {(x, y, z)}"
    # 4. dust one block up and over from other dust connects to it (if nothing sits on the lower one), so every
    #    such pair must be a staircase on purpose: the lower dust says 'up' toward it, and the reverse
    for (x, y, z), s in bl.items():
        if s.startswith("redstone_wire"):
            for (dx, dz), name in m.DIRS.items():
                step = bl.get((x + dx, y + 1, z + dz), "").startswith("redstone_wire") and (x, y + 1, z) not in bl
                assert step == (f"{name}=up" in s), f"dust step at {(x, y, z)} toward {name}"
    # 5. nothing falls: blocks under every sand, gravel or concrete powder block
    for (x, y, z), s in bl.items():
        if s in m.DATA["instrument_blocks"]["snare"]:
            assert (x, y - 1, z) in bl
    return notes


def make_test_nbs(path, version=5):
    """A Note Block Studio song (version 0 = the classic format): piano with notes out of range and a fine pitch,
    guitar on a quiet layer, drums with keys outside their two octaves, a custom sound, two notes in one tick."""
    import struct
    text = lambda t: struct.pack("<i", len(t.encode())) + t.encode()
    vanilla = 16
    notes = []                                    # (tick, layer, instrument, key, velocity, fine pitch)
    for i, key in enumerate([33, 40, 45, 52, 57, 20, 70, 45]):
        notes.append((2 * i, 0, 0, key, 100, 100 if i == 7 else 0))
    for i in range(12):
        notes += [(16 + i, 1, 5, 40 + i % 5, 80, 0), (16 + 2 * i, 2, 2 if i % 2 else 3, [10, 50, 80][i % 3], 100, 0)]
    notes += [(40, 0, vanilla, 45, 100, 0), (40, 3, 7, 60, 100, 0), (44, 0, 15, 45, 60, -200)]
    head = struct.pack("<hBBh", 0, version, vanilla, 50) if version else struct.pack("<h", 50)   # classic: length first
    head += struct.pack("<h", 4) + text("Test Song") + text("me") + text("Nobody") + text("")
    head += struct.pack("<hBBB", 1000, 0, 1, 4) + struct.pack("<5i", 0, 0, 0, 0, 0) + text("")
    if version >= 4:
        head += struct.pack("<BBh", 0, 0, 0)
    body, tick = b"", -1
    for t in sorted({n[0] for n in notes}):
        body += struct.pack("<h", t - tick); tick = t
        layer = -1
        for n in sorted((n for n in notes if n[0] == t), key=lambda n: n[1]):
            body += struct.pack("<hBB", n[1] - layer, n[2] if version or n[2] < 10 else 0, n[3]); layer = n[1]
            if version >= 4:
                body += struct.pack("<BBh", n[4], 100, n[5])
        body += struct.pack("<h", 0)
    body += struct.pack("<h", 0)
    for vol in (100, 40, 100, 100):               # layers: name, (lock), volume, (stereo)
        body += text("") + (b"\0" if version >= 4 else b"") + bytes([vol]) + (b"\x64" if version >= 2 else b"")
    body += bytes([1]) + text("Custom") + text("x.ogg") + bytes([57, 0])   # one custom sound, an octave up
    Path(path).write_bytes(head + body)


JIANPU = """title=Test % a comment
1=Bb 4/4 4=95
3 2 | 1 7, 1 5, 5,. 2 | KeepLength q2 3 4 2 c3 - 3 2 |
#4 b7 1' ,135' 1b3 ~ 1b3 q0 s5 s5\\ x x 8 9 |
L:
some words here

8=180 6 - - - | 1 ~ 1 |
NextPart
instrument=Bass
6=G 1, - 5,, - | 135 - - - |
"""


def make_test_musicxml(path, compressed=False):
    """Two parts (a clarinet in B flat, written a tone up, and a piano with two voices and chords), a drum part,
    ties, a grace note, a rest and a tempo change."""
    xml = """<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">
<score-partwise version="4.0">
  <part-list>
    <score-part id="P1"><part-name>Clarinet &amp; co</part-name><midi-instrument id="P1-I1"><midi-channel>1</midi-channel><midi-program>72</midi-program></midi-instrument></score-part>
    <score-part id="P2"><part-name>Piano</part-name><midi-instrument id="P2-I1"><midi-channel>2</midi-channel><midi-program>1</midi-program></midi-instrument></score-part>
    <score-part id="P3"><part-name>Drums</part-name><score-instrument id="P3-I36"><instrument-name>Kick</instrument-name></score-instrument>
      <midi-instrument id="P3-I36"><midi-channel>10</midi-channel><midi-unpitched>36</midi-unpitched></midi-instrument></score-part>
  </part-list>
  <part id="P1">
    <measure number="1">
      <attributes><divisions>2</divisions><transpose><diatonic>-1</diatonic><chromatic>-2</chromatic></transpose></attributes>
      <direction><sound tempo="90"/></direction>
      <note><pitch><step>D</step><octave>5</octave></pitch><duration>4</duration><tie type="start"/></note>
      <note><pitch><step>D</step><octave>5</octave></pitch><duration>2</duration><tie type="stop"/></note>
      <note><grace/><pitch><step>E</step><octave>5</octave></pitch></note>
      <note><pitch><step>F</step><alter>1</alter><octave>5</octave></pitch><duration>1</duration></note>
      <note><rest/><duration>1</duration></note>
    </measure>
    <measure number="2">
      <sound tempo="120"/>
      <note><pitch><step>G</step><octave>5</octave></pitch><duration>8</duration></note>
    </measure>
  </part>
  <part id="P2">
    <measure number="1">
      <attributes><divisions>4</divisions></attributes>
      <note><pitch><step>C</step><octave>4</octave></pitch><duration>8</duration><voice>1</voice></note>
      <note><chord/><pitch><step>E</step><octave>4</octave></pitch><duration>8</duration></note>
      <note><pitch><step>B</step><alter>-1</alter><octave>3</octave></pitch><duration>8</duration></note>
      <backup><duration>16</duration></backup>
      <note><pitch><step>C</step><octave>3</octave></pitch><duration>16</duration><voice>2</voice></note>
    </measure>
    <measure number="2">
      <note><rest/><duration>4</duration></note>
      <forward><duration>4</duration></forward>
      <note><pitch><step>A</step><octave>3</octave></pitch><duration>8</duration></note>
    </measure>
  </part>
  <part id="P3">
    <measure number="1">
      <attributes><divisions>1</divisions></attributes>
      <note><unpitched><display-step>F</display-step><display-octave>4</display-octave></unpitched><duration>1</duration><instrument id="P3-I36"/></note>
      <note><unpitched><display-step>C</display-step><display-octave>5</display-octave></unpitched><duration>1</duration></note>
    </measure>
  </part>
</score-partwise>
"""
    if compressed:
        import zipfile
        with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as z:
            z.writestr("mimetype", "application/vnd.recordare.musicxml", compress_type=zipfile.ZIP_STORED)
            z.writestr("META-INF/container.xml", '<?xml version="1.0"?><container><rootfiles><rootfile full-path="score/test.musicxml"/></rootfiles></container>')
            z.writestr("score/test.musicxml", xml)
    else:
        Path(path).write_text(xml, encoding="utf-8")


if __name__ == "__main__":
    assert m.fit("harp", 24) == (6, True) and m.fit("harp", 66) == (12, False)
    assert m.place_pitch("harp", 40) == ("bass", 10, "swapped instrument")      # below guitar too, so bass
    assert m.place_pitch("harp", 24) == ("harp", 6, "octave-shifted")          # nothing covers C1
    assert m.place_pitch("harp", 40, swap=False) == ("harp", 10, "octave-shifted")
    held = [(0.2, 0.46, 37, .6), (0.46, 0.62, 37, .5), (0.62, 0.75, 37, .7), (1.0, 1.2, 37, .5), (1.2, 1.4, 37, .9), (0.3, 0.5, 60, .4)]
    assert m.join_held(held, m.JOIN["40"]) == [(0.2, 0.75, 37, .6), (0.3, 0.5, 60, .4), (1.0, 1.2, 37, .5), (1.2, 1.4, 37, .9)]
    assert m.join_held(held, m.JOIN["quieter"])[0] == (0.2, 0.62, 37, .6) and m.join_held(held, None) == held
    snapped = m.snap_chords([(1.00, 2, 60, .5), (1.04, 2, 64, .5), (1.07, 2, 67, .5), (1.50, 2, 72, .5)], 0.06)
    assert [n[0] for n in snapped] == [1.00, 1.00, 1.07, 1.50], snapped     # 1.07 is 70 ms after the group's start
    line = [(0, 1, 72, .5), (0, 2, 60, .5), (0.5, 1, 64, .5), (1, 2, 76, .5), (1.5, 2, 67, .5)]
    assert m.melody_only(line) == [(0, 1, 72, .5), (1, 2, 76, .5)]   # under a higher note: dropped
    tune = [(i, i + 1, p, .5) for i, p in enumerate([58, 60, 62, 63, 65, 62, 58, 61, 57])]   # B flat major, one C#
    fixed, key = m.key_fit(tune)
    assert key == 10 and [n[2] for n in fixed] == [58, 60, 62, 63, 65, 62, 58, 62, 57], (key, fixed)   # C# -> D (used more)
    assert m.key_fit([(i, i + 1, 60 + i, .5) for i in range(12)])[1] is None                 # chromatic: left alone
    s = {0: {("harp", 1): 90, ("harp", 2): 40, ("bass", 3): 45.0}}
    assert m.budget(s, 2) == 1 and s[0] == {("harp", 1): 90, ("bass", 3): 45.0}
    with tempfile.TemporaryDirectory() as tmp:
        mid = Path(tmp, "t.mid")
        make_test_midi(mid)
        # numbered notation: keys, octaves, lengths, chords, ties, rests, drums, tempo changes, parts
        msgs, names = m.read_jianpu(JIANPU)
        ons, at = [], 0.0
        for x in msgs:
            at += x.time
            if x.type == "note_on":
                ons.append((round(at, 6), x.channel, x.note, x.inst))
        assert names == {0: "Part 1", 9: "Beats", 1: "Part 2"}, names
        assert ons[:6] == [(0.0, 0, 62, None), (0.0, 1, 46, "bass"), (0.631579, 0, 60, None), (1.263158, 0, 58, None),
                           (1.263158, 1, 41, "bass"), (1.894737, 0, 57, None)], ons[:6]          # 6=G: 1 is B flat too
        assert [o for o in ons if o[0] == 11.052632] == [(11.052632, 0, 46, None), (11.052632, 0, 62, None), (11.052632, 0, 77, None)]
        assert (13.5, 9, 38, None) in ons and (13.578947, 9, 38, None) in ons              # x: drum beats, KeepLength 1/8
        assert ons[-1] == (15.899123, 0, 58, None) and abs(sum(x.time for x in msgs) - 16.065789) < 1e-5   # 8=180: 90 a minute
        for bad in ("1 y", "0'", "13x", "1=H", "1" + "'" * 8):
            try:
                m.read_jianpu(bad)
                raise AssertionError(bad)
            except ValueError:
                pass
        # MusicXML: plain and compressed give the same notes
        make_test_musicxml(Path(tmp, "t.musicxml"))
        make_test_musicxml(Path(tmp, "t.mxl"), True)
        msgs, names = m.read_musicxml(Path(tmp, "t.musicxml").read_bytes())
        assert [(x.type, x.time, x.note) for x in msgs] == [(x.type, x.time, x.note) for x in m.read_musicxml(Path(tmp, "t.mxl").read_bytes())[0]]
        assert names == {0: "Clarinet & co", 1: "Piano", 9: "Drums"}, names
        ons, at = [], 0.0
        for x in msgs:
            at += x.time
            if x.type == "program_change":
                assert (x.channel, x.program) in ((0, 71), (1, 0)), (x.channel, x.program)
            if x.type == "note_on":
                ons.append((round(at, 6), x.channel, x.note))
        assert ons == [(0.0, 0, 72), (0.0, 1, 60), (0.0, 1, 64), (0.0, 1, 48), (0.0, 9, 35), (0.666667, 9, 38), (1.333333, 1, 58),
                       (2.0, 0, 76), (2.666667, 0, 77), (3.666667, 1, 57)], ons             # tie joined, grace skipped
        assert abs(sum(x.time for x in msgs) - 4.666667) < 1e-5                            # 90, then 120 a minute
        # Note Block Studio songs: each instrument is its own part, exact notes, drum clicks folded into range
        for version in (5, 0):
            make_test_nbs(Path(tmp, "t.nbs"), version)
            msgs, title = m.read_nbs(Path(tmp, "t.nbs").read_bytes())
            assert title == "Nobody - Test Song", title
            ons = [x for x in msgs if x.type == "note_on"]
            assert len(ons) == 35 and abs(sum(x.time for x in msgs) - 4.4) < 1e-9, (len(ons), sum(x.time for x in msgs))
            steps, rep2 = m.read_notes(Path(tmp, "t.nbs"), {}, 0, 10, 0, False)
            got = {i for v in steps.values() for i, n in v}
            assert {"harp", "guitar", "snare", "basedrum"} <= got, got
            assert all(0 <= n <= 24 for v in steps.values() for i, n in v), steps
            assert ("harp", 0) in steps[0] and ("harp", 7) in steps[2], (steps[0], steps[2])
            if version:
                assert ("harp", 13) in steps[14] and ("harp", 24) in steps[40] and ("bell", 15) in steps[40], (steps[14], steps[40])
                assert {n for i, n in steps[16] if i == "snare"} == {1} and ("basedrum", 17) in steps[18] and ("snare", 23) in steps[20] and set(steps[44]) == {("pling", 10)}, (steps[16], steps[44])
        # cutting: a note held into a cut ends where the cut starts, one inside it is dropped with its
        # note-off, and later notes move earlier by the cut's length
        M = mido.Message
        song = [M("note_on", note=60, velocity=90, time=0), M("note_on", note=62, velocity=90, time=4.5),
                M("note_off", note=62, time=0.3), M("note_off", note=60, time=0.2),
                M("note_on", note=64, velocity=90, time=2), M("note_off", note=64, time=1)]
        out, t = [], 0.0
        for msg in m.cut_messages(song, 0, 100, [(4, 6)]):
            t += msg.time
            out.append((msg.type, msg.note, round(t, 6)))
        assert out == [("note_on", 60, 0), ("note_off", 60, 4), ("note_on", 64, 5), ("note_off", 64, 6)], out
        t, starts = 0.0, []
        for msg in mido.MidiFile(mid):
            t += msg.time
            if msg.type == "note_on" and msg.velocity:
                starts.append(t)
        keep, cuts = (4.0, 30.0), [(10.0, 12.0), (20.0, 21.5)]
        expect = sum(1 for s in starts if keep[0] <= s <= keep[1] and not any(x <= s < y for x, y in cuts))
        steps, rep = m.read_notes(mid, {}, hz=20, keep=keep, cuts=cuts)
        assert rep["notes"] == expect, (rep["notes"], expect)
        assert (max(steps) - min(steps)) / 20 <= 30 - 4 - 3.5, max(steps)
        print(f"ok cut: {expect} of {len(starts)} notes kept, song shortened to {max(steps) / 20:.2f} s")
        for hz, sustain in ((10, 0), (20, 0.5)):
            steps, rep = m.read_notes(mid, {}, hz=hz, sustain=sustain)
            assert rep["octave-shifted"] >= 2 and rep["swapped instrument"] >= 1, rep
            assert (rep["sustain repeats"] >= 8) == bool(sustain), rep
            m.budget(steps, 14)
            b = m.build_song(steps, hz, row=32, max_arm=7)
            n = run_checks(b, steps)
            out = Path(tmp, "t.schem")
            (w, h, l), mn = m.write_schem(b, out)
            back = read_schem(out)
            assert back == {(x - mn[0], y - mn[1], z - mn[2]): s for (x, y, z), s in b.blocks.items()}
            assert len(m.mcfunction(b).splitlines()) == len(b.blocks) + 5
            assert sum(m.materials(b).values()) == len(b.blocks)
            rows = len({z for (x, y, z), s in b.blocks.items() if s == m.STEP})
            assert rows >= 3, rows
            snakes = 2 if any(s.startswith("sticky_piston") for s in b.blocks.values()) else 1
            assert snakes == (2 if hz == 20 else 1)
            print(f"ok {hz} Hz: {len(steps)} beats, {n} note blocks, {snakes} snake(s), {rows} rows, {w}x{h}x{l}")
        # loop lever (both ways back to the start), on a glass floor with other instrument blocks
        for hz, row in ((20, 32), (10, 20)):
            m.set_blocks("glass", None, None, {"snare": "gravel", "hat": "red_stained_glass"})
            steps, rep = m.read_notes(mid, {}, hz=hz, sustain=0.5)
            m.budget(steps, 14)
            b = m.build_song(steps, hz, row=row, max_arm=7, loop=True)
            run_checks(b, steps)
            span = max(b.fire.values()) - min(b.fire.values())
            assert b.loop_period >= span + m.LOOP_GAP, (b.loop_period, span)
            assert b.blocks[(-3, 2, -2)].startswith("lever") and "gravel" in m.materials(b)
            print(f"ok loop {hz} Hz, row {row}: the song repeats every {b.loop_period / 20:.2f} s ({span / 20:.2f} s of notes)")
        m.set_blocks()
        # levels: fewer instruments, but the same pitches at the same moments
        def sounds(st):
            return {(tk, m.INSTR[i]["low"] + n if m.INSTR[i]["low"] is not None else i + str(n)) for tk, v in st.items() for i, n in v}
        ref = m.read_notes(mid, {}, hz=20, sustain=0.5)[0]
        for level, allowed in (("beginner", {"harp", "bass", "xylophone"}), ("intermediate", {"harp", "bass", "xylophone", "guitar", "flute", "bell"})):
            st = m.read_notes(mid, {}, hz=20, sustain=0.5, level=level)[0]
            pitched = {i for v in st.values() for i, n in v if m.INSTR[i]["low"] is not None}
            assert pitched <= allowed and sounds(st) == sounds(ref), (level, pitched - allowed)
        print("ok levels: beginner and intermediate play every pitch of advanced at the same moments")
        # reuse repeats: a section played 3 times in a row becomes one ring whose note blocks play 3 times
        steps, rep = m.read_notes(mid, {}, hz=10)
        m.budget(steps, 14)
        b = m.build_song(steps, 10, row=32, max_arm=7, compact=True)
        run_checks(b, steps)
        plain = m.build_song(steps, 10, row=32, max_arm=7)
        assert b.rings and all(k >= 2 for k, _ in b.rings) and len(b.fire) < len(plain.fire), (b.rings, len(b.fire))
        print(f"ok reuse repeats: {len(b.rings)} ring(s), {len(plain.fire)} -> {len(b.fire)} note blocks")
        # track layout: exact timing, and every note sits next to where the cart is when it plays
        for hz in (10, 20):
            steps, rep = m.read_notes(mid, {}, hz=hz, sustain=0.5)
            b = m.build_track(steps, hz, 4)
            run_checks(b, steps)
            L = b.track["L"]
            far = max(abs(x + 0.5 - m.cart_pos(f, L)[0]) for (x, y, z), f in b.fire.items())
            assert far <= 3.1, far
            assert all((z > 0) == (m.cart_pos(f, L)[1] > 0) for (x, y, z), f in b.fire.items())
            assert any(s.startswith("sticky_piston") for s in b.blocks.values()) == (b.track["odd"] > 0)
            assert b.track["levels"] == -(-b.track["even"] // 2) + -(-b.track["odd"] // 2) and b.track["far"] <= 20, b.track
            assert not dead_ends(b), dead_ends(b)
            print(f"ok track {hz} Hz: {len(b.fire)} note blocks, {b.track['lanes']} lanes on {b.track['levels']} levels, ride {L} blocks each way, "
                  f"notes within {far:.1f} blocks of the cart")
        # audio detection (needs ffmpeg and onnxruntime; downloads the model once): a C major scale as a WAV
        import importlib.util, shutil, math, struct, wave
        if shutil.which("ffmpeg") and importlib.util.find_spec("onnxruntime"):
            sr, buf = 22050, [0.0] * int(3.6 * 22050)
            for i, p in enumerate([60, 62, 64, 65, 67, 69, 71, 72]):
                f = 440 * 2 ** ((p - 69) / 12)
                for k in range(int(0.35 * sr)):
                    t = k / sr
                    buf[int(i * 0.4 * sr) + k] += 0.25 * min(1, t / 0.01) * math.exp(-3 * t) * (
                        math.sin(2 * math.pi * f * t) + 0.5 * math.sin(4 * math.pi * f * t))
            wav = Path(tmp, "scale.wav")
            with wave.open(str(wav), "wb") as w:
                w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr)
                w.writeframes(b"".join(struct.pack("<h", int(v * 20000)) for v in buf))
            msgs, found, kept = m.detect_audio(wav)
            got, t = [], 0.0
            for msg in msgs:
                t += msg.time
                if msg.type == "note_on":
                    got.append((round(t, 1), msg.note))
            assert [n for _, n in got] == [60, 62, 64, 65, 67, 69, 71, 72], got
            assert all(abs(t - 0.4 * i) <= 0.05 for i, (t, _) in enumerate(got)), got
            print(f"ok detection: {len(got)} scale notes found at the right times")
        else:
            print("skipped detection check: needs ffmpeg and onnxruntime")
