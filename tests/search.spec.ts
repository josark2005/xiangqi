import { describe, expect, it } from "vitest";
import { createInitialPosition, zobristHash } from "@/core/board";
import { generateLegalMoves, isInCheck } from "@/core/rules";
import { search, selectMove } from "@/core/search";
import { BLACK, PieceType, RED, encode, squareIndex } from "@/core/types";

function emptyPosition() {
  const pos = createInitialPosition();
  pos.board = new Int8Array(90);
  return pos;
}

describe("search", () => {
  it("finds mate in one", () => {
    const pos = emptyPosition();
    pos.side = RED;
    pos.hash = 0;
    pos.board[squareIndex(9, 3)] = encode(PieceType.K, RED);
    pos.board[squareIndex(0, 4)] = encode(PieceType.K, BLACK);
    pos.board[squareIndex(1, 0)] = encode(PieceType.R, RED);
    pos.board[squareIndex(2, 2)] = encode(PieceType.H, RED);
    pos.board[squareIndex(2, 6)] = encode(PieceType.H, RED);

    const result = search(pos, { maxDepth: 2, timeMs: 1000 });
    const after = { board: pos.board.slice(), side: BLACK };
    // apply the move on a scratch board
    after.board[result.bestMove.to] = after.board[result.bestMove.from];
    after.board[result.bestMove.from] = 0;
    expect(isInCheck(after.board, BLACK)).toBe(true);
    expect(generateLegalMoves(after)).toHaveLength(0);
    expect(result.score).toBeGreaterThan(90_000);
  });

  it("avoids a checking move that repeats a position (perpetual check loses)", () => {
    const pos = emptyPosition();
    pos.side = RED;
    pos.board[squareIndex(9, 3)] = encode(PieceType.K, RED);
    pos.board[squareIndex(0, 4)] = encode(PieceType.K, BLACK);
    pos.board[squareIndex(5, 3)] = encode(PieceType.R, RED);
    pos.hash = zobristHash(pos.board, pos.side);

    const checkMove = { from: squareIndex(5, 3), to: squareIndex(5, 4) };
    // board after the checking move, black to move and in check
    const after = pos.board.slice();
    after[checkMove.to] = after[checkMove.from];
    after[checkMove.from] = 0;
    const repeated = zobristHash(after, BLACK);
    // The checking position already occurred twice, each time with black in check.
    pos.history = [repeated, repeated];
    pos.checkHistory = [true, true];

    const withHistory = search(pos, { maxDepth: 3, timeMs: 1000 });
    const withoutHistory = search({ ...pos, history: [], checkHistory: [] }, { maxDepth: 3, timeMs: 1000 });

    const checkingScore = withHistory.rootScores.find(
      (m) => m.move.from === checkMove.from && m.move.to === checkMove.to,
    );
    const checkingScoreNoHistory = withoutHistory.rootScores.find(
      (m) => m.move.from === checkMove.from && m.move.to === checkMove.to,
    );
    expect(checkingScore).toBeDefined();
    expect(checkingScoreNoHistory).toBeDefined();
    // Third repetition with perpetual check: the checker loses, so red's score is negative...
    expect(checkingScore!.score).toBeLessThan(0);
    // ...while without the game history the same move is scored normally (not a loss).
    expect(checkingScoreNoHistory!.score).toBeGreaterThanOrEqual(0);
    expect(checkingScore!.score).not.toBe(checkingScoreNoHistory!.score);
    expect(withHistory.bestMove.from === checkMove.from && withHistory.bestMove.to === checkMove.to).toBe(false);
  });

  it("captures a hanging rook", () => {
    const pos = emptyPosition();
    pos.side = RED;
    pos.hash = 0;
    pos.board[squareIndex(9, 4)] = encode(PieceType.K, RED);
    pos.board[squareIndex(0, 3)] = encode(PieceType.K, BLACK);
    pos.board[squareIndex(5, 0)] = encode(PieceType.R, RED);
    pos.board[squareIndex(5, 5)] = encode(PieceType.R, BLACK);

    const result = search(pos, { maxDepth: 3, timeMs: 1000 });
    expect(result.bestMove.from).toBe(squareIndex(5, 0));
    expect(result.bestMove.to).toBe(squareIndex(5, 5));
  });

  it("returns a legal move from the opening within the time budget", () => {
    const pos = createInitialPosition();
    const started = Date.now();
    const result = search(pos, { maxDepth: 4, timeMs: 2000 });
    expect(Date.now() - started).toBeLessThan(3500);
    expect(generateLegalMoves(pos).some((m) => m.from === result.bestMove.from && m.to === result.bestMove.to)).toBe(
      true,
    );
    expect(result.depth).toBeGreaterThanOrEqual(1);
  });

  it("samples weaker moves when randomness is enabled", () => {
    const pos = createInitialPosition();
    let seed = 42;
    const random = () => {
      seed = (seed * 1664525 + 1013904223) % 2 ** 32;
      return seed / 2 ** 32;
    };
    const picks = new Set<string>();
    for (let i = 0; i < 12; i++) {
      const r = selectMove(pos, { maxDepth: 2, timeMs: 300, randomness: 150, topK: 5 }, random);
      picks.add(r.bestMove.from + ":" + r.bestMove.to);
    }
    expect(picks.size).toBeGreaterThan(1);
  });
});
