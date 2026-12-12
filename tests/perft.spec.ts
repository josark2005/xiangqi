import { describe, expect, it } from "vitest";
import { createInitialPosition } from "@/core/board";
import { perft } from "@/core/rules";
import { RED } from "@/core/types";

describe("perft (initial position)", () => {
  const board = createInitialPosition().board;
  it("depth 1 = 44", () => expect(perft(board.slice(), RED, 1)).toBe(44));
  it("depth 2 = 1920", () => expect(perft(board.slice(), RED, 2)).toBe(1920));
  it("depth 3 = 79666", () => expect(perft(board.slice(), RED, 3)).toBe(79666));
  it("depth 4 = 3290240", () => expect(perft(board.slice(), RED, 4)).toBe(3290240));
});
