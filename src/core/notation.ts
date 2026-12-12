import { generateLegalMoves } from "./rules";
import { Color, Move, PieceType, Position, RED, colOf, pieceColor, pieceType, rowOf } from "./types";

const RED_NUMERALS = ["一", "二", "三", "四", "五", "六", "七", "八", "九"];
const BLACK_NUMERALS = ["1", "2", "3", "4", "5", "6", "7", "8", "9"];

export const PIECE_NAMES: Record<Color, Record<PieceType, string>> = {
  0: {
    [PieceType.K]: "帅",
    [PieceType.A]: "仕",
    [PieceType.E]: "相",
    [PieceType.H]: "马",
    [PieceType.R]: "车",
    [PieceType.C]: "炮",
    [PieceType.P]: "兵",
  },
  1: {
    [PieceType.K]: "将",
    [PieceType.A]: "士",
    [PieceType.E]: "象",
    [PieceType.H]: "马",
    [PieceType.R]: "车",
    [PieceType.C]: "炮",
    [PieceType.P]: "卒",
  },
};

/** File number as spoken by a side: red counts 1-9 from its right, black from its right. */
export function fileNumber(col: number, color: Color): number {
  return color === RED ? 9 - col : col + 1;
}

function numeral(n: number, color: Color): string {
  const table = color === RED ? RED_NUMERALS : BLACK_NUMERALS;
  return table[n - 1] ?? String(n);
}

function ordinalLabel(index: number, count: number): string {
  if (count === 2) return index === 0 ? "前" : "后";
  if (count === 3) return ["前", "中", "后"][index];
  if (count === 4) return ["前", "二", "三", "后"][index];
  return ["前", "二", "三", "四", "后"][index] ?? String(index + 1);
}

/** How many files hold more than one piece of this exact piece code. */
function duplicateFileCount(pos: Position, piece: number): number {
  const perFile = new Map<number, number>();
  for (let sq = 0; sq < pos.board.length; sq++) {
    if (pos.board[sq] !== piece) continue;
    const file = colOf(sq);
    perFile.set(file, (perFile.get(file) ?? 0) + 1);
  }
  let files = 0;
  for (const count of perFile.values()) if (count > 1) files++;
  return files;
}

/** All pieces of the same type and color sharing a file, ordered front (closest to the enemy) to back. */
function sameFileGroup(pos: Position, piece: number, file: number): number[] {
  const group: number[] = [];
  for (let sq = 0; sq < pos.board.length; sq++) {
    if (pos.board[sq] === piece && colOf(sq) === file) group.push(sq);
  }
  const color = pieceColor(piece);
  group.sort((a, b) => (color === RED ? rowOf(a) - rowOf(b) : rowOf(b) - rowOf(a)));
  return group;
}

/** Chinese notation, e.g. 炮二平五 / 马8进7 / 前兵进一. */
export function toChineseNotation(pos: Position, move: Move): string {
  const piece = pos.board[move.from];
  const color = pieceColor(piece);
  const type = pieceType(piece);
  const fromRow = rowOf(move.from),
    fromCol = colOf(move.from);
  const toRow = rowOf(move.to),
    toCol = colOf(move.to);

  let prefix: string;
  const group = sameFileGroup(pos, piece, fromCol);
  if (group.length > 1 && type !== PieceType.K) {
    prefix = ordinalLabel(group.indexOf(move.from), group.length) + PIECE_NAMES[color][type];
    // With duplicates on several files the ordinal alone is ambiguous (前兵 could be any file),
    // so name the file as well: 前兵七进一.
    if (duplicateFileCount(pos, piece) > 1) prefix += numeral(fileNumber(fromCol, color), color);
  } else {
    prefix = PIECE_NAMES[color][type] + numeral(fileNumber(fromCol, color), color);
  }

  if (fromRow === toRow) {
    return prefix + "平" + numeral(fileNumber(toCol, color), color);
  }
  const forward = color === RED ? toRow < fromRow : toRow > fromRow;
  const action = forward ? "进" : "退";
  const straight = type === PieceType.K || type === PieceType.R || type === PieceType.C || type === PieceType.P;
  const n = straight ? Math.abs(toRow - fromRow) : fileNumber(toCol, color);
  return prefix + action + numeral(n, color);
}

/** Coordinate notation from red's perspective: files a-i left to right, ranks 1-10 from red's baseline. */
export function toCoordinateNotation(move: Move): string {
  const square = (sq: number) => String.fromCharCode(97 + colOf(sq)) + (10 - rowOf(sq));
  return square(move.from) + square(move.to);
}

/**
 * Parse Chinese notation by matching against the legal moves of the position.
 * Returns null when the text is ambiguous (several legal moves share it).
 */
export function parseChineseNotation(pos: Position, text: string): Move | null {
  const wanted = text.trim();
  let match: Move | null = null;
  for (const move of generateLegalMoves(pos)) {
    if (toChineseNotation(pos, move) !== wanted) continue;
    if (match) return null;
    match = move;
  }
  return match;
}
