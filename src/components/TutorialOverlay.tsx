import React, { useState } from 'react';
import { ArrowRight, CircleCheck, Lightbulb, Trophy } from 'lucide-react';
import { DominoTile } from './DominoTile';
import { DominoSymbolIcon } from './DominoSymbolIcon';
import { TileData } from '../types';

interface TutorialOverlayProps {
  onClose: () => void;
}

const DEMO_TILE_1: TileData = {
  id: 'demo-1',
  leftSymbol: '▲',
  rightSymbol: '●',
  leftQuestionId: 'bil-01',
  rightQuestionId: 'geo-01',
};

const DEMO_TILE_2: TileData = {
  id: 'demo-2',
  leftSymbol: '▲',
  rightSymbol: '★',
  leftQuestionId: 'geo-01',
  rightQuestionId: 'sta-01',
};

const TOUR_STEPS = [
  {
    step: 1,
    title: 'Kartu di Tangan',
    short: 'Ini kartumu.',
    desc: 'Semua kartumu tersusun rapi di bagian bawah meja.',
    target: 'hand',
  },
  {
    step: 2,
    title: 'Kartu Menyala',
    short: 'Pilih kartu yang menyala.',
    desc: 'Hanya kartu yang cocok dengan ujung meja yang bisa kamu pilih.',
    target: 'playable',
  },
  {
    step: 3,
    title: 'Cocokkan Simbol',
    short: 'Simbolnya cocok, soal muncul.',
    desc: 'Simbol yang pas akan membuka pertanyaan matematika rahasia.',
    target: 'match',
  },
  {
    step: 4,
    title: 'Jawab Tantangan',
    short: 'Jawab dengan benar.',
    desc: 'Pilih jawaban A, B, C, atau D sebelum waktu habis.',
    target: 'question',
  },
  {
    step: 5,
    title: 'Pasang & Poin',
    short: 'Kartu terpasang, skor bertambah.',
    desc: 'Jawaban benar bernilai +10 poin dan kartumu menempel di rantai.',
    target: 'score',
  },
  {
    step: 6,
    title: 'Juara Meja',
    short: 'Kartu habis? Hasil muncul.',
    desc: 'Habiskan semua kartumu lebih dahulu untuk meraih bonus +20!',
    target: 'win',
  },
];

