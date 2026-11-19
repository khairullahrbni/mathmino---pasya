# Optional MATHMINO Audio Assets

The current game creates its original looping soundtrack and sound effects in `src/components/props/audioSystem.ts`; no audio files are required for playback.

If replacing the synthesized tracks with audio you own or are licensed to use, add optimized local files here and update the audio manager to load them:

- `langkah-ceria.ogg`: seamless looping version of Langkah Ceria.
- `taman-angka.ogg`: seamless looping version of Taman Angka.
- `teka-teki-bintang.ogg`: seamless looping version of Teka-Teki Bintang.
- `ruang-fokus.ogg`: seamless looping version of Ruang Fokus.
- `sfx-click.ogg`: short button feedback, mono, 44.1 kHz.
- `sfx-tile.ogg`: domino selection, mono, 44.1 kHz.
- `sfx-correct.ogg`: correct answer cue, mono, 44.1 kHz.
- `sfx-wrong.ogg`: incorrect answer cue, mono, 44.1 kHz.
- `sfx-level-complete.ogg`: level completion cue, mono, 44.1 kHz.
- `sfx-game-over.ogg`: blocked/game-over cue, mono, 44.1 kHz.

Use seamless Ogg Vorbis loops, stereo at 44.1 kHz (about 96-128 kbps). Keep effects short (preferably under one second) and normalized to avoid clipping. Use an equivalent MP3 file only when required by a target browser. Do not add unlicensed music or hotlink external audio.