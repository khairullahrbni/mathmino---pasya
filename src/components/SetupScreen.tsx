import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  AlertCircle,
  ChartNoAxesColumn,
  Check,
  Clock3,
  Dice5,
  Hash,
  Shapes,
  Shuffle,
  Users,
  Zap,
} from 'lucide-react';
import { Difficulty, SetupTopic, TimerDuration } from '../types';
import { AudioToggle } from './props/AudioToggle';
import { PlayerAvatar } from './PlayerAvatar';

interface SetupScreenProps {
  playerCount: 2 | 3 | 4;
  setPlayerCount: (count: 2 | 3 | 4) => void;
  playerNames: string[];
  setPlayerNames: React.Dispatch<React.SetStateAction<string[]>>;
  accountName: string;
  avatarChoices: number[];
  setAvatarChoices: React.Dispatch<React.SetStateAction<number[]>>;
  selectedTopic: SetupTopic;
  setSelectedTopic: (topic: SetupTopic) => void;
  selectedDifficulty: Difficulty;
  setSelectedDifficulty: (diff: Difficulty) => void;
  timerDuration: TimerDuration;
  setTimerDuration: (dur: TimerDuration) => void;
  onStartGame: () => void;
  onBack: () => void;
}

const RANDOM_NAMES = [
  'Budi Santoso',
  'Aisyah Putri',
  'Fajar Pratama',
  'Dewi Lestari',
  'Raka Wijaya',
  'Nabila Zahra',
  'Dimas Saputra',
  'Citra Maharani',
  'Arif Nugroho',
  'Siti Rahma',
  'Rizky Maulana',
  'Putri Ananda',
];

const TOPICS: {
  id: SetupTopic;
  name: string;
  icon: typeof Shapes;
  badgeClass: string;
}[] = [
  { id: 'Geometri', name: 'Geometri', icon: Shapes, badgeClass: 'topic-icon--geometry' },
  { id: 'Bilangan', name: 'Bilangan', icon: Hash, badgeClass: 'topic-icon--numbers' },
  { id: 'Statistika', name: 'Statistika', icon: ChartNoAxesColumn, badgeClass: 'topic-icon--statistics' },
  { id: 'Campuran', name: 'Campuran', icon: Shuffle, badgeClass: 'topic-icon--mixed' },
];

const DIFFICULTIES: { id: Difficulty; bolts: number }[] = [
  { id: 'Mudah', bolts: 1 },
  { id: 'Sedang', bolts: 2 },
  { id: 'Sulit', bolts: 3 },
];

const TIMERS: TimerDuration[] = [30, 60, 90];

const SectionHeading: React.FC<{ number: number; title: string; detail?: string }> = ({
  number,
  title,
  detail,
}) => (
  <div className="setup-section-heading">
    <span className="setup-section-number">{number}</span>
    <h2>{title}</h2>
    {detail && <span className="setup-section-detail">{detail}</span>}
  </div>
);

const SegmentedControl: React.FC<{
  options: string[];
  selectedIndex: number;
  onSelect: (index: number) => void;
  label: string;
  boltCounts?: number[];
}> = ({ options, selectedIndex, onSelect, label, boltCounts }) => (
  <div
    className="setup-segmented"
    role="group"
    aria-label={label}
    style={{ '--segment-index': selectedIndex } as React.CSSProperties}
  >
    <span className="setup-segment-indicator" aria-hidden="true" />
    {options.map((option, index) => (
      <button
        key={option}
        type="button"
        aria-pressed={selectedIndex === index}
        className={`setup-segment${selectedIndex === index ? ' is-selected' : ''}`}
        onClick={() => onSelect(index)}
      >
        {boltCounts ? (
          <span className="setup-bolts" aria-hidden="true">
            {Array.from({ length: boltCounts[index] }).map((_, boltIndex) => (
              <Zap key={boltIndex} size={16} fill="currentColor" />
            ))}
          </span>
        ) : null}
        <span>{option}</span>
      </button>
    ))}
  </div>
);

