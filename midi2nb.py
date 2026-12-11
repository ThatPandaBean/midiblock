"""MIDI to Minecraft note block schematic (Sponge .schem v3, Java 26.3).

    python midi2nb.py song.mid -o song.schem [--map overrides.txt] [--row 32] [--max-arm 7]
                      [--transpose 0] [--hz 20] [--sustain 0.5] [--no-swap] [--mcfunction]
                      [--keep 4-30] [--cut 12.5-14 --cut 20-21]
    python midi2nb.py clip.mp3 [--strictness standard] [--quiet 0] [--max-at-once 9] [--save-midi]

Any file that isn't .mid/.midi is treated as audio or video: ffmpeg reads its sound and Spotify's
Basic Pitch model (downloaded once, about 0.2 MB, run with onnxruntime) detects the notes as one
piano part. Low detected notes fold up into the piano range; very high ones go to bell.

--keep keeps only that range of the song (seconds); each --cut removes a section and the song closes
the gap. Notes are kept or dropped by when they start; a note held into a removed part ends there.

overrides.txt, one rule per line (1-based numbers, like most MIDI editors):
    ch3 = banjo        every note on channel 3
    prog57 = trumpet   every note played with GM program 57
    ch10 = off         drop a channel
Channel rules win over program rules.

Layout: a flat snake of repeaters at y=1 on a floor at y=0. Each beat is a "step" block;
redstone dust runs sideways off it as arms (no delay), and note blocks sit on both sides of each
arm block, one level down, with their instrument block under them. Press the button on the
start block to play.

20 Hz (--hz 20, the default): repeaters only work in steps of 2 game ticks, so notes on odd game
ticks go on a second snake. The same button starts it through a gadget with an odd delay
(piston + log + leaves + observer, then a repeater that is locked while the button is up, so the
release does not restart it). Measured in a real 26.3 server: 11 game ticks.
"""
import argparse
import gzip
import json
import math
import re
import struct
import sys
from collections import defaultdict
from pathlib import Path

DATA = json.loads(Path(__file__).with_name("nbdata.json").read_text())
INSTR = DATA["instruments"]
INSTR_ORDER = list(INSTR)

FLOOR, STEP, ARM, START = "smooth_stone", "white_concrete", "light_gray_concrete", "white_concrete"
INST_BLOCK = {}            # instrument -> block under its note blocks, when not the default


def set_blocks(floor=None, beat=None, arm=None, instruments=None):
    """Swap the building blocks: floor under the redstone (glass allowed), beat blocks (and the start blocks),
    arm blocks, and {instrument: block} for the blocks under note blocks."""
    global FLOOR, STEP, ARM, START, INST_BLOCK
    for name, value, allowed in (("floor", floor, DATA["build_blocks"] + DATA["glass_floor"]),
                                 ("beat", beat, DATA["build_blocks"]), ("arm", arm, DATA["build_blocks"])):
        if value is not None and value not in allowed:
            sys.exit(f"--{name}-block must be one of: {', '.join(allowed)}")
    for inst, block in (instruments or {}).items():
        if inst not in DATA["instrument_blocks"]:
            sys.exit(f"--instrument-block: {inst} has only one block; choices exist for {', '.join(DATA['instrument_blocks'])}")
        if block not in DATA["instrument_blocks"][inst]:
            sys.exit(f"--instrument-block: {inst} must be one of: {', '.join(DATA['instrument_blocks'][inst])}")
    FLOOR, STEP, ARM = floor or "smooth_stone", beat or "white_concrete", arm or "light_gray_concrete"
    START = STEP
    INST_BLOCK = dict(instruments or {})
DIRS = {(1, 0): "east", (-1, 0): "west", (0, 1): "south", (0, -1): "north"}
GADGET_GT = 11          # game ticks from the start block to the second snake's start block
PAIR_OFFSET = 18        # 20 Hz snake: first note plays this many game ticks after the press


# ---------- MIDI -> notes ----------

def load_overrides(path):
    rules = {}
    if not path:
        return rules
    for raw in Path(path).read_text().splitlines():
        line = raw.split("#")[0].strip()
        if not line:
            continue
        key, _, val = (s.strip().lower() for s in line.partition("="))
        if val != "off" and val not in INSTR:
            sys.exit(f"overrides: unknown instrument '{val}' in line: {raw}")
        if not (key.startswith(("ch", "prog")) and key.lstrip("chprog").isdigit()):
            sys.exit(f"overrides: expected chN or progN, got: {raw}")
        rules[key] = val
    return rules


def fit(inst, pitch):
    """Note number 0-24 for a pitch, shifting by octaves if needed. Returns (note, shifted)."""
    n = pitch - INSTR[inst]["low"]
    shifted = not 0 <= n <= 24
    while n < 0:
        n += 12
    while n > 24:
        n -= 12
    return n, shifted


def place_pitch(inst, pitch, swap=True):
    """(instrument, note, how): how is None, 'swapped instrument' or 'octave-shifted'."""
    n = pitch - INSTR[inst]["low"]
    if 0 <= n <= 24:
        return inst, n, None
    chain = DATA["swap"] if swap is True else swap or {}      # swap may also be a custom table
    if chain:
        for alt in chain.get(inst, []):
            m = pitch - INSTR[alt]["low"]
            if 0 <= m <= 24:
                return alt, m, "swapped instrument"
    return inst, fit(inst, pitch)[0], "octave-shifted"


# ---------- Note Block Studio songs (.nbs) -> the same messages a MIDI gives ----------
NBS_INSTRUMENTS = ["harp", "bass", "basedrum", "snare", "hat", "guitar", "flute", "bell", "chime", "xylophone",
                   "iron_xylophone", "cow_bell", "didgeridoo", "bit", "banjo", "pling",
                   "trumpet", "trumpet_exposed", "trumpet_weathered", "trumpet_oxidized"]


class Msg:
    """A message from a file mido can't read (.nbs, numbered notation, MusicXML), shaped like a mido one (type, time,
    channel, note, velocity, program), plus the note block instrument it was written for (inst) and an .nbs drum's
    click count (drum_note)."""
    def __init__(self, type, time=0, channel=0, note=0, velocity=0, inst=None, drum_note=None, program=0):
        self.type, self.time, self.channel, self.note, self.velocity = type, time, channel, note, velocity
        self.inst, self.drum_note, self.program = inst, drum_note, program

    def copy(self, **changes):
        n = Msg(self.type, self.time, self.channel, self.note, self.velocity, self.inst, self.drum_note, self.program)
        n.__dict__.update(changes)
        return n


