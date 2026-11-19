import React from 'react';
import { Award, ChartNoAxesColumn, Clock3, Coins, Crown, Hash, House, Medal, RotateCcw, Shapes, Star, Trophy } from 'lucide-react';
import { MultiplayerPlayer, MultiplayerRoomState } from '../game/multiplayerApi';
import { Topic } from '../types';
import { DominoMascot } from './props/DominoMascot';
import { PlayerAvatar } from './PlayerAvatar';

interface MultiplayerResultScreenProps {
  room: MultiplayerRoomState;
  onPlayAgain: () => void;
  onHome: () => void;
}

const TOPICS: Topic[] = ['Bilangan', 'Geometri', 'Statistika'];

function formatDuration(seconds: number | null) {
  if (seconds === null) return '—';
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return `${minutes}:${String(remainder).padStart(2, '0')}`;
}

function rankPlayers(players: MultiplayerPlayer[]) {
  // The server computes the final rank and uses it for rewards; render that order.
  return [...players].sort((a, b) => (a.rank ?? Number.MAX_SAFE_INTEGER) - (b.rank ?? Number.MAX_SAFE_INTEGER));
}

export const MultiplayerResultScreen: React.FC<MultiplayerResultScreenProps> = ({
  room,
  onPlayAgain,
  onHome,
}) => {
  const rankings = rankPlayers(room.players);
  const winner = room.winnerUserId === null
    ? (room.endReason === 'forfeit' ? null : rankings[0])
    : room.players.find(player => player.userId === room.winnerUserId) ?? null;
  const forfeitedNames = room.players.filter(player => player.forfeited).map(player => player.name);
  const durationSeconds = room.startedAt !== null && room.finishedAt !== null
    ? Math.max(0, Math.floor((room.finishedAt - room.startedAt) / 1000))
    : null;
  const duration = formatDuration(durationSeconds);
  const topicStats = TOPICS.map(topic => {
    const result = room.players.reduce((total, player) => ({
      correct: total.correct + player.stats.perTopic[topic].correct,
      total: total.total + player.stats.perTopic[topic].total,
    }), { correct: 0, total: 0 });
    return { topic, ...result };
  });

  const awardNames = ['Juara', 'Runner-up', 'Peringkat 3', 'Pemain Hebat'];

  return (
    <main className="blue-screen multiplayer-result-screen min-h-[100dvh] px-4 py-6 text-white sm:px-8">
      <div className="multiplayer-result-content mx-auto flex w-full max-w-5xl flex-col gap-5">
        <header className="multiplayer-result-header">
          <div>
            <span className="multiplayer-result-kicker">Hasil multiplayer</span>
            <p className="multiplayer-result-room-code">Room {room.code}</p>
          </div>
          <span className="multiplayer-result-finished"><Trophy size={16} aria-hidden="true" /> Pertandingan selesai</span>
        </header>

        <section className="multiplayer-result-hero" aria-labelledby="multiplayer-result-title">
          <div className="multiplayer-result-hero-copy">
            <span className="multiplayer-result-trophy"><Trophy size={28} aria-hidden="true" /></span>
            <span className="multiplayer-result-kicker">Permainan selesai</span>
            <h1 id="multiplayer-result-title">
              {winner ? `Selamat, ${winner.name}!` : 'Pertandingan berakhir tanpa juara'}
            </h1>
            <p>{room.endReason === 'question_exhausted'
              ? 'Soal baru untuk sesi ini sudah habis — hasil ditentukan oleh jumlah kartu dan skor.'
              : room.endReason === 'forfeit'
              ? winner
                ? `${forfeitedNames.join(', ')} tidak kembali sebelum batas reconnect — kemenangan diberikan kepada pemain yang bertahan.`
                : 'Semua pemain terputus sebelum batas reconnect, sehingga pertandingan berakhir tanpa juara.'
              : room.isBlocked
              ? 'Papan terkunci — hasil ditentukan oleh jumlah kartu dan skor.'
              : 'Kartu habis! Pertandingan seru telah berakhir.'}</p>
          </div>
          {winner ? (
            <div className="multiplayer-champion-card">
              <PlayerAvatar playerIndex={rankings.findIndex(player => player.userId === winner.userId)} character={winner.avatarIndex} size={70} />
              <div className="multiplayer-champion-details">
                <span><Crown size={15} aria-hidden="true" /> Juara room</span>
                <strong>{winner.name}</strong>
                <small>{winner.score} poin · {winner.handCount} kartu tersisa</small>
              </div>
            </div>
          ) : null}
          <DominoMascot mood="happy" size={76} />
        </section>

        {room.reward && (
          <section className="multiplayer-result-panel multiplayer-reward-panel" role="status" aria-label="Hadiah koin">
            <span className="multiplayer-reward-icon"><Coins size={22} aria-hidden="true" /></span>
            <div>
              <strong>+{room.reward.amount} koin untuk peringkat {room.reward.rank}</strong>
              <p>Hadiah otomatis sudah masuk ke dompet akunmu.</p>
            </div>
          </section>
        )}

        <section className="multiplayer-awards" aria-label="Penghargaan pemain">
          {rankings.map((player, index) => {
            const AwardIcon = index === 0 ? Crown : index === 1 ? Medal : index === 2 ? Award : Star;
            return (
              <article className={`multiplayer-award-card${index === 0 ? ' is-champion' : ''}`} key={player.userId}>
                <span className="multiplayer-award-rank"><AwardIcon size={16} aria-hidden="true" /> {awardNames[index] ?? `Peringkat ${index + 1}`}</span>
                <PlayerAvatar playerIndex={index} character={player.avatarIndex} size={42} />
                <strong title={player.name}>{player.name}</strong>
                {player.forfeited && <span className="multiplayer-forfeit-badge">Forfeit</span>}
                <span className="multiplayer-award-score">{player.score} poin</span>
              </article>
            );
          })}
        </section>

        <section className="multiplayer-result-panel" aria-label="Papan skor multiplayer">
          <div className="multiplayer-result-section-heading">
            <div><h2>Papan skor</h2><p>{room.players.length} pemain · hasil pertandingan ini</p></div>
            <Trophy size={20} aria-hidden="true" />
          </div>
          <div className="multiplayer-score-table">
            <div className="multiplayer-score-row is-heading" aria-hidden="true">
              <span>#</span><span>Pemain</span><span>Skor</span><span>Kartu</span><span>Waktu</span>
            </div>
            {rankings.map((player, index) => (
              <div className={`multiplayer-score-row${player.userId === room.winnerUserId ? ' is-winner' : ''}`} key={player.userId}>
                <span className="multiplayer-score-rank">{player.rank ?? index + 1}</span>
                <span className="multiplayer-score-player">
                  <PlayerAvatar playerIndex={index} character={player.avatarIndex} size={27} />
                  <strong title={player.name}>{player.name}</strong>
                  {player.forfeited && <span className="multiplayer-forfeit-badge">Forfeit</span>}
                </span>
                <strong className="multiplayer-score-value">{player.score}</strong>
                <span>{player.handCount}</span>
                <span className="multiplayer-score-time"><Clock3 size={12} aria-hidden="true" /> {duration}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="multiplayer-result-panel multiplayer-accuracy-panel" aria-labelledby="multiplayer-accuracy-title">
          <div className="multiplayer-result-section-heading">
            <div><h2 id="multiplayer-accuracy-title">Akurasi materi</h2><p>Rekap jawaban seluruh pemain</p></div>
            <ChartNoAxesColumn size={20} aria-hidden="true" />
          </div>
          <div className="multiplayer-accuracy-grid">
            {topicStats.map(({ topic, correct, total }) => {
              const percentage = total > 0 ? Math.round((correct / total) * 100) : 0;
              const TopicIcon = topic === 'Bilangan' ? Hash : topic === 'Geometri' ? Shapes : ChartNoAxesColumn;
              return (
                <div className="multiplayer-accuracy-card" key={topic}>
                  <div className="multiplayer-accuracy-label">
                    <span><TopicIcon size={16} aria-hidden="true" /> {topic}</span>
                    <strong>{total > 0 ? `${percentage}%` : 'Belum ada data'}</strong>
                  </div>
                  <div className="multiplayer-accuracy-track" role="progressbar" aria-label={`Akurasi ${topic}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percentage}>
                    <span style={{ width: `${percentage}%` }} />
                  </div>
                  <small>{correct} benar dari {total} soal</small>
                </div>
              );
            })}
          </div>
        </section>

        <div className="multiplayer-result-actions">
          <button type="button" className="multiplayer-result-play-again" onClick={onPlayAgain}>
            <RotateCcw size={19} aria-hidden="true" /> Main Lagi
          </button>
          <button type="button" className="multiplayer-result-home" onClick={onHome}>
            <House size={19} aria-hidden="true" /> Beranda
          </button>
        </div>
      </div>
    </main>
  );
};
