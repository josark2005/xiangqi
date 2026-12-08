import {
  Color, PieceType, Position, RED, SQUARES,
  pieceColor, pieceType, rowOf, squareIndex,
} from "./types";

/** Centipawn-ish values in "pawn" units (a pawn = 100). Kings are priceless and excluded. */
export const PIECE_VALUE: Record<PieceType, number> = {
  [PieceType.K]: 0,
  [PieceType.A]: 200,
  [PieceType.E]: 200,
  [PieceType.H]: 400,
  [PieceType.R]: 900,
  [PieceType.C]: 450,
  [PieceType.P]: 100,
};

function table(fn: (row: number, col: number) => number): Int16Array {
  const t = new Int16Array(SQUARES);
  for (let row = 0; row < 10; row++) {
    for (let col = 0; col < 9; col++) t[squareIndex(row, col)] = fn(row, col);
  }
  return t;
}

const center = (col: number) => 4 - Math.abs(col - 4);

const PAWN_TABLE = table((row, col) => {
  let v = 0;
  if (row <= 6) v += (6 - row) * 8;
  if (row <= 4) v += 12;
  v += center(col) * 2;
  return v;
});

const HORSE_TABLE = table((row, col) => center(col) * 4 + (row >= 2 && row <= 7 ? 6 : 0) + (row <= 6 ? (6 - row) * 2 : 0));

const CANNON_TABLE = table((row, col) => center(col) * 3 + (row === 4 || row === 5 ? 8 : 0));

const ROOK_TABLE = table((row, col) => center(col) * 2 + (row <= 4 ? 6 : 0));

const ADVISOR_TABLE = table((row, col) => (row === 8 && col === 4 ? 8 : 0));

const ELEPHANT_TABLE = table((row, col) => (row === 7 && col === 4 ? 10 : 0));

const KING_TABLE = table((row, col) => (row === 9 ? 6 : 0) - (col === 4 ? 4 : 0));

const TABLES: Record<PieceType, Int16Array> = {
  [PieceType.K]: KING_TABLE,
  [PieceType.A]: ADVISOR_TABLE,
  [PieceType.E]: ELEPHANT_TABLE,
  [PieceType.H]: HORSE_TABLE,
  [PieceType.R]: ROOK_TABLE,
  [PieceType.C]: CANNON_TABLE,
  [PieceType.P]: PAWN_TABLE,
};

function mirror(sq: number): number {
  return squareIndex(9 - rowOf(sq), sq % 9);
}

/** Static evaluation from red's point of view (positive = red is better). */
export function evaluate(pos: Pick<Position, "board">): number {
  let score = 0;
  for (let sq = 0; sq < SQUARES; sq++) {
    const piece = pos.board[sq];
    if (!piece) continue;
    const color: Color = pieceColor(piece);
    const type = pieceType(piece);
    const value = PIECE_VALUE[type] + TABLES[type][color === RED ? sq : mirror(sq)];
    score += color === RED ? value : -value;
  }
  return score;
}
