# Sound files

`manifest.json` lists every sound: id, file, category, length, volume, loop, availability, licence. No code has to change to swap one.

- Swap a sound: put a new file (MP3, OGG or WAV) in its place, or point `file` to another one and set `seconds`, `license` and `credit`.
- The dance plays the first sound of `cues.dance` that is there: the recording (`lululu-viral`, the same file as `exit-song`), else our own `lululu`. Another recording: only with permission of its owner; change `file`, `seconds`, `license` and `credit`. Two entries may share a file.
- `cues` says which sounds belong to what happens in the game; with several, one is picked at random.
- A wrong entry is left out, a missing file is shown as missing. Nothing else is played in its place.

All sounds here now were made for this game by `python3 tools/make_sounds.py` (calculated, no recordings). "La Cucaracha" is a traditional tune in the public domain.