export const SetupScreen: React.FC<SetupScreenProps> = ({
  playerCount,
  setPlayerCount,
  playerNames,
  setPlayerNames,
  accountName,
  avatarChoices,
  setAvatarChoices,
  selectedTopic,
  setSelectedTopic,
  selectedDifficulty,
  setSelectedDifficulty,
  timerDuration,
  setTimerDuration,
  onStartGame,
  onBack,
}) => {
  const normalizedNames = useMemo(
    () => playerNames.slice(0, playerCount).map(name => name.trim().toLocaleLowerCase()),
    [playerNames, playerCount],
  );
  const hasInvalidNames = normalizedNames.some(
    (name, index) => !name || normalizedNames.indexOf(name) !== index,
  );

  const updateName = (playerIndex: number, value: string) => {
    setPlayerNames(previous => {
      const next = [...previous];
      next[playerIndex] = value;
      return next;
    });
  };

  const shuffleName = (playerIndex: number) => {
    const currentNames = playerNames
      .map(name => name.trim().toLocaleLowerCase())
      .filter((_, index) => index !== playerIndex);
    const availableNames = RANDOM_NAMES.filter(name => !currentNames.includes(name.toLocaleLowerCase()));
    if (availableNames.length === 0) return;

    const currentName = playerNames[playerIndex]?.trim().toLocaleLowerCase();
    const choices = availableNames.filter(name => name.toLocaleLowerCase() !== currentName);
    const namePool = choices.length > 0 ? choices : availableNames;
    updateName(playerIndex, namePool[Math.floor(Math.random() * namePool.length)]);
  };

  const cycleAvatar = (playerIndex: number) => {
    setAvatarChoices(previous => previous.map((avatar, index) => (
      index === playerIndex ? (avatar + 1) % 8 : avatar
    )));
  };

  const startGame = () => {
    if (hasInvalidNames) return;
    onStartGame();
  };

  const summary = `${playerCount} • ${selectedTopic} • ${selectedDifficulty} • ${timerDuration}s`;

  return (
    <div className="blue-screen setup-screen">
      <div className="setup-content">
        <header className="setup-header setup-enter" style={{ '--setup-order': 0 } as React.CSSProperties}>
          <button type="button" onClick={onBack} className="setup-icon-button" title="Kembali ke Beranda" aria-label="Kembali ke Beranda">
            <ArrowLeft size={21} aria-hidden="true" />
          </button>
          <div className="setup-title-wrap">
            <span className="setup-title-mark" aria-hidden="true">
              <Shapes size={18} />
            </span>
            <h1>Atur Permainan</h1>
          </div>
          <AudioToggle className="setup-sound-toggle" />
        </header>

        <section className="setup-section setup-enter" style={{ '--setup-order': 1 } as React.CSSProperties}>
          <SectionHeading number={1} title="Pemain" detail={`${playerCount} pemain`} />
          <div className="setup-count-grid">
            {([2, 3, 4] as const).map(count => {
              const selected = playerCount === count;
              return (
                <button
                  key={count}
                  type="button"
                  aria-pressed={selected}
                  className={`setup-count-card${selected ? ' is-selected' : ''}`}
                  onClick={() => setPlayerCount(count)}
                >
                  {selected && <span className="setup-check-badge"><Check size={13} strokeWidth={3} /></span>}
                  <span className="setup-count-avatars" aria-hidden="true">
                    {Array.from({ length: count }).map((_, index) => (
                      <PlayerAvatar key={index} playerIndex={index} character={avatarChoices[index] ?? index} size={27} className="setup-avatar-face--small" />
                    ))}
                  </span>
                  <span className="setup-count-label">{count} Pemain</span>
                </button>
              );
            })}
          </div>

          <div className="setup-player-list" aria-label="Nama dan avatar pemain">
            {Array.from({ length: 4 }).map((_, index) => {
              const visible = index < playerCount;
              const name = playerNames[index] ?? '';
              const normalized = name.trim().toLocaleLowerCase();
              const duplicate = Boolean(normalized) && normalizedNames.filter(item => item === normalized).length > 1;
              const invalid = visible && (!normalized || duplicate);

              return (
                <div
                  key={index}
                  className={`setup-player-row${visible ? ' is-visible' : ''}`}
                  aria-hidden={!visible}
                >
                  <button
                    type="button"
                    className="setup-avatar-button"
                    onClick={() => cycleAvatar(index)}
                    title={`Ganti avatar pemain ${index + 1}`}
                    tabIndex={visible ? 0 : -1}
                    aria-label={`Ganti avatar pemain ${index + 1}`}
                  >
                    <PlayerAvatar
                      key={avatarChoices[index]}
                      playerIndex={index}
                      character={avatarChoices[index]}
                      size={44}
                      className="setup-avatar-pop"
                    />
                  </button>
                  <input
                    type="text"
                    maxLength={18}
                    value={name}
                    onChange={event => updateName(index, event.target.value)}
                    disabled={index === 0}
                    placeholder={`Nama Pemain ${index + 1}`}
                    className={`setup-name-input${invalid ? ' has-warning' : ''}`}
                    aria-label={index === 0 ? `Nama akun pemain: ${accountName}` : `Nama Pemain ${index + 1}`}
                    aria-invalid={invalid}
                    tabIndex={visible ? 0 : -1}
                  />
                  {invalid ? (
                    <span className="setup-name-warning" title={duplicate ? 'Nama sudah digunakan' : 'Nama wajib diisi'}>
                      <AlertCircle size={19} aria-hidden="true" />
                      <span className="sr-only">{duplicate ? 'Nama sudah digunakan' : 'Nama wajib diisi'}</span>
                    </span>
                  ) : null}
                  <button
                    type="button"
                    className="setup-dice-button"
                    onClick={() => shuffleName(index)}
                    disabled={index === 0}
                    title="Acak nama"
                    aria-label={`Acak nama pemain ${index + 1}`}
                    tabIndex={visible ? 0 : -1}
                  >
                    <Dice5 size={19} aria-hidden="true" />
                  </button>
                </div>
              );
            })}
          </div>
        </section>

        <section className="setup-section setup-enter" style={{ '--setup-order': 2 } as React.CSSProperties}>
          <SectionHeading number={2} title="Materi" detail="SMP kelas 7–9" />
          <div className="setup-topic-grid">
            {TOPICS.map(topic => {
              const selected = selectedTopic === topic.id;
              const TopicIcon = topic.icon;
              return (
                <button
                  key={topic.id}
                  type="button"
                  aria-pressed={selected}
                  className={`setup-topic-card${selected ? ' is-selected' : ''}`}
                  onClick={() => setSelectedTopic(topic.id)}
                >
                  {selected && <span className="setup-check-badge"><Check size={13} strokeWidth={3} /></span>}
                  <span className={`setup-topic-icon ${topic.badgeClass}`}>
                    <TopicIcon size={22} strokeWidth={2.5} aria-hidden="true" />
                  </span>
                  <span className="setup-topic-name">{topic.name}</span>
                </button>
              );
            })}
          </div>
        </section>

        <section className="setup-section setup-level-section setup-enter" style={{ '--setup-order': 3 } as React.CSSProperties}>
          <SectionHeading number={3} title="Level" />
          <div className="setup-control-panel">
            <div className="setup-control-heading">
              <span>Tingkat Kesulitan</span>
              <Zap size={18} aria-hidden="true" />
            </div>
            <SegmentedControl
              label="Tingkat kesulitan"
              options={DIFFICULTIES.map(item => item.id)}
              selectedIndex={DIFFICULTIES.findIndex(item => item.id === selectedDifficulty)}
              onSelect={index => setSelectedDifficulty(DIFFICULTIES[index].id)}
              boltCounts={DIFFICULTIES.map(item => item.bolts)}
            />
          </div>
        </section>

        <section className="setup-section setup-enter" style={{ '--setup-order': 4 } as React.CSSProperties}>
          <SectionHeading number={4} title="Waktu" />
          <div className="setup-control-panel">
            <div className="setup-control-heading">
              <span className="setup-control-title"><Clock3 size={19} aria-hidden="true" /> Waktu Giliran</span>
              <span className="setup-per-question">Per Soal</span>
            </div>
            <SegmentedControl
              label="Waktu giliran"
              options={TIMERS.map(timer => `${timer}s`)}
              selectedIndex={TIMERS.indexOf(timerDuration)}
              onSelect={index => setTimerDuration(TIMERS[index])}
            />
          </div>
        </section>

        <footer className="setup-sticky-bar">
          <div className="setup-summary" title={summary}>
            <Users size={17} aria-hidden="true" />
            <span>{summary}</span>
          </div>
          <button
            type="button"
            onClick={startGame}
            disabled={hasInvalidNames}
            className="setup-start-button"
          >
            <span>Mulai</span>
            <ArrowRight size={20} aria-hidden="true" />
          </button>
        </footer>
      </div>
    </div>
  );
};
