export type DominoSymbol = '▲' | '●' | '■' | '★' | '◆' | '♥' | '✚';

export const DOMINO_SYMBOLS: DominoSymbol[] = ['▲', '●', '■', '★', '◆', '♥', '✚'];

export type Topic = 'Geometri' | 'Bilangan' | 'Statistika';
export type SetupTopic = Topic | 'Campuran';
export type Difficulty = 'Mudah' | 'Sedang' | 'Sulit';
export type TimerDuration = 30 | 60 | 90;

export interface MathQuestion {
  id: string;
  topic: Topic;
  subtopic: string;
  difficulty: Difficulty;
  question: string;
  options: [string, string, string, string];
  answerIndex: number; // 0, 1, 2, 3
  explanation: string; // One concise line
}

export interface TileData {
  id: string;
  leftSymbol: DominoSymbol;
  rightSymbol: DominoSymbol;
  leftQuestionId: string;
  rightQuestionId: string;
}

export interface PlacedTile {
  tile: TileData;
  connectedEnd: 'left' | 'right'; // Which end of the existing chain this connected to
  isFlipped: boolean; // If true, left and right symbols are flipped when displayed in chain
  isDouble: boolean;
  order: number;
}

export interface PlayerStats {
  correct: number;
  wrong: number;
  timeouts: number;
  totalTimeSeconds: number;
  perTopic: Record<Topic, { correct: number; total: number }>;
}

export interface Player {
  id: number;
  name: string;
  avatarColor: string;
  avatarIcon: string;
  hand: TileData[];
  score: number;
  stats: PlayerStats;
}

export type GameStatus =
  | 'home'
  | 'setup'
  | 'tutorial_carousel'
  | 'handoff'
  | 'playing'
  | 'question'
  | 'answer_feedback'
  | 'game_over';

export interface MoveOption {
  end: 'left' | 'right';
  tileHalf: 'left' | 'right';
  targetSymbol: DominoSymbol;
}

export interface ActiveQuestionContext {
  tile: TileData;
  question: MathQuestion;
  end: 'left' | 'right';
  matchedHalf: 'left' | 'right';
  matchedSymbol: DominoSymbol;
  shuffledOptions: string[];
  correctShuffledIndex: number;
}
