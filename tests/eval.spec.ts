import { describe, expect, it } from "vitest";
import { createInitialPosition } from "@/core/board";
import { evaluate } from "@/core/eval";
import { PieceType, encode, squareIndex } from "@/core/types";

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
});
