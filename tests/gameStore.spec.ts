import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import { setEngineClient, useGameStore } from "@/stores/game";
import { BLACK, RED, squareIndex, type Position } from "@/core/types";
import { generateLegalMoves } from "@/core/rules";
import type { SearchResult } from "@/core/search";
import type { EngineClient } from "@/workers/engineClient";

const GAME_KEY = "yixue.game.v1";
const SETTINGS_KEY = "yixue.settings.v1";

function move(fromRow: number, fromCol: number, toRow: number, toCol: number) {
  return { from: squareIndex(fromRow, fromCol), to: squareIndex(toRow, toCol) };
}

function plain(position: Position): Position {
  return {
    board: position.board.slice(),
    side: position.side,
    halfMoves: position.halfMoves,
    hash: position.hash,
    history: [...position.history],
    checkHistory: [...position.checkHistory],
  };
}

function resultFor(position: Position): SearchResult {
  const legal = generateLegalMoves(plain(position));
  const bestMove = legal[0];
  return {
    bestMove,
    score: 0,
    pv: [bestMove],
    depth: 1,
    nodes: 1,
    timeMs: 0,
    rootScores: [{ move: bestMove, score: 0 }],
  };
}

/** Minimal engine stand-in; pending AI searches stay unresolved until cancelAll(). */
class StubEngine {
  autoRespond = false;
  moveCalls: Position[] = [];
  analysisCalls = 0;
  coachCalls = 0;
  hintCalls = 0;
  cancelCalls = 0;
  private pending: Array<{ resolve: (result: SearchResult) => void; reject: (error: Error) => void }> = [];

  requestMove(position: Position): Promise<SearchResult> {
    this.moveCalls.push(plain(position));
    if (this.autoRespond) return Promise.resolve(resultFor(position));
    return new Promise((resolve, reject) => this.pending.push({ resolve, reject }));
  }
  requestAnalysis(position: Position): Promise<SearchResult> {
    this.analysisCalls++;
    return Promise.resolve(resultFor(position));
  }
  requestCoach(position: Position): Promise<SearchResult> {
    this.coachCalls++;
    return Promise.resolve(resultFor(position));
  }
  requestHint(position: Position): Promise<SearchResult> {
    this.hintCalls++;
    return Promise.resolve(resultFor(position));
  }
  cancelAll(): void {
    this.cancelCalls++;
    const pending = this.pending;
    this.pending = [];
    for (const job of pending) job.reject(new Error("search cancelled"));
  }
}

function useStub(engine: StubEngine): StubEngine {
  setEngineClient(engine as unknown as EngineClient);
  return engine;
}

async function flushMicrotasks(): Promise<void> {
  for (let i = 0; i < 6; i++) await Promise.resolve();
}

