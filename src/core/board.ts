import {
  BLACK,
  COLS,
  Color,
  Move,
  PieceCode,
  PieceType,
  Position,
  RED,
  SQUARES,
  encode,
  pieceColor,
  pieceType,
  squareIndex,
} from "./types";

const BACK_RANK: PieceType[] = [
  PieceType.R,
  PieceType.H,
  PieceType.E,
  PieceType.A,
  PieceType.K,
  PieceType.A,
  PieceType.E,
  PieceType.H,
  PieceType.R,
];

function createBoard(): Int8Array {
  return new Int8Array(SQUARES);
}

export function createEmptyPosition(side: Color = RED): Position {
  const board = createBoard();
  return { board, side, halfMoves: 0, hash: zobristHash(board, side), history: [], checkHistory: [] };
}

export function createInitialPosition(): Position {
  const board = createBoard();
  for (let col = 0; col < COLS; col++) {
    board[squareIndex(0, col)] = encode(BACK_RANK[col], BLACK);
    board[squareIndex(9, col)] = encode(BACK_RANK[col], RED);
  }
  board[squareIndex(2, 1)] = encode(PieceType.C, BLACK);
  board[squareIndex(2, 7)] = encode(PieceType.C, BLACK);
  board[squareIndex(7, 1)] = encode(PieceType.C, RED);
  board[squareIndex(7, 7)] = encode(PieceType.C, RED);
  for (const col of [0, 2, 4, 6, 8]) {
    board[squareIndex(3, col)] = encode(PieceType.P, BLACK);
    board[squareIndex(6, col)] = encode(PieceType.P, RED);
  }
  const pos: Position = { board, side: RED, halfMoves: 0, hash: 0, history: [], checkHistory: [] };
  pos.hash = zobristHash(board, pos.side);
  return pos;
}

/* ---------- Zobrist hashing (32-bit, deterministic) ---------- */

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) >>> 0;
  };
}

const rand = mulberry32(0x5f3759df);
export const ZOBRIST = new Uint32Array(SQUARES * 16);
for (let i = 0; i < ZOBRIST.length; i++) ZOBRIST[i] = rand();
export const SIDE_KEY = rand();

export function zobristHash(board: Int8Array, side: Color): number {
  let h = 0;
  for (let sq = 0; sq < SQUARES; sq++) {
    const piece = board[sq];
    if (piece) h ^= ZOBRIST[sq * 16 + piece];
  }
  if (side === BLACK) h ^= SIDE_KEY;
  return h >>> 0;
}

/* ---------- In-place make/unmake (fast path for search & perft) ---------- */

export function makeMoveInPlace(board: Int8Array, move: Move): PieceCode {
  const captured = board[move.to];
  board[move.to] = board[move.from];
  board[move.from] = 0;
  return captured;
}

export function unmakeMoveInPlace(board: Int8Array, move: Move, captured: PieceCode): void {
  board[move.from] = board[move.to];
  board[move.to] = captured;
}

/* ---------- Immutable move for the UI / game tree ---------- */

export function makeMove(pos: Position, move: Move): Position {
  const board = pos.board.slice();
  const piece = board[move.from];
  const captured = board[move.to];
  board[move.from] = 0;
  board[move.to] = piece;
  const side: Color = pos.side === RED ? BLACK : RED;
  let hash = pos.hash ^ SIDE_KEY;
  hash ^= ZOBRIST[move.from * 16 + piece];
  hash ^= ZOBRIST[move.to * 16 + piece];
  if (captured) hash ^= ZOBRIST[move.to * 16 + captured];
  return {
    board,
    side,
    // Only captures reset the half-move clock (pawn moves do not, per the 60-move rule).
    halfMoves: captured ? 0 : pos.halfMoves + 1,
    hash: hash >>> 0,
    history: [...pos.history, pos.hash],
    checkHistory: [...pos.checkHistory, false],
  };
}

/** Board as a row-major string, handy for tests and debugging (uppercase = red). */
export function boardToString(board: Int8Array): string {
  const letters = ["k", "a", "e", "h", "r", "c", "p"];
  let out = "";
  for (let row = 0; row < 10; row++) {
    for (let col = 0; col < COLS; col++) {
      const piece = board[squareIndex(row, col)];
      if (!piece) {
        out += ".";
        continue;
      }
      const letter = letters[pieceType(piece)];
      out += pieceColor(piece) === RED ? letter.toUpperCase() : letter;
    }
    out += "\n";
  }
  return out;
}
