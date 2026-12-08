import { describe, expect, it } from "vitest";
import { createEmptyPosition } from "@/core/board";
import { generatePieceMoves } from "@/core/moves";
import { BLACK, PieceType, RED, encode, squareIndex } from "@/core/types";

function boardWith(pieces: Array<[number, number, PieceType, 0 | 1]>) {
  const pos = createEmptyPosition();
  for (const [row, col, type, color] of pieces) pos.board[squareIndex(row, col)] = encode(type, color);
  return pos.board;
}

describe("pseudo-legal move generation", () => {
  it("horse is blocked by its leg", () => {
    const board = boardWith([[4, 4, PieceType.H, RED]]);
    expect(generatePieceMoves(board, squareIndex(4, 4))).toHaveLength(8);
    board[squareIndex(3, 4)] = encode(PieceType.P, RED); // block the upward leg
    const moves = generatePieceMoves(board, squareIndex(4, 4));
    expect(moves).toHaveLength(6);
    expect(moves.some((m) => m.to === squareIndex(2, 3))).toBe(false);
    expect(moves.some((m) => m.to === squareIndex(2, 5))).toBe(false);
  });

  it("elephant is blocked by its eye and never crosses the river", () => {
    const board = boardWith([[9, 2, PieceType.E, RED]]);
    // from row 9 only two legal elephant moves stay on red's half
    expect(generatePieceMoves(board, squareIndex(9, 2))).toHaveLength(2);
    board[squareIndex(8, 3)] = encode(PieceType.P, RED); // block one eye
    const moves = generatePieceMoves(board, squareIndex(9, 2));
    expect(moves).toHaveLength(1);
    expect(moves[0].to).toBe(squareIndex(7, 0));
  });

  it("cannon captures only over exactly one screen", () => {
    const board = boardWith([
      [5, 0, PieceType.C, RED],
      [5, 4, PieceType.R, BLACK],
    ]);
    // empty line: cannon slides but cannot capture the rook with no screen
    let moves = generatePieceMoves(board, squareIndex(5, 0));
    expect(moves.some((m) => m.to === squareIndex(5, 4))).toBe(false);
    expect(moves.some((m) => m.to === squareIndex(5, 3))).toBe(true);
    // one screen: capture allowed
    board[squareIndex(5, 2)] = encode(PieceType.P, RED);
    moves = generatePieceMoves(board, squareIndex(5, 0));
    expect(moves.some((m) => m.to === squareIndex(5, 4))).toBe(true);
    // second screen: capture forbidden
    board[squareIndex(5, 3)] = encode(PieceType.P, BLACK);
    moves = generatePieceMoves(board, squareIndex(5, 0));
    expect(moves.some((m) => m.to === squareIndex(5, 4))).toBe(false);
  });

  it("pawn moves sideways only after crossing the river", () => {
    const pos = createEmptyPosition();
    pos.board[squareIndex(6, 4)] = encode(PieceType.P, RED); // not crossed yet
    expect(generatePieceMoves(pos.board, squareIndex(6, 4))).toHaveLength(1);
    pos.board[squareIndex(4, 4)] = encode(PieceType.P, RED); // crossed
    expect(generatePieceMoves(pos.board, squareIndex(4, 4))).toHaveLength(3);
  });

  it("black pawn mirrors red", () => {
    const pos = createEmptyPosition();
    pos.board[squareIndex(3, 4)] = encode(PieceType.P, BLACK); // not crossed
    expect(generatePieceMoves(pos.board, squareIndex(3, 4))).toHaveLength(1);
    pos.board[squareIndex(5, 4)] = encode(PieceType.P, BLACK); // crossed
    expect(generatePieceMoves(pos.board, squareIndex(5, 4))).toHaveLength(3);
  });

  it("king and advisor stay inside the palace", () => {
    const pos = createEmptyPosition();
    pos.board[squareIndex(9, 4)] = encode(PieceType.K, RED);
    pos.board[squareIndex(8, 4)] = encode(PieceType.A, RED);
    expect(generatePieceMoves(pos.board, squareIndex(9, 4))).toHaveLength(2);
    expect(generatePieceMoves(pos.board, squareIndex(8, 4))).toHaveLength(4);
  });
});
