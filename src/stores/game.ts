import { defineStore } from "pinia";
import { computed, ref } from "vue";
import { createInitialPosition } from "@/core/board";
import { DIFFICULTIES, type DifficultyId } from "@/core/difficulty";
import { toChineseNotation } from "@/core/notation";
import { applyMove, generateLegalMoves, getGameStatus, isInCheck, type GameState } from "@/core/rules";
import { RED, type Color, type Move, type Position, other } from "@/core/types";
import type { EngineClient } from "@/workers/engineClient";

export interface TreeNode {
  id: string;
  parentId: string | null;
  move: Move | null;
  position: Position;
  children: string[];
  mainline: boolean;
  notation?: string;
  /** red-perspective score in pawn units */
  evalScore?: number;
  /** coach grade of the move that reached this node */
  coach?: CoachNote;
}

export interface Hint {
  move: Move;
  notation: string;
  score: number;
  reasons: string[];
}

export interface CoachNote {
  grade: "brilliant" | "good" | "inaccuracy" | "mistake" | "blunder";
  loss: number;
  bestNotation: string;
}

export interface Settings {
  sound: boolean;
  coach: boolean;
  notation: "chinese" | "coordinate";
  theme: "light" | "dark";
}

const STORAGE_KEY = "yixue.game.v1";

let engine: EngineClient | null = null;
export function setEngineClient(client: EngineClient | null): void {
  engine = client;
}

interface SerializedPosition {
  board: number[];
  side: Color;
  halfMoves: number;
  hash: number;
  history: number[];
  checkHistory: boolean[];
}

interface SerializedGame {
  version: 1;
  nodes: Record<string, Omit<TreeNode, "position"> & { position: SerializedPosition }>;
  rootId: string;
  currentId: string;
  mainlineTip: string;
  mode: "game" | "explore";
  playerSide: Color;
  difficulty: DifficultyId;
  settings: Settings;
  nodeSeq: number;
}

function serializePosition(position: Position): SerializedPosition {
  return {
    board: Array.from(position.board),
    side: position.side,
    halfMoves: position.halfMoves,
    hash: position.hash,
    history: [...position.history],
    checkHistory: [...position.checkHistory],
  };
}

function deserializePosition(data: SerializedPosition): Position {
  return {
    board: Int8Array.from(data.board),
    side: data.side,
    halfMoves: data.halfMoves,
    hash: data.hash,
    history: [...data.history],
    checkHistory: [...data.checkHistory],
  };
}

