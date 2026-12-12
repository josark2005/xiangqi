import { describe, expect, it } from "vitest";
import { createInitialPosition } from "@/core/board";
import { generateLegalMoves } from "@/core/rules";
import { parseChineseNotation, toChineseNotation, toCoordinateNotation } from "@/core/notation";
import { BLACK, PieceType, RED, encode, squareIndex } from "@/core/types";

function moveFrom(pos: ReturnType<typeof createInitialPosition>, from: number, to: number) {
  return { from, to };
}

describe("chinese notation", () => {
  it("names the classic opening moves", () => {
    const pos = createInitialPosition();
    expect(toChineseNotation(pos, moveFrom(pos, squareIndex(7, 7), squareIndex(7, 4)))).toBe("炮二平五");
    expect(toChineseNotation(pos, moveFrom(pos, squareIndex(0, 7), squareIndex(2, 6)))).toBe("马8进7");
    expect(toChineseNotation(pos, moveFrom(pos, squareIndex(9, 0), squareIndex(8, 0)))).toBe("车九进一");
    expect(toChineseNotation(pos, moveFrom(pos, squareIndex(6, 2), squareIndex(5, 2)))).toBe("兵七进一");
  });

  it("uses front/back for two pieces on one file", () => {
    const pos = createInitialPosition();
    pos.board = new Int8Array(90);
    pos.board[squareIndex(9, 4)] = encode(PieceType.K, RED);
    pos.board[squareIndex(0, 3)] = encode(PieceType.K, BLACK);
    pos.board[squareIndex(4, 0)] = encode(PieceType.R, RED);
    pos.board[squareIndex(8, 0)] = encode(PieceType.R, RED);
    expect(toChineseNotation(pos, moveFrom(pos, squareIndex(4, 0), squareIndex(4, 3)))).toBe("前车平六");
    expect(toChineseNotation(pos, moveFrom(pos, squareIndex(8, 0), squareIndex(8, 3)))).toBe("后车平六");
    expect(toChineseNotation(pos, moveFrom(pos, squareIndex(4, 0), squareIndex(2, 0)))).toBe("前车进二");
  });

  it("uses front/middle/back for three pawns on one file", () => {
    const pos = createInitialPosition();
    pos.board = new Int8Array(90);
    pos.board[squareIndex(9, 4)] = encode(PieceType.K, RED);
    pos.board[squareIndex(0, 3)] = encode(PieceType.K, BLACK);
    for (const row of [3, 5, 7]) pos.board[squareIndex(row, 4)] = encode(PieceType.P, RED);
    expect(toChineseNotation(pos, moveFrom(pos, squareIndex(3, 4), squareIndex(2, 4)))).toBe("前兵进一");
    expect(toChineseNotation(pos, moveFrom(pos, squareIndex(5, 4), squareIndex(4, 4)))).toBe("中兵进一");
    expect(toChineseNotation(pos, moveFrom(pos, squareIndex(7, 4), squareIndex(6, 4)))).toBe("后兵进一");
  });

  it("names the file too when duplicate pieces sit on more than one file", () => {
    const pos = createInitialPosition();
    pos.board = new Int8Array(90);
    pos.board[squareIndex(9, 4)] = encode(PieceType.K, RED);
    pos.board[squareIndex(0, 3)] = encode(PieceType.K, BLACK);
    // two pawns on file 7 (col 2) and two on file 3 (col 6): the ordinal alone would be ambiguous
    for (const col of [2, 6]) for (const row of [4, 6]) pos.board[squareIndex(row, col)] = encode(PieceType.P, RED);

    const frontSeven = moveFrom(pos, squareIndex(4, 2), squareIndex(3, 2));
    expect(toChineseNotation(pos, frontSeven)).toBe("前兵七进一");
    expect(parseChineseNotation(pos, "前兵七进一")).toEqual(frontSeven);

    const backThree = moveFrom(pos, squareIndex(6, 6), squareIndex(5, 6));
    expect(toChineseNotation(pos, backThree)).toBe("后兵三进一");
    expect(parseChineseNotation(pos, "后兵三进一")).toEqual(backThree);

    for (const move of generateLegalMoves(pos)) {
      const text = toChineseNotation(pos, move);
      expect(parseChineseNotation(pos, text), text).toEqual(move);
    }
  });

  it("returns null when several moves share the same notation", () => {
    const pos = createInitialPosition();
    pos.board = new Int8Array(90);
    // two kings of the same colour on one file: both 平 moves read 帅五平六
    pos.board[squareIndex(7, 4)] = encode(PieceType.K, RED);
    pos.board[squareIndex(9, 4)] = encode(PieceType.K, RED);
    pos.board[squareIndex(0, 0)] = encode(PieceType.K, BLACK);

    expect(parseChineseNotation(pos, "帅五平六")).toBeNull();
    expect(parseChineseNotation(pos, "帅五进一")).not.toBeNull();
  });

  it("round-trips every legal opening move", () => {
    const pos = createInitialPosition();
    for (const move of generateLegalMoves(pos)) {
      const text = toChineseNotation(pos, move);
      const parsed = parseChineseNotation(pos, text);
      expect(parsed, text).toEqual(move);
    }
  });

  it("formats coordinate notation from red's perspective", () => {
    const pos = createInitialPosition();
    expect(toCoordinateNotation(moveFrom(pos, squareIndex(7, 7), squareIndex(7, 4)))).toBe("h3e3");
    expect(toCoordinateNotation(moveFrom(pos, squareIndex(9, 0), squareIndex(8, 0)))).toBe("a1a2");
  });
});
