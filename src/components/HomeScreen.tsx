import React, { useEffect, useState } from 'react';
import { ArrowRight, Backpack, BookOpen, CircleHelp, Coins, Lightbulb, LogOut, ShoppingBag, Trophy, Users } from 'lucide-react';
import { DominoTile } from './DominoTile';
import { AudioToggle } from './props/AudioToggle';
import { CircleSymbol, DominoSymbolIcon, StarSymbol } from './DominoSymbolIcon';
import { DominoMascot } from './props/DominoMascot';
import { setMusicScene } from './props/audioSystem';
import { TileData } from '../types';

interface HomeScreenProps {
  onPlay: () => void;
  onMultiplayer: () => void;
  onTutorial: () => void;
  onLogout: () => void;
  logoutPending: boolean;
  username: string;
  coinBalance: number;
  onShop: () => void;
  onInventory: () => void;
}

const CHAIN_TILES: TileData[] = [
  { id: 'home-chain-1', leftSymbol: '▲', rightSymbol: '★', leftQuestionId: '', rightQuestionId: '' },
  { id: 'home-chain-2', leftSymbol: '★', rightSymbol: '●', leftQuestionId: '', rightQuestionId: '' },
  { id: 'home-chain-3', leftSymbol: '●', rightSymbol: '■', leftQuestionId: '', rightQuestionId: '' },
  { id: 'home-chain-4', leftSymbol: '■', rightSymbol: '◆', leftQuestionId: '', rightQuestionId: '' },
  { id: 'home-chain-5', leftSymbol: '◆', rightSymbol: '♥', leftQuestionId: '', rightQuestionId: '' },
];