export const TutorialOverlay: React.FC<TutorialOverlayProps> = ({ onClose }) => {
  const [currentStepIndex, setCurrentStepIndex] = useState(0);

  const step = TOUR_STEPS[currentStepIndex];
  const isFirst = currentStepIndex === 0;
  const isLast = currentStepIndex === TOUR_STEPS.length - 1;

  const handleNext = () => {
    if (isLast) {
      onClose();
    } else {
      setCurrentStepIndex(prev => prev + 1);
    }
  };

  const handlePrev = () => {
    if (!isFirst) {
      setCurrentStepIndex(prev => prev - 1);
    }
  };

  return (
    <div className="pointer-events-auto fixed inset-0 z-50 bg-[#17355F]/72 flex flex-col items-center justify-between p-4 sm:p-6 select-none animate-fade-in">
      {/* Top Header Bar with Step Badge & Skip */}
      <div className="w-full max-w-lg flex items-center justify-between z-20">
        <div className="inline-flex items-center gap-1.5 bg-[#FACC15] text-[#0F2A6B] px-3.5 py-1 rounded-full text-xs font-black uppercase tracking-wider shadow-sm">
          <Lightbulb size={15} aria-hidden="true" />
          <span>Panduan {step.step}/6</span>
        </div>

        <button
          onClick={onClose}
          className="text-white/80 hover:text-white text-xs font-bold bg-white/10 hover:bg-white/20 px-3 py-1.5 rounded-full transition-colors active:scale-95"
        >
          Lewati
        </button>
      </div>

      {/* Dynamic Interactive Demo Spotlight Card */}
      <div className="paper-surface w-full max-w-sm my-auto rounded-[1.35rem] p-5 shadow-2xl border-2 border-[#FACC15] flex flex-col items-center gap-4 relative z-20 animate-fade-in rotate-[0.3deg]">
        {/* Step Visual Sandbox */}
        <div className="felt-surface w-full h-44 rounded-xl flex flex-col items-center justify-center p-3 relative overflow-hidden border border-blue-100">
          {step.target === 'hand' && (
            <div className="flex items-center gap-2">
              <DominoTile tile={DEMO_TILE_1} state="default" size="sm" />
              <DominoTile tile={DEMO_TILE_2} state="default" size="sm" />
              <div className="w-10 h-20 rounded-2xl bg-white border border-slate-200 shadow-sm flex flex-col items-center justify-center opacity-40">
                <span className="text-xs text-slate-400">...</span>
              </div>
            </div>
          )}

          {step.target === 'playable' && (
            <div className="flex items-center gap-3">
              <div className="relative">
                <DominoTile
                  tile={DEMO_TILE_1}
                  state="playable"
                  matchBadgeText={<span className="flex items-center gap-1"><DominoSymbolIcon symbol="▲" size={12} />Pas!</span>}
                  size="md"
                />
              </div>
              <DominoTile tile={DEMO_TILE_2} state="disabled" size="md" />
            </div>
          )}

          {step.target === 'match' && (
            <div className="flex flex-col items-center gap-2">
              <div className="flex items-center gap-2 bg-white px-3 py-1.5 rounded-xl shadow-xs">
                <span className="text-xs font-bold text-slate-500">Ujung Meja:</span>
                <DominoSymbolIcon symbol="▲" size={20} highlighted />
                <span className="flex items-center gap-1 text-xs font-black text-blue-600">
                  <DominoSymbolIcon symbol="▲" size={17} />
                  <span>=</span>
                  <DominoSymbolIcon symbol="▲" size={17} />
                </span>
                <DominoSymbolIcon symbol="▲" size={20} highlighted />
              </div>
              <div className="flex items-center gap-1 text-xs font-extrabold text-[#0F2A6B] bg-[#CFFAFE] px-3 py-1 rounded-full">
                <CircleCheck size={13} aria-hidden="true" /> Simbol Sesuai
              </div>
            </div>
          )}

          {step.target === 'question' && (
            <div className="w-full bg-white rounded-xl p-3 shadow-sm border border-blue-100 flex flex-col items-center text-center gap-1.5">
              <span className="text-[11px] font-bold text-blue-600">2x + 6 = 18</span>
              <div className="grid grid-cols-2 gap-1.5 w-full">
                <div className="bg-slate-100 rounded-lg py-1 text-xs font-bold text-slate-600">
                  A. 4
                </div>
                <div className="bg-[#22D3EE] text-[#0F2A6B] rounded-lg py-1 text-xs font-black">
                  B. 6 <CircleCheck className="inline w-3 h-3" aria-hidden="true" />
                </div>
              </div>
            </div>
          )}

          {step.target === 'score' && (
            <div className="flex flex-col items-center gap-2">
              <div className="flex items-center gap-2 bg-[#FACC15] text-[#0F2A6B] font-black px-4 py-2 rounded-2xl shadow-md text-base animate-bounce">
                <span>+10</span>
                <span>Poin!</span>
              </div>
              <span className="text-xs font-bold text-slate-500">Kartu tersambung ke meja</span>
            </div>
          )}

          {step.target === 'win' && (
            <div className="flex flex-col items-center gap-1">
              <Trophy size={36} className="text-[#FACC15] animate-bounce" aria-hidden="true" />
              <span className="text-sm font-black text-[#1E3A8A]">Kartu Kosong = Menang!</span>
              <span className="text-xs font-extrabold text-[#0F2A6B] bg-[#CFFAFE] px-2 py-0.5 rounded-full">
                +20 Bonus Juara
              </span>
            </div>
          )}
        </div>

        {/* Mascot & Title */}
        <div className="flex flex-col items-center text-center gap-1">
          <h3 className="text-xl font-black text-[#1E3A8A]">{step.short}</h3>
          <p className="text-xs font-medium text-slate-600 leading-snug">{step.desc}</p>
        </div>

        {/* Progress Dots */}
        <div className="flex items-center gap-1.5 py-1">
          {TOUR_STEPS.map((_, idx) => (
            <div
              key={idx}
              className={`h-2 rounded-full transition-all duration-300 ${
                idx === currentStepIndex
                  ? 'w-6 bg-[#2563EB]'
                  : 'w-2 bg-slate-200'
              }`}
            />
          ))}
        </div>

        {/* Control Buttons */}
        <div className="flex items-center gap-2 w-full pt-1">
          {!isFirst && (
            <button
              onClick={handlePrev}
              className="flex-1 py-3 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-extrabold text-sm transition-all active:scale-95 cursor-pointer"
            >
              Kembali
            </button>
          )}

          <button
            onClick={handleNext}
            className="flex-1 py-3 rounded-2xl bg-[#2563EB] hover:bg-blue-700 text-white font-extrabold text-sm shadow-md shadow-blue-500/30 transition-all active:scale-95 cursor-pointer"
          >
            {isLast ? 'Mulai Main' : 'Lanjut'}
            {isLast && <ArrowRight className="ml-1 w-4 h-4" aria-hidden="true" />}
          </button>
        </div>
      </div>

      <div className="h-4" />
    </div>
  );
};
