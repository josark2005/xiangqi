import { makeMove, makeMoveInPlace, unmakeMoveInPlace } from "./board";
import { generatePseudoMoves } from "./moves";
import { BLACK, COLS, Color, Move, PieceType, Position, RED, SQUARES, colOf, other, rowOf } from "./types";

export function kingSquare(board: Int8Array, color: Color): number {
  const king = ((color << 3) | PieceType.K) + 1;
  for (let sq = 0; sq < SQUARES; sq++) if (board[sq] === king) return sq;
  return -1;
}

/** Is square `sq` attacked by any piece of color `by`? (Includes the flying-general rule.) */
export function isAttacked(board: Int8Array, sq: number, by: Color): boolean {
  const row = rowOf(sq);
  const col = colOf(sq);

  // --- pawns ---
  const pawn = ((by << 3) | PieceType.P) + 1;
  if (by === RED) {
    // red pawns move up (row - 1), so they attack from below
    if (row + 1 < 10 && board[(row + 1) * COLS + col] === pawn) return true;
    const crossed = row <= 4;
    if (crossed && col > 0 && board[row * COLS + col - 1] === pawn) return true;
    if (crossed && col < 8 && board[row * COLS + col + 1] === pawn) return true;
  } else {
    if (row - 1 >= 0 && board[(row - 1) * COLS + col] === pawn) return true;
    const crossed = row >= 5;
    if (crossed && col > 0 && board[row * COLS + col - 1] === pawn) return true;
    if (crossed && col < 8 && board[row * COLS + col + 1] === pawn) return true;
  }

  // --- horses ---
  const horse = ((by << 3) | PieceType.H) + 1;
  const horseOffsets: Array<[number, number, number, number]> = [
    [-2, -1, -1, 0],
    [-2, 1, -1, 0],
    [2, -1, 1, 0],
    [2, 1, 1, 0],
    [-1, -2, 0, -1],
    [1, -2, 0, -1],
    [-1, 2, 0, 1],
    [1, 2, 0, 1],
  ];
  for (const [dr, dc, lr, lc] of horseOffsets) {
    const r = row + dr,
      c = col + dc;
    if (r < 0 || r > 9 || c < 0 || c > 8) continue;
    if (board[r * COLS + c] !== horse) continue;
    // leg lies between horse and target
    const legRow = r - lr,
      legCol = c - lc;
    if (board[legRow * COLS + legCol] === 0) return true;
  }

  // --- elephants ---
  const elephant = ((by << 3) | PieceType.E) + 1;
  for (const [dr, dc] of [
    [-2, -2],
    [-2, 2],
    [2, -2],
    [2, 2],
  ] as const) {
    const r = row + dr,
      c = col + dc;
    if (r < 0 || r > 9 || c < 0 || c > 8) continue;
    if (board[r * COLS + c] !== elephant) continue;
    if (board[(row + dr / 2) * COLS + (col + dc / 2)] === 0) return true;
  }

  // --- advisors ---
  const advisor = ((by << 3) | PieceType.A) + 1;
  for (const [dr, dc] of [
    [-1, -1],
    [-1, 1],
    [1, -1],
    [1, 1],
  ] as const) {
    const r = row + dr,
      c = col + dc;
    if (r < 0 || r > 9 || c < 0 || c > 8) continue;
    if (board[r * COLS + c] === advisor) return true;
  }

  // --- king (adjacent) ---
  const king = ((by << 3) | PieceType.K) + 1;
  for (const [dr, dc] of [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ] as const) {
    const r = row + dr,
      c = col + dc;
    if (r < 0 || r > 9 || c < 0 || c > 8) continue;
    if (board[r * COLS + c] === king) return true;
  }

  // --- sliders along ranks/files: rook, cannon, and flying general ---
  const rook = ((by << 3) | PieceType.R) + 1;
  const cannon = ((by << 3) | PieceType.C) + 1;
  // The flying-general rule only "attacks" the opposing king, never an arbitrary square.
  const enemyKing = ((other(by) << 3) | PieceType.K) + 1;
  const isEnemyKingTarget = board[sq] === enemyKing;
  for (const [dr, dc] of [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ] as const) {
    let r = row + dr,
      c = col + dc;
    let screens = 0;
    while (r >= 0 && r < 10 && c >= 0 && c < 9) {
      const target = board[r * COLS + c];
      if (target) {
        if (screens === 0) {
          if (target === rook) return true;
          if (target === king && dc === 0 && isEnemyKingTarget) return true; // flying general
          screens = 1;
        } else {
          if (target === cannon) return true;
          break;
        }
      }
      r += dr;
      c += dc;
    }
  }
  return false;
}

