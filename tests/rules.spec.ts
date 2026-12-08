import { describe, expect, it } from "vitest";
import { createEmptyPosition, createInitialPosition } from "@/core/board";
import { generateLegalMoves, getGameStatus, isInCheck } from "@/core/rules";
import { BLACK, PieceType, RED, encode, squareIndex } from "@/core/types";

function empty() {
  return createEmptyPosition();
}

describe("legal move filtering", () => {
  it("rejects a move that exposes the king", () => {
    const pos = empty();
    pos.board[squareIndex(9, 4)] = encode(PieceType.K, RED);
    pos.board[squareIndex(0, 4)] = encode(PieceType.K, BLACK);
    pos.board[squareIndex(5, 4)] = encode(PieceType.R, RED); // the only blocker
    expect(isInCheck(pos.board, RED)).toBe(false);
    const legal = generateLegalMoves(pos);
    // the blocker may not leave the file
    expect(legal.some((m) => m.from === squareIndex(5, 4) && m.to === squareIndex(5, 3))).toBe(false);
    expect(legal.some((m) => m.from === squareIndex(5, 4) && m.to === squareIndex(4, 4))).toBe(true);
  });

  it("detects flying-general check", () => {
    const pos = empty();
    pos.board[squareIndex(9, 4)] = encode(PieceType.K, RED);
    pos.board[squareIndex(0, 4)] = encode(PieceType.K, BLACK);
    expect(isInCheck(pos.board, RED)).toBe(true);
    expect(isInCheck(pos.board, BLACK)).toBe(true);
  });

  it("does not treat kings on the same rank as facing", () => {
    const pos = empty();
    pos.board[squareIndex(9, 4)] = encode(PieceType.K, RED);
    pos.board[squareIndex(9, 8)] = encode(PieceType.K, BLACK); // same rank, open line
    expect(isInCheck(pos.board, RED)).toBe(false);
  });
});

describe("game status", () => {
  it("reports playing for the initial position", () => {
    const pos = createInitialPosition();
    expect(getGameStatus(pos).status).toBe("playing");
  });

  it("detects checkmate", () => {
    const pos = empty();
    pos.side = BLACK;
    pos.board[squareIndex(0, 4)] = encode(PieceType.K, BLACK);
    pos.board[squareIndex(9, 3)] = encode(PieceType.K, RED);
    pos.board[squareIndex(1, 4)] = encode(PieceType.R, RED); // checking rook
    pos.board[squareIndex(0, 0)] = encode(PieceType.R, RED); // covers (0,3) and (0,5)
    pos.board[squareIndex(1, 0)] = encode(PieceType.R, RED); // covers the capture square
    const state = getGameStatus(pos);
    expect(state.status).toBe("checkmate");
    expect(state.winner).toBe(RED);
  });

  it("treats stalemate as a loss for the side to move", () => {
    const pos = empty();
    pos.side = BLACK;
    pos.board[squareIndex(0, 4)] = encode(PieceType.K, BLACK);
    pos.board[squareIndex(9, 3)] = encode(PieceType.K, RED);
    pos.board[squareIndex(1, 3)] = encode(PieceType.R, RED);
    pos.board[squareIndex(1, 5)] = encode(PieceType.R, RED);
    expect(isInCheck(pos.board, BLACK)).toBe(false);
    const state = getGameStatus(pos);
    expect(state.status).toBe("stalemate");
    expect(state.winner).toBe(RED);
  });

  it("draws on threefold repetition", () => {
    const pos = empty();
    pos.board[squareIndex(9, 4)] = encode(PieceType.K, RED);
    pos.board[squareIndex(0, 4)] = encode(PieceType.K, BLACK);
    pos.board[squareIndex(5, 0)] = encode(PieceType.R, RED);
    pos.history = [pos.hash, pos.hash];
    pos.checkHistory = [false, false];
    expect(getGameStatus(pos).status).toBe("draw");
  });

  it("rules perpetual check as a loss for the checker", () => {
    const pos = empty();
    pos.side = RED;
    pos.board[squareIndex(9, 4)] = encode(PieceType.K, RED);
    pos.board[squareIndex(0, 3)] = encode(PieceType.K, BLACK);
    pos.board[squareIndex(5, 4)] = encode(PieceType.R, BLACK); // checks red along file 4
    pos.history = [pos.hash, pos.hash];
    pos.checkHistory = [true, true];
    expect(isInCheck(pos.board, RED)).toBe(true);
    const state = getGameStatus(pos);
    expect(state.status).toBe("perpetual-check");
    expect(state.winner).toBe(RED);
  });
});
