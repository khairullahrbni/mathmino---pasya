import React from 'react';
import { ArrowLeft, CircleHelp, Layers } from 'lucide-react';
import { AudioToggle } from './props/AudioToggle';

interface ScoreBoardProps {
  remainingCount: number;
  timer: React.ReactNode;
  onOpenTutorial: () => void;
  onExitGame: () => void;
}

export const ScoreBoard: React.FC<ScoreBoardProps> = ({
  remainingCount,
  timer,
  onOpenTutorial,
  onExitGame,
}) => (
  <header className="game-topbar pointer-events-auto">
    <button
      type="button"
      onClick={onExitGame}
      className="game-topbar-button"
      title="Kembali ke Beranda"
      aria-label="Kembali ke Beranda"
    >
      <ArrowLeft size={21} aria-hidden="true" />
    </button>

    <div className="game-topbar-brand" aria-label="MATHMINO">
      <span className="game-topbar-mark" aria-hidden="true">
        <span>▲</span><span>★</span><span>■</span><span>●</span>
      </span>
      <span className="game-topbar-wordmark">MATH<span>MINO</span></span>
    </div>

    <div className="game-topbar-status">
      {timer ? <div className="game-topbar-timer">{timer}</div> : null}
      <div className="game-draw-count" aria-label={`${remainingCount} kartu di tumpukan`}>
        <Layers size={17} aria-hidden="true" />
        <span>{remainingCount}</span>
      </div>
    </div>

    <div className="game-topbar-controls">
      <AudioToggle className="game-topbar-audio" />
      <button
        type="button"
        onClick={onOpenTutorial}
        className="game-topbar-button game-topbar-help"
        title="Bantuan dan tutorial"
        aria-label="Bantuan dan tutorial"
      >
        <CircleHelp size={20} aria-hidden="true" />
      </button>
    </div>
  </header>
);
