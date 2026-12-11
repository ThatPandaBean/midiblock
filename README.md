# MidiBlock

**Try it: https://midiblock.vercel.app**

Turn a MIDI file, a recording or a video into a Minecraft Java 26.3 note block build. Save it as a schematic and paste it with WorldEdit or Litematica, or place it with a datapack function. Everything runs in your browser: no server, no account, no API key, and your files are never uploaded.

## What you can do

**Start**
- Drop in a MIDI file, or try the built-in example.
- Search for a song: Find a song searches [BitMidi](https://bitmidi.com), a free MIDI library (mostly classics, games and older pop), and one click loads a result. For newer songs, the same search opens on [Noteblock World](https://noteblock.world), where people share songs already arranged for note blocks.
- Type a song in numbered notation (简谱): Type numbered notation opens a box that reads the [jianpu-ly](https://ssb22.user.srcf.net/mwrhome/jianpu-ly.html) text style (`1=C 4/4 4=95`, then `3 2 | 1 7 1 5 5. 2 |`), with chords and several parts (`NextPart`), each its own part with its own instrument. A `.txt` file in that style works too. Read numbered notation sheet fills the box with a draft read from a printed numbered-notation sheet, on your device (`web/sheetread.js`; PDFs are drawn with [PDF.js](https://mozilla.github.io/pdf.js/), loaded only when you open one). Clean, computer-made sheets read almost perfectly; small, dense or watermarked scans come out rough, so check every bar. Staff notation pictures aren't read: turn them into MusicXML with a free app such as Audiveris and drop that in.
- Drop in sheet music as MusicXML (`.musicxml`, `.xml` or compressed `.mxl`), as MuseScore exports it or a sheet music reader such as [Audiveris](https://github.com/Audiveris/audiveris) (free, reads staff notation from a picture or PDF) makes it. Each part keeps its name and instrument; repeats play once, as written.
- Drop in a Note Block Studio song (`.nbs`, like the ones you download from Noteblock World). Each instrument in it becomes its own part, and every note keeps the instrument and pitch it was written with.
- Drop in an audio or video file (mp3, wav, mp4, webm and more). Spotify's Basic Pitch model detects the notes as one piano part.
- Record from your microphone: sing, hum or play, press Stop, and the notes are detected the same way. A recording is one instrument (piano, or whichever you pick); the whole tune moves by octaves to fit it, and you can save the recording (under the name in the Name box). A recording keeps one note at a time, so a voice sliding into a note or a ghost note an octave up is left out, and In key is on.

**Pick a layout**
- **Minecart track** (default): sit in the cart, press the button, and ride beside the notes as they play, out and back. Fast parts are spread over more lanes, stacked upward in levels of 2 like shelves (4 blocks apart), so every note stays close to the rail.
- **Snake**: a compact build you stand next to and start with a button. At 20 Hz its two parts (even and odd game ticks) run side by side, turning together. Rows are packed with 3 empty blocks between them; one beat holds 2 notes per arm block (14 by default). Add a loop lever and the song repeats until you turn it off. Tick Reuse repeats and a section played two or more times in a row is built once, as a ring that plays it again (one snake only: 10 Hz, or songs with no odd-tick notes).

**Shape the song**
- Pick a level: Beginner (piano, bass, xylophone and drums), Intermediate (adds guitar, flute and bell) or Advanced (every instrument). Every level keeps every note at its own pitch and time; fewer levels just mean fewer different blocks to gather.
- Pick a note block instrument for each MIDI part, or untick parts and instruments to leave them out.
- Transpose, 20 Hz or 10 Hz timing, sustain for held notes.
- Notes outside an instrument's two octaves move to a related instrument, or by octaves.
- Cut it: keep one range and remove sections, on a timeline under the map.
- For detected audio: In key (guess the song's key and move notes that land outside it, like a hummed note between two notes, to the nearest note in it; for a recording, each note's pitch is measured from your voice and snapped to the key, allowing for your own tuning), a Key picker for when the guess is wrong (best guesses first), Melody only (keep just the top line, usually the singing or lead, and leave out the chords and bass under it), strictness, joining held notes the detector split into quick repeats, chord snapping, a quiet-note cutoff and a max-notes-at-once limit.

**Pick the blocks**
- Swap the floor, beat and arm blocks (smooth stone, white and light gray concrete by default) for cheaper or nicer ones: cobblestone, stone bricks, deepslate, quartz, any concrete color and more. The floor can also be glass or stained glass.
- Pick the block under each instrument from the ones that give the same sound: any planks for bass, sand, gravel or concrete powder for snare, glass for hat, any wool for guitar, cut or chiseled copper for trumpets, and more.
- On the track, lanes on a level are packed with 3 empty blocks between a lane's outermost note block and the next lane, and one redstone block powers every 17 rails.

**Check it**
- A top-down map of the build. Hover a block to see what it is and when it plays.
- A preview with simple browser tones. On the track, a cart moves along the map.
- A report of moved, merged and dropped notes, and a materials list in stacks.

**Save**
- A Sponge `.schem` (v3) for WorldEdit and Litematica.
- A `.mcfunction` of setblock commands, for servers without mods.

## Riding the track

1. Paste the build and put a minecart on the rail next to the white block with the button.
2. Get in and press the button.
3. Don't press W while riding: it pushes the cart ahead of the music.

## Python version

The same generator as a command line tool, with the same output as the website for MIDI, `.nbs`, numbered notation and MusicXML files:

    pip install mido numpy onnxruntime
    python midi2nb.py song.mid
    python midi2nb.py song.nbs --level beginner
    python midi2nb.py song.txt
    python midi2nb.py score.mxl
    python midi2nb.py clip.mp3 --strictness standard --save-midi
    python midi2nb.py song.mp3 --melody --in-key
    python midi2nb.py song.mid --layout snake --keep 4-30 --cut 12-14 --mcfunction
    python midi2nb.py song.mid --floor-block cobblestone --beat-block quartz_block --arm-block blue_concrete
    python midi2nb.py song.mid --layout snake --loop --floor-block glass --instrument-block bass=spruce_planks
    python midi2nb.py song.mid --layout snake --hz 10 --compact

- Audio and video need [ffmpeg](https://ffmpeg.org) on the PATH. The model downloads once into `~/.cache/midiblock`.
- `python midi2nb.py --help` lists every option.

## Run it

The website is plain static files in `web/`. Serve the folder and open it:

    python -m http.server 8000 --directory web

Then go to http://localhost:8000.

Pushing to `main` deploys the website to https://midiblock.vercel.app automatically.

Tests:
- `python test_midi2nb.py`: checks timing, wiring, cutting, both layouts and detection.
- `node web/test.mjs`: checks that the website builds exactly the same files as the Python version.

## How it was tested

- Builds were placed in a real Minecraft 26.3 server with the `.mcfunction` export. Every note block fired once, on its expected game tick, with the expected instrument.
- On the track, a real minecart was beside each note when it played: usually within 1 block, at most about 3 at the turn.
- The minecart speed (8 blocks/s) was measured in the same server.
- Every block offered under an instrument was placed under a note block in the same server and gave that instrument.
- The loop lever and glass floors were tested there too: with the lever on, the song played again on the expected ticks; turned off, it stopped after the current round.

## Limits

**Pasting**
- WorldEdit and Litematica pasting has not been tested yet.

**Sound**
- Notes are rounded to 0.05 s (20 Hz) or 0.1 s (10 Hz).
- On the track, notes on odd game ticks sit in the outer lanes, so they can sound quieter.
- The preview uses browser tones, not Minecraft's sounds.

**Detection**
- Works best on one clear instrument or voice. Full songs with drums and singing come out messy.
- It can't tell instruments apart, so everything becomes one part. Melody only helps with songs, but it keeps whatever is highest, which is sometimes a synth or hi-hat and not the voice.

**Songs from files**
- Custom sounds in a Note Block Studio song play as piano at the same pitch.
- Song search needs bitmidi.com to be up. Noteblock World downloads need a free account there, so that part is a link, not a button that loads the song.

**Stalls**
- Redstone only runs within the server's simulation distance of a player. Walk away from a part that is still playing and it pauses, so the rest comes in late. Stay near the middle, or force-load the build (the `.mcfunction` file has the `/forceload` command at the top).

**Size**
- Long or busy songs make big builds. The track is as long as half the song at 8 blocks/s.

## Built with

- [Basic Pitch](https://github.com/spotify/basic-pitch) and [basic-pitch-ts](https://github.com/spotify/basic-pitch-ts) by Spotify, with [TensorFlow.js](https://github.com/tensorflow/tfjs), loaded from jsDelivr (Apache-2.0)
- The Python note detection is adapted from Basic Pitch's code (Apache-2.0, see [LICENSES/Apache-2.0.txt](LICENSES/Apache-2.0.txt))
- [mido](https://github.com/mido/mido) (MIT), [numpy](https://numpy.org) (BSD), [onnxruntime](https://github.com/microsoft/onnxruntime) (MIT)
- Instrument blocks and ranges from the [Minecraft Wiki](https://minecraft.wiki/w/Note_Block)
- Block textures in the block picker are Mojang's, loaded from the [Minecraft Wiki](https://minecraft.wiki) at runtime (not stored in this repo)
- Example song: Ode to Joy (Beethoven, public domain)

Not an official Minecraft product. Not approved by or associated with Mojang or Microsoft.

## License

[PolyForm Noncommercial 1.0.0](LICENSE). You may use, change and share the code for noncommercial purposes. Selling it or using it commercially is not allowed.

The libraries and models listed above have their own licenses.
