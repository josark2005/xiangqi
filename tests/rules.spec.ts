import { describe, expect, it } from "vitest";
import { createEmptyPosition, createInitialPosition, makeMove } from "@/core/board";
import { applyMove, generateLegalMoves, getGameStatus, isAttacked, isInCheck } from "@/core/rules";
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

describe("isAttacked", () => {
  it("only applies the flying general to the opposing king's square", () => {
    const pos = empty();
    pos.board[squareIndex(9, 4)] = encode(PieceType.K, RED);
    pos.board[squareIndex(0, 4)] = encode(PieceType.K, BLACK);
    // The two kings face each other, so red is in check...
    expect(isInCheck(pos.board, RED)).toBe(true);
    // ...but an empty square on the same file is not "attacked" by the general.
    expect(isAttacked(pos.board, squareIndex(5, 4), BLACK)).toBe(false);
    // A non-king piece on the file is not attacked by the flying general either.
    pos.board[squareIndex(5, 4)] = encode(PieceType.R, RED);
    expect(isAttacked(pos.board, squareIndex(5, 4), BLACK)).toBe(false);
  });

  it("detects cannons only with exactly one screen", () => {
    const board = new Int8Array(90);
    const target = squareIndex(5, 4);
    board[squareIndex(5, 0)] = encode(PieceType.C, BLACK);
    expect(isAttacked(board, target, BLACK)).toBe(false); // no screen
    board[squareIndex(5, 2)] = encode(PieceType.P, RED);
    expect(isAttacked(board, target, BLACK)).toBe(true); // one screen
    board[squareIndex(5, 1)] = encode(PieceType.P, RED);
    expect(isAttacked(board, target, BLACK)).toBe(false); // two screens
  });

  it("detects a horse unless its leg is blocked", () => {
    const board = new Int8Array(90);
    const target = squareIndex(5, 4);
    board[squareIndex(3, 5)] = encode(PieceType.H, BLACK);
    expect(isAttacked(board, target, BLACK)).toBe(true);
    board[squareIndex(4, 5)] = encode(PieceType.P, RED); // block the leg
    expect(isAttacked(board, target, BLACK)).toBe(false);
  });

  it("detects pawns before and after the river, for both colours", () => {
    const board = new Int8Array(90);
    // red pawn before the river: only attacks forward (towards row 0)
    board[squareIndex(6, 4)] = encode(PieceType.P, RED);
    expect(isAttacked(board, squareIndex(5, 4), RED)).toBe(true);
    board[squareIndex(6, 4)] = 0;
    // red pawn after the river: also attacks sideways
    board[squareIndex(4, 4)] = encode(PieceType.P, RED);
    expect(isAttacked(board, squareIndex(4, 3), RED)).toBe(true);
    expect(isAttacked(board, squareIndex(4, 5), RED)).toBe(true);
    board[squareIndex(4, 4)] = 0;
    // black pawn before the river: only attacks forward (towards row 9)
    board[squareIndex(3, 4)] = encode(PieceType.P, BLACK);
    expect(isAttacked(board, squareIndex(4, 4), BLACK)).toBe(true);
    expect(isAttacked(board, squareIndex(3, 3), BLACK)).toBe(false);
    board[squareIndex(3, 4)] = 0;
    // black pawn after the river: also attacks sideways
    board[squareIndex(5, 4)] = encode(PieceType.P, BLACK);
    expect(isAttacked(board, squareIndex(5, 3), BLACK)).toBe(true);
    expect(isAttacked(board, squareIndex(5, 5), BLACK)).toBe(true);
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
    // Two earlier occurrences of this position: red to move and in check each time,
    // black (the checker) was never in check when it was black's turn.
    pos.history = [pos.hash, pos.hash];
    pos.checkHistory = [true, false];
    expect(isInCheck(pos.board, RED)).toBe(true);
    const state = getGameStatus(pos);
    expect(state.status).toBe("perpetual-check");
    expect(state.winner).toBe(RED);
  });

  it("rules perpetual check from a real move cycle", () => {
    let pos = empty();
    pos.board[squareIndex(9, 4)] = encode(PieceType.K, RED);
    pos.board[squareIndex(0, 5)] = encode(PieceType.K, BLACK);
    pos.board[squareIndex(5, 4)] = encode(PieceType.R, BLACK); // checks red along file 4
    expect(isInCheck(pos.board, RED)).toBe(true);

    const cycle = [
      { from: squareIndex(9, 4), to: squareIndex(9, 3) }, // king steps aside
      { from: squareIndex(5, 4), to: squareIndex(5, 3) }, // rook checks again
      { from: squareIndex(9, 3), to: squareIndex(9, 4) }, // king steps back
      { from: squareIndex(5, 3), to: squareIndex(5, 4) }, // rook checks again
    ];
    for (let round = 0; round < 2; round++) {
      for (const move of cycle) pos = applyMove(pos, move);
    }
    // The starting position now appears for the third time, with red to move and in check.
    expect(pos.history.filter((h) => h === pos.hash)).toHaveLength(2);
    expect(isInCheck(pos.board, RED)).toBe(true);
    const state = getGameStatus(pos);
    expect(state.status).toBe("perpetual-check");
    expect(state.winner).toBe(RED);
  });
});

describe("60-move rule", () => {
  function quietPosition() {
    const pos = empty();
    pos.board[squareIndex(9, 4)] = encode(PieceType.K, RED);
    pos.board[squareIndex(0, 3)] = encode(PieceType.K, BLACK);
    pos.board[squareIndex(5, 0)] = encode(PieceType.R, RED);
    return pos;
  }

  it("draws at 120 half-moves without a capture", () => {
    const pos = quietPosition();
    pos.halfMoves = 120;
    expect(getGameStatus(pos).status).toBe("draw");
  });

  it("keeps playing below 120 half-moves", () => {
    const pos = quietPosition();
    pos.halfMoves = 119;
    expect(getGameStatus(pos).status).toBe("playing");
  });

  it("does not reset the clock on a pawn move", () => {
    const pos = quietPosition();
    pos.side = RED;
    pos.board[squareIndex(6, 1)] = encode(PieceType.P, RED);
    pos.halfMoves = 42;
    const next = makeMove(pos, { from: squareIndex(6, 1), to: squareIndex(5, 1) });
    expect(next.halfMoves).toBe(43);
  });

  it("resets the clock on a capture", () => {
    const pos = quietPosition();
    pos.side = RED;
    pos.board[squareIndex(5, 2)] = encode(PieceType.P, BLACK);
    pos.halfMoves = 42;
    const next = makeMove(pos, { from: squareIndex(5, 0), to: squareIndex(5, 2) });
    expect(next.halfMoves).toBe(0);
  });
});