export const HomeScreen: React.FC<HomeScreenProps> = ({
  onPlay,
  onMultiplayer,
  onTutorial,
  onLogout,
  logoutPending,
  username,
  coinBalance,
  onShop,
  onInventory,
}) => {
  const [showQuickModal, setShowQuickModal] = useState(false);
  const [isMainHovered, setIsMainHovered] = useState(false);

  useEffect(() => {
    setMusicScene(showQuickModal ? 'menu' : 'home');
  }, [showQuickModal]);

  return (
    <div className="blue-screen flex min-h-[100dvh] w-full select-none flex-col px-4 py-5 sm:px-6 sm:py-7">
      <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col">
        <header className="home-enter flex flex-wrap items-center justify-between gap-3">
          <div className="home-glass-chip inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-2 text-sm font-bold tracking-wide sm:gap-2 sm:px-3.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#22D3EE] shadow-[0_0_12px_rgba(34,211,238,0.8)]" />
            <span>DOMINO MATEMATIKA SMP</span>
          </div>

          <div className="ml-auto flex items-center gap-2">
            <AudioToggle className="home-audio-toggle" />
            <button
              type="button"
              onClick={onLogout}
              disabled={logoutPending}
              className="home-glass-chip flex h-11 w-11 items-center justify-center rounded-full transition-transform hover:scale-105 active:scale-95 disabled:opacity-60"
              title="Keluar"
              aria-label="Keluar dari akun"
            >
              <LogOut size={19} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setShowQuickModal(true)}
              className="home-glass-chip flex h-11 w-11 items-center justify-center rounded-full transition-transform hover:scale-105 active:scale-95"
              title="Bantuan cepat"
              aria-label="Bantuan cepat"
            >
              <CircleHelp size={21} aria-hidden="true" />
            </button>
          </div>
        </header>

        <main className="my-auto flex flex-col items-center py-8 text-center sm:py-10">
          <div className="home-profile-pill" aria-label={`Akun ${username}, saldo ${coinBalance} koin`}>
            <span className="home-profile-name">{username}</span>
            <span className="home-coin-count"><Coins size={18} aria-hidden="true" />{coinBalance} <small>koin</small></span>
          </div>
          <div className="home-enter home-enter--mascot relative mb-8 flex items-center justify-center">
            <span className="home-logo-glow" aria-hidden="true" />
            <div className="home-logo-tile grid h-28 w-28 rotate-[-3deg] grid-cols-2 grid-rows-2 place-items-center gap-2.5 rounded-[1.7rem] p-3.5">
              <DominoSymbolIcon symbol="▲" size={25} />
              <StarSymbol size={25} />
              <DominoSymbolIcon symbol="■" size={25} />
              <CircleSymbol size={25} />
            </div>
            <DominoMascot
              mood="idle"
              size={84}
              interactive
              className={`home-mascot-wave absolute -bottom-8 -right-12 drop-shadow-[0_8px_12px_rgba(15,42,107,0.35)] ${isMainHovered ? 'home-mascot-cheering' : ''}`}
            />
          </div>

          <h1 className="home-enter home-enter--mascot text-4xl font-black leading-none tracking-tight text-white sm:text-6xl">
            MATH<span className="text-[#FACC15]">MINO</span>
          </h1>
          <div className="home-enter home-enter--mascot mt-4 flex flex-wrap items-center justify-center gap-2 text-sm font-semibold">
            <span className="home-glass-chip rounded-lg px-3 py-1.5">f(x)</span>
            <span className="text-white/70" aria-hidden="true">•</span>
            <span className="home-glass-chip rounded-lg px-3 py-1.5">g(x)</span>
            <span className="text-white/70" aria-hidden="true">•</span>
            <span className="home-glass-chip rounded-lg px-3 py-1.5">a² + b²</span>
          </div>
        </main>

        <div className="home-enter home-enter--actions flex w-full flex-col gap-3">
          <button
            type="button"
            onClick={onPlay}
            onMouseEnter={() => setIsMainHovered(true)}
            onMouseLeave={() => setIsMainHovered(false)}
            onFocus={() => setIsMainHovered(true)}
            onBlur={() => setIsMainHovered(false)}
            className="home-main-button relative flex h-[68px] w-full items-center justify-between overflow-hidden rounded-3xl px-6 text-lg font-black shadow-xl focus-visible:outline focus-visible:outline-4 focus-visible:outline-offset-4 focus-visible:outline-white"
          >
            <span className="relative z-10 flex items-center gap-3">
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#0F2A6B]/10">
                <ArrowRight size={23} aria-hidden="true" />
              </span>
              <span className="tracking-wide">Main</span>
            </span>
          </button>

          <button
            type="button"
            onClick={onMultiplayer}
            className="home-multiplayer-button flex h-14 w-full items-center justify-center gap-2 rounded-2xl text-base font-bold transition-colors active:scale-[0.98]"
          >
            <Users size={19} aria-hidden="true" />
            <span>Multiplayer Online</span>
          </button>

          <button
            type="button"
            onClick={onTutorial}
            className="home-tutorial-button flex h-14 w-full items-center justify-center gap-2 rounded-2xl text-base font-bold transition-colors active:scale-[0.98]"
          >
            <BookOpen size={19} aria-hidden="true" />
            <span>Tutorial</span>
          </button>
          <div className="home-collection-actions">
            <button type="button" onClick={onShop}><ShoppingBag size={18} aria-hidden="true" /><span>Toko Tema</span></button>
            <button type="button" onClick={onInventory}><Backpack size={18} aria-hidden="true" /><span>Inventaris</span></button>
          </div>
        </div>

        <div className="home-domino-chain mx-auto mt-7 w-full max-w-sm" aria-hidden="true">
          {CHAIN_TILES.map((tile, index) => (
            <span
              key={tile.id}
              className="home-chain-tile"
              style={{
                '--tile-index': index,
                '--tile-rotation': `${index % 2 === 0 ? -3 : 3}deg`,
              } as React.CSSProperties}
            >
              <DominoTile
                tile={tile}
                state="default"
                size="sm"
                className="shadow-[0_5px_0_rgba(15,42,107,0.42),0_10px_18px_rgba(15,42,107,0.2)]"
              />
            </span>
          ))}
        </div>
      </div>

      {showQuickModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F2A6B]/75 p-4 backdrop-blur-sm">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="quick-help-title"
            className="w-full max-w-sm rounded-3xl border border-white/20 bg-[#1B3FA6] p-6 text-white shadow-2xl"
          >
            <div className="mb-4 flex items-center gap-3">
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FACC15] text-[#0F2A6B]">
                <Lightbulb size={24} aria-hidden="true" />
              </span>
              <h2 id="quick-help-title" className="text-lg font-black">Aturan Singkat</h2>
            </div>

            <p className="text-sm leading-relaxed text-[#DBEAFE]">
              Cocokkan simbol kartu dengan ujung domino, lalu jawab soal matematika.
            </p>

            <div className="my-4 flex flex-col divide-y divide-white/15 text-sm">
              <div className="flex items-center gap-3 py-3">
                <DominoSymbolIcon symbol="◆" size={23} />
                <span><strong>Cocokkan</strong> · pilih simbol yang sama</span>
              </div>
              <div className="flex items-center gap-3 py-3">
                <Trophy size={22} className="text-[#FACC15]" aria-hidden="true" />
                <span><strong>Habiskan</strong> · raih kemenangan</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowQuickModal(false)}
              className="w-full rounded-2xl bg-[#FACC15] py-3 text-base font-extrabold text-[#0F2A6B] transition-transform active:scale-95"
            >
              Mengerti
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
