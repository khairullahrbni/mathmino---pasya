import { DOMINO_SYMBOLS, DominoSymbol, MoveOption, PlacedTile, Player, SetupTopic, TileData } from '../types';
import { filterQuestions, getQuestionById } from '../data/questions';

/**
 * Generates the complete set of 28 unique domino tiles for 7 symbols.
 */
export function generate28Tiles(topic: SetupTopic, difficulty: string): TileData[] {
  const pool = filterQuestions(topic, difficulty);
  if (pool.length < 56) {
    throw new Error(`Question pool must contain at least 56 valid questions, got ${pool.length}`);
  }

  // Shuffle pool initially
  const shuffledPool = [...pool].sort(() => Math.random() - 0.5);
  let poolIndex = 0;
  function getQId(): string {
    const question = shuffledPool[poolIndex++];
    if (!question) {
      throw new Error('Question pool exhausted while assigning tile questions');
    }
    return question.id;
  }

  const tiles: TileData[] = [];
  let idCounter = 1;

  for (let i = 0; i < DOMINO_SYMBOLS.length; i++) {
    for (let j = i; j < DOMINO_SYMBOLS.length; j++) {
      tiles.push({
        id: `tile-${idCounter++}`,
        leftSymbol: DOMINO_SYMBOLS[i],
        rightSymbol: DOMINO_SYMBOLS[j],
        leftQuestionId: getQId(),
        rightQuestionId: getQId(),
      });
    }
  }

  assertValidTiles(tiles);
  return tiles;
}

/**
 * Sanity check assertion verifying 28 unique tiles, exactly 7 doubles, and 21 unique pairs.
 */
export function assertValidTiles(tiles: TileData[]): boolean {
  if (tiles.length !== 28) {
    console.error(`Assertion failed: Expected 28 tiles, got ${tiles.length}`);
    return false;
  }

  const seen = new Set<string>();
  let doubles = 0;

  for (const t of tiles) {
    const s1 = t.leftSymbol;
    const s2 = t.rightSymbol;
    if (s1 === s2) doubles++;
    const key = [s1, s2].sort().join('-');
    if (seen.has(key)) {
      console.error(`Assertion failed: Duplicate tile found for pair ${key}`);
      return false;
    }
    seen.add(key);
  }

  if (doubles !== 7) {
    console.error(`Assertion failed: Expected 7 doubles, got ${doubles}`);
    return false;
  }

  return true;
}

/**
 * Fisher-Yates shuffle
 */
