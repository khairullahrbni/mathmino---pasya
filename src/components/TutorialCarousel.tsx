import React, { useState, useEffect } from 'react';
import { ArrowLeft, ArrowRight, BookOpen, CircleCheck, Layers3, Sparkles, Star, Timer, Trophy, Waypoints } from 'lucide-react';
import { DominoTile } from './DominoTile';
import { DominoSymbolIcon } from './DominoSymbolIcon';
import { AudioToggle } from './props/AudioToggle';
import { TileData } from '../types';

interface TutorialCarouselProps {
  onBack: () => void;
  onPlay: () => void;
}

const DEMO_CHAIN_TILE: TileData = {
  id: 'chain-1',
  leftSymbol: '■',
  rightSymbol: '▲',
  leftQuestionId: 'bil-01',
  rightQuestionId: 'geo-01',
};

const DEMO_HAND_TILE: TileData = {
  id: 'hand-1',
  leftSymbol: '▲',
  rightSymbol: '★',
  leftQuestionId: 'geo-02',
  rightQuestionId: 'sta-01',
};

const CAROUSEL_STEPS = [
  {
    step: 1,
    icon: Layers3,
    title: 'Kartu Domino',
    badge: '1. Pilih',
    caption: 'Setiap pemain memegang kartu domino bersimbol matematika.',
  },
  {
    step: 2,
    icon: Sparkles,
    title: 'Kartu Menyala',
    badge: '2. Cocokkan',
    caption: 'Hanya kartu dengan simbol yang pas di ujung meja yang bisa kamu mainkan.',
  },
  {
    step: 3,
    icon: Waypoints,
    title: 'Kunci Simbol',
    badge: '3. Hubungkan',
    caption: 'Sisi simbol yang cocok akan membuka soal matematika yang sesuai.',
  },
  {
    step: 4,
    icon: Timer,
    title: 'Jawab Tepat',
    badge: '4. Jawab',
    caption: 'Pilih jawaban yang benar sebelum penghitung waktu habis.',
  },
  {
    step: 5,
    icon: Star,
    title: 'Pasang & Poin',
    badge: '5. Pasang',
    caption: 'Jawaban benar memberi +10 poin dan kartumu menempel di meja!',
  },
  {
    step: 6,
    icon: Trophy,
    title: 'Habiskan Kartu',
    badge: '6. Menang',
    caption: 'Pemain pertama yang mengosongkan kartu keluar sebagai pemenang!',
  },
];

