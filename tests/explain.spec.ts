import { describe, expect, it } from "vitest";
import { createInitialPosition } from "@/core/board";
import { explainHint } from "@/core/explain";
import { search } from "@/core/search";
import type { SearchResult } from "@/core/search";
import { BLACK, PieceType, RED, encode, squareIndex } from "@/core/types";
import type { Move } from "@/core/types";

function emptyPosition() {
  const pos = createInitialPosition();
  pos.board = new Int8Array(90);
  pos.hash = 0;
  return pos;
}

/** Deterministic engine result, so a test can target one exact move. */
function resultFor(move: Move, score = 0): SearchResult {
  return { bestMove: move, score, pv: [move], depth: 1, nodes: 1, timeMs: 0, rootScores: [{ move, score }] };
}

describe("explainHint", () => {
  it("explains a free capture with the piece name and material gain", () => {
    const pos = emptyPosition();
    pos.side = RED;
    pos.board[squareIndex(9, 5)] = encode(PieceType.K, RED); // not on file 3/4, so no mate trick
    pos.board[squareIndex(0, 3)] = encode(PieceType.K, BLACK);
    pos.board[squareIndex(5, 0)] = encode(PieceType.R, RED);
    pos.board[squareIndex(5, 5)] = encode(PieceType.H, BLACK);

    const reasons = explainHint(pos, search(pos, { maxDepth: 3, timeMs: 800 }));
    expect(reasons.some((r) => r.includes("马") && r.includes("子力"))).toBe(true);
  });

  it("announces a mating move", () => {
    const pos = emptyPosition();
    pos.side = RED;
    pos.board[squareIndex(9, 3)] = encode(PieceType.K, RED);
    pos.board[squareIndex(0, 4)] = encode(PieceType.K, BLACK);
    pos.board[squareIndex(1, 0)] = encode(PieceType.R, RED);
    pos.board[squareIndex(2, 2)] = encode(PieceType.H, RED);
    pos.board[squareIndex(2, 6)] = encode(PieceType.H, RED);

    const reasons = explainHint(pos, search(pos, { maxDepth: 2, timeMs: 800 }));
    expect(reasons.join("")).toMatch(/将死|绝杀|胜负已定/);
  });

  it("reports the piece the moved piece threatens", () => {
    const pos = emptyPosition();
    pos.side = RED;
    pos.board[squareIndex(9, 4)] = encode(PieceType.K, RED);
    pos.board[squareIndex(0, 3)] = encode(PieceType.K, BLACK);
    pos.board[squareIndex(5, 0)] = encode(PieceType.R, RED);
    pos.board[squareIndex(5, 5)] = encode(PieceType.H, BLACK);

    const reasons = explainHint(pos, resultFor({ from: squareIndex(5, 0), to: squareIndex(5, 4) }));
    expect(reasons.some((r) => r.includes("威胁") && r.includes("马"))).toBe(true);
  });

  it("reports a piece moving away from an attacked square", () => {
    const pos = emptyPosition();
    pos.side = RED;
    pos.board[squareIndex(9, 4)] = encode(PieceType.K, RED);
    pos.board[squareIndex(0, 3)] = encode(PieceType.K, BLACK);
    pos.board[squareIndex(5, 0)] = encode(PieceType.H, RED);
    pos.board[squareIndex(5, 5)] = encode(PieceType.R, BLACK);

    const reasons = explainHint(pos, resultFor({ from: squareIndex(5, 0), to: squareIndex(3, 1) }));
    expect(reasons.some((r) => r.includes("避开") && r.includes("马"))).toBe(true);
  });

  it("keeps the net-gain wording for an undefended capture", () => {
    const pos = emptyPosition();
    pos.side = RED;
    pos.board[squareIndex(9, 4)] = encode(PieceType.K, RED);
    pos.board[squareIndex(0, 3)] = encode(PieceType.K, BLACK);
    pos.board[squareIndex(5, 0)] = encode(PieceType.R, RED);
    pos.board[squareIndex(5, 4)] = encode(PieceType.H, BLACK);

    const reasons = explainHint(pos, resultFor({ from: squareIndex(5, 0), to: squareIndex(5, 4) }));
    expect(reasons.some((r) => r.includes("净得") && r.includes("马"))).toBe(true);
  });

  it("does not claim a net gain when the capture is defended", () => {
    const pos = emptyPosition();
    pos.side = RED;
    pos.board[squareIndex(9, 4)] = encode(PieceType.K, RED);
    pos.board[squareIndex(0, 3)] = encode(PieceType.K, BLACK);
    pos.board[squareIndex(5, 0)] = encode(PieceType.R, RED);
    pos.board[squareIndex(5, 4)] = encode(PieceType.H, BLACK);
    pos.board[squareIndex(2, 4)] = encode(PieceType.R, BLACK);

    const reasons = explainHint(pos, resultFor({ from: squareIndex(5, 0), to: squareIndex(5, 4) }));
    expect(reasons.some((r) => r.includes("吃掉对方的马"))).toBe(true);
    expect(reasons.some((r) => r.includes("净得"))).toBe(false);
  });

  it("always ends with an evaluation line for a normal position", () => {
    const pos = createInitialPosition();
    const reasons = explainHint(pos, search(pos, { maxDepth: 3, timeMs: 800 }));
    expect(reasons[reasons.length - 1]).toContain("评估");
  });
});
