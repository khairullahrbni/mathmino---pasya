export type GameSound = 'click' | 'tile' | 'answerSelect' | 'snap' | 'correct' | 'wrong' | 'tick' | 'levelComplete' | 'gameOver';
export type MusicScene = 'home' | 'menu' | 'game' | 'handoff' | 'result' | 'off';
export type MusicTrackId = 'sunny-steps' | 'number-garden' | 'star-puzzle' | 'quiet-focus';

export interface MusicTrack {
  id: MusicTrackId;
  title: string;
  mood: string;
}

export interface AudioSettings {
  musicMuted: boolean;
  musicVolume: number;
  sfxMuted: boolean;
  sfxVolume: number;
  selectedTrack: MusicTrackId;
  musicPlaying: boolean;
  shuffle: boolean;
}

interface TrackComposition extends MusicTrack {
  tempo: number;
  melody: number[];
  bass: number[];
  chords: number[][];
}

const MUTE_STORAGE_KEY = 'mathmino_audio_muted';
const LEGACY_VOLUME_STORAGE_KEY = 'mathmino_audio_volume';
const MUSIC_MUTE_STORAGE_KEY = 'mathmino_audio_music_muted';
const MUSIC_VOLUME_STORAGE_KEY = 'mathmino_audio_music_volume';
const SFX_MUTE_STORAGE_KEY = 'mathmino_audio_sfx_muted';
const SFX_VOLUME_STORAGE_KEY = 'mathmino_audio_sfx_volume';
const TRACK_STORAGE_KEY = 'mathmino_audio_track';
const SHUFFLE_STORAGE_KEY = 'mathmino_audio_shuffle';
const PLAYBACK_STORAGE_KEY = 'mathmino_audio_playing';
const AUDIO_CHANGE_EVENT = 'mathmino-audio-change';
const MASTER_GAIN = 0.86;
const MUSIC_GAIN = 0.45;
const SFX_GAIN = 1;
const SCENE_LEVELS: Record<MusicScene, number> = {
  home: 1,
  menu: 0.42,
  game: 0.72,
  handoff: 0.25,
  result: 0.18,
  off: 0,
};

export const MUSIC_TRACKS: TrackComposition[] = [
  {
    id: 'sunny-steps',
    title: 'Langkah Ceria',
    mood: 'Ceria',
    tempo: 100,
    melody: [72, 76, 79, 76, 74, 79, 83, 79, 69, 72, 76, 72, 69, 72, 77, 72],
    bass: [48, 43, 45, 41],
    chords: [[60, 64, 67, 72], [55, 59, 62, 67], [57, 60, 64, 69], [53, 57, 60, 65]],
  },
  {
    id: 'number-garden',
    title: 'Taman Angka',
    mood: 'Santai',
    tempo: 88,
    melody: [76, 79, 83, 81, 79, 76, 72, 76, 74, 77, 81, 79, 77, 74, 71, 74],
    bass: [52, 47, 48, 45],
    chords: [[64, 67, 71, 76], [59, 62, 66, 71], [60, 64, 67, 72], [57, 60, 64, 69]],
  },
  {
    id: 'star-puzzle',
    title: 'Teka-Teki Bintang',
    mood: 'Playful',
    tempo: 112,
    melody: [67, 71, 74, 79, 76, 74, 71, 67, 69, 72, 76, 81, 79, 76, 72, 69],
    bass: [43, 47, 45, 48],
    chords: [[55, 59, 62, 67], [59, 62, 66, 71], [57, 60, 64, 69], [60, 64, 67, 72]],
  },
  {
    id: 'quiet-focus',
    title: 'Ruang Fokus',
    mood: 'Tenang',
    tempo: 76,
    melody: [69, 72, 76, 72, 71, 74, 79, 74, 67, 71, 74, 71, 69, 72, 76, 72],
    bass: [45, 40, 43, 41],
    chords: [[57, 60, 64, 69], [52, 55, 59, 64], [55, 59, 62, 67], [53, 57, 60, 65]],
  },
];

let settings: AudioSettings = {
  musicMuted: false,
  musicVolume: 0.58,
  sfxMuted: false,
  sfxVolume: 1,
  selectedTrack: 'sunny-steps',
  musicPlaying: true,
  shuffle: false,
};
let preferencesLoaded = false;
let context: AudioContext | null = null;
let masterGain: GainNode | null = null;
let musicBusGain: GainNode | null = null;
let sfxBusGain: GainNode | null = null;
let musicSource: AudioBufferSourceNode | null = null;
let musicSourceGain: GainNode | null = null;
let musicSourceTrack: MusicTrackId | null = null;
let musicBuffers = new Map<MusicTrackId, AudioBuffer>();
let musicScene: MusicScene = 'off';
let lastSpecificSoundAt = Number.NEGATIVE_INFINITY;
let lastClickSoundAt = Number.NEGATIVE_INFINITY;
let listenersInstalled = false;
let shuffleHistory: MusicTrackId[] = [];

