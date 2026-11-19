import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Music2,
  Pause,
  Play,
  Shuffle,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  AudioSettings,
  getMusicTracks,
  readAudioSettings,
  setMusicMuted,
  setMusicTrack,
  setMusicVolume,
  setSfxMuted,
  setSfxVolume,
  setShuffleEnabled,
  stepMusicTrack,
  toggleMusicPlayback,
} from './audioSystem';

interface AudioToggleProps {
  className?: string;
  compact?: boolean;
}

export const AudioToggle: React.FC<AudioToggleProps> = ({ className = '', compact = true }) => {
  const [settings, setSettings] = useState(readAudioSettings);
  const [showPanel, setShowPanel] = useState(false);
  const controlRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const selectedTrack = getMusicTracks().find(track => track.id === settings.selectedTrack) ?? getMusicTracks()[0];
  const allMuted = settings.musicMuted && settings.sfxMuted;
  const label = showPanel ? 'Tutup pengaturan audio' : 'Buka pengaturan audio';

  useEffect(() => {
    const syncSettings = (event: Event) => {
      const detail = (event as CustomEvent<AudioSettings>).detail;
      setSettings(detail ?? readAudioSettings());
    };
    window.addEventListener('mathmino-audio-change', syncSettings);
    return () => window.removeEventListener('mathmino-audio-change', syncSettings);
  }, []);

  useEffect(() => {
    if (!showPanel) return;
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (event.target instanceof Node
        && !controlRef.current?.contains(event.target)
        && !panelRef.current?.contains(event.target)) {
        setShowPanel(false);
      }
    };
    document.addEventListener('pointerdown', closeOnOutsideClick);
    return () => document.removeEventListener('pointerdown', closeOnOutsideClick);
  }, [showPanel]);

  return (
    <div ref={controlRef} className={`audio-control-wrap ${className}`}>
      <button
        type="button"
        aria-label={allMuted ? 'Aktifkan semua suara' : 'Bisukan semua suara'}
        aria-pressed={!allMuted}
        title={allMuted ? 'Aktifkan semua suara' : 'Bisukan semua suara'}
        onClick={() => {
          const nextMuted = !allMuted;
          setMusicMuted(nextMuted);
          setSfxMuted(nextMuted);
        }}
        className={`audio-toggle audio-mute-button pointer-events-auto flex flex-shrink-0 items-center justify-center gap-1.5 rounded-full border text-white shadow-sm transition-colors hover:bg-white/20 active:scale-95 ${compact ? 'h-11 w-11' : 'min-h-11 px-3 text-sm font-bold'}`}
      >
        {settings.musicMuted && settings.sfxMuted ? <VolumeX size={17} aria-hidden="true" /> : <Volume2 size={17} aria-hidden="true" />}
        {!compact && <span>Audio</span>}
      </button>
      <button
        type="button"
        aria-label={label}
        aria-expanded={showPanel}
        title={label}
        onClick={() => setShowPanel(value => !value)}
        className="audio-settings-trigger pointer-events-auto"
      >
        <SlidersHorizontal size={16} aria-hidden="true" />
      </button>
      {showPanel && createPortal(
        <div ref={panelRef} className="audio-manager-panel" aria-label="Pengaturan audio MATHMINO" onPointerDown={event => event.stopPropagation()}>
          <div className="audio-panel-heading">
            <span className="audio-panel-icon"><Music2 size={17} aria-hidden="true" /></span>
            <div>
              <strong>Audio MATHMINO</strong>
              <span>Musik dan efek suara</span>
            </div>
          </div>

          <section className="audio-mix-section" aria-labelledby="audio-music-label">
            <div className="audio-mix-heading">
              <span id="audio-music-label">Volume backsound</span>
              <button
                type="button"
                aria-label={settings.musicMuted ? 'Aktifkan backsound' : 'Bisukan backsound'}
                aria-pressed={!settings.musicMuted}
                title={settings.musicMuted ? 'Aktifkan backsound' : 'Bisukan backsound'}
                onClick={() => setMusicMuted(!settings.musicMuted)}
                className="audio-category-mute"
              >
                {settings.musicMuted ? <VolumeX size={17} aria-hidden="true" /> : <Volume2 size={17} aria-hidden="true" />}
              </button>
            </div>
            <div className="audio-slider-line">
              <VolumeX size={14} aria-hidden="true" />
              <input
                id="mathmino-music-volume"
                aria-label="Volume backsound"
                type="range"
                min="0"
                max="1"
                step="0.01"
                value={settings.musicVolume}
                onChange={event => setMusicVolume(Number(event.target.value))}
                className="audio-volume-slider"
              />
              <span>{Math.round(settings.musicVolume * 100)}%</span>
            </div>
          </section>

          <section className="audio-mix-section" aria-labelledby="audio-sfx-label">
            <div className="audio-mix-heading">
              <span id="audio-sfx-label">Volume sound effect</span>
              <button
                type="button"
                aria-label={settings.sfxMuted ? 'Aktifkan sound effect' : 'Bisukan sound effect'}
                aria-pressed={!settings.sfxMuted}
                title={settings.sfxMuted ? 'Aktifkan sound effect' : 'Bisukan sound effect'}
                onClick={() => setSfxMuted(!settings.sfxMuted)}
                className="audio-category-mute"
              >
                {settings.sfxMuted ? <VolumeX size={17} aria-hidden="true" /> : <Volume2 size={17} aria-hidden="true" />}
              </button>
            </div>
            <div className="audio-slider-line">
              <VolumeX size={14} aria-hidden="true" />
              <input
                id="mathmino-sfx-volume"
                aria-label="Volume sound effect"
                type="range"
                min="0"
                max="1"
                step="0.01"
                value={settings.sfxVolume}
                onChange={event => setSfxVolume(Number(event.target.value))}
                className="audio-volume-slider"
              />
              <span>{Math.round(settings.sfxVolume * 100)}%</span>
            </div>
          </section>

          <section className="audio-track-section" aria-label="Pilihan backsound">
            <div className="audio-now-playing">
              <span className="audio-track-kicker">SEDANG DIPILIH</span>
              <strong>{selectedTrack.title}</strong>
              <span>{selectedTrack.mood} · Musik orisinal</span>
            </div>
            <div className="audio-transport" aria-label="Kontrol pemutar backsound">
              <button type="button" aria-label="Lagu sebelumnya" title="Lagu sebelumnya" onClick={() => stepMusicTrack(-1)}>
                <SkipBack size={17} aria-hidden="true" />
              </button>
              <button type="button" aria-label={settings.musicPlaying ? 'Jeda backsound' : 'Putar backsound'} title={settings.musicPlaying ? 'Jeda' : 'Putar'} onClick={toggleMusicPlayback}>
                {settings.musicPlaying ? <Pause size={18} aria-hidden="true" /> : <Play size={18} aria-hidden="true" />}
              </button>
              <button type="button" aria-label="Lagu berikutnya" title="Lagu berikutnya" onClick={() => stepMusicTrack(1)}>
                <SkipForward size={17} aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label={settings.shuffle ? 'Matikan mode acak' : 'Aktifkan mode acak'}
                aria-pressed={settings.shuffle}
                title={settings.shuffle ? 'Mode acak aktif' : 'Mode acak'}
                onClick={() => setShuffleEnabled(!settings.shuffle)}
                className={settings.shuffle ? 'is-active' : ''}
              >
                <Shuffle size={17} aria-hidden="true" />
              </button>
            </div>
            <div className="audio-track-list" role="group" aria-label="Daftar backsound">
              {getMusicTracks().map(track => (
                <button
                  key={track.id}
                  type="button"
                  aria-label={`Pilih lagu ${track.title}`}
                  aria-pressed={settings.selectedTrack === track.id}
                  onClick={() => setMusicTrack(track.id)}
                  className={`audio-track-option${settings.selectedTrack === track.id ? ' is-selected' : ''}`}
                >
                  <span>{track.title}</span>
                  <small>{track.mood}</small>
                </button>
              ))}
            </div>
          </section>
        </div>,
        document.body,
      )}
    </div>
  );
};
