import React from 'react';
import { Award, ChartNoAxesColumn, CircleCheck, CircleX, Clock3, Crown, Hash, House, LockKeyhole, Medal, RotateCcw, Shapes, Trophy } from 'lucide-react';
import { Player, Topic } from '../types';
import { calculateRankings } from '../game/engine';
import { DominoMascot } from './props/DominoMascot';
import { PlayerToken } from './props/PlayerToken';
import { AudioToggle } from './props/AudioToggle';

interface ResultScreenProps {
  players: Player[];
  isBlocked: boolean;
  questionExhausted?: boolean;
  winnerId: number | null;
  onPlayAgain: () => void;
  onHome: () => void;
}

export const ResultScreen: React.FC<ResultScreenProps> = ({
  players,
  isBlocked,
  questionExhausted = false,
  winnerId,
  onPlayAgain,
  onHome,
}) => {
  const ranked = calculateRankings(players);
  const topRanked = ranked.slice(0, players.length === 2 ? 2 : 3);

  // Compute aggregate accuracy per topic
  const topicStats: Record<Topic, { correct: number; total: number }> = {
    Geometri: { correct: 0, total: 0 },
    Bilangan: { correct: 0, total: 0 },
    Statistika: { correct: 0, total: 0 },
  };

  players.forEach(p => {
    (['Geometri', 'Bilangan', 'Statistika'] as Topic[]).forEach(t => {
      if (p.stats.perTopic[t]) {
        topicStats[t].correct += p.stats.perTopic[t].correct;
        topicStats[t].total += p.stats.perTopic[t].total;
      }
    });
  });

  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  return (
    <div className="blue-screen relative w-full max-w-xl mx-auto flex flex-col gap-4 p-4 select-none pb-12 animate-fade-in">
      <AudioToggle className="absolute right-4 top-4 z-10" />
      {/* Festive Celebration Banner */}
      <div className="paper-surface relative overflow-hidden rounded-[1.35rem] p-5 border border-[#1E3A8A] text-center">
        <div className="inline-flex items-center gap-1.5 bg-[#FACC15] text-on-accent px-3.5 py-1 rounded-full text-xs font-black uppercase tracking-wider shadow-xs mb-2">
          <Trophy size={14} aria-hidden="true" />
          <span>Permainan Selesai</span>
          {isBlocked && (
            <span className="flex items-center gap-1 text-rose-100 bg-rose-700 px-1.5 py-0.2 rounded-full text-[10px]">
              <><LockKeyhole size={12} aria-hidden="true" /> Terkunci</>
            </span>
          )}
        </div>

        <div className="flex justify-center -my-1 text-[#FACC15]" aria-hidden="true">
          <Trophy className="result-trophy-icon" size={40} />
        </div>

        <div className="flex items-center justify-center gap-2">
          <h1 className="text-3xl font-black text-[#1E3A8A] tracking-tight">Selesai!</h1>
          <DominoMascot mood="cheering" size={38} />
        </div>
        <p className="text-xs font-semibold text-blue-100 mt-0.5">
          {questionExhausted
            ? 'Soal baru untuk sesi ini sudah habis. Pemenang ditentukan dari sisa kartu dan skor.'
            : isBlocked
            ? 'Meja terkunci! Pemenang ditentukan oleh sisa kartu dan skor.'
            : 'Permainan seru telah berakhir. Selamat untuk semua siswa!'}
        </p>
        <p className="mt-2 inline-flex rounded-full bg-[#0F2A6B] px-3 py-1 text-[11px] font-bold text-blue-100">
          Mode latihan · tanpa hadiah koin
        </p>
      </div>

      {/* Winner Podium */}
      <div className="paper-surface rounded-[1.2rem] p-5 border border-[#1E3A8A] flex flex-col items-center">
        <div className="flex items-end justify-center gap-3 w-full pt-4">
          {/* 2nd Place (if available) */}
          {topRanked.length >= 2 && (
            <div className="flex-1 flex flex-col items-center">
              <div className="relative mb-2 flex flex-col items-center">
                <PlayerToken playerId={topRanked[1].player.id} label={topRanked[1].player.avatarIcon} size={52} />
                <span className="absolute -bottom-2 w-5 h-5 rounded-full bg-[#1E4FD8] text-white text-xs font-black flex items-center justify-center shadow-xs">
                  2
                </span>
              </div>
              <span className="text-xs font-bold text-blue-100 truncate w-full text-center mt-1">
                {topRanked[1].player.name}
              </span>
              <span className="text-xs font-black text-[#2563EB] bg-blue-50 px-2.5 py-0.5 rounded-full my-1">
                {topRanked[1].player.score}
              </span>
              <div className="w-full h-20 rounded-t-xl bg-[#1E4FD8] flex flex-col items-center justify-center text-blue-100 font-black text-sm">
                <Medal size={23} aria-hidden="true" />
              </div>
            </div>
          )}

          {/* 1st Place (Center - Tallest) */}
          {topRanked.length >= 1 && (
            <div className="flex-1 flex flex-col items-center -mt-4 z-10">
              <div className="relative mb-2 flex flex-col items-center">
                <Crown className="text-[#FACC15] absolute -top-5" size={22} aria-hidden="true" />
                <PlayerToken playerId={topRanked[0].player.id} label={topRanked[0].player.avatarIcon} size={68} />
                <span className="absolute -bottom-2 w-6 h-6 rounded-full bg-[#FACC15] text-[#1E3A8A] text-xs font-black flex items-center justify-center shadow-md">
                  1
                </span>
              </div>
              <span className="text-xs sm:text-sm font-extrabold text-white truncate w-full text-center mt-1">
                {topRanked[0].player.name}
              </span>
              <span className="text-xs font-black text-on-accent bg-[#FACC15] px-3 py-0.5 rounded-full my-1 shadow-xs">
                {topRanked[0].player.score}
              </span>
              <div className="w-full h-28 rounded-t-xl bg-[#2563EB] text-white flex flex-col items-center justify-center shadow-md">
                <Trophy size={25} aria-hidden="true" />
                <span className="text-[10px] font-extrabold tracking-wider uppercase mt-0.5">
                  Juara
                </span>
              </div>
            </div>
          )}

          {/* 3rd Place (if 3+ players) */}
          {topRanked.length >= 3 && (
            <div className="flex-1 flex flex-col items-center">
              <div className="relative mb-2 flex flex-col items-center">
                <PlayerToken playerId={topRanked[2].player.id} label={topRanked[2].player.avatarIcon} size={52} />
                <span className="absolute -bottom-2 w-5 h-5 rounded-full bg-[#FACC15] text-[#0F2A6B] text-xs font-black flex items-center justify-center shadow-xs">
                  3
                </span>
              </div>
              <span className="text-xs font-bold text-blue-100 truncate w-full text-center mt-1">
                {topRanked[2].player.name}
              </span>
              <span className="text-xs font-black text-[#2563EB] bg-blue-50 px-2.5 py-0.5 rounded-full my-1">
                {topRanked[2].player.score}
              </span>
              <div className="w-full h-14 rounded-t-xl bg-[#1E4FD8] flex flex-col items-center justify-center text-blue-100 font-black text-sm">
                <Award size={21} aria-hidden="true" />
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Compact Iconic Stats Table */}
      <div className="paper-surface rounded-[1.2rem] p-4 border border-[#1E3A8A]">
        <div className="flex items-center justify-between mb-3 px-1">
          <span className="text-sm font-extrabold text-[#1E3A8A]">Papan Skor</span>
          <span className="text-xs text-white font-semibold bg-[#1E3A8A] px-2.5 py-0.5 rounded-full">
            {players.length} Pemain
          </span>
        </div>

        {/* Table Header with Icons */}
        <div className="grid grid-cols-12 gap-1 px-3 py-2 bg-[#1E4FD8] rounded-xl text-center text-xs font-bold text-blue-100 mb-1.5">
          <div className="col-span-4 text-left">Pemain</div>
          <div className="col-span-2 flex justify-center" title="Skor"><Trophy size={14} aria-hidden="true" /></div>
          <div className="col-span-2 flex justify-center" title="Benar"><CircleCheck size={14} aria-hidden="true" /></div>
          <div className="col-span-2 flex justify-center" title="Salah"><CircleX size={14} aria-hidden="true" /></div>
          <div className="col-span-2 flex justify-center" title="Waktu"><Clock3 size={14} aria-hidden="true" /></div>
        </div>

        {/* Table Rows */}
        <div className="flex flex-col gap-1">
          {ranked.map(({ player, rank }) => (
            <div
              key={player.id}
              className={`grid grid-cols-12 gap-1 px-3 py-2 rounded-xl text-center text-xs items-center transition-colors ${
                rank === 1 ? 'bg-[#2563EB] font-bold border border-[#3B82F6]' : 'bg-[#1E4FD8] hover:bg-[#2563EB]'
              }`}
            >
              <div className="col-span-4 text-left flex items-center gap-1.5 truncate">
                <PlayerToken playerId={player.id} label={player.avatarIcon} size={24} />
                <span className="truncate text-white">{player.name}</span>
                {player.hand.length === 0 && (
                  <span className="text-[10px] text-white bg-[#0F2A6B] px-1 rounded font-black">
                    Habis
                  </span>
                )}
              </div>
              <div className="col-span-2 font-black text-[#1E3A8A] text-sm tabular-nums">
                {player.score}
              </div>
              <div className="col-span-2 font-bold text-[#A5F3FC] tabular-nums">
                {player.stats.correct}
              </div>
              <div className="col-span-2 font-bold text-rose-200 tabular-nums">
                {player.stats.wrong}
              </div>
              <div className="col-span-2 text-blue-100 font-mono text-[11px]">
                {formatTime(player.stats.totalTimeSeconds)}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Per-Topic Accuracy Mastery */}
      <div className="paper-surface rounded-[1.2rem] p-4 border border-[#1E3A8A] flex flex-col gap-3">
        <div className="flex items-center justify-between px-1">
          <span className="text-sm font-extrabold text-[#1E3A8A]">Akurasi Materi</span>
          <span className="text-xs text-white font-bold bg-[#0F2A6B] px-2.5 py-0.5 rounded-full">
            Kuis Bersama
          </span>
        </div>

        <div className="flex flex-col gap-2.5">
          {(['Bilangan', 'Geometri', 'Statistika'] as Topic[]).map(t => {
            const data = topicStats[t];
            const pct = data.total > 0 ? Math.round((data.correct / data.total) * 100) : 0;
            const TopicIcon = t === 'Bilangan' ? Hash : t === 'Geometri' ? Shapes : ChartNoAxesColumn;

            return (
              <div key={t} className="bg-[#1E4FD8] rounded-xl p-2.5 flex flex-col gap-1.5">
                <div className="flex justify-between items-center text-xs">
                  <div className="flex items-center gap-1.5 font-bold text-blue-100">
                    <TopicIcon size={15} aria-hidden="true" />
                    <span>{t}</span>
                  </div>
                  <span className="font-black text-[#2563EB]">
                    {data.total > 0 ? `${pct}% (${data.correct}/${data.total})` : '-'}
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-[#1E3A8A] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#2563EB] transition-all duration-500"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Action Buttons */}
      <div className="flex flex-col gap-2.5 pt-2">
        <button
          onClick={onPlayAgain}
          className="w-full py-4 rounded-2xl bg-[#FACC15] hover:bg-yellow-400 text-[#1E3A8A] font-black text-base shadow-lg shadow-blue-950/20 active:scale-95 transition-all flex items-center justify-center gap-2 cursor-pointer"
        >
          <RotateCcw className="w-5 h-5" aria-hidden="true" />
          <span>Main Lagi</span>
        </button>

        <button
          onClick={onHome}
          className="w-full py-3.5 rounded-2xl bg-[#1E3A8A] hover:bg-[#1E4FD8] text-white font-bold text-base shadow-sm border border-[#3B82F6] active:scale-95 transition-all flex items-center justify-center gap-2 cursor-pointer"
        >
          <House className="w-5 h-5" aria-hidden="true" />
          <span>Beranda</span>
        </button>
      </div>
    </div>
  );
};