def read_nbs(data):
    """Note Block Studio song bytes (format versions 0 to 6, https://noteblock.studio/nbs) -> (messages, title).
    Each instrument the song uses gets its own channel (a part you can change); keys keep their exact note
    (33-57 is the note block's two octaves) and drums keep their click count. Custom sounds play as piano."""
    pos = 0

    def take(fmt):
        nonlocal pos
        v = struct.unpack_from("<" + fmt, data, pos)
        pos += struct.calcsize("<" + fmt)
        return v[0]

    def text():
        nonlocal pos
        n = take("i")
        pos += n
        return data[pos - n:pos].decode("utf-8", "replace")

    first = take("h")
    version, vanilla = (take("B"), take("B")) if first == 0 else (0, 10)
    if first == 0 and version >= 3:
        take("h")                                                  # song length
    layer_count = take("h")
    title, _author, original, _description = text(), text(), text(), text()
    tempo = take("h") / 100 or 10                                   # ticks per second
    take("B"); take("B"); take("B")                                 # auto-save, its interval, time signature
    for _ in range(5):
        take("i")                                                   # minutes spent, clicks, blocks added/removed
    text()                                                          # imported-from file name
    if version >= 4:
        take("B"); take("B"); take("h")                             # loop on/off, loop count, loop start
    raw, tick = [], -1                                              # [tick, layer, instrument, key, velocity, pitch]
    while (jump := take("h")) != 0:
        tick += jump
        layer = -1
        while (ljump := take("h")) != 0:
            layer += ljump
            inst, key = take("B"), take("B")
            vel, pitch = 100, 0
            if version >= 4:
                vel = take("B"); take("B"); pitch = take("h")       # velocity, panning, fine pitch (cents)
            raw.append([tick, layer, inst, key, vel, pitch])
    volume = {}
    try:                                                            # layers (optional): their volume scales the notes
        for layer in range(layer_count):
            text()
            if version >= 4:
                take("B")
            volume[layer] = take("B")
            if version >= 2:
                take("B")
        custom_keys = [None] * take("B")                            # custom instruments (optional)
        for i in range(len(custom_keys)):
            text(); text(); custom_keys[i] = take("B"); take("B")
    except struct.error:
        custom_keys = []
    channels, events = {}, []
    for tick, layer, inst, key, vel, pitch in raw:
        key += round(pitch / 100)
        if inst < vanilla and inst < len(NBS_INSTRUMENTS):
            name = NBS_INSTRUMENTS[inst]
        else:                                                       # a custom sound: piano at its own key
            ci = inst - vanilla
            if 0 <= ci < len(custom_keys) and custom_keys[ci] is not None:
                key += custom_keys[ci] - 45
            name = "harp"
        ch = channels.setdefault(name, min(len(channels), 15))
        n = key - 33
        velocity = max(1, min(127, round(vel * volume.get(layer, 100) / 100 * 127 / 100)))
        if INSTR[name]["low"] is None:
            msg = Msg("note_on", 0, ch, 60, velocity, name, n + 12 * ((n < 0) * -(n // 12) - (n > 24) * ((n - 13) // 12)))
        else:
            msg = Msg("note_on", 0, ch, INSTR[name]["low"] + n, velocity, name)
        events.append((tick / tempo, msg))
        events.append((tick / tempo, msg.copy(type="note_off", velocity=0)))
    out, prev = [], 0.0
    for at, msg in sorted(events, key=lambda e: e[0]):              # stable: each note-on keeps its note-off after it
        out.append(msg.copy(time=at - prev))
        prev = at
    return out, (original + " - " if original else "") + title if title else None


# ---------- written music: numbered notation (jianpu) and MusicXML -> the same messages a MIDI gives ----------
STEPS = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}


def notes_to_messages(notes, tempos, programs=None):
    """notes: [channel, start beat, length in beats, MIDI note, velocity, instrument or None] (beats are quarter
    notes); tempos: (beat, quarter notes per minute), 120 until the first; programs: channel -> General MIDI program.
    -> messages with times in seconds, as a MIDI file gives."""
    tempos = sorted(tempos, key=lambda x: x[0])

    def sec(b):
        t, pb, q = 0.0, 0.0, 120.0
        for tb, tq in tempos:
            if tb > b:
                break
            t += (tb - pb) * 60 / q
            pb, q = tb, tq
        return t + (b - pb) * 60 / q

    events = [(0.0, Msg("program_change", channel=ch, program=pr)) for ch, pr in sorted((programs or {}).items())]
    for ch, start, length, note, vel, inst in notes:
        on = Msg("note_on", 0, ch, note, vel, inst)
        events += [(sec(start), on), (sec(start + length), on.copy(type="note_off", velocity=0))]
    out, prev = [], 0.0
    for at, msg in sorted(events, key=lambda e: e[0]):              # stable
        out.append(msg.copy(time=at - prev))
        prev = at
    return out


def read_jianpu(text):
    """Numbered notation (jianpu) typed in the jianpu-ly text style (https://ssb22.user.srcf.net/mwrhome/jianpu-ly.html)
    -> (messages, part names). 1=C or 6=A sets the key (1=C makes 1 middle C),
    4=95 the tempo, 4/4 is skipped. Notes 1-7 (0 a rest, x a drum beat, 8 9 = 1' 2'), # and b, ' and , for octaves,
    q s d h (or \\) for eighth, 16th, 32nd, 64th notes, c a quarter, . dotted, - holds one more beat, ~ ties to the
    next note, digits together are a chord (135), KeepLength keeps the last length, NextPart starts the next part,
    instrument=flute names a part's note block instrument. Lyrics, titles, bar lines, slurs and dynamics are skipped."""
    notes, tempos, names = [], [], {0: "Part 1"}
    tonic, part, pos, last, tie, keep, keep_dur, inst, skipping = 60, 0, 0.0, None, False, False, 1.0, None, False
    channel = lambda p: p if p < 9 else p + 1                     # 10 is the drum channel
    for ln, line in enumerate(text.split("\n"), 1):
        s = line.split("%")[0].strip()
        if skipping:                                              # a lyrics block runs to the next empty line
            skipping = bool(s)
            continue
        if s in ("L:", "H:"):
            skipping = True
            continue
        if re.match(r"^[LH]:", s):
            continue
        m = re.match(r"^([A-Za-z][A-Za-z ]*)=(.*)$", s)
        if m:                                                     # title=, composer=, instrument= ...
            if m.group(1).strip().lower() == "instrument":
                val = m.group(2).strip().lower().replace(" ", "_")
                inst = {"piano": "harp"}.get(val, val) if {"piano": "harp"}.get(val, val) in INSTR else None
            continue
        for tok in s.split():
            if re.fullmatch(r"[|:]+", tok) or tok in ("(", ")") or tok.startswith(("\\", '^"', '_"')):
                continue
            if tok == "NextPart":
                part, pos, last, tie, inst, keep, keep_dur = part + 1, 0.0, None, False, None, False, 1.0
                if channel(part) > 15:
                    raise ValueError(f"line {ln}: more than 15 parts")
                names[channel(part)] = f"Part {part + 1}"
                continue
            if tok == "KeepLength":
                keep = True
                continue
            if re.fullmatch(r"\d+/\d+(,\d+)?", tok):
                continue
            m = re.fullmatch(r"([1-7])=([A-Ga-g])([#b]?)", tok)
            if m:
                pc = (STEPS[m.group(2).upper()] + {"#": 1, "b": -1, "": 0}[m.group(3)] - SCALE[int(m.group(1)) - 1]) % 12
                tonic = 60 + pc if pc < 6 else 48 + pc
                continue
            m = re.fullmatch(r"(\d+)=(\d+)", tok)
            if m:
                tempos.append((pos, int(m.group(2)) * 4 / int(m.group(1))))
                continue
            if tok == "-":
                for n in last or ():
                    n[2] += 1
                pos += 1
                continue
            if tok == "~":
                tie = True
                continue
            items, acc, octv, letter, slashes, dots = [], 0, 0, None, 0, 0   # a note, chord, rest or drum beat
            left = sum(c in "0123456789x" for c in tok)
            for c in tok:
                if c in "0123456789x":
                    items.append([c, acc, octv])
                    acc = octv = 0
                    left -= 1
                elif c in "#b":
                    if left:
                        acc += 1 if c == "#" else -1
                    elif items:
                        items[-1][1] += 1 if c == "#" else -1
                    else:
                        raise ValueError(f"line {ln}: can't read {tok!r}")
                elif c in "',":
                    if items:
                        items[-1][2] += 1 if c == "'" else -1
                    else:
                        octv += 1 if c == "'" else -1
                elif c in "qsdhc" and letter is None:
                    letter = c
                elif c == "\\":
                    slashes += 1
                elif c == ".":
                    dots += 1
                else:
                    raise ValueError(f"line {ln}: can't read {tok!r}")
            if not items or (len(items) > 1 and any(i[0] in "0x" for i in items)) or (items[0][0] in "0x" and (items[0][1] or items[0][2])):
                raise ValueError(f"line {ln}: can't read {tok!r}")
            base = {"q": .5, "s": .25, "d": .125, "h": .0625, "c": 1}.get(letter, 1) * .5 ** slashes
            if keep:
                if letter or slashes:
                    keep_dur = base
                else:
                    base = keep_dur
            dur = base * (2 - .5 ** dots)
            if items[0][0] == "0":
                last, tie = None, False
            elif items[0][0] == "x":
                last, tie = [[9, pos, dur, 38, 100, None]], False
                notes += last
                names[9] = "Beats"
            else:
                pitches = []
                for d, a, o in items:
                    k = int(d) - 1
                    pitches.append(tonic + SCALE[k % 7] + 12 * (k // 7) + a + 12 * o)
                if not all(0 <= q <= 127 for q in pitches):
                    raise ValueError(f"line {ln}: {tok!r} is out of range")
                if tie and last and sorted(n[3] for n in last) == sorted(pitches):
                    for n in last:
                        n[2] += dur
                else:
                    last = [[channel(part), pos, dur, q, 100, inst] for q in pitches]
                    notes += last
                tie = False
            pos += dur
    return notes_to_messages(notes, tempos), names


def read_musicxml(data):
    """MusicXML bytes (.musicxml or .xml, or a compressed .mxl), as MuseScore or the free Audiveris sheet reader
    export them -> (messages, part names). Each part is its own channel with its General MIDI program (drum parts
    on channel 10); ties are joined, grace notes skipped, and repeats played once, as written."""
    import io
    import zipfile
    import xml.etree.ElementTree as ET
    if data[:2] == b"PK":
        z = zipfile.ZipFile(io.BytesIO(data))
        files, path = z.namelist(), None
        if "META-INF/container.xml" in files:
            rf = ET.fromstring(z.read("META-INF/container.xml")).find(".//rootfile")
            path = rf.get("full-path") if rf is not None else None
        path = path or next((f for f in files if f.lower().endswith((".xml", ".musicxml")) and not f.startswith("META-INF")), None)
        if not path:
            raise ValueError("there is no score inside that .mxl file")
        data = z.read(path)
    root = ET.fromstring(data)
    if root.tag == "score-timewise":
        raise ValueError("that MusicXML is written measure by measure (timewise); export it part by part (partwise)")
    if root.tag != "score-partwise":
        raise ValueError("that is not a MusicXML score")
    info = {}
    for sp in root.iter("score-part"):
        prog, chan = sp.findtext(".//midi-program"), sp.findtext(".//midi-channel")
        unp = {mi.get("id"): int(mi.findtext("midi-unpitched")) - 1 for mi in sp.iter("midi-instrument") if mi.findtext("midi-unpitched")}
        info[sp.get("id")] = ((sp.findtext("part-name") or "").strip(), int(prog) - 1 if prog else 0, bool(chan) and int(chan) == 10, unp)
    notes, tempos, programs, names, count = [], [], {}, {}, 0
    for part in root.findall("part"):
        name, prog, drums, unp = info.get(part.get("id"), ("", 0, False, {}))
        if drums:
            ch = 9
        else:
            ch = count if count < 9 else count + 1
            count += 1
            if ch > 15:
                raise ValueError("that score has more than 15 parts")
            programs[ch] = prog
        names.setdefault(ch, name or f"Part {len(names) + 1}")
        div, pos, trans, last_start, ties, bar, start_of_bar = 1.0, 0.0, 0, 0.0, {}, None, 0.0
        for measure in part.findall("measure"):
            pos = top = start_of_bar                                  # top: the furthest any voice got in this bar
            for el in measure:
                top = max(top, pos)
                if el.tag == "attributes":
                    if el.findtext("divisions"):
                        div = float(el.findtext("divisions"))
                    if el.findtext("time/beats") and el.findtext("time/beat-type"):   # 4/4, or 3+2/8
                        bar = sum(int(b) for b in el.findtext("time/beats").split("+")) * 4 / int(el.findtext("time/beat-type"))
                    tr = el.find("transpose")
                    if tr is not None:                                # a transposing instrument: written -> sounding
                        trans = int(tr.findtext("chromatic") or 0) + 12 * int(tr.findtext("octave-change") or 0)
                elif el.tag == "backup":
                    pos -= float(el.findtext("duration")) / div
                elif el.tag == "forward":
                    pos += float(el.findtext("duration")) / div
                elif el.tag in ("direction", "sound"):
                    snd = el if el.tag == "sound" else el.find("sound")
                    if snd is not None and snd.get("tempo"):
                        tempos.append((pos, float(snd.get("tempo"))))
                elif el.tag == "note":
                    if el.find("grace") is not None or el.find("cue") is not None:
                        continue
                    dur = float(el.findtext("duration") or 0) / div
                    if el.find("chord") is not None:
                        start = last_start
                    else:
                        start, last_start = pos, pos
                        pos += dur
                    p, u = el.find("pitch"), el.find("unpitched")
                    if el.find("rest") is not None or (p is None and u is None):
                        continue
                    if p is not None:
                        nch = ch
                        note = (int(p.findtext("octave")) + 1) * 12 + STEPS[p.findtext("step").strip()] + round(float(p.findtext("alter") or 0)) + trans
                    else:
                        ins = el.find("instrument")
                        nch, note = 9, unp.get(ins.get("id") if ins is not None else None, 38)
                    kinds, key = [t.get("type") for t in el.findall("tie")], (nch, note)
                    if "stop" in kinds and key in ties and abs(ties[key][1] + ties[key][2] - start) < 1e-6:
                        n = ties[key]
                        n[2] += dur
                    else:
                        n = [nch, start, dur, note, 100, None]
                        notes.append(n)
                    if "start" in kinds:
                        ties[key] = n
                    else:
                        ties.pop(key, None)
            # the next bar starts one time signature later, so a bar a sheet reader got wrong doesn't shift the rest
            # (a pickup bar, marked implicit, and a score with no time signature use how far the voices got)
            top = max(top, pos)
            start_of_bar += bar if bar and measure.get("implicit") != "yes" else top - start_of_bar
    return notes_to_messages(notes, tempos, programs), names


def read_song(path):
    """A song file mido can't read -> messages, or None for a MIDI file."""
    suffix = Path(path).suffix.lower()
    try:
        if suffix == ".nbs":
            return read_nbs(Path(path).read_bytes())[0]
        if suffix in (".txt", ".jianpu", ".jly"):
            return read_jianpu(Path(path).read_text(encoding="utf-8-sig"))[0]
        if suffix in (".musicxml", ".xml", ".mxl"):
            return read_musicxml(Path(path).read_bytes())[0]
    except ValueError as e:
        sys.exit(f"could not read {Path(path).name}: {e}")
    return None


def cut_messages(messages, a, b, cuts):
    """Keep [a, b] seconds, remove the sections in cuts and close the gaps (same as cutter() in web/core.js).
    messages: mido messages with .time in seconds since the previous one."""
    inside = sorted(([max(x, a), min(y, b)] for x, y in cuts if min(y, b) > max(x, a)), key=lambda r: r[0])

    def is_out(t):
        return t < a or t > b or any(x <= t < y for x, y in inside)

    def time(t):                                 # original time -> time in the cut song
        t = min(max(t, a), b)
        out = t - a
        for x, y in inside:
            if t >= y:
                out -= y - x
            elif t > x:
                out -= t - x
        return out

    kept, held, t = [], defaultdict(list), 0.0   # held: (channel, note) -> was each note-on kept?
    for m in messages:
        t += m.time
        if m.type == "note_on" and m.velocity > 0:
            keep = not is_out(t)
            held[(m.channel, m.note)].append(keep)
            if keep:
                kept.append((time(t), m))
        elif m.type in ("note_off", "note_on"):
            q = held[(m.channel, m.note)]
            if q and q.pop(0):
                kept.append((time(t), m))
        else:
            kept.append((time(t), m))            # program and tempo changes stay
    kept.sort(key=lambda p: p[0])                # stable, so same-time order is kept
    out, prev = [], 0.0
    for at, m in kept:
        out.append(m.copy(time=at - prev))
        prev = at
    return out


def read_notes(path, rules, transpose=0, hz=10, sustain=0.0, swap=True, keep=None, cuts=(), drop_doubled=False, level="advanced"):
    """path: a MIDI file, or a list of mido messages (as detect_audio makes). Returns ({tick: {(instrument, note): priority}}, report). One tick = 1/hz s.
    Priority is the velocity (half of it for sustain repeats), used to drop notes from a full beat.
    keep=(a, b) and cuts=[(x, y), ...] cut the song first (seconds). level: see LEVELS."""
    import mido
    lv, own_swap = LEVELS.get(level), swap             # parts you set yourself keep the usual swapping
    if lv and swap:                                     # the level's instruments, keeping every pitch
        swap = lv["swap"] if swap is True else lv["detect"]
    prog = [0] * 16
    t = 0.0
    held = defaultdict(list)                     # (channel, pitch) -> indexes into hits, oldest first
    hits = []                                    # [start s, end s, instrument, note, velocity]
    rep = defaultdict(int)
    messages = read_song(path) if isinstance(path, (str, Path)) else None
    if messages is None:
        messages = list(mido.MidiFile(path)) if isinstance(path, (str, Path)) else list(path)
    if keep is not None or cuts:
        a, b = keep if keep is not None else (0.0, math.inf)
        messages = cut_messages(messages, a, b, cuts)
    for msg in messages:
        t += msg.time
        if msg.type == "program_change":
            prog[msg.channel] = msg.program
        if msg.type == "note_off" or (msg.type == "note_on" and msg.velocity == 0):
            if held[(msg.channel, msg.note)]:
                hits[held[(msg.channel, msg.note)].pop(0)][1] = t
            continue
        if msg.type != "note_on":
            continue
        ch = msg.channel
        inst = rules.get(f"ch{ch + 1}") or rules.get(f"prog{prog[ch] + 1}")
        how = None
        auto, held_long = inst is None, False
        if inst is None and getattr(msg, "inst", None):    # a Note Block Studio song names its instrument
            inst = msg.inst
        if inst is None and ch == 9:
            inst, note = DATA["drum_default"]
            for lo, hi, i, n in DATA["drums"]:
                if lo <= msg.note <= hi:
                    inst, note = i, n
            if lv and INSTR[inst]["low"] is not None:   # a pitched drum sound (cow bell): same pitch, level's instrument
                inst, note, how = place_pitch(lv["family"].get(inst, lv["base"]), INSTR[inst]["low"] + note, swap)
        else:
            if inst is None:
                inst = next(i for lo, hi, i in DATA["programs"] if lo <= prog[ch] <= hi)
            if inst == "off":
                rep["dropped (off)"] += 1
                continue
            if INSTR[inst]["low"] is None:                # (a Note Block Studio drum keeps its own click count)
                note = INSTR[inst]["note"] if getattr(msg, "drum_note", None) is None or not auto else msg.drum_note
            else:
                if lv and auto:                         # held notes of a part that sustains still re-strike
                    held_long = inst in DATA["sustained"]
                    inst = lv["family"].get(inst, lv["base"])
                inst, note, how = place_pitch(inst, msg.note + transpose, swap if auto else own_swap)
                if how:
                    rep[how] += 1
        rep["notes"] += 1
        held[(ch, msg.note)].append(len(hits))
        hits.append([t, t, inst, note, msg.velocity, how == "octave-shifted", held_long or inst in DATA["sustained"]])
    if drop_doubled:
        # a note moved by octaves is left out while the same note block note is already sounding unmoved
        # (so folded-up bass notes don't double and smear the melody)
        sounding = defaultdict(list)
        for h in hits:
            if not h[5]:
                sounding[(h[2], h[3])].append((h[0], h[1]))
        before = len(hits)
        hits = [h for h in hits if not h[5] or not any(a <= h[0] <= max(a, b) for a, b in sounding[(h[2], h[3])])]
        if len(hits) < before:
            rep["dropped (doubled after folding)"] = before - len(hits)
    steps = defaultdict(dict)

    def add(when, inst, note, prio):
        tick = round(when * hz)
        key = (inst, note)
        if key in steps[tick]:
            rep["merged (same tick, same note)"] += 1
        steps[tick][key] = max(prio, steps[tick].get(key, 0))

    for start, end, inst, note, vel, _, sustains in hits:
        add(start, inst, note, vel)
        if sustain > 0 and sustains:
            k = 1
            while start + k * sustain < end - 0.05:
                add(start + k * sustain, inst, note, vel / 2)
                rep["sustain repeats"] += 1
                k += 1
    return dict(steps), rep


# ---------- audio and video -> notes (Spotify Basic Pitch) ----------
# run_model() and frames_to_notes() are adapted from basic_pitch/inference.py and basic_pitch/note_creation.py
# in https://github.com/spotify/basic-pitch, Copyright 2022 Spotify AB, under the Apache License 2.0
# (LICENSES/Apache-2.0.txt). Changes: ported to plain numpy and onnxruntime (no TensorFlow, librosa or scipy),
# audio read with ffmpeg, pitch bends and frequency limits left out.

MODEL_URL = ("https://raw.githubusercontent.com/spotify/basic-pitch/fa5997af0a8210982619003269994a1be25eddf3/"
             "basic_pitch/saved_models/icassp_2022/nmp.onnx")
MODEL_SHA256 = "2c3c1d144bfa61ad236e92e169c13535c880469a12a047d4e73451f2c059a0ec"
SR, FFT_HOP = 22050, 256
WINDOW = SR * 2 - FFT_HOP                      # 43844 samples per model window
OVERLAP_FRAMES = 30
FRAMES_PER_WINDOW = 172                        # model output frames per window (86 per second)
# onset threshold, frame threshold, shortest note in frames; "standard" is Basic Pitch's own default
STRICTNESS = {"loose": (0.25, 0.25, 5), "medium-loose": (0.4, 0.3, 8), "standard": (0.5, 0.3, 11),
              "medium-strict": (0.6, 0.35, 11), "strict": (0.7, 0.4, 11)}
DETECT_SWAP = {**DATA["swap"], "harp": ["bell"]}
# Levels: fewer different instruments to gather, every note still at its own pitch. An automatic instrument is
# replaced by its family's, then a note outside that one's two octaves goes to another of the level's instruments.
# (A part you set yourself keeps your choice.) Together bass, piano and the high one cover F#1 to F#7.
LEVELS = {
    "beginner": {"family": {}, "base": "harp", "swap": {"harp": ["bass", "xylophone"]}, "detect": {"harp": ["xylophone"]}},
    "intermediate": {"family": {"harp": "harp", "bass": "bass", "didgeridoo": "bass", "guitar": "guitar", "banjo": "guitar",
                                "flute": "flute", "trumpet": "flute", "trumpet_exposed": "flute", "trumpet_weathered": "flute",
                                "trumpet_oxidized": "flute", "bit": "harp", "pling": "harp", "iron_xylophone": "harp",
                                "bell": "bell", "chime": "bell", "cow_bell": "bell", "xylophone": "xylophone"},
                     "base": "harp",
                     "swap": {"harp": ["bass", "bell"], "bass": ["harp", "bell"], "guitar": ["bass", "harp", "bell"],
                              "flute": ["harp", "bass", "bell"], "bell": ["harp", "bass"], "xylophone": ["harp", "bass"]},
                     "detect": {"harp": ["bell"]}},
}   # detected piano: low notes fold into piano range, high go to bell


def model_path():
    """The Basic Pitch model file, downloaded once into ~/.cache/midiblock and checked against its hash."""
    import hashlib
    import urllib.request
    path = Path.home() / ".cache" / "midiblock" / "nmp.onnx"
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        print("downloading the Basic Pitch model (first time only)...")
        data = urllib.request.urlopen(MODEL_URL, timeout=60).read()
        if hashlib.sha256(data).hexdigest() != MODEL_SHA256:
            sys.exit("the downloaded model file is not the expected one; not using it")
        path.write_bytes(data)
    return path


def load_audio(path):
    """Mono 22050 Hz float32 samples of any audio or video file, read with ffmpeg."""
    import shutil
    import subprocess
    import numpy as np
    if not shutil.which("ffmpeg"):
        sys.exit("reading audio or video needs ffmpeg on the PATH (https://ffmpeg.org)")
    r = subprocess.run(["ffmpeg", "-v", "error", "-i", str(path), "-vn", "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"],
                       capture_output=True)
    if r.returncode or not r.stdout:
        sys.exit(f"ffmpeg could not read audio from {path}: {r.stderr.decode(errors='replace').strip()[:300]}")
    return np.frombuffer(r.stdout, dtype=np.float32)


def run_model(audio):
    """Frame and onset activations, (n_frames, 88) each, like basic_pitch.inference.run_inference."""
    import numpy as np
    import onnxruntime as ort
    session = ort.InferenceSession(str(model_path()), providers=["CPUExecutionProvider"])
    overlap = OVERLAP_FRAMES * FFT_HOP
    hop = WINDOW - overlap
    padded = np.concatenate([np.zeros(overlap // 2, dtype=np.float32), audio])
    frames, onsets = [], []
    for i in range(0, len(padded), hop):
        w = padded[i:i + WINDOW]
        w = np.pad(w, (0, WINDOW - len(w)))[None, :, None].astype(np.float32)
        note, onset = session.run(["StatefulPartitionedCall:1", "StatefulPartitionedCall:2"], {"serving_default_input_2:0": w})
        frames.append(note[0]); onsets.append(onset[0])
    n_olap = OVERLAP_FRAMES // 2
    keep = int(len(audio) / hop * (FRAMES_PER_WINDOW - OVERLAP_FRAMES))
    unwrap = lambda xs: np.concatenate([x[n_olap:-n_olap] for x in xs])[:keep]
    return unwrap(frames), unwrap(onsets)


def frames_to_notes(frames, onsets, onset_thresh, frame_thresh, min_len, energy_tol=11):
    """[(start s, end s, midi pitch, amplitude 0-1)], like basic_pitch.note_creation.output_to_notes_polyphonic
    (inferred onsets and the melodia trick on, no frequency limits)."""
    import numpy as np
    frames, onsets = frames.astype(np.float64), onsets.astype(np.float64)
    n = frames.shape[0]
    diffs = []                                                    # get_infered_onsets
    for k in (1, 2):
        app = np.concatenate([np.zeros((k, frames.shape[1])), frames])
        diffs.append(app[k:] - app[:-k])
    fdiff = np.min(diffs, axis=0)
    fdiff[fdiff < 0] = 0
    fdiff[:2] = 0
    if fdiff.max() > 0:
        fdiff = onsets.max() * fdiff / fdiff.max()
    onsets = np.maximum(onsets, fdiff)
    peaks = np.zeros_like(onsets)                                 # scipy.signal.argrelmax(axis=0)
    inner = (onsets[1:-1] > onsets[:-2]) & (onsets[1:-1] > onsets[2:])
    peaks[1:-1][inner] = onsets[1:-1][inner]
    t_idx, f_idx = np.where(peaks >= onset_thresh)
    energy = frames.copy()
    notes = []
    for start, f in zip(t_idx[::-1], f_idx[::-1]):                # backwards in time
        if start >= n - 1:
            continue
        i, k = start + 1, 0
        while i < n - 1 and k < energy_tol:
            k = k + 1 if energy[i, f] < frame_thresh else 0
            i += 1
        i -= k
        if i - start <= min_len:
            continue
        energy[start:i, max(f - 1, 0):f + 2] = 0
        notes.append((start, i, f + 21, frames[start:i, f].mean()))
    while energy.max() > frame_thresh:                            # melodia trick: notes without a clear onset
        mid, f = np.unravel_index(np.argmax(energy), energy.shape)
        energy[mid, f] = 0
        i, k = mid + 1, 0
        while i < n - 1 and k < energy_tol:
            k = k + 1 if energy[i, f] < frame_thresh else 0
            energy[i, max(f - 1, 0):f + 2] = 0
            i += 1
        end = i - 1 - k
        i, k = mid - 1, 0
        while i > 0 and k < energy_tol:
            k = k + 1 if energy[i, f] < frame_thresh else 0
            energy[i, max(f - 1, 0):f + 2] = 0
            i -= 1
        start = i + 1 + k
        if end - start <= min_len:
            continue
        notes.append((start, end, f + 21, frames[start:end, f].mean()))
    window_offset = (FFT_HOP / SR) * (FRAMES_PER_WINDOW - WINDOW / FFT_HOP) + 0.0018   # model_frames_to_time
    t = lambda idx: idx * FFT_HOP / SR - window_offset * np.floor(idx / FRAMES_PER_WINDOW)
    return [(float(t(a)), float(t(b)), int(p), float(amp)) for a, b, p, amp in notes]


JOIN = {"off": None, "quieter": 1.0, "20": 1.2, "40": 1.4, "any": math.inf}   # --join-held: how much louder a piece may be


def join_held(notes, rise):
    """The detector splits a held note where its sound wobbles, so the same pitch 'starts again' the moment it
    ended: a stutter. Join those pieces back, unless a piece is more than `rise` times as loud as the note it
    continues (then it is a real new strike). rise None: off."""
    if rise is None:
        return notes
    out, last = [], {}
    for start, end, pitch, amp in sorted(notes, key=lambda n: n[0]):
        k = last.get(pitch)
        if k is not None and start - out[k][1] < 0.025 and amp <= out[k][3] * rise:
            out[k] = (out[k][0], max(out[k][1], end), pitch, out[k][3])
            continue
        last[pitch] = len(out)
        out.append((start, end, pitch, amp))
    return out


SCALE = (0, 2, 4, 5, 7, 9, 11)


def key_fit(notes):
    """Guess the major key (or its relative minor) the notes fit best, weighting each pitch by how long it sounds.
    If most of the song fits it, move each note outside it a semitone toward the neighbour the song uses more.
    (The website also uses the sung pitch's lean, from pitch bends this version leaves out.) -> (notes, key or None)"""
    w = [0.0] * 12
    for start, end, pitch, amp in notes:
        w[pitch % 12] += end - start
    fit = lambda k: sum(w[(k + d) % 12] for d in SCALE)
    key = max(range(12), key=lambda k: (fit(k), -k))
    if not sum(w) or fit(key) < 0.75 * sum(w):
        return notes, None
    out = []
    for start, end, pitch, amp in notes:
        if (pitch - key) % 12 not in SCALE:
            pitch = pitch + 1 if w[(pitch + 1) % 12] >= w[(pitch - 1) % 12] else pitch - 1
        out.append((start, end, pitch, amp))
    return out, key


def melody_only(notes):
    """Keep a note only if nothing higher is sounding when it starts: the top line (usually the singing or lead)."""
    return [n for n in notes if not any(o[2] > n[2] and o[0] <= n[0] < o[1] for o in notes)]


def snap_chords(notes, window):
    """Notes starting less than window seconds after a group's first note start with it, so chords
    the detector saw a few milliseconds apart play on one beat instead of as a stutter."""
    out, first = [], None
    for start, end, pitch, amp in sorted(notes, key=lambda n: n[0]):
        if first is not None and start - first < window:
            start = first
        else:
            first = start
        out.append((start, end, pitch, amp))
    return out


def detect_audio(path, strictness="standard", quiet=0, max_at_once=9, chord_ms=60, join="40", melody=False, in_key=False):
    """Returns (mido messages for one piano part on channel 1, notes found, notes kept)."""
    import mido
    audio = load_audio(path)
    if len(audio) > SR * 600:
        sys.exit("that audio is over 10 minutes long; trim it first (detection would take very long)")
    print(f"detecting notes in {len(audio) / SR:.1f} s of audio...")
    notes = snap_chords(join_held(frames_to_notes(*run_model(audio), *STRICTNESS[strictness]), JOIN[join]), chord_ms / 1000)
    if in_key:
        notes, key = key_fit(notes)
        print("key: " + ("no clear key" if key is None else ["C", "Db", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"][key] + " major"))
    if melody:
        notes = melody_only(notes)
    found = len(notes)
    notes = [n for n in notes if n[3] * 127 >= quiet]
    if max_at_once < 9:                                           # keep the loudest notes starting in the same 0.05 s
        groups = defaultdict(list)
        for nt in notes:
            groups[round(nt[0] * 20)].append(nt)
        notes = [nt for g in groups.values() for nt in sorted(g, key=lambda x: -x[3])[:max_at_once]]
    ev = []
    for start, end, pitch, amp in notes:
        ev += [(start, 1, pitch, max(1, min(127, round(amp * 127)))), (end, 0, pitch, 0)]
    ev.sort(key=lambda e: (e[0], e[1]))                           # a note-off before a note-on at the same moment
    msgs, prev = [mido.Message("program_change", channel=0, program=0, time=0)], 0.0
    for t, on, pitch, vel in ev:
        msgs.append(mido.Message("note_on" if on else "note_off", channel=0, note=pitch, velocity=vel, time=t - prev))
        prev = t
    return msgs, found, len(notes)


def save_midi(msgs, path):
    """Write messages (times in seconds) as a .mid at 120 bpm."""
    import mido
    mid = mido.MidiFile(ticks_per_beat=480)
    track = mido.MidiTrack()
    mid.tracks.append(track)
    t = done = 0
    for m in msgs:
        t += m.time
        tick = round(t * 960)                                     # 120 bpm: 960 ticks per second
        track.append(m.copy(time=tick - done))
        done = tick
    mid.save(path)


def budget(steps, cap):
    """Keep at most cap notes per beat, dropping the lowest priority first. Returns how many were dropped."""
    dropped = 0
    for tick in steps:
        notes = steps[tick]
        if len(notes) > cap:
            keep = sorted(notes.items(), key=lambda kv: (-kv[1], INSTR_ORDER.index(kv[0][0]), kv[0][1]))[:cap]
            dropped += len(notes) - cap
            steps[tick] = dict(keep)
    return dropped


# ---------- layout ----------

class Build:
    def __init__(self):
        self.blocks = {}
        self.fire = {}       # note block position -> game ticks after its snake's start block is powered
        self.note_gt = {}    # note block position -> when it should play, in song game ticks (for checks)

    def put(self, pos, state):
        old = self.blocks.get(pos)
        if old is not None and old != state:
            raise RuntimeError(f"layout bug: {pos} is {old}, tried {state}")
        self.blocks[pos] = state


def wire(*dirs):
    sides = {DIRS[d] for d in dirs}
    if len(sides) == 1:  # one connection draws as a straight line through
        (d,) = dirs
        sides.add(DIRS[(-d[0], -d[1])])
    return "redstone_wire[" + ",".join(
        f"{s}={'side' if s in sides else 'none'}" for s in ("east", "north", "south", "west")) + ",power=0]"


def fill(cells, d, must=()):
    """Choose repeaters/dust for path cells so the signal takes exactly d redstone ticks.
    cells: [(x, z, din, dout)]; must: indexes that have to be repeaters (straight cells).
    Returns [(x, z, din, dout, delay)] (delay 0 = dust) or None."""
    n = len(cells)
    straight = [c[2] == c[3] for c in cells]
    if not straight[-1] or any(not straight[i] for i in must):
        return None
    rep, run = {n - 1, *must}, 0
    for i in range(n - 1):
        if i in must:
            run = 0
        elif straight[i] and run >= 14:   # signal fades after 15 dust
            rep.add(i)
            run = 0
        else:
            run += 1
        if run > 15:
            return None
    spare = [i for i in range(n - 2, -1, -1) if straight[i] and i not in rep]
    while 4 * len(rep) < d:
        if not spare:
            return None
        rep.add(spare.pop(0))
    if len(rep) > d:
        return None
    order = sorted(rep)
    delays = {i: d // len(order) + (k < d % len(order)) for k, i in enumerate(order)}
    return [(*c, delays.get(i, 0)) for i, c in enumerate(cells)]


def place_path(b, cells, y=0):
    for x, z, din, dout, delay in cells:
        b.put((x, y, z), FLOOR)
        if delay:
            back = DIRS[(-dout[0], -dout[1])]   # repeater 'facing' points at its input
            b.put((x, y + 1, z), f"repeater[delay={delay},facing={back},locked=false,powered=false]")
        else:
            b.put((x, y + 1, z), wire((-din[0], -din[1]), dout))


def place_step(b, x, z, notes, max_arm, tick, fire):
    """A beat block with one arm toward +z, holding up to 2 * max_arm notes. Returns how far the arm reaches."""
    b.put((x, 0, z), FLOOR)
    b.put((x, 1, z), STEP)
    notes = sorted(notes, key=lambda n: (INSTR_ORDER.index(n[0]), n[1]))
    if len(notes) > 2 * max_arm:
        sys.exit(f"{len(notes)} notes in one beat, but one beat holds {2 * max_arm} "
                 f"with --max-arm {max_arm}. Raise --max-arm or thin out the MIDI.")
    cells = 1 + math.ceil(len(notes) / 2)              # first arm cell is a spacer, no notes
    for k in range(1, cells + 1):
        b.put((x, 0, z + k), ARM)
        b.put((x, 1, z + k), wire((0, -1)))
    for i, (inst, note) in enumerate(notes):
        az = z + 2 + i // 2
        nx = x + (1 if i % 2 == 0 else -1)
        b.put((nx, 0, az), f"note_block[instrument={inst},note={note},powered=false]")
        b.fire[(nx, 0, az)] = fire
        block = INST_BLOCK.get(inst, INSTR[inst]["block"])
        b.put((nx, -1, az), block)
        if INSTR[inst].get("falls"):
            b.put((nx, -2, az), FLOOR)
    return cells


RING_MIN = 14             # redstone ticks: shortest section a ring can repeat (the stop needs this much room)


def find_repeats(steps, tol=0, min_gain=6, max_beats=32):
    """Sections played two or more times back to back. steps: {redstone tick: notes}. A copy may be up to tol
    ticks early or late per beat: it is moved onto the exact repeat. Returns (steps with copies moved,
    {first tick: loop}) where loop = {"beats": ticks of the first copy, "k": copies, "P": period, "next": tick
    of the beat after the last copy}. The loop starts after the longest gap in the section (the ring's seam)."""
    ticks = sorted(steps)
    key = [frozenset(steps[t]) for t in ticks]
    n, moved, loops, i = len(ticks), {}, {}, 0
    while i < n:
        best = None
        for m in range(1, min(max_beats, (n - i) // 2) + 1):
            P = ticks[i + m] - ticks[i]
            if P < RING_MIN:
                continue
            k = 1
            while i + (k + 1) * m <= n and all(
                    key[i + k * m + r] == key[i + r] and abs(ticks[i + k * m + r] - ticks[i + r] - k * P) <= tol
                    for r in range(m)):
                k += 1
            if k < 2 or i + k * m >= n:                       # a ring needs a beat after it
                continue
            gaps = [P - (ticks[i + m - 1] - ticks[i])] + [ticks[i + r] - ticks[i + r - 1] for r in range(1, m)]
            r = max(range(m), key=lambda q: (gaps[q], -q))  # seam after the longest gap
            copies = k if r == 0 else k - 1
            gain = (copies - 1) * sum(len(key[i + q]) for q in range(m))
            if copies >= 2 and gain >= min_gain and (best is None or gain > best[0]):
                best = (gain, m, k, P, r, copies)
        if not best:
            i += 1
            continue
        _, m, k, P, r, copies = best
        new = [ticks[i + q] if q < m else ticks[i + q % m] + (q // m) * P for q in range(k * m)]
        if any(b <= a for a, b in zip(new, new[1:])) or (i + k * m < n and new[-1] >= ticks[i + k * m]):
            i += 1
            continue
        for q in range(k * m):
            moved[ticks[i + q]] = new[q]
        loops[new[r]] = {"beats": new[r:r + m], "k": copies, "P": P, "next": ticks[i + k * m] if r == 0 else new[r + copies * m]}
        i += k * m
    out = {moved.get(t, t): v for t, v in steps.items()}
    return out, loops, sum(1 for a, b in moved.items() if a != b)


def place_ring(b, x, z, dx, prev, prefix, loop, steps, max_arm):
    """Build a repeated section as a ring that plays loop["k"] times, starting from the beat at x (row line z,
    heading dx), whose pulse left at tick prev. prefix: cells still to place before this one's path.
    Along the row: path -> S (dust) -> repeater -> J (dust) -> gate (repeater) -> the first half of the beats ->
    up the right column -> the second half back along the top line, arms outward -> down the left column into J.
    The bypass leaves S, goes round outside it all and carries the song on. Just after it comes down, two
    branches (one 4 ticks later) join into a wire that runs back under the ring, in the gap below the row, and
    locks the gate from below with a 14-tick pulse, just as the pulse would start lap k+1.
    Returns the new layout state, or None if it can't be built here."""
    beats, k, P, nxt = loop["beats"], loop["k"], loop["P"], loop["next"]
    nbeat = len(beats)
    if nbeat < 2:
        return None
    T1 = beats[0]
    t_s = T1 - 3                                           # S; injection repeater, gate, beat feed: 1 tick each
    if t_s - prev < 1:
        return None
    nb = max(range(-(-nbeat // 2), nbeat), key=lambda q: (beats[q] - beats[q - 1], -q))
    t = Build()
    t.step_of, t.repeat = {}, {}
    m = max(2, math.ceil((t_s - prev) / 4))
    pre = fill(list(prefix) + [(x + dx * i, z, (dx, 0), (dx, 0)) for i in range(1, m + 1)], t_s - prev)
    if pre is None:
        return None
    place_path(t, pre)
    xs = x + dx * (m + 1)
    xj = xs + 2 * dx
    t.put((xs, 0, z), FLOOR); t.put((xs, 1, z), wire((-dx, 0), (dx, 0), (0, 1)))            # S
    t.put((xs + dx, 0, z), FLOOR)
    t.put((xs + dx, 1, z), f"repeater[delay=1,facing={DIRS[(-dx, 0)]},locked=false,powered=false]")
    t.put((xj, 0, z), FLOOR); t.put((xj, 1, z), wire((-dx, 0), (dx, 0), (0, 1)))            # J
    t.put((xj + dx, 0, z), FLOOR)                                                              # the gate
    t.put((xj + dx, 1, z), f"repeater[delay=1,facing={DIRS[(-dx, 0)]},locked=false,powered=false]")

    def beat(bx, zz, tick):
        before = set(t.fire)
        r = place_step(t, bx, zz, steps[tick], max_arm, tick, 2 * tick)
        for pos in set(t.fire) - before:
            t.step_of[pos] = tick
            t.repeat[pos] = (2 * P, k)
        return r

    # bottom line, first lap at the beats' own ticks (J is reached at T1 - 2, the gate output at T1 - 1)
    bx, reach, cur = xj + dx, 0, T1 - 1
    for q in range(nb):
        d = beats[q] - cur
        mm = 1 if q == 0 else max(2, math.ceil(d / 4))
        seg = fill([(bx + dx * i, z, (dx, 0), (dx, 0)) for i in range(1, mm + 1)], d)
        if seg is None:
            return None
        place_path(t, seg)
        bx += dx * (mm + 1)
        reach = max(reach, beat(bx, z, beats[q]))
        cur = beats[q]
    zt = z + max(reach + 2, 4)                             # the top line, 1 empty block outside the bottom arms
    xc = bx + 4 * dx                                       # the ring's right column
    up = [(bx + dx * i, z, (dx, 0), (dx, 0)) for i in (1, 2, 3)] + [(xc, z, (dx, 0), (0, 1))]
    up += [(xc, zz, (0, 1), (0, 1)) for zz in range(z + 1, zt)] + [(xc, zt, (0, 1), (-dx, 0))]
    up += [(xc - dx, zt, (-dx, 0), (-dx, 0)), (xc - 2 * dx, zt, (-dx, 0), (-dx, 0))]
    seg = fill(up, beats[nb] - cur)
    if seg is None:
        return None
    place_path(t, seg)
    tx = xc - 3 * dx
    top = beat(tx, zt, beats[nb])
    cur = beats[nb]
    for q in range(nb + 1, nbeat):
        d = beats[q] - cur
        mm = max(2, math.ceil(d / 4))
        seg = fill([(tx - dx * i, zt, (-dx, 0), (-dx, 0)) for i in range(1, mm + 1)], d)
        if seg is None:
            return None
        place_path(t, seg)
        tx -= dx * (mm + 1)
        top = max(top, beat(tx, zt, beats[q]))
        cur = beats[q]
    if dx * (tx - xj) < 3:
        return None
    down = [(xx, zt, (-dx, 0), (-dx, 0)) for xx in range(tx - dx, xj, -dx)] + [(xj, zt, (-dx, 0), (0, -1))]
    down += [(xj, zz, (0, -1), (0, -1)) for zz in range(zt - 1, z, -1)]
    back = P - (cur - T1) - 2                              # back into J: J -> beat 1 takes 2
    if back == 0 and len(down) + 1 <= 15:                  # plain dust, powered by the last beat block itself
        seg = [(*c, 0) for c in down]
    else:
        seg = fill(down, back) if back > 0 else None
    if seg is None:
        return None
    place_path(t, seg)
    # the bypass, round the outside; it reaches the corner below its right column at tc
    xb, zb = xc + 4 * dx, zt + top + 2
    A = (T1 - 2) + k * P                                   # the pulse reaches J (and the gate input) for lap k+1
    under = [(xx, z - 2, (-dx, 0), (-dx, 0)) for xx in range(xb, xj + dx, -dx)] + [(xj + dx, z - 2, (-dx, 0), (0, 1))]
    under.append((xj + dx, z - 1, (0, 1), (0, 1)))         # L, locking the gate from below
    # paths that start next to a dust junction begin with a repeater: dust after dust starts 1 weaker
    umin = next((u for u in range(1, 4 * len(under) + 1) if fill(under, u, must=(0,))), None)
    if umin is None:
        return None
    # the lock reaches the gate U ticks after the joined branches start: window [tc+1+U, tc+15+U) = [A-2, A+12)
    tc = min(A - 3 - umin, nxt - 7)
    U = A - 3 - tc
    useg = fill(under, U, must=(0,))
    if useg is None or tc - t_s < 1:
        return None
    by = [(xs, zz, (0, 1), (0, 1)) for zz in range(z + 1, zb)] + [(xs, zb, (0, 1), (dx, 0))]
    by += [(xx, zb, (dx, 0), (dx, 0)) for xx in range(xs + dx, xb, dx)] + [(xb, zb, (dx, 0), (0, -1))]
    by += [(xb, zz, (0, -1), (0, -1)) for zz in range(zb - 1, z, -1)]
    seg = fill(by, tc - t_s, must=(0,))
    if seg is None:
        return None
    place_path(t, seg)
    place_path(t, useg)
    t.put((xb, 0, z), FLOOR); t.put((xb, 1, z), wire((0, 1), (dx, 0)))                        # corner
    t.put((xb + dx, 0, z), FLOOR); t.put((xb + dx, 1, z), wire((-dx, 0), (dx, 0), (0, -1)))   # branch 1
    t.put((xb + 2 * dx, 0, z), FLOOR)
    t.put((xb + 2 * dx, 1, z), f"repeater[delay=4,facing={DIRS[(-dx, 0)]},locked=false,powered=false]")
    t.put((xb + 3 * dx, 0, z), FLOOR); t.put((xb + 3 * dx, 1, z), wire((-dx, 0), (dx, 0), (0, -1)))  # branch 2
    t.put((xb + 4 * dx, 0, z), FLOOR)                                                          # the song carries on
    t.put((xb + 4 * dx, 1, z), f"repeater[delay=1,facing={DIRS[(-dx, 0)]},locked=false,powered=false]")
    down1 = "repeater[delay=1,facing=south,locked=false,powered=false]"
    for xx, zz, st in [(xb + dx, z - 1, down1), (xb + 3 * dx, z - 1, down1), (xb + 3 * dx, z - 2, wire((0, 1), (-dx, 0))),
                       (xb + 2 * dx, z - 2, wire((dx, 0), (-dx, 0))), (xb + dx, z - 2, wire((0, 1), (dx, 0), (-dx, 0)))]:
        t.put((xx, 0, zz), FLOOR); t.put((xx, 1, zz), st)
    # pulses are 10 ticks: lap k leaves the gate before the lock starts, lap k+1 arrives inside it
    assert A - P + 11 <= tc + 1 + U and A >= tc + 3 + U and A + 10 <= tc + 13 + U, (A, tc, U, P)
    mm = max(2, math.ceil((nxt - tc - 5) / 4))
    if fill([(xb + dx * (4 + i), z, (dx, 0), (dx, 0)) for i in range(1, mm + 1)], nxt - tc - 5) is None:
        return None                                        # the song could not carry on from the bypass
    if any(pos in b.blocks and b.blocks[pos] != st for pos, st in t.blocks.items()):
        return None
    for pos, st in t.blocks.items():
        b.put(pos, st)
    b.fire.update(t.fire); b.step_of.update(t.step_of); b.repeat.update(t.repeat)
    return {"x": xb + 4 * dx, "prev": tc + 5, "prefix": [], "reach": zb - z}


def layout(steps, row=32, max_arm=7, start=None, button=True, loops=None):
    """One snake. steps: {redstone tick: notes}. The start block is powered at redstone tick `start`
    (default: one tick before the first note). loops: {first tick: loop} from find_repeats, built as rings."""
    if not steps:
        sys.exit("no notes found in the MIDI file")
    b = Build()
    b.step_of = {}                                     # note position -> step key, for note_gt
    b.repeat = {}                                      # note position -> (game ticks between plays, plays)
    b.rings = []                                       # (plays, note blocks) of each ring built
    loops = loops or {}
    skip, prefix = set(), []                           # ticks a ring plays; cells left to place after a ring
    reach = 0                                          # how far the current row's arms reach toward +z
    b.put((0, 0, 0), FLOOR)
    b.put((0, 1, 0), START)
    if button:
        b.put((0, 2, 0), "stone_button[face=floor,facing=east,powered=false]")
    x, z, dx, row_x0 = 0, 0, 1, 0
    prev = min(steps) - 1 if start is None else start
    cum = 0                                            # redstone ticks from the start block
    for tick in sorted(steps):
        if tick in skip:
            continue
        if tick in loops and abs(x - row_x0) < row:
            got = place_ring(b, x, z, dx, prev, prefix, loops[tick], steps, max_arm)
            if got:
                lp = loops[tick]
                skip |= {t + j * lp["P"] for t in lp["beats"] for j in range(lp["k"])}
                x, prev, prefix = got["x"], got["prev"], got["prefix"]
                cum = prev
                reach = max(reach, got["reach"])
                b.rings.append((lp["k"], sum(len(steps[t]) for t in lp["beats"])))
                continue
        d = tick - prev
        prev = tick
        path = None
        if abs(x - row_x0) >= row:                     # time to turn: 3 empty blocks past the row's widest arm
            path = fill(prefix + turn_cells(x, z, dx, 3, reach + 4)[0], d)
            if path:
                z += reach + 4
                reach = 0
                dx = -dx
                row_x0 = x
            elif abs(x - row_x0) > 4 * row:
                sys.exit(f"no pause of 0.2 s or more to turn the snake about {tick / 10:.1f} s in; try a larger --row")
        if not path:
            m = max(2, math.ceil(d / 4))
            path = fill(prefix + [(x + dx * i, z, (dx, 0), (dx, 0)) for i in range(1, m + 1)], d)
            x += dx * (m + 1)
        prefix = []
        place_path(b, path)
        cum += sum(c[4] for c in path)
        before = set(b.fire)
        reach = max(reach, place_step(b, x, z, steps[tick], max_arm, tick, 2 * cum))
        for pos in set(b.fire) - before:
            b.step_of[pos] = tick
    b.end = (x, z, dx, 2 * cum)                        # last beat block and when it is powered, for the loop
    return b


SWAP_DIR = {"east": "west", "west": "east", "north": "south", "south": "north"}


def gadget(b, ox=0, oz=0, flip=False):
    """Odd-delay starter. Its input is a strongly powered block at (ox,1,oz); it powers the block at
    (ox-2, 1, oz-6), or (ox-2, 1, oz+6) when flipped to extend toward +z. Measured: 11 game ticks."""
    def put(x, y, z, state):
        if flip:
            state = re.sub(r"facing=(north|south)", lambda m: "facing=" + SWAP_DIR[m[1]], state)
        b.put((ox + x, y, oz + (-z if flip else z)), state)
    for x, z in [(-1, 0), (-2, 0), (-2, -1), (-2, -2), (-2, -3), (-2, -4), (-2, -5), (0, -1), (0, -2), (0, -3), (0, -4), (-1, -5)]:
        put(x, 0, z, FLOOR)
    put(-1, 1, 0, "repeater[delay=2,facing=east,locked=false,powered=false]")
    put(-2, 1, 0, "sticky_piston[facing=north,extended=false]")
    put(-2, 1, -1, "oak_log[axis=y]")
    put(-2, 1, -3, "oak_leaves[distance=7,persistent=true,waterlogged=false]")
    put(-2, 1, -4, "observer[facing=south,powered=false]")
    put(-2, 1, -5, "repeater[delay=1,facing=south,locked=true,powered=false]")      # gate
    for z in (-1, -2, -3):
        put(0, 1, z, "redstone_wire[east=none,north=side,south=side,west=none,power=0]")
    put(0, 1, -4, "stone")
    put(0, 1, -5, "redstone_wall_torch[facing=north,lit=true]")
    put(-1, 1, -5, "repeater[delay=1,facing=east,locked=false,powered=true]")       # locks the gate while the button is up


def build_song(steps, hz=20, row=32, max_arm=7, loop=False, compact=False):
    """steps keyed by ticks of 1/hz s. Returns a Build whose note blocks all play at the right time.
    loop: add a lever that makes the song start again 1 s after its last note.
    compact: build sections played back to back as rings (one snake only, so 10 Hz or no odd-tick notes)."""
    if not steps:
        sys.exit("no notes found in the MIDI file")
    t0 = min(steps)
    scale = 20 // hz
    rel = {(t - t0) * scale: v for t, v in steps.items()}          # song game ticks from the first note
    odd = {g: v for g, v in rel.items() if g % 2}
    if not odd:                                                    # one snake is enough (always at 10 Hz)
        lsteps, loops, nudged = {g // 2 + 1: v for g, v in rel.items()}, {}, 0
        if compact:                                                # a copy may be 1 song tick off (10 Hz only)
            lsteps, loops, nudged = find_repeats(lsteps, tol=1 if hz == 10 else 0)
        b = layout(lsteps, row, max_arm, start=0, loops=loops)
        b.nudged = nudged
        b.note_gt = {p: (k - 1) * 2 for p, k in b.step_of.items()}
        if loop:
            add_loop(b, max_arm)
        return b
    even = {g: v for g, v in rel.items() if not g % 2}
    even = {(PAIR_OFFSET + g) // 2: v for g, v in even.items()}
    odd = {(PAIR_OFFSET + g - GADGET_GT) // 2: v for g, v in odd.items()}
    # A row's place is fixed when it starts, but the row beside it may still be filling up. The first layout
    # leaves room for the widest beat there; each next one uses the widths the last layout really had,
    # until every gap is 3 empty blocks (at most 8 tries; otherwise the tightest layout that fits).
    b, guess, best = None, {}, None
    for _ in range(8):
        try:
            b = pair_layout(even, odd, row, max_arm, guess)
        except RuntimeError:                                       # rows overlapped: the guess was too small
            guess = {r: v + 1 for r, v in guess.items()}
            continue
        except SystemExit:
            if best is None:
                raise
            break
        slack = [v - b.reach.get(r, 0) for r, v in b.guessed.items()]
        if all(g >= 0 for g in slack) and (best is None or sum(slack) < best[0]):
            best = (sum(slack), b)
        if best and best[0] == 0:
            break
        guess = {r: b.reach.get(r, 0) for r in b.guessed}
    b = best[1]
    b.repeat, b.rings, b.nudged = {}, [], 0
    if loop:
        add_loop(b, max_arm)
    return b


def turn_cells(x, z, dx, s, length):
    """s straight cells after the beat at (x, z), a turn column `length` long toward +z, then 3 cells back."""
    xc = x + dx * (s + 1)
    cells = [(x + dx * i, z, (dx, 0), (dx, 0)) for i in range(1, s + 1)]
    cells.append((xc, z, (dx, 0), (0, 1)))
    cells += [(xc, z + i, (0, 1), (0, 1)) for i in range(1, length)]
    cells.append((xc, z + length, (0, 1), (-dx, 0)))
    cells += [(xc - dx * i, z + length, (-dx, 0), (-dx, 0)) for i in (1, 2, 3)]
    return cells, xc


def pair_layout(even, odd, row=32, max_arm=7, guess=None):
    """20 Hz snake: two snakes side by side. even/odd: {redstone tick from that snake's start block: notes}.
    The odd snake's start block is powered by the starter 11 game ticks after the button. Snake A uses rows
    0, 3, 4, 7, 8..., snake B rows 1, 2, 5, 6... (fewer turns once one has ended). At each turn the snake on the
    outside (the top row of the pair) bends around the inside one, so it may only turn once the inside one has.
    Every row's arms point to +z, and the next row starts 3 empty blocks past them. guess: {row: arm reach}
    for rows still filling up when the next row starts (default: the widest beat). Sets b.guessed and b.reach."""
    b = Build()
    b.step_of = {}
    guess = guess or {}
    widest = max(1 + math.ceil(len(v) / 2) for v in [*even.values(), *odd.values()])
    lanes = [dict(steps=even, x=0, z=0, dx=1, row=0, row_x0=0, prev=0, cum=0, lead=[], gt0=0, col={}, done=not even),
             dict(steps=odd, x=-2, z=0, dx=1, row=1, row_x0=-2, prev=0, cum=0, lead=[], gt0=GADGET_GT, col={}, done=not odd)]
    zr, owner, b.reach, b.guessed = {0: 0}, {0: 0, 1: 1}, {}, {}

    def reach(r):                                              # how far row r's arms reach, exact once it is finished
        lane = lanes[owner[r]]
        if lane["done"] or lane["row"] != r:
            return b.reach.get(r, 0)
        b.guessed[r] = guess.get(r, widest)
        return b.guessed[r]

    b.put((0, 0, 0), FLOOR)
    b.put((0, 1, 0), START)
    b.put((0, 2, 0), "stone_button[face=floor,facing=east,powered=false]")
    gadget(b, 0, 0, flip=True)                                     # powers (-2, 1, 6)
    b.put((-2, 0, 6), FLOOR)
    b.put((-2, 1, 6), START)
    zr[1] = max(reach(0) + 4, 7)                                   # clear of the starter
    lanes[1]["z"] = zr[1]
    lanes[1]["lead"] = [(-2, z, (0, 1), (0, 1)) for z in range(7, zr[1])] + [(-2, zr[1], (0, 1), (1, 0))]
    events = sorted((L["gt0"] + 2 * t, i, t) for i, L in enumerate(lanes) for t in L["steps"])
    left = [len(L["steps"]) for L in lanes]
    for _, i, tick in events:
        L, M = lanes[i], lanes[1 - i]
        x, z, dx = L["x"], L["z"], L["dx"]
        d = tick - L["prev"]
        L["prev"] = tick
        path = None
        if L["lead"]:                                                # first beat of snake B
            m = max(2, math.ceil(d / 4))
            while (path := fill(L["lead"] + [(x + dx * k, z, (dx, 0), (dx, 0)) for k in range(1, m + 1)], d)) is None:
                m += 1
                if m > d + 64:
                    sys.exit("layout bug: could not start the second snake")
            L["lead"] = []
            x += dx * (m + 1)
        elif abs(x - L["row_x0"]) >= row:                          # time to turn
            k, outer = L["row"] // 2, L["row"] % 2 == 0
            lim, rows = None, 3 if outer else 1
            if M["done"] and M["row"] // 2 < k:
                rows = 1                                           # the other snake ended behind: nothing to go around
            elif outer and M["row"] // 2 > k:
                lim = M["col"][k] + 3 * dx                         # go around the inside snake's turn
            elif outer and M["done"]:
                lim, rows = M["front"] + 3 * dx, 2                 # go around where the inside snake ended
            wait = outer and not M["done"] and M["row"] // 2 <= k
            if not wait:
                nr = L["row"] + rows
                zn = zr[nr - 1] + reach(nr - 1) + 4
                s_ = 3 if lim is None else max(3, dx * (lim - x) - 1)
                cells, xc = turn_cells(x, z, dx, s_, zn - z)
                path = fill(cells, d)
                if path:
                    L["col"][k] = xc
                    L["row"], zr[nr], owner[nr] = nr, zn, i
                    z = zn
                    x = xc - 4 * dx
                    dx = -dx
                    L["row_x0"] = x
            if not path and abs(x - L["row_x0"]) > 4 * row:
                sys.exit(f"no pause long enough to turn the snakes about {(L['gt0'] + 2 * tick - PAIR_OFFSET) / 20:.1f} s in; "
                         "try a larger --row")
        if not path:
            m = max(2, math.ceil(d / 4))
            path = fill([(x + dx * k, z, (dx, 0), (dx, 0)) for k in range(1, m + 1)], d)
            x += dx * (m + 1)
        place_path(b, path)
        L["cum"] += sum(c[4] for c in path)
        before = set(b.fire)
        arm = place_step(b, x, z, L["steps"][tick], max_arm, tick, L["gt0"] + 2 * L["cum"])
        b.reach[L["row"]] = max(b.reach.get(L["row"], 0), arm)
        for pos in set(b.fire) - before:
            b.step_of[pos] = (i, tick)
        L["x"], L["z"], L["dx"], L["front"] = x, z, dx, x + dx
        left[i] -= 1
        L["done"] = left[i] == 0
    b.note_gt = {p: lanes[i]["gt0"] + 2 * t - PAIR_OFFSET for p, (i, t) in b.step_of.items()}
    # the loop wire leaves from the snake on the later row: nothing lies ahead of it on its row
    A, B = lanes
    src = B if B["steps"] and B["row"] // 2 > A["row"] // 2 else A
    b.end = (src["x"], src["z"], src["dx"], src["gt0"] + 2 * src["cum"])
    return b


LOOP_GAP = 20              # game ticks of silence between the last note and the first note of the next round


def add_loop(b, max_arm):
    """A wire from the last beat block around the outside of the build back into the start block from -z, through
    a repeater that a lever unlocks (lever off: the song plays once). Sets b.loop_period in game ticks."""
    x, z, dx, t_end = b.end
    (mnx, _, mnz), size = bounds(b)
    edge = mnx + size[0] + 2 if dx == 1 else min(mnx, -3) - 3      # clear of the lever at x -3..0
    zt = min(mnz, -2) - 3
    pos = [(x, z)]
    for px, pz in [(edge, z), (edge, zt), (0, zt), (0, -3)]:
        while pos[-1] != (px, pz):
            cx, cz = pos[-1]
            pos.append((cx + (px > cx) - (px < cx), cz + (pz > cz) - (pz < cz)))
    pos.append((0, -2))                                # the lever's gate
    cells = [(cx, cz, (cx - pos[i][0], cz - pos[i][1]), (pos[i + 2][0] - cx, pos[i + 2][1] - cz))
             for i, (cx, cz) in enumerate(pos[1:-1])]
    rep = getattr(b, "repeat", {})
    first = min(b.fire.values())
    last = max(f + (rep[p][0] * (rep[p][1] - 1) if p in rep else 0) for p, f in b.fire.items())
    # the start block is powered again t_end + 2*d + 4 game ticks after the first time (gate and feed: 2 each)
    d = max(1, -(-(last + LOOP_GAP - first - t_end - 4) // 2))
    while (path := fill(cells, d)) is None:
        d += 1
        if d > 4 * len(cells):
            sys.exit("could not time the loop wire")
    place_path(b, path)
    b.loop_period = t_end + 2 * d + 4
    b.put((0, 0, -2), FLOOR); b.put((0, 1, -2), "repeater[delay=1,facing=north,locked=true,powered=false]")   # gate
    b.put((0, 0, -1), FLOOR); b.put((0, 1, -1), "repeater[delay=1,facing=north,locked=false,powered=false]")  # into the start block
    b.put((-1, 0, -2), FLOOR); b.put((-1, 1, -2), "repeater[delay=1,facing=west,locked=false,powered=true]")  # locks the gate
    b.put((-2, 1, -2), "redstone_wall_torch[facing=east,lit=true]")   # off while the lever is on
    b.put((-3, 0, -2), FLOOR); b.put((-3, 1, -2), START)
    b.put((-3, 2, -2), "lever[face=floor,facing=north,powered=false]")



# ---------- straight out-and-back track with a minecart (layout="track", the default) ----------
# Measured in a real 26.3 server: the cart starts on a powered rail when the button is pressed, reaches
# 0.4 blocks per game tick (8 blocks/s) at tick 13 and keeps exactly that speed, takes ~3 ticks for the
# U-turn and comes back at the same speed. Every beat is placed where the cart will be when it plays.
CART_START = [0.5, 0.5, 0.52, 0.5992, 0.7352, 0.9258, 1.1688, 1.462, 1.7436, 2.0138, 2.2733, 2.5823, 2.939, 3.339]
TRACK_OFFSET = 24          # the first note plays 24 game ticks (1.2 s) after the button (or later, see build_track)
TRACK_MAX_LANES = 24


def cart_pos(tau, L):
    """(x, side) of the cart tau game ticks after the start block is powered; side -1 = going out, +1 = coming back."""
    t_out = 13 + (L - 2) * 5 // 2            # last tick on the way out (L is even)
    if tau <= 13:
        return CART_START[max(tau, 0)], -1
    if tau <= t_out:
        return 3.339 + 0.4 * (tau - 13), -1
    t_back = t_out + 3
    if tau < t_back + 2:
        return L + 1.4, (1 if tau >= t_back else -1)
    return L + 1.7652 - 0.4 * (tau - t_back), 1


def place_arm_step(b, x, z, notes, side, fire, y=0):
    """A beat block at (x,y+1,z) with one arm toward side (+1/-1 in z) holding up to 2 notes per arm block."""
    b.put((x, y, z), FLOOR)
    b.put((x, y + 1, z), STEP)
    notes = sorted(notes, key=lambda n: (INSTR_ORDER.index(n[0]), n[1]))
    for k in range(1, 2 + math.ceil(len(notes) / 2)):      # first arm block is a spacer
        b.put((x, y, z + side * k), ARM)
        b.put((x, y + 1, z + side * k), wire((0, -side)))
    for i, (inst, note) in enumerate(notes):
        az, nx = z + side * (2 + i // 2), x + (1 if i % 2 == 0 else -1)
        b.put((nx, y, az), f"note_block[instrument={inst},note={note},powered=false]")
        b.fire[(nx, y, az)] = fire
        b.put((nx, y - 1, az), INST_BLOCK.get(inst, INSTR[inst]["block"]))
        if INSTR[inst].get("falls"):
            b.put((nx, y - 2, az), FLOOR)


LEVEL = 4                  # track: blocks between stacked levels of lanes
PER_LEVEL = 2              # track: lanes on each level


def stack_points(start, taps, ca, cb):
    """Where a feeder runs: a list of (x, y, z) from start (on the first level, in column ca, heading -z).
    taps[t]: the z of each lane on level t (all negative). Level t runs -z in column ca when t is even, +z in
    column cb (next to ca) when odd, and stops at its last lane, unless it climbs a dust staircase of LEVEL steps
    to the next level: then it stops where the stairs land just past every lane of that level."""
    pts = [start]
    x, y, z = start
    n = len(taps)
    for t in range(n):
        down = t % 2 == 0
        col, other, dz = (ca, cb, -1) if down else (cb, ca, 1)
        if down:
            end = min(taps[t]) if t == n - 1 else min(min(taps[t]), min(taps[t + 1]) + LEVEL - 1)
        else:
            end = max(taps[t]) if t == n - 1 else max(max(taps[t]), max(taps[t + 1]) - LEVEL + 1)
        while z != end:
            z += dz
            pts.append((col, y, z))
        if t == n - 1:
            break
        for _ in range(LEVEL):                                   # climb
            y, z = y + 1, z + dz
            pts.append((col, y, z))
        pts.append((other, y, z))
    return pts


def wire3(conns):
    """Dust with connections {(dx, dz): 'side' or 'up'}; one connection draws as a straight line through."""
    sides = {DIRS[d]: v for d, v in conns.items()}
    if len(sides) == 1:
        (d,) = conns
        sides.setdefault(DIRS[(-d[0], -d[1])], "side")
    return "redstone_wire[" + ",".join(f"{n}={sides.get(n, 'none')}" for n in ("east", "north", "south", "west")) + ",power=0]"


def cut_shortcuts(b, pts, taps):
    """Dust cells that touch without being path neighbours join in Minecraft, so the signal skips the stretch of
    path between them (a staircase's top beside the wire coming back, say). Leave that stretch out unless a lane
    taps it: the same signal and timing with fewer blocks."""
    pts = list(pts)
    while True:
        where = {p: i for i, p in enumerate(pts)}
        solid = {(x, y - 1, z) for x, y, z in pts} | set(b.blocks)
        best = None
        for i, (x, y, z) in enumerate(pts):
            for (dx, dz) in DIRS:
                for dy in (0, 1):
                    j = where.get((x + dx, y + dy, z + dz))
                    if j is None or abs(i - j) == 1 or (dy and ((x, y + 1, z) in solid or (x, y + 1, z) in where)):
                        continue
                    lo, hi = min(i, j), max(i, j)
                    if any(q in taps for q in pts[lo + 1:hi]):
                        continue
                    if best is None or hi - lo > best[1] - best[0]:
                        best = (lo, hi)
        if best is None:
            return pts
        pts = pts[:best[0] + 1] + pts[best[1]:]


def place_stack_feeder(b, pts, din, taps):
    """Dust along pts (3D, may climb), entering the first point moving din, with a 1-tick repeater whenever the
    signal would fade (only on flat straight cells that are not taps). taps: {(x, y, z): side the lane leaves by}.
    Where two dust cells that are not neighbours on the path still touch (side by side, or one step up with air
    above the lower one), Minecraft joins them: no repeater goes between them, so the shortcut can't change the
    timing. Returns {tap: redstone ticks after the source is powered}."""
    pts = cut_shortcuts(b, pts, taps)
    n = len(pts)
    d = [((pts[i + 1][0] - p[0], pts[i + 1][2] - p[2]) if i < n - 1 else None) for i, p in enumerate(pts)]
    dirin = [din] + d[:-1]
    ok = [0 < i < n - 1 and pts[i - 1][1] == pts[i][1] == pts[i + 1][1] and dirin[i] == d[i] and pts[i] not in taps
          for i in range(n)]
    where = {p: i for i, p in enumerate(pts)}
    solid = {(x, y - 1, z) for x, y, z in pts} | set(b.blocks)
    extra = defaultdict(dict)                                  # point index -> {(dx, dz): 'side' or 'up'} shortcuts
    for i, (x, y, z) in enumerate(pts):
        for (dx, dz) in DIRS:
            for dy in (0, 1):
                j = where.get((x + dx, y + dy, z + dz))
                if j is None or abs(i - j) == 1 or (dy and ((x, y + 1, z) in solid or (x, y + 1, z) in where)):
                    continue
                extra[i][(dx, dz)] = "up" if dy else "side"
                extra[j][(-dx, -dz)] = "side"
                for k in range(min(i, j), max(i, j) + 1):          # both ends stay dust, nothing between
                    ok[k] = False
    nxt, j = [n] * n, n
    for i in range(n - 1, -1, -1):
        nxt[i] = j
        if ok[i]:
            j = i
    run, delay, out = 0, 0, {}
    for i, (x, y, z) in enumerate(pts):
        b.put((x, y - 1, z), FLOOR)
        if ok[i] and run + nxt[i] - i >= 15:
            b.put((x, y, z), f"repeater[delay=1,facing={DIRS[(-d[i][0], -d[i][1])]},locked=false,powered=false]")
            run, delay = 0, delay + 1
            continue
        run += 1
        if run > 15:
            raise RuntimeError("layout bug: a feeder fades out")
        conns = {(-dirin[i][0], -dirin[i][1]): "side"}
        if d[i]:
            conns[d[i]] = "up" if pts[i + 1][1] > y else "side"
        if (x, y, z) in taps:
            conns[taps[(x, y, z)]] = "side"
            out[(x, y, z)] = delay
        for dd, v in extra[i].items():
            conns.setdefault(dd, v)
        b.put((x, y, z), wire3(conns))
    return out


def fill_from(cells, d):
    """fill(), but the first cell must be a repeater (it takes its input from the side of a feeder)."""
    if not cells or cells[0][2] != cells[0][3]:
        return None
    for first in (1, 2, 3, 4):                                 # try the smallest first-repeater delay that works
        rest = fill(cells[1:], d - first) if len(cells) > 1 else ([] if d == first else None)
        if rest is not None:
            return [(*cells[0], first)] + rest
    return None


def build_track(steps, hz=20, max_arm=4):
    """steps keyed by ticks of 1/hz s -> a Build: an out-and-back minecart track with lanes beside it.
    Lanes on high levels have long feeders: if one can't reach its first beat in time, the first note
    plays 0.2 s later and the build is tried again (b.track["offset"]: game ticks from the button)."""
    if not steps:
        sys.exit("no notes found in the MIDI file")
    for offset in range(TRACK_OFFSET, TRACK_OFFSET + 200, 4):
        try:
            return track_at(steps, hz, max_arm, offset)
        except RuntimeError:
            continue
    sys.exit("layout bug: the track's feeders could not reach the first notes")


def track_at(steps, hz, max_arm, offset):
    """build_track with the first note `offset` game ticks after the button; RuntimeError if it can't be wired."""
    t0, scale, cap = min(steps), 20 // hz, 2 * max_arm
    beats = []                                                 # (tau, parity, notes) with at most cap notes each
    for t in sorted(steps):
        tau = offset + (t - t0) * scale
        notes = sorted(steps[t], key=lambda n: (INSTR_ORDER.index(n[0]), n[1]))
        for i in range(0, len(notes), cap):
            beats.append((tau, tau % 2, notes[i:i + cap]))
    last = beats[-1][0]
    L = max(8, math.ceil((0.4 * last - 2.1652) / 2) + 2)
    L += L % 2                                                 # the cart model needs an even L
    sp = max_arm + 5                                           # widest lane pitch, used while dealing out beats
    # lanes stack in levels of PER_LEVEL: even lanes fill the lowest levels, odd lanes the ones above them.
    # Z[k] / ZB[k]: |z| of lane k's line going out / coming back, measured on its own level
    deal = {"E": None}
    slot = lambda k: (k if deal["E"] is None or k < deal["E"] else k - deal["E"]) % PER_LEVEL
    Z = [3 + slot(k) * sp for k in range(TRACK_MAX_LANES)]
    ZB = list(Z)
    zl = lambda k: 3 + slot(k) * sp if Z is None else Z[k]
    turn_x = lambda k: L + 3 + 2 * k

    def spot(tau):
        x, side = cart_pos(tau, L)
        return min(max(int(x), 1), L - 1), side

    def path(lane, k, x, side):
        """Cells from the lane's last point to a beat at x on side, or None if it can't be wired."""
        cells, z = [], zl(k)
        zb = z if Z is None else ZB[k]
        lx, lside = lane["x"], lane["side"]
        if lside == side:
            if side < 0:
                if x - lx < 3:
                    return None
                cells = [(xx, -z, (1, 0), (1, 0)) for xx in range(lx + 1, x)]
            else:
                if lx - x < 3:
                    return None
                cells = [(xx, zb, (-1, 0), (-1, 0)) for xx in range(lx - 1, x, -1)]
        elif lside < 0 < side:
            tx = turn_x(k)
            cells = [(xx, -z, (1, 0), (1, 0)) for xx in range(lx + 1, tx)]
            cells.append((tx, -z, (1, 0), (0, 1)))
            cells += [(tx, zz, (0, 1), (0, 1)) for zz in range(-z + 1, zb)]
            cells.append((tx, zb, (0, 1), (-1, 0)))
            cells += [(xx, zb, (-1, 0), (-1, 0)) for xx in range(tx - 1, x, -1)]
        else:
            return None
        return cells

    lanes = {0: [], 1: []}                                     # parity -> [lane]
    Z = ZB = None                                              # while dealing, lanes use the widest pitch

    # even lanes first (inner), then odd lanes outside them; a lane's first beat is wired from its feeder later
    for parity in (0, 1):
        k0 = len(lanes[0]) if parity else 0
        group = lanes[parity]
        for tau, p, notes in beats:
            if p != parity:
                continue
            x, side = spot(tau)
            chosen = None
            for j, lane in enumerate(group):
                if tau - lane["tau"] < 2:
                    continue
                cells = path(lane, k0 + j, x, side)
                if cells is not None and fill(cells, (tau - lane["tau"]) // 2) is not None:
                    chosen = j
                    break
            if chosen is None:
                if len(lanes[0]) + len(group) + (len(lanes[1]) if not parity else 0) >= TRACK_MAX_LANES:
                    sys.exit(f"the song needs more than {TRACK_MAX_LANES} lanes around {(tau - offset) / 20:.2f} s; "
                             "thin out the notes or use --layout snake")
                group.append({"beats": []})
                chosen = len(group) - 1
            lane = group[chosen]
            lane["beats"].append((tau, x, side, notes))
            lane.update(tau=tau, x=x, side=side)
        deal["E"] = len(lanes[0])
    E = len(lanes[0])
    je = -(-E // PER_LEVEL)                                    # first level of the odd lanes
    level = lambda k: k // PER_LEVEL if k < E else je + (k - E) // PER_LEVEL

    # pack the lanes of each level on each side: 3 empty blocks between a lane's outermost note block (or its
    # line, if it has no notes on that side) and the next lane's line on the same level
    def pack(side):
        tips = [max([1 + math.ceil(len(n) / 2) for _, _, sd, n in lane["beats"] if sd == side], default=0)
                for lane in lanes[0] + lanes[1]]
        out, far = [], 0
        for k, tip in enumerate(tips):
            out.append(3 if k == 0 or level(k) != level(k - 1) else out[-1] + tips[k - 1] + 4)
            far = max(far, out[-1] + tip)
        return out, far

    def construct():
        b = Build()
        b.note_gt = {}
        # ---- fixed parts: start, cart rails, feeders ----
        b.put((0, 0, 0), FLOOR)                                    # under the start block; the rest of the middle row stays empty
        b.put((-1, 0, -1), FLOOR); b.put((-1, 1, -1), START)          # block behind the cart (must stay a plain block)
        b.put((0, 0, -1), FLOOR); b.put((0, 1, -1), "powered_rail[shape=east_west,powered=false,waterlogged=false]")
        b.put((1, 0, -1), FLOOR); b.put((1, 1, -1), "rail[shape=east_west,waterlogged=false]")
        b.put((0, 1, 0), START); b.put((0, 2, 0), "stone_button[face=floor,facing=east,powered=false]")
        b.put((-1, 0, 1), FLOOR); b.put((-1, 1, 1), START)            # stop block at the end of the ride
        for x in (0, 1):
            b.put((x, 0, 1), FLOOR); b.put((x, 1, 1), "rail[shape=east_west,waterlogged=false]")
        # one redstone block powers its rail and 8 more each way (17 rails), so one goes under every 17th rail
        sources = {min(x, L) for x in range(10, L + 9, 17)}
        for z in (-1, 1):
            for x in range(2, L + 1):
                b.put((x, 0, z), "redstone_block" if x in sources else FLOOR)
                b.put((x, 1, z), "powered_rail[shape=east_west,powered=true,waterlogged=false]")
        b.put((L + 1, 0, -1), FLOOR); b.put((L + 1, 1, -1), "rail[shape=south_west,waterlogged=false]")
        b.put((L + 1, 0, 0), FLOOR); b.put((L + 1, 1, 0), "rail[shape=north_south,waterlogged=false]")
        b.put((L + 1, 0, 1), FLOOR); b.put((L + 1, 1, 1), "rail[shape=north_west,waterlogged=false]")
        b.put((-1, 0, 0), FLOOR); b.put((-1, 1, 0), "repeater[delay=1,facing=east,locked=false,powered=false]")
        b.put((-2, 0, 0), FLOOR); b.put((-2, 1, 0), START)            # G: powered 2 game ticks after the button
        # feeders: one per parity, climbing a staircase to each of its levels. A lane starts one block +x of
        # its feeder, at the feeder's tap; level t of a stack is fed from column ca (t even) or cb (t odd)
        arrive, x0 = {}, {}                                        # lane -> redstone ticks after the source, first x

        def stack(ks, start, din, ca, cb, prefix=()):
            levels = sorted({level(k) for k in ks})
            pts = list(prefix) + stack_points(start, [[-zl(k) for k in ks if level(k) == lv] for lv in levels], ca, cb)
            col = lambda k: ca if (level(k) - levels[0]) % 2 == 0 else cb
            ytap = lambda k: start[1] + LEVEL * (level(k) - levels[0])
            taps = {(col(k), ytap(k), -zl(k)): (1, 0) for k in ks}
            got = place_stack_feeder(b, pts, din, taps)
            for k in ks:
                arrive[k], x0[k] = got[(col(k), ytap(k), -zl(k))], col(k) + 1
        if E:
            stack(range(E), (-2, 1, -1), (0, -1), -2, -3)
            for k in range(E):
                arrive[k] += 1                                     # G is powered one redstone tick after the button
        if lanes[1]:
            gadget(b, -2, 0, flip=True)                            # odd lanes start 11 game ticks after G
            ox, oz = -4, 6
            b.put((ox, 0, oz), FLOOR); b.put((ox, 1, oz), START)  # the gadget powers this block
            # the odd lanes' first level is above the even ones: climb there in a zigzag beside the starter (flights
            # of LEVEL steps, a 3-block landing for a repeater, then back the other way in the next column)
            prefix, x, y, z, dz = [(-4, 1, 7), (-5, 1, 7), (-6, 1, 7)], -6, 1, 7, 1
            for f in range(je):
                for _ in range(LEVEL):
                    y, z = y + 1, z + dz
                    prefix.append((x, y, z))
                for _ in range(3):
                    z += dz
                    prefix.append((x, y, z))
                if f < je - 1 or x == -6:                          # turn into the other column (end in -7, heading -z)
                    x, dz = -13 - x, -dz                           # -6 <-> -7
                    prefix.append((x, y, z))
            if x == -6:                                            # no climb at all: step over to column -7
                prefix.append((-7, y, z))
            stack(range(E, E + len(lanes[1])), prefix.pop(), (0, 1), -7, -6, prefix)

        # ---- lanes ----
        for parity in (0, 1):
            for j, lane in enumerate(lanes[parity]):
                k = j + (E if parity else 0)
                z, y = zl(k), LEVEL * level(k)
                start_gt = (2 + GADGET_GT if parity else 0) + 2 * arrive[k]   # (G, the gadget,) the feeder
                prev = {"x": x0[k] - 1, "side": -1, "tau": start_gt}
                first = True
                cum = start_gt
                for tau, x, side, notes in lane["beats"]:
                    if first:
                        cells = path({"x": x0[k] - 1, "side": -1}, k, x, side)
                        filled = fill_from(cells, (tau - start_gt) // 2) if cells else None
                    else:
                        cells = path(prev, k, x, side)
                        filled = fill(cells, (tau - prev["tau"]) // 2) if cells else None
                    if filled is None:
                        raise RuntimeError(f"layout bug: lane {k} cannot reach the beat at tick {tau}")
                    place_path(b, filled, y)
                    cum += 2 * sum(c[4] for c in filled)
                    before = set(b.fire)
                    place_arm_step(b, x, -z if side < 0 else ZB[k], notes, side, cum, y)
                    for pos in set(b.fire) - before:
                        b.note_gt[pos] = tau - offset
                    prev, first = {"x": x, "side": side, "tau": tau}, False
        b.track = {"L": L, "lanes": E + len(lanes[1]), "even": E, "odd": len(lanes[1]), "far": None, "offset": offset,
                   "levels": level(E + len(lanes[1]) - 1) + 1}
        return b

    (po, far_o), (pb, far_b) = pack(-1), pack(1)
    wide = [3 + slot(k) * sp for k in range(TRACK_MAX_LANES)]
    Z, ZB = po + wide[len(po):], pb + wide[len(pb):]
    try:
        b = construct()
        b.track["far"] = max(far_o, far_b)
        return b
    except RuntimeError:                                       # a tighter lane could not be wired: keep the wide pitch
        Z, ZB = wide, list(wide)
        b = construct()
        b.track["far"] = max(Z[:b.track["lanes"]]) + 1 + max_arm
        return b


# ---------- outputs ----------

def _nbt(t, v):
    if t == "int":
        return struct.pack(">i", v)
    if t == "short":
        return struct.pack(">H", v)
    if t == "bytes":
        return struct.pack(">i", len(v)) + bytes(v)
    if t == "ints":
        return struct.pack(f">i{len(v)}i", len(v), *v)
    if t == "str":
        s = v.encode()
        return struct.pack(">H", len(s)) + s
    # compound
    ids = {"int": 3, "short": 2, "bytes": 7, "ints": 11, "str": 8, "compound": 10}
    return b"".join(bytes([ids[ct]]) + _nbt("str", k) + _nbt(ct, cv) for k, (ct, cv) in v.items()) + b"\0"


def bounds(b):
    xs, ys, zs = zip(*b.blocks)
    mn = (min(xs), min(ys), min(zs))
    return mn, tuple(max(a) - m + 1 for a, m in zip((xs, ys, zs), mn))


def write_schem(b, path):
    mn, (w, h, l) = bounds(b)
    if max(w, h, l) > 65535:
        sys.exit("build is too big for a schematic")
    palette = {"minecraft:air": 0}
    data = bytearray()
    for y in range(h):
        for z in range(l):
            for x in range(w):
                state = "minecraft:" + b.blocks.get((x + mn[0], y + mn[1], z + mn[2]), "air")
                i = palette.setdefault(state, len(palette))
                while True:                              # varint
                    byte = i & 0x7F
                    i >>= 7
                    data.append(byte | (0x80 if i else 0))
                    if not i:
                        break
    schem = {
        "Version": ("int", 3), "DataVersion": ("int", DATA["data_version"]),
        "Width": ("short", w), "Height": ("short", h), "Length": ("short", l),
        "Offset": ("ints", [0, 0, 0]),
        "Blocks": ("compound", {"Palette": ("compound", {k: ("int", v) for k, v in palette.items()}),
                                "Data": ("bytes", data)}),
    }
    raw = b"\x0a" + _nbt("str", "") + _nbt("compound", {"Schematic": ("compound", schem)})
    Path(path).write_bytes(gzip.compress(raw))
    return (w, h, l), mn


def mcfunction(b):
    """setblock commands relative to where it runs: the build's lowest corner goes at your feet."""
    mn, size = bounds(b)
    lines = ["# MidiBlock build for Minecraft Java 26.3. Run it from a datapack function while standing where",
             f"# the build's lowest corner should go. It fills {size[0]} x {size[1]} x {size[2]} blocks toward +x, +y, +z.",
             "# Builds over 65536 blocks need: /gamerule max_command_sequence_length 1000000",
             "# Redstone stops when you are farther away than the server's simulation distance, so the music stalls.",
             f"# To keep it all running, run this from the same spot: /forceload add ~ ~ ~{size[0] - 1} ~{size[2] - 1}"]
    for (x, y, z), s in sorted(b.blocks.items(), key=lambda kv: kv[0][1]):
        lines.append(f"setblock ~{x - mn[0]} ~{y - mn[1]} ~{z - mn[2]} minecraft:{s}")
    return "\n".join(lines) + "\n"


def materials(b):
    """{block id: count}, most common first."""
    count = defaultdict(int)
    for s in b.blocks.values():
        count[s.split("[")[0]] += 1
    return dict(sorted(count.items(), key=lambda kv: (-kv[1], kv[0])))


def stacks(n):
    s, r = divmod(n, 64)
    return f"{s} stack{'s' if s != 1 else ''} + {r}" if s else str(n)


def span(text):
    """'4-30' or '4:30' -> (4.0, 30.0), for --keep and --cut."""
    m = re.fullmatch(r"\s*(\d+(?:\.\d+)?)\s*[-:]\s*(\d+(?:\.\d+)?)\s*", text)
    if not m or float(m[1]) >= float(m[2]):
        raise argparse.ArgumentTypeError(f"expected start-end in seconds with start < end, like 4-30, got '{text}'")
    return float(m[1]), float(m[2])


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    p.add_argument("midi")
    p.add_argument("-o", "--out")
    p.add_argument("--map", help="overrides file")
    p.add_argument("--row", type=int, default=32, help="blocks before the snake turns")
    p.add_argument("--layout", choices=("track", "snake"), default="track",
                   help="track: straight out-and-back lanes beside a minecart ride (default); snake: compact, button only")
    p.add_argument("--max-arm", type=int, default=None, help="arm length (snake default 7: 14 notes per beat; track default 4: 8 per lane)")
    p.add_argument("--floor-block", help="block under the redstone (default smooth_stone)")
    p.add_argument("--beat-block", help="beat and start blocks (default white_concrete)")
    p.add_argument("--arm-block", help="arm blocks beside the note blocks (default light_gray_concrete)")
    p.add_argument("--instrument-block", action="append", default=[], metavar="INSTRUMENT=BLOCK",
                   help="block under an instrument's note blocks, e.g. bass=spruce_planks (repeatable; see nbdata.json)")
    p.add_argument("--transpose", type=int, default=0, help="semitones, not applied to drums")
    p.add_argument("--level", choices=("beginner", "intermediate", "advanced"), default="advanced",
                   help="fewer instruments, every note at its pitch: beginner = piano, bass, xylophone and drums; "
                        "intermediate adds guitar, flute and bell; advanced = every instrument")
    p.add_argument("--hz", type=int, choices=(10, 20), default=20, help="timing: 20 adds a second snake for odd game ticks")
    p.add_argument("--sustain", type=float, default=0.5, help="replay held wind/brass/synth notes every N seconds (0 = off)")
    p.add_argument("--no-swap", action="store_true", help="move out-of-range notes by octaves instead of swapping instrument")
    p.add_argument("--mcfunction", action="store_true", help="also write setblock commands (.mcfunction)")
    p.add_argument("--loop", action="store_true", help="snake: add a lever beside the button that repeats the song")
    p.add_argument("--compact", action="store_true",
                   help="snake: build sections played two or more times in a row once, as a ring that repeats "
                        "(one snake only: 10 Hz, or 20 Hz without odd-tick notes)")
    p.add_argument("--strictness", choices=list(STRICTNESS), default="standard", help="audio: how sure a note must be")
    p.add_argument("--quiet", type=int, default=0, help="audio: leave out notes quieter than this (0-127)")
    p.add_argument("--max-at-once", type=int, default=9, help="audio: keep only the loudest N notes that start together (9 = any)")
    p.add_argument("--chord-window", type=int, default=60, help="audio: notes starting within this many ms play as one chord (0 = off)")
    p.add_argument("--join-held", choices=list(JOIN), default="40",
                   help="audio: join a held note the detector split into quick repeats, unless a piece is louder "
                        "(quieter: only if not louder; 20/40: up to that %% louder; any; off)")
    p.add_argument("--melody", action="store_true", help="audio: keep only the top line (the singing or lead)")
    p.add_argument("--in-key", action="store_true", help="audio: move notes outside the song's key into it")
    p.add_argument("--save-midi", action="store_true", help="audio: also save the detected notes as a .mid")
    p.add_argument("--keep", type=span, help="keep only this range, in seconds, e.g. 4-30")
    p.add_argument("--cut", type=span, action="append", default=[], help="remove this section, e.g. 12.5-14 (repeatable)")
    a = p.parse_args(argv)
    if any("=" not in v for v in a.instrument_block):
        sys.exit("--instrument-block takes INSTRUMENT=BLOCK, e.g. bass=spruce_planks")
    set_blocks(a.floor_block, a.beat_block, a.arm_block, dict(v.split("=", 1) for v in a.instrument_block))
    if a.loop and a.layout != "snake":
        sys.exit("--loop works with --layout snake only (on the track you would have to re-board the cart)")
    if a.max_arm is None:
        a.max_arm = 4 if a.layout == "track" else 7
    if not 1 <= a.max_arm <= 13:
        sys.exit("--max-arm must be 1 to 13 (dust signal reach)")
    if not Path(a.midi).is_file():
        sys.exit(f"file not found: {a.midi}")
    source, swap = a.midi, not a.no_swap
    if Path(a.midi).suffix.lower() not in (".mid", ".midi", ".nbs", ".txt", ".jianpu", ".jly", ".musicxml", ".xml", ".mxl"):
        if not 1 <= a.max_at_once <= 9 or not 0 <= a.quiet <= 127:
            sys.exit("--max-at-once must be 1 to 9 and --quiet 0 to 127")
        if not 0 <= a.chord_window <= 200:
            sys.exit("--chord-window must be 0 to 200 ms")
        source, found, kept = detect_audio(a.midi, a.strictness, a.quiet, a.max_at_once, a.chord_window, a.join_held, a.melody, a.in_key)
        if not kept:
            sys.exit("no notes were detected" + (" after the --quiet and --max-at-once filters" if found else ""))
        print(f"detected {found} notes ({a.strictness})" + (f", {kept} kept after the filters" if kept != found else ""))
        if a.save_midi:
            save_midi(source, Path(a.out or a.midi).with_suffix(".mid"))
            print(f"saved the detected notes as {Path(a.out or a.midi).with_suffix('.mid')}")
        swap = swap and DETECT_SWAP
    steps, rep = read_notes(source, load_overrides(a.map), a.transpose, a.hz, a.sustain, swap, a.keep, a.cut,
                            drop_doubled=source is not a.midi, level=a.level)
    if not steps and (a.keep or a.cut):
        sys.exit("nothing left to build: the cut leaves no notes")
    if a.keep or a.cut:
        kept = f"keeping {a.keep[0]:g} to {a.keep[1]:g} s" if a.keep else "keeping all"
        rep["cut"] = kept + (f", {len(a.cut)} section{'s' if len(a.cut) > 1 else ''} removed" if a.cut else "")
    if a.layout == "snake":
        dropped = budget(steps, 2 * a.max_arm)
        if dropped:
            rep["dropped (beat full)"] = dropped
        b = build_song(steps, a.hz, a.row, a.max_arm, a.loop, a.compact)
        if a.compact:
            if any(s.startswith("sticky_piston") for s in b.blocks.values()):
                rep["compact"] = "not used: this song needs the two-snake 20 Hz layout (try --hz 10)"
            elif b.rings:
                saved = sum((k - 1) * n for k, n in b.rings)
                rep["compact"] = (f"{len(b.rings)} ring{'s' if len(b.rings) != 1 else ''} replay repeated sections, "
                                  f"{saved} fewer note blocks" + (f", {b.nudged} beats moved 1 tick to match" if b.nudged else ""))
            else:
                rep["compact"] = "no sections repeat back to back (at least 1.4 s long, twice in a row)"
    else:
        b = build_track(steps, a.hz, a.max_arm)                  # big chords spill into more lanes, nothing is dropped
        t = b.track
        rep["track"] = (f"ride length {t['L']} blocks each way, {t['lanes']} lane{'s' if t['lanes'] != 1 else ''} "
                        f"({t['even']} even, {t['odd']} odd tick) on {t['levels']} level{'s' if t['levels'] != 1 else ''}")
        if t["far"] > 45:
            print("warning: the outer lanes are over 45 blocks from the track; note blocks that far are hard to hear")
    out = a.out or str(Path(a.midi).with_suffix(".schem"))
    size, _ = write_schem(b, out)
    if a.mcfunction:
        Path(out).with_suffix(".mcfunction").write_text(mcfunction(b))
    busiest = max(steps, key=lambda t: len(steps[t]))
    for k, v in rep.items():
        print(f"{k}: {v}")
    print(f"beats: {len(steps)}, busiest: {len(steps[busiest])} notes at {busiest / a.hz:.2f} s")
    print(f"size: {size[0]} x {size[1]} x {size[2]} (x, y, z), blocks: {len(b.blocks)}")
    print("materials: " + ", ".join(f"{k} {stacks(v)}" for k, v in materials(b).items()))
    if max(size[0], size[2]) > 256:
        print("warning: over 256 blocks on a side; it may be slow to paste")
    print(f"wrote {out}" + (f" and {Path(out).with_suffix('.mcfunction')}" if a.mcfunction else ""))


if __name__ == "__main__":
    main()