describe("game store", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    setActivePinia(createPinia());
    localStorage.clear();
    setEngineClient(null);
  });

  afterEach(() => {
    setEngineClient(null);
    vi.runOnlyPendingTimers();
    localStorage.clear();
    vi.useRealTimers();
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
    const snapshot = localStorage.getItem(GAME_KEY);

    const savedCurrent = game.currentId;
    const savedMainline = game.mainlineTip;
    game.newGame(BLACK);
    expect(game.currentId).toBe(game.rootId);

    localStorage.setItem(GAME_KEY, snapshot!);
    expect(game.restore()).toBe(true);
    expect(game.currentId).toBe(savedCurrent);
    expect(game.mainlineTip).toBe(savedMainline);
    expect(game.difficulty).toBe("hard");
    expect(game.playerSide).toBe(RED);
  });

  it("re-requests the AI move when navigating back to the tip", () => {
    const stub = useStub(new StubEngine());
    const game = useGameStore();
    expect(game.playMove(move(6, 2, 5, 2))).toBe(true);
    expect(stub.moveCalls).toHaveLength(1);
    expect(game.aiThinking).toBe(true);

    game.goBack();
    expect(game.currentId).toBe(game.rootId);

    game.goToTip();
    expect(stub.moveCalls).toHaveLength(2);
    expect(game.aiThinking).toBe(true);
  });

  it("canUndo is false as Black after the AI opening and true after a player move", async () => {
    const stub = new StubEngine();
    stub.autoRespond = true;
    useStub(stub);
    const game = useGameStore();

    game.newGame(BLACK);
    await flushMicrotasks();
    expect(game.currentId).not.toBe(game.rootId);
    expect(game.currentSide).toBe(BLACK);
    expect(game.canUndo).toBe(false);

    const afterOpening = game.currentId;
    const tip = game.mainlineTip;
    game.undo(); // nothing safe to undo: must not silently change the tree
    expect(game.currentId).toBe(afterOpening);
    expect(game.mainlineTip).toBe(tip);

    const reply = generateLegalMoves(plain(game.currentPosition))[0];
    expect(game.playMove(reply)).toBe(true);
    expect(game.canUndo).toBe(true);
    await flushMicrotasks();
    game.undo();
    expect(game.currentId).toBe(afterOpening);
  });

  it("undo while reviewing only moves the pointer and keeps the mainline", async () => {
    const stub = new StubEngine();
    stub.autoRespond = true;
    useStub(stub);
    const game = useGameStore();

    game.playMove(move(6, 2, 5, 2));
    await flushMicrotasks();
    const tip = game.mainlineTip;
    expect(tip).not.toBe(game.rootId);

    game.goBack();
    expect(game.isReviewing).toBe(true);
    expect(game.canUndo).toBe(true);
    const reviewingAt = game.currentId;

    game.undo();
    expect(game.currentId).not.toBe(reviewingAt);
    expect(game.mainlineTip).toBe(tip);
    expect(game.nodes[tip].mainline).toBe(true);
    expect(game.canUndo).toBe(false); // pointer reached the root
  });

  it("serializes a resignation and clears it on navigation", async () => {
    const stub = new StubEngine();
    stub.autoRespond = true;
    useStub(stub);
    const game = useGameStore();

    game.playMove(move(6, 2, 5, 2));
    await flushMicrotasks();
    game.resign();
    expect(game.resignedBy).toBe(RED);
    expect(game.status).toMatchObject({ status: "checkmate", winner: BLACK });

    game.resign(); // no-op once the game is decided
    expect(game.resignedBy).toBe(RED);

    game.persist();
    const snapshot = localStorage.getItem(GAME_KEY)!;
    game.newGame(RED);
    expect(game.resignedBy).toBeNull();
    expect(game.hasSavedGame()).toBe(false);

    localStorage.setItem(GAME_KEY, snapshot);
    expect(game.restore()).toBe(true);
    expect(game.resignedBy).toBe(RED);
    expect(game.status).toMatchObject({ status: "checkmate", winner: BLACK });

    game.goToNode(game.rootId);
    expect(game.resignedBy).toBeNull();
    expect(game.status.status).toBe("playing");
  });

  it("undo clears a resignation", async () => {
    const stub = new StubEngine();
    stub.autoRespond = true;
    useStub(stub);
    const game = useGameStore();

    game.playMove(move(6, 2, 5, 2));
    await flushMicrotasks();
    game.resign();
    expect(game.resignedBy).toBe(RED);
    game.undo();
    expect(game.resignedBy).toBeNull();
  });

  it("changing a setting does not create a resumable game", () => {
    const game = useGameStore();
    game.setSettings({ theme: "dark" });

    expect(game.settings.theme).toBe("dark");
    expect(JSON.parse(localStorage.getItem(SETTINGS_KEY)!).theme).toBe("dark");
    expect(localStorage.getItem(GAME_KEY)).toBeNull();
    expect(game.hasSavedGame()).toBe(false);

    game.playMove(move(6, 2, 5, 2));
    expect(localStorage.getItem(GAME_KEY)).toBeNull(); // persistence is debounced
    vi.advanceTimersByTime(199);
    expect(localStorage.getItem(GAME_KEY)).toBeNull();
    vi.advanceTimersByTime(1);
    expect(localStorage.getItem(GAME_KEY)).not.toBeNull();
    expect(game.hasSavedGame()).toBe(true);
  });

  it("restore rejects corrupt data and migrates legacy settings", () => {
    const game = useGameStore();
    game.playMove(move(6, 2, 5, 2));
    game.persist();
    const valid = JSON.parse(localStorage.getItem(GAME_KEY)!) as Record<string, any>;

    const corruptPayloads = [
      "{not json",
      JSON.stringify({ ...valid, version: 2 }),
      JSON.stringify({ ...valid, currentId: "missing" }),
      JSON.stringify({ ...valid, mainlineTip: "missing" }),
      JSON.stringify({ ...valid, difficulty: "impossible" }),
      JSON.stringify({
        ...valid,
        nodes: { ...valid.nodes, [valid.rootId]: { ...valid.nodes[valid.rootId], position: { side: 0 } } },
      }),
    ];
    for (const payload of corruptPayloads) {
      localStorage.setItem(GAME_KEY, payload);
      expect(game.restore()).toBe(false);
      expect(localStorage.getItem(GAME_KEY)).toBeNull();
    }

    localStorage.setItem(GAME_KEY, JSON.stringify({ ...valid, settings: { theme: "dark" } }));
    expect(game.restore()).toBe(true);
    expect(game.settings.theme).toBe("dark");
    expect(game.settings.sound).toBe(true);
    expect(game.settings.notation).toBe("chinese");
    expect(JSON.parse(localStorage.getItem(SETTINGS_KEY)!).theme).toBe("dark");
  });
});