export function shuffleArray<T>(array: T[]): T[] {
  const arr = [...array];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export interface DealResult {
  playerHands: TileData[][];
  startingTile: PlacedTile;
  drawPile: TileData[];
  leftEndSymbol: DominoSymbol;
  rightEndSymbol: DominoSymbol;
}

/**
 * Shuffles all 28 tiles, deals hands, selects starting tile, and prepares the draw pile.
 */
export function dealGame(allTiles: TileData[], playerCount: number): DealResult {
  const shuffled = shuffleArray(allTiles);
  const handSize = playerCount === 2 ? 7 : 5;

  const playerHands: TileData[][] = [];
  let cursor = 0;

  for (let p = 0; p < playerCount; p++) {
    const hand = shuffled.slice(cursor, cursor + handSize);
    cursor += handSize;
    playerHands.push(hand);
  }

  // Starting tile from top of draw pile
  const startTileData = shuffled[cursor++];
  const drawPile = shuffled.slice(cursor);

  const isDouble = startTileData.leftSymbol === startTileData.rightSymbol;
  const startingTile: PlacedTile = {
    tile: startTileData,
    connectedEnd: 'left',
    isFlipped: false,
    isDouble,
    order: 0,
  };

  return {
    playerHands,
    startingTile,
    drawPile,
    leftEndSymbol: startTileData.leftSymbol,
    rightEndSymbol: startTileData.rightSymbol,
  };
}

/**
 * Evaluates which moves are legal for a given tile against the chain's open ends.
 */
export function getPlayableMoves(
  tile: TileData,
  leftEndSymbol: DominoSymbol,
  rightEndSymbol: DominoSymbol
): MoveOption[] {
  const moves: MoveOption[] = [];
  const isDouble = tile.leftSymbol === tile.rightSymbol;

  // Check left open end
  if (isDouble) {
    if (tile.leftSymbol === leftEndSymbol) {
      moves.push({ end: 'left', tileHalf: 'left', targetSymbol: leftEndSymbol });
    }
    if (tile.leftSymbol === rightEndSymbol) {
      moves.push({ end: 'right', tileHalf: 'left', targetSymbol: rightEndSymbol });
    }
    return moves;
  }

  // Non-double tile:
  // Can connect to left end?
  if (tile.leftSymbol === leftEndSymbol) {
    moves.push({ end: 'left', tileHalf: 'left', targetSymbol: leftEndSymbol });
  } else if (tile.rightSymbol === leftEndSymbol) {
    moves.push({ end: 'left', tileHalf: 'right', targetSymbol: leftEndSymbol });
  }

  // Can connect to right end?
  if (tile.leftSymbol === rightEndSymbol) {
    moves.push({ end: 'right', tileHalf: 'left', targetSymbol: rightEndSymbol });
  } else if (tile.rightSymbol === rightEndSymbol) {
    moves.push({ end: 'right', tileHalf: 'right', targetSymbol: rightEndSymbol });
  }

  return moves;
}

/**
 * Returns all playable tiles in hand.
 */
export function getPlayableTiles(
  hand: TileData[],
  leftEndSymbol: DominoSymbol,
  rightEndSymbol: DominoSymbol
): { tile: TileData; moves: MoveOption[] }[] {
  return hand
    .map(tile => ({
      tile,
      moves: getPlayableMoves(tile, leftEndSymbol, rightEndSymbol),
    }))
    .filter(item => item.moves.length > 0);
}

/**
 * Places a tile onto the chain at the specified end and returns new chain state.
 */
export function placeTileOnChain(
  currentChain: PlacedTile[],
  tile: TileData,
  end: 'left' | 'right',
  matchedHalf: 'left' | 'right',
  currentLeftSymbol: DominoSymbol,
  currentRightSymbol: DominoSymbol
): {
  newChain: PlacedTile[];
  newLeftSymbol: DominoSymbol;
  newRightSymbol: DominoSymbol;
} {
  const isDouble = tile.leftSymbol === tile.rightSymbol;
  let isFlipped = false;
  let newLeftSymbol = currentLeftSymbol;
  let newRightSymbol = currentRightSymbol;

  if (end === 'left') {
    // When attaching to left end:
    // The tile's matching symbol must touch currentLeftSymbol (be on the right side of the newly placed tile).
    // The other symbol becomes the new leftEndSymbol.
    if (isDouble) {
      isFlipped = false;
      newLeftSymbol = tile.leftSymbol;
    } else {
      if (matchedHalf === 'left') {
        // tile.leftSymbol matches currentLeftSymbol.
        // We flip so tile.rightSymbol is on the far left, and tile.leftSymbol touches currentLeftSymbol.
        isFlipped = true;
        newLeftSymbol = tile.rightSymbol;
      } else {
        // tile.rightSymbol matches currentLeftSymbol.
        // Unflipped: tile.leftSymbol is far left, tile.rightSymbol touches currentLeftSymbol.
        isFlipped = false;
        newLeftSymbol = tile.leftSymbol;
      }
    }

    const placed: PlacedTile = {
      tile,
      connectedEnd: 'left',
      isFlipped,
      isDouble,
      order: currentChain.length,
    };

    return {
      newChain: [placed, ...currentChain],
      newLeftSymbol,
      newRightSymbol,
    };
  } else {
    // When attaching to right end:
    // The tile's matching symbol must touch currentRightSymbol (be on the left side of the newly placed tile).
    // The other symbol becomes the new rightEndSymbol.
    if (isDouble) {
      isFlipped = false;
      newRightSymbol = tile.leftSymbol;
    } else {
      if (matchedHalf === 'left') {
        // tile.leftSymbol touches currentRightSymbol, so tile.rightSymbol becomes new rightEndSymbol.
        isFlipped = false;
        newRightSymbol = tile.rightSymbol;
      } else {
        // tile.rightSymbol touches currentRightSymbol, so flip tile so tile.rightSymbol is on the inner left.
        isFlipped = true;
        newRightSymbol = tile.leftSymbol;
      }
    }

    const placed: PlacedTile = {
      tile,
      connectedEnd: 'right',
      isFlipped,
      isDouble,
      order: currentChain.length,
    };

    return {
      newChain: [...currentChain, placed],
      newLeftSymbol,
      newRightSymbol,
    };
  }
}

/**
 * Shuffles 4 options and returns new options and the updated correct index.
 */
export function shuffleOptions(
  options: [string, string, string, string],
  originalCorrectIndex: number
): { shuffled: string[]; newCorrectIndex: number } {
  const indexed = options.map((opt, idx) => ({ opt, isCorrect: idx === originalCorrectIndex }));
  const shuffled = shuffleArray(indexed);
  const newCorrectIndex = shuffled.findIndex(item => item.isCorrect);
  return {
    shuffled: shuffled.map(item => item.opt),
    newCorrectIndex,
  };
}

/**
 * Calculates rankings based on:
 * - Winner bonus (+20) already applied to winner
 * - Primary sort: higher total score
 * - Secondary tie-break: fewer remaining tiles
 * - Tertiary tie-break: lower total answering time
 */
export function calculateRankings(players: Player[]): { player: Player; rank: number }[] {
  const sorted = [...players].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (a.hand.length !== b.hand.length) return a.hand.length - b.hand.length;
    return a.stats.totalTimeSeconds - b.stats.totalTimeSeconds;
  });

  return sorted.map((p, idx) => ({ player: p, rank: idx + 1 }));
}
