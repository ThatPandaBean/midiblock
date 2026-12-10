# MidiBlock vs. the two existing tools

Sources: the crare site itself (https://crare.github.io/midi-to-minecraft/) and Hyperchoron's README and source (https://github.com/thomas-xin/hyperchoron, version 1.1.17, last commit Dec 9, 2025). Checked Dec 9, 2026.

## crare's MIDI to Minecraft (web app)

Good:
- Materials list: note blocks, repeaters, dust and instrument blocks, counted in stacks, plus raw resources (logs, stone, redstone).
- Piano-roll view of each instrument track with playback, single-track playback and volume.
- Build helper for survival: draggable markers for column and row progress, and you can click a note block to mark "last placed".
- Exports: JSON per track, spreadsheet (.xlsx/.ods/.csv), Minecraft function, and a Bedrock .mcpack.
- Option to remove silence at the start of the song.
- Saves repeaters by branching a lane off another (T-junctions).

Bad:
- No pasteable schematic. Its "schematic" is a picture, and the site itself says it "is not an exact representation of how the redstone needs to be wired". Chords need extra wiring you work out yourself.
- No copper trumpets: its block list stops at the 16 classic instruments.
- Each instrument is a separate lane, so big songs get long and wide, and lanes must be kept apart by hand.
- Bedrock exports need every note tuned by hand after placing.

## Hyperchoron (Python command-line tool)

Good:
- Range swapping: when a note is out of range it switches to an instrument that covers it, instead of moving it by an octave. That gives about 6 octaves.
- Extra drum sounds: some drum hits use mob heads, trapdoors, fence gates or dispensers, so the kit isn't only three sounds.
- Sustain: long notes are replayed so they don't fade.
- Polyphony budget: when too many notes play at once, the quietest are dropped instead of failing.
- Velocity becomes volume, by placing quiet notes farther from where the player rides.
- 20 Hz timing (one game tick) using a piston-and-leaves circuit, and tempo syncing that handles triplets.
- Pitch bends are turned into grace notes.
- Many input and output formats (.nbs, .litematic, .schem, .mcfunction, and formats for other games).

Bad:
- No copper trumpets: its instrument tables have no trumpet entries.
- The player has to ride a minecart through the build to hear it. The README says the minecart option is "only semi-functional".
- Command line only, with heavy dependencies (numpy, litemapy, optional Rust and large audio packages). The README warns big batches can use several gigabytes of RAM.
- The builds are huge and complex, so they're hard to understand or fix by hand.
- The README says results change between versions: "often making one thing sound better will make another sound worse".
- No releases, and no commits since Dec 2025.

## Where MidiBlock already stands

- Pastes as a real Sponge .schem, with every repeater and wire placed.
- Has all 20 instruments, including the 26.1 copper trumpets.
- One button starts it, and you can stand anywhere.
- Tested in a real 26.3 server.
- 10 Hz timing, so notes snap to 0.1 s.
- Notes outside an instrument's range move by octaves.
- A chord bigger than the arms can hold stops the build with an error.