function boundedVolume(value: string | null, fallback: number) {
  if (value === null) return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.max(0, Math.min(1, parsed)) : fallback;
}

function loadPreferences() {
  if (preferencesLoaded) return;
  preferencesLoaded = true;
  try {
    const legacyMuted = localStorage.getItem(MUTE_STORAGE_KEY) === 'true';
    const legacyVolume = localStorage.getItem(LEGACY_VOLUME_STORAGE_KEY);
    const selectedTrack = localStorage.getItem(TRACK_STORAGE_KEY);
    settings = {
      musicMuted: localStorage.getItem(MUSIC_MUTE_STORAGE_KEY) === 'true' || (!localStorage.getItem(MUSIC_MUTE_STORAGE_KEY) && legacyMuted),
      musicVolume: boundedVolume(localStorage.getItem(MUSIC_VOLUME_STORAGE_KEY), boundedVolume(legacyVolume, 0.58)),
      sfxMuted: localStorage.getItem(SFX_MUTE_STORAGE_KEY) === 'true' || (!localStorage.getItem(SFX_MUTE_STORAGE_KEY) && legacyMuted),
      sfxVolume: boundedVolume(localStorage.getItem(SFX_VOLUME_STORAGE_KEY), 1),
      selectedTrack: MUSIC_TRACKS.some(track => track.id === selectedTrack) ? selectedTrack as MusicTrackId : 'sunny-steps',
      musicPlaying: localStorage.getItem(PLAYBACK_STORAGE_KEY) !== 'false',
      shuffle: localStorage.getItem(SHUFFLE_STORAGE_KEY) === 'true',
    };
  } catch {
    settings = {
      musicMuted: false,
      musicVolume: 0.58,
      sfxMuted: false,
      sfxVolume: 1,
      selectedTrack: 'sunny-steps',
      musicPlaying: true,
      shuffle: false,
    };
  }
}

export function readAudioSettings(): AudioSettings {
  loadPreferences();
  return { ...settings };
}

export function readAudioMuted() {
  const current = readAudioSettings();
  return current.musicMuted && current.sfxMuted;
}

export function getMusicTracks(): MusicTrack[] {
  return MUSIC_TRACKS.map(({ id, title, mood }) => ({ id, title, mood }));
}

function emitSettings() {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<AudioSettings>(AUDIO_CHANGE_EVENT, {
    detail: { ...settings },
  }));
}

function persist(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Audio preferences are optional when browser storage is unavailable.
  }
}

function ensureAudioGraph() {
  if (typeof window === 'undefined') return null;
  loadPreferences();
  try {
    const AudioContextConstructor = window.AudioContext;
    if (!AudioContextConstructor) return null;
    context ??= new AudioContextConstructor();
    if (!masterGain) {
      masterGain = context.createGain();
      musicBusGain = context.createGain();
      sfxBusGain = context.createGain();
      masterGain.gain.value = MASTER_GAIN;
      musicBusGain.gain.value = settings.musicMuted ? 0 : 1;
      sfxBusGain.gain.value = settings.sfxMuted ? 0 : settings.sfxVolume * SFX_GAIN;
      musicBusGain.connect(masterGain);
      sfxBusGain.connect(masterGain);
      masterGain.connect(context.destination);
    }
    return context;
  } catch {
    return null;
  }
}

function noteFrequency(midi: number) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function addMusicVoice(
  samples: Float32Array,
  sampleRate: number,
  frequency: number,
  startSeconds: number,
  durationSeconds: number,
  amplitude: number,
  harmonics = false,
) {
  const start = Math.max(0, Math.floor(startSeconds * sampleRate));
  const end = Math.min(samples.length, Math.ceil((startSeconds + durationSeconds) * sampleRate));
  const attackSamples = Math.max(1, Math.floor(sampleRate * 0.025));
  const releaseSamples = Math.max(1, Math.floor(sampleRate * 0.1));

  for (let index = start; index < end; index += 1) {
    const elapsed = (index - start) / sampleRate;
    const remaining = (end - index) / sampleRate;
    const envelope = Math.min(1, (index - start) / attackSamples, remaining / (releaseSamples / sampleRate));
    const phase = 2 * Math.PI * frequency * elapsed;
    const fundamental = Math.sin(phase);
    const overtone = harmonics ? Math.sin(phase * 2) * 0.16 : 0;
    samples[index] += (fundamental + overtone) * amplitude * Math.max(0, envelope);
  }
}