export function isInCheck(board: Int8Array, side: Color): boolean {
  const king = kingSquare(board, side);
  if (king < 0) return true;
  return isAttacked(board, king, other(side));
}

export function generateLegalMoves(pos: { board: Int8Array; side: Color }): Move[] {
  const pseudo = generatePseudoMoves(pos);
  const legal: Move[] = [];
  const board = pos.board.slice();
  for (const move of pseudo) {
    const captured = makeMoveInPlace(board, move);
    if (!isInCheck(board, pos.side)) legal.push(move);
    unmakeMoveInPlace(board, move, captured);
  }
  return legal;
}

export function isLegalMove(pos: { board: Int8Array; side: Color }, move: Move): boolean {
  return generateLegalMoves(pos).some((m) => m.from === move.from && m.to === move.to);
}

export type GameStatus = "playing" | "checkmate" | "stalemate" | "draw" | "perpetual-check";

export interface GameState {
  status: GameStatus;
  winner?: Color;
}

/** In xiangqi, stalemate (no legal move without check) is a loss for the side to move. */
export function getGameStatus(pos: Position): GameState {
  const legal = generateLegalMoves(pos);
  if (legal.length === 0) {
    const inCheck = isInCheck(pos.board, pos.side);
    return inCheck
      ? { status: "checkmate", winner: other(pos.side) }
      : { status: "stalemate", winner: other(pos.side) };
  }

  // 60-move rule: 120 half-moves without a capture (the half-move clock only resets on captures).
  if (pos.halfMoves >= 120) return { status: "draw" };

  const occurrences = pos.history.reduce((n, h) => (h === pos.hash ? n + 1 : n), 0) + 1;
  if (occurrences >= 3) {
    // Decide from the whole repetition cycle (first occurrence -> now), not just the
    // current position. For each side S: was S in check at EVERY occurrence in the
    // cycle where S was to move? If exactly one side was, the OTHER side is the
    // perpetual checker and loses (winner = S). Otherwise it is a draw.
    const first = pos.history.indexOf(pos.hash);
    const checkedEveryTime: [boolean, boolean] = [true, true];
    const movedInCycle: [boolean, boolean] = [false, false];
    for (let i = first; i < pos.history.length; i++) {
      // Moves alternate, so the side to move at history[i] follows from the distance to now.
      const s = (pos.side ^ ((pos.history.length - i) & 1)) as Color;
      movedInCycle[s] = true;
      if (pos.checkHistory[i] !== true) checkedEveryTime[s] = false;
    }
    movedInCycle[pos.side] = true;
    if (!isInCheck(pos.board, pos.side)) checkedEveryTime[pos.side] = false;
    const perpetual = ([RED, BLACK] as Color[]).filter((s) => movedInCycle[s] && checkedEveryTime[s]);
    if (perpetual.length === 1) return { status: "perpetual-check", winner: perpetual[0] };
    return { status: "draw" };
  }
  return { status: "playing" };
}

/** Apply a legal move to an immutable position, keeping history for repetition rules. */
export function applyMove(pos: Position, move: Move): Position {
  const wasInCheck = isInCheck(pos.board, pos.side);
  const next = makeMove(pos, move);
  next.checkHistory[next.checkHistory.length - 1] = wasInCheck;
  return next;
}

/** Standard perft (legal-move counting) used to validate the move generator. */
export function perft(board: Int8Array, side: Color, depth: number): number {
  if (depth === 0) return 1;
  const moves = generatePseudoMoves({ board, side });
  let nodes = 0;
  for (const move of moves) {
    const captured = makeMoveInPlace(board, move);
    if (!isInCheck(board, side)) {
      nodes += depth === 1 ? 1 : perft(board, side === RED ? BLACK : RED, depth - 1);
    }
    unmakeMoveInPlace(board, move, captured);
  }
  return nodes;
}
