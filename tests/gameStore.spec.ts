import { beforeEach, describe, expect, it } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import { useGameStore } from "@/stores/game";
import { BLACK, RED, squareIndex } from "@/core/types";

function move(fromRow: number, fromCol: number, toRow: number, toCol: number) {
  return { from: squareIndex(fromRow, fromCol), to: squareIndex(toRow, toCol) };
}

describe("game store", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    localStorage.clear();
  });

  it("records moves on the mainline with notation", () => {
    const game = useGameStore();
    expect(game.playMove(move(6, 2, 5, 2))).toBe(true); // 兵七进一
    expect(game.mainlineTip).not.toBe(game.rootId);
    expect(game.mainlineNodes).toHaveLength(2);
    expect(game.mainlineNodes[1].notation).toBe("兵七进一");
    expect(game.currentSide).toBe(BLACK);
  });

  it("rejects illegal moves and moves while reviewing", () => {
    const game = useGameStore();
    expect(game.playMove(move(6, 2, 4, 2))).toBe(false);
    game.playMove(move(6, 2, 5, 2));
    game.goBack(); // now reviewing
    expect(game.isReviewing).toBe(true);
    expect(game.playMove(move(3, 2, 4, 2))).toBe(false);
  });

  it("undo removes the player's move and the AI reply together", () => {
    const game = useGameStore();
    game.playMove(move(6, 2, 5, 2)); // player
    game.playMove(move(3, 2, 4, 2), { byAi: true }); // AI
    expect(game.currentId).not.toBe(game.rootId);
    game.undo();
    expect(game.currentId).toBe(game.rootId);
    expect(game.mainlineTip).toBe(game.rootId);
    expect(game.playMove(move(6, 4, 5, 4))).toBe(true);
  });

  it("undo removes only the player move while the AI has not replied", () => {
    const game = useGameStore();
    game.playMove(move(6, 2, 5, 2));
    game.undo();
    expect(game.currentId).toBe(game.rootId);
    expect(game.mainlineTip).toBe(game.rootId);
  });

  it("supports branching in explore mode and adopting a variation", () => {
    const game = useGameStore();
    game.playMove(move(6, 2, 5, 2));
    const tip = game.mainlineTip;
    game.enterExplore();
    game.playMove(move(3, 2, 4, 2));
    const firstVariation = game.currentId;
    game.goBack();
    expect(game.currentId).toBe(tip);
    game.playMove(move(3, 6, 4, 6));
    const secondVariation = game.currentId;
    expect(game.nodes[tip].children).toHaveLength(2);

    game.goToNode(firstVariation);
    game.adoptVariation();
    expect(game.mode).toBe("game");
    expect(game.mainlineTip).toBe(firstVariation);
    expect(game.nodes[secondVariation].mainline).toBe(false);
    expect(game.nodes[firstVariation].mainline).toBe(true);
  });

  it("explore undo steps back a single node", () => {
    const game = useGameStore();
    game.enterExplore();
    game.playMove(move(6, 2, 5, 2));
    const after = game.currentId;
    game.undo();
    expect(game.currentId).not.toBe(after);
    expect(game.mode).toBe("explore");
  });

  it("keeps a coach grade on the node it belongs to", () => {
    const game = useGameStore();
    game.playMove(move(6, 2, 5, 2));
    const nodeId = game.currentId;
    game.setCoach({ grade: "blunder", loss: 5, bestNotation: "炮二平五" }, nodeId);
    expect(game.nodes[nodeId].coach?.grade).toBe("blunder");
    game.playMove(move(3, 2, 4, 2), { byAi: true });
    expect(game.nodes[nodeId].coach?.grade).toBe("blunder");
    // the live bubble resets on the next move, the node keeps its grade for review
    expect(game.coach).toBeNull();
  });

  it("round-trips through persistence", () => {
    const game = useGameStore();
    game.playMove(move(6, 2, 5, 2));
    game.playMove(move(3, 2, 4, 2), { byAi: true });
    game.setDifficulty("hard");
    game.persist();
    const snapshot = localStorage.getItem("yixue.game.v1");

    const savedCurrent = game.currentId;
    const savedMainline = game.mainlineTip;
    game.newGame(BLACK);
    expect(game.currentId).toBe(game.rootId);

    localStorage.setItem("yixue.game.v1", snapshot!);
    expect(game.restore()).toBe(true);
    expect(game.currentId).toBe(savedCurrent);
    expect(game.mainlineTip).toBe(savedMainline);
    expect(game.difficulty).toBe("hard");
    expect(game.playerSide).toBe(RED);
  });
});
