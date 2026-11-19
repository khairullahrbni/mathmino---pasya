import React from 'react';
import { ArrowRightLeft, ArrowRight } from 'lucide-react';
import { Player } from '../types';
import { PlayerToken } from './props/PlayerToken';
import { AudioToggle } from './props/AudioToggle';

interface HandoffScreenProps {
  nextPlayer: Player;
  combo: { playerId: number; count: number } | null;
  onReady: () => void;
}

export const HandoffScreen: React.FC<HandoffScreenProps> = ({ nextPlayer, combo, onReady }) => {
  return (
    <div className="blue-screen fixed inset-0 z-50 flex flex-col items-center justify-center p-6 text-[#EFF6FF] select-none animate-fade-in">
      <AudioToggle className="fixed right-4 top-4 z-[70]" />
      <div className="handoff-card-reveal paper-surface w-full max-w-sm rounded-[1.5rem] p-8 border border-white shadow-xl flex flex-col items-center text-center gap-6 rotate-[0.4deg]">
        {/* Top Handover Badge */}
        <div className="inline-flex items-center gap-2 bg-white/20 px-4 py-1.5 rounded-full text-xs font-extrabold tracking-wider uppercase">
          <ArrowRightLeft size={15} aria-hidden="true" />
          <span>Oper Perangkat</span>
        </div>

        {/* Avatar Motif */}
        <div className="relative">
          <div className="w-24 h-24 rounded-[1.15rem] flex items-center justify-center ring-4 ring-white/80 transform hover:scale-105 transition-transform rotate-[-2deg]">
            <PlayerToken playerId={nextPlayer.id} label={nextPlayer.avatarIcon} size={90} />
          </div>
          {/* Subtle turn glow pulse */}
          <div className="absolute -inset-2 rounded-3xl bg-white/20 animate-ping pointer-events-none" />
        </div>

        {/* Player Name and Card Count */}
        <div className="flex flex-col items-center gap-1">
          <span className="text-blue-100 text-sm font-semibold">Giliran Berikutnya</span>
          <h2 className="text-2xl font-black text-white tracking-tight">{nextPlayer.name}</h2>
          <span className="inline-block mt-1 text-xs bg-[#FACC15] text-on-accent font-black px-3 py-1 rounded-full shadow-sm">
            {nextPlayer.hand.length} Kartu di Tangan
          </span>
        </div>

        {combo && combo.count >= 2 && (
          <div className="combo-handoff" aria-label={`Combo ${combo.count}`}>
            COMBO x{combo.count}
          </div>
        )}

        {/* Ready Button */}
        <button
          onClick={onReady}
          className="text-on-accent w-full py-4 px-6 rounded-2xl bg-[#FACC15] hover:bg-yellow-400 font-black text-lg shadow-xl shadow-yellow-500/30 active:scale-95 transition-all flex items-center justify-center gap-2 cursor-pointer"
        >
          <span>Siap!</span>
          <ArrowRight className="w-6 h-6" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
};