function createMusicBuffer(audioContext: AudioContext, track: TrackComposition) {
  const sampleRate = 22050;
  const beatSeconds = 60 / track.tempo;
  const beatCount = track.melody.length;
  const duration = beatSeconds * beatCount;
  const buffer = audioContext.createBuffer(1, Math.ceil(sampleRate * duration), sampleRate);
  const samples = buffer.getChannelData(0);

  track.melody.forEach((note, index) => {
    addMusicVoice(samples, sampleRate, noteFrequency(note), index * beatSeconds, beatSeconds * 0.72, 0.12, true);
  });

  track.bass.forEach((note, index) => {
    addMusicVoice(samples, sampleRate, noteFrequency(note), index * beatSeconds * 4, beatSeconds * 3.7, 0.065);
  });

  const chordSteps = beatCount / track.chords.length;
  for (let step = 0; step < beatCount * 2; step += 1) {
    const chord = track.chords[Math.floor(step / (chordSteps * 2))];
    const note = chord[(step + Math.floor(step / 4)) % chord.length] + 12;
    addMusicVoice(samples, sampleRate, noteFrequency(note), step * beatSeconds / 2, beatSeconds * 0.28, 0.022, true);
  }

  const fadeSamples = Math.floor(sampleRate * 0.04);
  for (let index = 0; index < samples.length; index += 1) {
    const fadeIn = Math.min(1, index / fadeSamples);
    const fadeOut = Math.min(1, (samples.length - 1 - index) / fadeSamples);
    samples[index] = Math.max(-0.9, Math.min(0.9, samples[index] * Math.max(0, Math.min(fadeIn, fadeOut))));
  }

  return buffer;
}

function stopMusic(fadeSeconds = 0.22) {
  if (!musicSource || !context || !musicSourceGain) return;
  const source = musicSource;
  const sourceGain = musicSourceGain;
  musicSource = null;
  musicSourceGain = null;
  musicSourceTrack = null;
  const stopAt = context.currentTime + fadeSeconds;
  sourceGain.gain.cancelScheduledValues(context.currentTime);
  sourceGain.gain.setTargetAtTime(0, context.currentTime, Math.max(0.025, fadeSeconds / 4));
  try {
    source.stop(stopAt);
    window.setTimeout(() => {
      source.disconnect();
      sourceGain.disconnect();
    }, Math.ceil(fadeSeconds * 1000) + 60);
  } catch {
    source.disconnect();
    sourceGain.disconnect();
  }
}

function startMusic() {
  if (!context || !musicBusGain || musicSource) return;
  try {
    const track = MUSIC_TRACKS.find(item => item.id === settings.selectedTrack) ?? MUSIC_TRACKS[0];
    let buffer = musicBuffers.get(track.id);
    if (!buffer) {
      buffer = createMusicBuffer(context, track);
      musicBuffers.set(track.id, buffer);
    }
    const source = context.createBufferSource();
    const sourceGain = context.createGain();
    source.buffer = buffer;
    source.loop = true;
    sourceGain.gain.setValueAtTime(0, context.currentTime);
    source.connect(sourceGain);
    sourceGain.connect(musicBusGain);
    source.start();
    musicSource = source;
    musicSourceGain = sourceGain;
    musicSourceTrack = track.id;
  } catch {
    musicSource = null;
    musicSourceGain = null;
    musicSourceTrack = null;
  }
}

function updateMusic() {
  const audioContext = ensureAudioGraph();
  if (!audioContext || !musicBusGain) return;
  const hidden = typeof document !== 'undefined' && document.visibilityState === 'hidden';
  const level = settings.musicMuted || hidden ? 0 : settings.musicVolume * MUSIC_GAIN * SCENE_LEVELS[musicScene];
  const shouldPlay = level > 0.0001 && settings.musicPlaying && audioContext.state === 'running';

  if (!shouldPlay) {
    stopMusic(0.2);
    return;
  }
  if (musicSource && musicSourceTrack !== settings.selectedTrack) stopMusic(0.24);
  if (!musicSource) startMusic();
  if (musicSourceGain) {
    musicSourceGain.gain.setTargetAtTime(level, audioContext.currentTime, 0.2);
  }
}

function unlockAudio() {
  const audioContext = ensureAudioGraph();
  if (!audioContext) return;
  if (audioContext.state === 'suspended') {
    void audioContext.resume().then(updateMusic).catch(() => undefined);
  } else {
    updateMusic();
  }
}