export const useGameStore = defineStore("game", () => {
  const nodes = ref<Record<string, TreeNode>>({});
  const rootId = ref("root");
  const currentId = ref("root");
  const mainlineTip = ref("root");
  const mode = ref<"game" | "explore">("game");
  const playerSide = ref<Color>(RED);
  const difficulty = ref<DifficultyId>("normal");
  const aiThinking = ref(false);
  const settings = ref<Settings>({ sound: true, coach: true, notation: "chinese", theme: "light" });
  const evalScore = ref<number | null>(null);
  const hint = ref<Hint | null>(null);
  const recommendation = ref<Hint | null>(null);
  const coach = ref<CoachNote | null>(null);
  const resignedBy = ref<Color | null>(null);
  let nodeSeq = 0;
  let aiRequestToken = 0;

  const currentPosition = computed<Position>(() => nodes.value[currentId.value]?.position ?? createInitialPosition());
  const currentSide = computed<Color>(() => currentPosition.value.side);
  const isReviewing = computed(() => mode.value === "game" && currentId.value !== mainlineTip.value);
  const baseStatus = computed<GameState>(() => getGameStatus(currentPosition.value));
  const status = computed<GameState>(() => {
    if (resignedBy.value !== null) return { status: "checkmate", winner: other(resignedBy.value) };
    return baseStatus.value;
  });
  const lastMove = computed<Move | null>(() => nodes.value[currentId.value]?.move ?? null);
  const inCheck = computed(() => isInCheck(currentPosition.value.board, currentPosition.value.side));
  const pathToRoot = (id: string): string[] => {
    const path: string[] = [];
    let cursor: string | null = id;
    while (cursor) {
      path.unshift(cursor);
      cursor = nodes.value[cursor]?.parentId ?? null;
    }
    return path;
  };
  const mainlineNodes = computed<TreeNode[]>(() => pathToRoot(mainlineTip.value).map((id) => nodes.value[id]).filter(Boolean));
  const currentNode = computed<TreeNode | undefined>(() => nodes.value[currentId.value]);

  function resetTree(side: Color): void {
    const root: TreeNode = {
      id: rootId.value,
      parentId: null,
      move: null,
      position: createInitialPosition(),
      children: [],
      mainline: true,
    };
    nodes.value = { [rootId.value]: root };
    currentId.value = rootId.value;
    mainlineTip.value = rootId.value;
    playerSide.value = side;
    mode.value = "game";
    evalScore.value = null;
    hint.value = null;
    coach.value = null;
    resignedBy.value = null;
    aiRequestToken++;
    nodeSeq = 0;
  }

  function newGame(side: Color = RED): void {
    engine?.cancelAll();
    aiThinking.value = false;
    resetTree(side);
    persist();
    void maybeRequestAi();
  }

  function switchSide(): void {
    newGame(other(playerSide.value));
  }

  function playMove(move: Move, options: { byAi?: boolean } = {}): boolean {
    if (!options.byAi && aiThinking.value) return false;
    const statusNow = status.value;
    if (statusNow.status !== "playing") return false;
    if (mode.value === "game" && currentId.value !== mainlineTip.value) return false;
    const position = currentPosition.value;
    if (!generateLegalMoves(position).some((m) => m.from === move.from && m.to === move.to)) return false;

    const parent = nodes.value[currentId.value];
    let childId = parent.children.find((id) => {
      const child = nodes.value[id];
      return child.move && child.move.from === move.from && child.move.to === move.to;
    });

    if (childId) {
      currentId.value = childId;
    } else {
      const notation = toChineseNotation(position, move);
      childId = "n" + ++nodeSeq;
      nodes.value[childId] = {
        id: childId,
        parentId: parent.id,
        move,
        position: applyMove(position, move),
        children: [],
        mainline: false,
        notation,
      };
      parent.children.push(childId);
      currentId.value = childId;
    }

    if (mode.value === "game" && parent.id === mainlineTip.value) {
      nodes.value[childId].mainline = true;
      mainlineTip.value = childId;
    }

    hint.value = null;
    coach.value = null;
    evalScore.value = nodes.value[childId].evalScore ?? null;
    persist();
    void maybeRequestAi();
    return true;
  }

  async function maybeRequestAi(): Promise<void> {
    if (!engine || aiThinking.value || mode.value !== "game") return;
    if (currentId.value !== mainlineTip.value) return;
    if (status.value.status !== "playing") return;
    if (currentSide.value === playerSide.value) return;

    const token = ++aiRequestToken;
    aiThinking.value = true;
    const position = currentPosition.value;
    try {
      const result = await engine.requestMove(position, DIFFICULTIES[difficulty.value]);
      if (token !== aiRequestToken) return;
      aiThinking.value = false;
      playMove(result.bestMove, { byAi: true });
    } catch {
      if (token === aiRequestToken) aiThinking.value = false;
    }
  }

  function cancelThinking(): void {
    aiRequestToken++;
    engine?.cancelAll();
    aiThinking.value = false;
  }

  function undo(): void {
    cancelThinking();
    hint.value = null;
    coach.value = null;

    if (mode.value === "explore") {
      const parentId = nodes.value[currentId.value]?.parentId;
      if (parentId) currentId.value = parentId;
      evalScore.value = nodes.value[currentId.value]?.evalScore ?? null;
      persist();
      return;
    }

    let id = currentId.value;
    while (id !== rootId.value) {
      const parentId = nodes.value[id].parentId;
      if (!parentId) break;
      if (nodes.value[parentId].position.side === playerSide.value) {
        currentId.value = parentId;
        break;
      }
      id = parentId;
    }

    // The undone line becomes a variation; the mainline ends here again.
    let cursor = mainlineTip.value;
    while (cursor !== currentId.value && cursor !== rootId.value) {
      nodes.value[cursor].mainline = false;
      cursor = nodes.value[cursor].parentId ?? rootId.value;
    }
    mainlineTip.value = currentId.value;
    evalScore.value = nodes.value[currentId.value]?.evalScore ?? null;
    persist();
  }

  function goToNode(id: string): void {
    if (!nodes.value[id]) return;
    cancelThinking();
    hint.value = null;
    coach.value = null;
    currentId.value = id;
    evalScore.value = nodes.value[id].evalScore ?? null;
    recommendation.value = null;
    persist();
  }

  function goBack(): void {
    goToNode(nodes.value[currentId.value]?.parentId ?? currentId.value);
  }

  function goForward(): void {
    const children = nodes.value[currentId.value]?.children ?? [];
    if (!children.length) return;
    const preferred = children.find((id) => nodes.value[id].mainline) ?? children[0];
    goToNode(preferred);
  }

  function goToTip(): void {
    goToNode(mainlineTip.value);
  }

  function enterExplore(): void {
    cancelThinking();
    hint.value = null;
    coach.value = null;
    mode.value = "explore";
    persist();
  }

  function exitExplore(): void {
    mode.value = "game";
    currentId.value = mainlineTip.value;
    evalScore.value = nodes.value[currentId.value]?.evalScore ?? null;
    persist();
    void maybeRequestAi();
  }

  function adoptVariation(): void {
    const path = pathToRoot(currentId.value);
    for (const node of Object.values(nodes.value)) node.mainline = false;
    for (const id of path) nodes.value[id].mainline = true;
    mainlineTip.value = currentId.value;
    mode.value = "game";
    persist();
    void maybeRequestAi();
  }

  function resign(): void {
    cancelThinking();
    resignedBy.value = playerSide.value;
    persist();
  }

  function setDifficulty(id: DifficultyId): void {
    difficulty.value = id;
    persist();
  }

  function setEvalScore(score: number | null, nodeId: string = currentId.value): void {
    evalScore.value = score;
    if (score !== null && nodes.value[nodeId]) nodes.value[nodeId].evalScore = score;
  }

  function setHint(value: Hint | null): void {
    hint.value = value;
  }

  function setRecommendation(value: Hint | null): void {
    recommendation.value = value;
  }

  function setCoach(value: CoachNote | null, nodeId: string = currentId.value): void {
    coach.value = value;
    if (value && nodes.value[nodeId]) nodes.value[nodeId].coach = value;
  }

  function setSettings(patch: Partial<Settings>): void {
    settings.value = { ...settings.value, ...patch };
    persist();
  }

  function serialize(): SerializedGame {
    const serializedNodes: SerializedGame["nodes"] = {};
    for (const [id, node] of Object.entries(nodes.value)) {
      serializedNodes[id] = { ...node, position: serializePosition(node.position) };
    }
    return {
      version: 1,
      nodes: serializedNodes,
      rootId: rootId.value,
      currentId: currentId.value,
      mainlineTip: mainlineTip.value,
      mode: mode.value,
      playerSide: playerSide.value,
      difficulty: difficulty.value,
      settings: settings.value,
      nodeSeq,
    };
  }

  function persist(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(serialize()));
    } catch {
      /* storage may be unavailable */
    }
  }

  function hasSavedGame(): boolean {
    try {
      return localStorage.getItem(STORAGE_KEY) !== null;
    } catch {
      return false;
    }
  }

  function restore(): boolean {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return false;
      const saved = JSON.parse(raw) as SerializedGame;
      if (saved.version !== 1) return false;
      const restored: Record<string, TreeNode> = {};
      for (const [id, node] of Object.entries(saved.nodes)) {
        restored[id] = { ...node, position: deserializePosition(node.position) };
      }
      nodes.value = restored;
      rootId.value = saved.rootId;
      currentId.value = saved.currentId;
      mainlineTip.value = saved.mainlineTip;
      mode.value = saved.mode;
      playerSide.value = saved.playerSide;
      difficulty.value = saved.difficulty;
      settings.value = saved.settings;
      nodeSeq = saved.nodeSeq;
      evalScore.value = nodes.value[currentId.value]?.evalScore ?? null;
      hint.value = null;
      coach.value = null;
      aiThinking.value = false;
      resignedBy.value = null;
      return true;
    } catch {
      return false;
    }
  }

  function clearSaved(): void {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      /* ignore */
    }
  }

  // start a fresh game on first load
  resetTree(RED);

  return {
    nodes, rootId, currentId, mainlineTip, mode, playerSide, difficulty,
    aiThinking, settings, evalScore, hint, recommendation, coach, resignedBy,
    currentPosition, currentSide, isReviewing, status, lastMove, inCheck,
    mainlineNodes, currentNode,
    newGame, switchSide, playMove, maybeRequestAi, undo, goToNode, goBack, goForward, goToTip,
    enterExplore, exitExplore, adoptVariation, resign,
    setDifficulty, setEvalScore, setHint, setRecommendation, setCoach, setSettings,
    persist, restore, hasSavedGame, clearSaved, cancelThinking,
  };
});