export const TutorialCarousel: React.FC<TutorialCarouselProps> = ({ onBack, onPlay }) => {
  const [activeStep, setActiveStep] = useState(0);

  // Looping mini demo animation stage: 0 = select, 1 = pulse match, 2 = question, 3 = answered, 4 = snapped
  const [demoStage, setDemoStage] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => {
      setDemoStage(prev => (prev + 1) % 5);
    }, 2000);
    return () => clearInterval(timer);
  }, []);

  const cur = CAROUSEL_STEPS[activeStep];
  const StepIcon = cur.icon;

  return (
    <div className="blue-screen w-full max-w-lg mx-auto flex flex-col min-h-screen justify-between p-4 sm:p-6 select-none animate-fade-in pb-8">
      {/* Header */}
      <div className="flex items-center justify-between">
        <button
          onClick={onBack}
          className="w-10 h-10 rounded-2xl bg-white text-slate-700 hover:bg-slate-100 shadow-sm flex items-center justify-center transition-transform active:scale-95 border border-slate-200"
          title="Kembali"
        >
          <ArrowLeft className="w-5 h-5" aria-hidden="true" />
        </button>

        <div className="flex items-center gap-1.5 bg-[#EFF6FF] px-3.5 py-1 rounded-full border border-blue-200">
          <BookOpen size={15} aria-hidden="true" />
          <span className="text-xs font-black text-[#1E3A8A] uppercase tracking-wider">
            Tutorial Interaktif
          </span>
        </div>

        <div className="flex items-center gap-2">
          <AudioToggle />
          <button
            onClick={onPlay}
            className="text-xs font-black text-[#2563EB] hover:text-blue-700 bg-blue-50 px-3 py-1.5 rounded-full transition-colors"
          >
            Main
          </button>
        </div>
      </div>

      {/* Looping Mini Demo Stage */}
      <div className="paper-surface w-full rounded-[1.35rem] p-5 border border-blue-100 flex flex-col items-center gap-4 my-auto rotate-[0.25deg]">
        <div className="felt-surface w-full h-56 rounded-xl flex flex-col items-center justify-center p-4 relative overflow-hidden border border-blue-100">
          {/* Simulation Header */}
          <div className="absolute top-2.5 inset-x-3 flex items-center justify-between text-[11px] font-extrabold text-slate-500">
            <span className="bg-white/80 px-2.5 py-0.5 rounded-full shadow-xs">
              Simulasi Meja
            </span>
            <span className="text-[#2563EB]">
              {demoStage === 0 && '1. Pilih Kartu'}
              {demoStage === 1 && <span className="flex items-center gap-1">2. Simbol <DominoSymbolIcon symbol="▲" size={13} /> Cocok</span>}
              {demoStage === 2 && '3. Jawab Soal'}
              {demoStage === 3 && '4. Benar! (+10)'}
              {demoStage === 4 && '5. Kartu Pasang'}
            </span>
          </div>

          {/* Table Animation Canvas */}
          <div className="flex items-center gap-3 mt-4">
            {/* Placed Tile on Table */}
            <div className="flex flex-col items-center">
              <span className="text-[10px] text-slate-400 font-bold mb-1">Ujung Meja</span>
              <DominoTile
                tile={DEMO_CHAIN_TILE}
                orientation="horizontal"
                state="chain"
                highlightHalf={demoStage >= 1 ? 'right' : null}
                size="sm"
              />
            </div>

            {/* Connection beam / question prompt */}
            {demoStage >= 1 && demoStage <= 3 && (
              <div className="flex flex-col items-center animate-bounce">
                <span className="flex items-center gap-1 text-xs bg-[#FACC15] text-[#1E3A8A] font-black px-2 py-0.5 rounded-full shadow-xs">
                  <DominoSymbolIcon symbol="▲" size={13} />
                  <span>=</span>
                  <DominoSymbolIcon symbol="▲" size={13} />
                </span>
                <div className="w-6 h-0.5 bg-[#2563EB]" />
              </div>
            )}

            {/* Hand tile being played */}
            <div className="flex flex-col items-center">
              <span className="text-[10px] text-slate-400 font-bold mb-1">
                {demoStage === 4 ? 'Terpasang!' : 'Kartumu'}
              </span>
              <DominoTile
                tile={DEMO_HAND_TILE}
                orientation={demoStage === 4 ? 'horizontal' : 'vertical'}
                state={
                  demoStage === 0
                    ? 'playable'
                    : demoStage === 3
                    ? 'correct'
                    : demoStage === 4
                    ? 'chain'
                    : 'selected'
                }
                highlightHalf={demoStage >= 1 ? 'left' : null}
                matchBadgeText={demoStage === 0 ? <span className="flex items-center gap-1"><DominoSymbolIcon symbol="▲" size={12} />Pas!</span> : null}
                size="sm"
              />
            </div>
          </div>

          {/* Quick Floating Question Popup in Stage 2 & 3 */}
          {(demoStage === 2 || demoStage === 3) && (
            <div className="absolute bottom-2 inset-x-4 bg-white/95 rounded-xl p-2 shadow-md border border-blue-200 flex items-center justify-between text-xs animate-fade-in">
              <span className="font-extrabold text-[#1E3A8A]">2x + 6 = 18 ?</span>
              <span className="bg-[#22D3EE] text-[#0F2A6B] font-black px-2 py-0.5 rounded-md flex items-center gap-1">
                x = 6 <CircleCheck size={13} aria-hidden="true" />
              </span>
            </div>
          )}

          {/* Success Banner in Stage 4 */}
          {demoStage === 4 && (
            <div className="absolute bottom-2 inset-x-4 bg-[#CFFAFE] text-[#0F2A6B] rounded-xl p-1.5 shadow-sm border border-[#22D3EE] flex items-center justify-center gap-1.5 text-xs font-black animate-fade-in">
              <><CircleCheck size={14} aria-hidden="true" /> +10 Poin & Kartu Terpasang!</>
            </div>
          )}
        </div>

        {/* Text Info */}
        <div className="flex flex-col items-center text-center gap-1">
          <div className="inline-flex items-center gap-1 bg-[#FACC15] text-[#1E3A8A] px-3 py-0.5 rounded-full text-xs font-black">
            <StepIcon size={14} aria-hidden="true" />
            <span>{cur.badge}</span>
          </div>
          <h2 className="text-xl font-black text-[#1E3A8A]">{cur.title}</h2>
          <p className="text-xs font-medium text-slate-600 leading-snug max-w-xs">
            {cur.caption}
          </p>
        </div>

        {/* Step dots */}
        <div className="flex items-center gap-1.5 pt-1">
          {CAROUSEL_STEPS.map((_, idx) => (
            <button
              key={idx}
              aria-label={`Langkah ${idx + 1}`}
              onClick={() => setActiveStep(idx)}
              className={`tutorial-step-dot ${idx === activeStep ? 'is-active' : ''}`}
            />
          ))}
        </div>
      </div>

      {/* Navigation Buttons */}
      <div className="flex flex-col gap-2.5 pt-4">
        <div className="flex items-center gap-3">
          <button
            onClick={() => setActiveStep(prev => (prev > 0 ? prev - 1 : CAROUSEL_STEPS.length - 1))}
            className="flex-1 py-3.5 rounded-2xl bg-white hover:bg-slate-100 text-slate-700 font-extrabold text-sm shadow-sm border border-slate-200 active:scale-95 transition-all cursor-pointer"
          >
            Sebelumnya
          </button>
          <button
            onClick={() => setActiveStep(prev => (prev < CAROUSEL_STEPS.length - 1 ? prev + 1 : 0))}
            className="flex-1 py-3.5 rounded-2xl bg-[#2563EB] hover:bg-blue-700 text-white font-extrabold text-sm shadow-md shadow-blue-500/25 active:scale-95 transition-all cursor-pointer"
          >
            Berikutnya
          </button>
        </div>

        <button
          onClick={onPlay}
          className="w-full py-4 rounded-2xl bg-[#FACC15] hover:bg-yellow-400 text-[#1E3A8A] font-black text-base shadow-md active:scale-95 transition-all cursor-pointer"
        >
          <span>Mulai Bermain Sekarang!</span>
          <ArrowRight className="w-5 h-5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
};