export function initializeAudioManager() {
  if (typeof document === 'undefined' || listenersInstalled) return () => undefined;
  listenersInstalled = true;

  const onUserInteraction = () => {
    if (!settings.musicMuted || !settings.sfxMuted) unlockAudio();
  };
  const onClick = (event: MouseEvent) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const control = target.closest('button, a, [role="button"]');
    if (!control || control.getAttribute('aria-disabled') === 'true' || control.hasAttribute('disabled')) return;
    const clickTime = event.timeStamp || performance.now();
    window.setTimeout(() => {
      if (lastSpecificSoundAt >= clickTime - 140) return;
      playGameSound('click');
    }, 0);
  };
  const onVisibilityChange = () => {
    if (document.visibilityState === 'visible' && (!settings.musicMuted || !settings.sfxMuted)) unlockAudio();
    else updateMusic();
  };
  const onPageHide = () => stopMusic(0.08);

  document.addEventListener('pointerdown', onUserInteraction, { capture: true, passive: true });
  document.addEventListener('keydown', onUserInteraction, true);
  document.addEventListener('click', onClick);
  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('pagehide', onPageHide);

  return () => {
    document.removeEventListener('pointerdown', onUserInteraction, true);
    document.removeEventListener('keydown', onUserInteraction, true);
    document.removeEventListener('click', onClick);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    window.removeEventListener('pagehide', onPageHide);
    listenersInstalled = false;
    musicScene = 'off';
    stopMusic(0.08);
  };
}

export function setMusicScene(scene: MusicScene) {
  musicScene = scene;
  updateMusic();
}

export function setMusicMuted(nextMuted: boolean) {
  loadPreferences();
  settings = { ...settings, musicMuted: nextMuted };
  persist(MUSIC_MUTE_STORAGE_KEY, String(nextMuted));
  const audioContext = ensureAudioGraph();
  if (!nextMuted && audioContext) unlockAudio();
  if (musicBusGain && context) musicBusGain.gain.setTargetAtTime(nextMuted ? 0 : 1, context.currentTime, 0.05);
  updateMusic();
  emitSettings();
}

export function setMusicVolume(nextVolume: number) {
  loadPreferences();
  settings = { ...settings, musicVolume: Math.max(0, Math.min(1, Number.isFinite(nextVolume) ? nextVolume : 0)) };
  persist(MUSIC_VOLUME_STORAGE_KEY, String(settings.musicVolume));
  updateMusic();
  emitSettings();
}

export function setSfxMuted(nextMuted: boolean) {
  loadPreferences();
  settings = { ...settings, sfxMuted: nextMuted };
  persist(SFX_MUTE_STORAGE_KEY, String(nextMuted));
  const audioContext = ensureAudioGraph();
  if (!nextMuted && audioContext) unlockAudio();
  if (sfxBusGain && context) sfxBusGain.gain.setTargetAtTime(nextMuted ? 0 : settings.sfxVolume * SFX_GAIN, context.currentTime, 0.05);
  emitSettings();
}

export function setSfxVolume(nextVolume: number) {
  loadPreferences();
  settings = { ...settings, sfxVolume: Math.max(0, Math.min(1, Number.isFinite(nextVolume) ? nextVolume : 0)) };
  persist(SFX_VOLUME_STORAGE_KEY, String(settings.sfxVolume));
  const audioContext = ensureAudioGraph();
  if (!settings.sfxMuted && audioContext) {
    sfxBusGain?.gain.setTargetAtTime(settings.sfxVolume * SFX_GAIN, audioContext.currentTime, 0.05);
  }
  emitSettings();
}

export function setAudioMuted(nextMuted: boolean) {
  setMusicMuted(nextMuted);
  setSfxMuted(nextMuted);
}

export function setAudioVolume(nextVolume: number) {
  setMusicVolume(nextVolume);
}

export function setMusicTrack(trackId: MusicTrackId) {
  if (!MUSIC_TRACKS.some(track => track.id === trackId)) return;
  loadPreferences();
  if (settings.selectedTrack === trackId) return;
  if (settings.shuffle && settings.selectedTrack) shuffleHistory.push(settings.selectedTrack);
  settings = { ...settings, selectedTrack: trackId };
  persist(TRACK_STORAGE_KEY, trackId);
  updateMusic();
  emitSettings();
}

