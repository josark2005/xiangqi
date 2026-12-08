/** 0 = red (moves up / toward row 0), 1 = black (moves down / toward row 9). */
export type Color = 0 | 1;
export const RED: Color = 0;
export const BLACK: Color = 1;

export const ROWS = 10;
export const COLS = 9;
export const SQUARES = ROWS * COLS;

/** Piece kinds. Kings are type 0. */
export const PieceType = { K: 0, A: 1, E: 2, H: 3, R: 4, C: 5, P: 6 } as const;
export type PieceType = (typeof PieceType)[keyof typeof PieceType];

/**
 * Piece code stored on the board: 0 = empty, otherwise ((color << 3) | type) + 1.
 * Red: 1..7 (K=1, A=2, E=3, H=4, R=5, C=6, P=7), black: 9..15.
 */
export type PieceCode = number;

export interface Move {
  /** square index (0..89) */
  from: number;
  /** square index (0..89) */
  to: number;
}

export interface Position {
  board: Int8Array;
  side: Color;
  /** half-move clock, for future draw rules */
  halfMoves: number;
  /** Zobrist hash of board + side */
  hash: number;
  /** hashes of all previous positions in this line, oldest first */
  history: number[];
  /** one flag per history entry: was the side to move in check in that position */
  checkHistory: boolean[];
}

export function encode(type: PieceType, color: Color): PieceCode {
  return ((color << 3) | type) + 1;
}
export function pieceType(code: PieceCode): PieceType {
  return ((code - 1) & 7) as PieceType;
}
export function pieceColor(code: PieceCode): Color {
  return ((code - 1) >> 3) as Color;
}
export function squareIndex(row: number, col: number): number {
  return row * COLS + col;
}
export function rowOf(sq: number): number {
  return (sq / COLS) | 0;
}
export function colOf(sq: number): number {
  return sq % COLS;
}
export function other(color: Color): Color {
  return color === RED ? BLACK : RED;
}
/** Minimal position view for quick "what if" lookahead (no history bookkeeping). */
export interface PositionLikeView {
  board: Int8Array;
  side: Color;
}
export function applyMoveLike(pos: PositionLikeView, move: Move): PositionLikeView {
  const board = pos.board.slice();
  board[move.to] = board[move.from];
  board[move.from] = 0;
  return { board, side: other(pos.side) };
}
export function inBoard(row: number, col: number): boolean {
  return row >= 0 && row < ROWS && col >= 0 && col < COLS;
}
/** rows 7-9 for red, 0-2 for black */
export function inPalace(row: number, col: number, color: Color): boolean {
  if (col < 3 || col > 5) return false;
  return color === RED ? row >= 7 && row <= 9 : row >= 0 && row <= 2;
}
