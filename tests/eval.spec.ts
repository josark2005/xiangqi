import { describe, expect, it } from "vitest";
import { createInitialPosition } from "@/core/board";
import { evaluate } from "@/core/eval";
import { PieceType, encode, other, pieceColor, pieceType, squareIndex } from "@/core/types";

describe("evaluation", () => {
  it("is roughly balanced at the start", () => {
    expect(Math.abs(evaluate(createInitialPosition()))).toBeLessThan(30);
  });

  it("prefers the side with an extra rook", () => {
    const pos = createInitialPosition();
    pos.board[squareIndex(0, 0)] = 0; // remove black rook
    expect(evaluate(pos)).toBeGreaterThan(500);
  });

  it("prefers black when red loses a horse", () => {
    const pos = createInitialPosition();
    pos.board[squareIndex(9, 1)] = 0; // remove red horse
    expect(evaluate(pos)).toBeLessThan(-300);
  });

  it("rewards an advanced pawn", () => {
    const a = createInitialPosition();
    const b = createInitialPosition();
    b.board[squareIndex(6, 4)] = 0;
    b.board[squareIndex(3, 4)] = encode(PieceType.P, 0); // crossed the river
    expect(evaluate(b)).toBeGreaterThan(evaluate(a));
  });

  it("is mirror-symmetric: vertical flip + colour swap negates the score", () => {
    const pos = createInitialPosition();
    // Make the position deliberately asymmetric.
    pos.board[squareIndex(9, 1)] = 0;
    pos.board[squareIndex(7, 2)] = encode(PieceType.H, 0);
    pos.board[squareIndex(2, 1)] = 0;
    pos.board[squareIndex(4, 3)] = encode(PieceType.C, 1);
    pos.board[squareIndex(6, 6)] = 0;
    pos.board[squareIndex(2, 7)] = encode(PieceType.P, 0);

    const mirrored = new Int8Array(90);
    for (let sq = 0; sq < 90; sq++) {
      const piece = pos.board[sq];
      if (!piece) continue;
      const row = Math.floor(sq / 9);
      const col = sq % 9;
      mirrored[(9 - row) * 9 + col] = encode(pieceType(piece), other(pieceColor(piece)));
    }
    const original = evaluate(pos);
    expect(original).not.toBe(0);
    expect(evaluate({ board: mirrored })).toBe(-original);
  });
});