export function stepMusicTrack(direction: -1 | 1) {
  loadPreferences();
  if (settings.shuffle && direction === 1 && MUSIC_TRACKS.length > 1) {
    const choices = MUSIC_TRACKS.filter(track => track.id !== settings.selectedTrack);
    const next = choices[Math.floor(Math.random() * choices.length)];
    setMusicTrack(next.id);
    return;
  }
  if (settings.shuffle && direction === -1 && shuffleHistory.length > 0) {
    const previous = shuffleHistory.pop();
    if (previous) setMusicTrack(previous);
    return;
  }
  const currentIndex = MUSIC_TRACKS.findIndex(track => track.id === settings.selectedTrack);
  const nextIndex = (currentIndex + direction + MUSIC_TRACKS.length) % MUSIC_TRACKS.length;
  setMusicTrack(MUSIC_TRACKS[nextIndex].id);
}

export function setShuffleEnabled(enabled: boolean) {
  loadPreferences();
  settings = { ...settings, shuffle: enabled };
  if (!enabled) shuffleHistory = [];
  persist(SHUFFLE_STORAGE_KEY, String(enabled));
  emitSettings();
}

export function toggleMusicPlayback() {
  loadPreferences();
  settings = { ...settings, musicPlaying: !settings.musicPlaying };
  persist(PLAYBACK_STORAGE_KEY, String(settings.musicPlaying));
  if (settings.musicPlaying) unlockAudio();
  else stopMusic(0.16);
  updateMusic();
  emitSettings();
}

function tone(
  audioContext: AudioContext,
  frequency: number,
  duration: number,
  amplitude: number,
  options: { delay?: number; endFrequency?: number; type?: OscillatorType } = {}
) {
  if (!sfxBusGain || settings.sfxMuted || settings.sfxVolume <= 0) return;
  const start = audioContext.currentTime + (options.delay ?? 0);
  const oscillator = audioContext.createOscillator();
  const gain = audioContext.createGain();
  oscillator.type = options.type ?? 'sine';
  oscillator.frequency.setValueAtTime(frequency, start);
  if (options.endFrequency) {
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(1, options.endFrequency), start + duration);
  }
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(amplitude, start + Math.min(0.012, duration * 0.25));
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  oscillator.connect(gain);
  gain.connect(sfxBusGain);
  oscillator.start(start);
  oscillator.stop(start + duration + 0.015);
}

export function playGameSound(sound: GameSound) {
  loadPreferences();
  lastSpecificSoundAt = performance.now();
  if (sound === 'snap' || sound === 'correct' || sound === 'wrong') vibrate(sound);
  if (settings.sfxMuted || settings.sfxVolume <= 0) return;

  const audioContext = ensureAudioGraph();
  if (!audioContext) return;
  if (audioContext.state === 'suspended') void audioContext.resume().catch(() => undefined);
  if (sound === 'click') {
    const now = performance.now();
    if (now - lastClickSoundAt < 45) return;
    lastClickSoundAt = now;
    tone(audioContext, 540, 0.035, 0.05, { type: 'triangle' });
  } else if (sound === 'tile') {
    tone(audioContext, 620, 0.055, 0.09, { type: 'triangle' });
  } else if (sound === 'answerSelect') {
    tone(audioContext, 740, 0.045, 0.055, { type: 'triangle' });
  } else if (sound === 'snap') {
    tone(audioContext, 170, 0.11, 0.13, { endFrequency: 108 });
    tone(audioContext, 520, 0.045, 0.045, { delay: 0.015, type: 'triangle' });
  } else if (sound === 'correct') {
    tone(audioContext, 523.25, 0.13, 0.085, { type: 'triangle' });
    tone(audioContext, 659.25, 0.15, 0.075, { delay: 0.085, type: 'triangle' });
    tone(audioContext, 783.99, 0.2, 0.065, { delay: 0.17, type: 'triangle' });
  } else if (sound === 'wrong') {
    tone(audioContext, 142, 0.16, 0.09, { endFrequency: 58 });
  } else if (sound === 'levelComplete') {
    [523.25, 659.25, 783.99, 1046.5].forEach((frequency, index) => {
      tone(audioContext, frequency, 0.32, 0.08, { delay: index * 0.105, type: 'triangle' });
    });
  } else if (sound === 'gameOver') {
    [392, 349.23, 293.66].forEach((frequency, index) => {
      tone(audioContext, frequency, 0.25, 0.065, { delay: index * 0.16, type: 'triangle' });
    });
  } else {
    tone(audioContext, 920, 0.032, 0.04, { type: 'sine' });
  }
}

function vibrate(kind: 'snap' | 'correct' | 'wrong') {
  try {
    if (typeof navigator === 'undefined' || !('vibrate' in navigator)) return;
    if (kind === 'snap') navigator.vibrate(14);
    else if (kind === 'correct') navigator.vibrate([12, 22, 16]);
    else navigator.vibrate(34);
  } catch {
    // Haptics are not supported in every browser/device.
  }
}
