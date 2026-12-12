import {
  COLS,
  Color,
  Move,
  PieceCode,
  PieceType,
  RED,
  colOf,
  inBoard,
  inPalace,
  pieceColor,
  pieceType,
  rowOf,
} from "./types";

export interface PositionLike {
  board: Int8Array;
  side: Color;
}

/** Generate all pseudo-legal moves for the side to move (king safety not checked). */
export function generatePseudoMoves(pos: PositionLike): Move[] {
  const moves: Move[] = [];
  const board = pos.board;
  for (let sq = 0; sq < board.length; sq++) {
    const piece = board[sq];
    if (!piece || pieceColor(piece) !== pos.side) continue;
    genPieceMoves(board, sq, piece, moves);
  }
  return moves;
}

export function generatePieceMoves(board: Int8Array, from: number): Move[] {
  const piece = board[from];
  if (!piece) return [];
  const moves: Move[] = [];
  genPieceMoves(board, from, piece, moves);
  return moves;
}

function pushMove(board: Int8Array, from: number, to: number, moves: Move[]): void {
  const target = board[to];
  if (target && pieceColor(target) === pieceColor(board[from])) return;
  moves.push({ from, to });
}

const ORTHO = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
] as const;
const DIAG = [
  [-1, -1],
  [-1, 1],
  [1, -1],
  [1, 1],
] as const;

function genPieceMoves(board: Int8Array, from: number, piece: PieceCode, moves: Move[]): void {
  const row = rowOf(from);
  const col = colOf(from);
  const color = pieceColor(piece);
  switch (pieceType(piece)) {
    case PieceType.K: {
      for (const [dr, dc] of ORTHO) {
        const r = row + dr,
          c = col + dc;
        if (inPalace(r, c, color)) pushMove(board, from, r * COLS + c, moves);
      }
      break;
    }
    case PieceType.A: {
      for (const [dr, dc] of DIAG) {
        const r = row + dr,
          c = col + dc;
        if (inPalace(r, c, color)) pushMove(board, from, r * COLS + c, moves);
      }
      break;
    }
    case PieceType.E: {
      for (const [dr, dc] of DIAG) {
        const r = row + 2 * dr,
          c = col + 2 * dc;
        if (!inBoard(r, c)) continue;
        // elephants never cross the river
        if (color === RED ? r < 5 : r > 4) continue;
        // the "elephant eye" must be empty
        if (board[(row + dr) * COLS + (col + dc)] !== 0) continue;
        pushMove(board, from, r * COLS + c, moves);
      }
      break;
    }
    case PieceType.H: {
      const candidates: Array<[number, number, number, number]> = [
        [-2, -1, -1, 0],
        [-2, 1, -1, 0],
        [2, -1, 1, 0],
        [2, 1, 1, 0],
        [-1, -2, 0, -1],
        [1, -2, 0, -1],
        [-1, 2, 0, 1],
        [1, 2, 0, 1],
      ];
      for (const [dr, dc, lr, lc] of candidates) {
        const r = row + dr,
          c = col + dc;
        if (!inBoard(r, c)) continue;
        // the horse's leg must be free
        if (board[(row + lr) * COLS + (col + lc)] !== 0) continue;
        pushMove(board, from, r * COLS + c, moves);
      }
      break;
    }
    case PieceType.R: {
      for (const [dr, dc] of ORTHO) {
        let r = row + dr,
          c = col + dc;
        while (inBoard(r, c)) {
          const sq = r * COLS + c;
          const target = board[sq];
          if (!target) {
            moves.push({ from, to: sq });
          } else {
            if (pieceColor(target) !== color) moves.push({ from, to: sq });
            break;
          }
          r += dr;
          c += dc;
        }
      }
      break;
    }
    case PieceType.C: {
      for (const [dr, dc] of ORTHO) {
        let r = row + dr,
          c = col + dc;
        let screen = false;
        while (inBoard(r, c)) {
          const sq = r * COLS + c;
          const target = board[sq];
          if (!screen) {
            if (!target) moves.push({ from, to: sq });
            else screen = true;
          } else if (target) {
            if (pieceColor(target) !== color) moves.push({ from, to: sq });
            break;
          }
          r += dr;
          c += dc;
        }
      }
      break;
    }
    case PieceType.P: {
      const forward = color === RED ? -1 : 1;
      const fr = row + forward;
      if (inBoard(fr, col)) pushMove(board, from, fr * COLS + col, moves);
      const crossed = color === RED ? row <= 4 : row >= 5;
      if (crossed) {
        for (const dc of [-1, 1]) {
          const c = col + dc;
          if (inBoard(row, c)) pushMove(board, from, row * COLS + c, moves);
        }
      }
      break;
    }
  }
}
