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
const SETTINGS_KEY = "yixue.settings.v1";
/** Debounce for automatic game persistence; explicit persist() flushes immediately. */
const PERSIST_DEBOUNCE_MS = 200;

const DEFAULT_SETTINGS: Settings = { sound: true, coach: true, notation: "chinese", theme: "light" };

let engine: EngineClient | null = null;
export function setEngineClient(client: EngineClient | null): void {
  engine = client;
}
/** The engine currently wired to the store (used by the composable so a stub can be injected). */
export function getEngineClient(): EngineClient | null {
  return engine;
}

interface SerializedPosition {
  board: number[];
  side: Color;
  halfMoves: number;
  hash: number;
  history: number[];
  checkHistory: boolean[];
}

type SerializedNode = Omit<TreeNode, "position"> & { position: SerializedPosition };

interface SerializedGame {
  version: 1;
  nodes: Record<string, SerializedNode>;
  rootId: string;
  currentId: string;
  mainlineTip: string;
  mode: "game" | "explore";
  playerSide: Color;
  difficulty: DifficultyId;
  /** legacy payloads embedded settings; new saves keep them under SETTINGS_KEY */
  settings?: Settings;
  nodeSeq?: number;
  resignedBy?: Color | null;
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

/** Never trust stored settings: every field falls back to its default. */
function sanitizeSettings(value: unknown): Settings {
  const raw = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  return {
    sound: typeof raw.sound === "boolean" ? raw.sound : DEFAULT_SETTINGS.sound,
    coach: typeof raw.coach === "boolean" ? raw.coach : DEFAULT_SETTINGS.coach,
    notation: raw.notation === "coordinate" ? "coordinate" : "chinese",
    theme: raw.theme === "dark" ? "dark" : "light",
  };
}

function readStoredSettings(): Settings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw !== null) {
      try {
        return sanitizeSettings(JSON.parse(raw));
      } catch {
        localStorage.removeItem(SETTINGS_KEY);
        return { ...DEFAULT_SETTINGS };
      }
    }
    // migrate settings embedded in an old game payload
    const legacy = localStorage.getItem(STORAGE_KEY);
    if (legacy !== null) {
      try {
        const parsed = JSON.parse(legacy) as { settings?: unknown };
        if (parsed && typeof parsed === "object" && parsed.settings !== undefined) {
          const migrated = sanitizeSettings(parsed.settings);
          localStorage.setItem(SETTINGS_KEY, JSON.stringify(migrated));
          return migrated;
        }
      } catch {
        /* ignore corrupt legacy payload */
      }
    }
  } catch {
    /* storage unavailable */
  }
  return { ...DEFAULT_SETTINGS };
}

function isSerializedPosition(value: unknown): value is SerializedPosition {
  if (!value || typeof value !== "object") return false;
  const p = value as Record<string, unknown>;
  return (
    Array.isArray(p.board) &&
    p.board.length === 90 &&
    p.board.every((square) => typeof square === "number") &&
    (p.side === 0 || p.side === 1) &&
    typeof p.halfMoves === "number" &&
    typeof p.hash === "number" &&
    Array.isArray(p.history) &&
    Array.isArray(p.checkHistory)
  );
}

function isSerializedNode(value: unknown): value is SerializedNode {
  if (!value || typeof value !== "object") return false;
  const n = value as Record<string, unknown>;
  if (typeof n.id !== "string" || typeof n.mainline !== "boolean") return false;
  if (!(n.parentId === null || typeof n.parentId === "string")) return false;
  if (!Array.isArray(n.children) || !n.children.every((child) => typeof child === "string")) return false;
  if (n.move !== null) {
    if (!n.move || typeof n.move !== "object") return false;
    const move = n.move as Record<string, unknown>;
    if (typeof move.from !== "number" || typeof move.to !== "number") return false;
  }
  return isSerializedPosition(n.position);
}

function isSavedGame(value: unknown): value is SerializedGame {
  if (!value || typeof value !== "object") return false;
  const data = value as Record<string, unknown>;
  if (data.version !== 1) return false;
  if (!data.nodes || typeof data.nodes !== "object" || Array.isArray(data.nodes)) return false;
  const nodeMap = data.nodes as Record<string, unknown>;
  if (Object.keys(nodeMap).length === 0) return false;
  for (const node of Object.values(nodeMap)) {
    if (!isSerializedNode(node)) return false;
  }
  if (typeof data.rootId !== "string" || !nodeMap[data.rootId]) return false;
  if (typeof data.currentId !== "string" || !nodeMap[data.currentId]) return false;
  if (typeof data.mainlineTip !== "string" || !nodeMap[data.mainlineTip]) return false;
  if (data.mode !== "game" && data.mode !== "explore") return false;
  if (data.playerSide !== 0 && data.playerSide !== 1) return false;
  if (typeof data.difficulty !== "string" || DIFFICULTIES[data.difficulty as DifficultyId] === undefined) return false;
  if (data.nodeSeq !== undefined && (typeof data.nodeSeq !== "number" || data.nodeSeq < 0)) return false;
  if (data.resignedBy !== undefined && data.resignedBy !== null && data.resignedBy !== 0 && data.resignedBy !== 1)
    return false;
  return true;
}

function highestNodeSeq(nodes: Record<string, TreeNode>): number {
  let highest = 0;
  for (const id of Object.keys(nodes)) {
    const match = /^n(\d+)$/.exec(id);
    if (match) highest = Math.max(highest, Number(match[1]));
  }
  return highest;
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
  const settings = ref<Settings>(readStoredSettings());
  const evalScore = ref<number | null>(null);
  const hint = ref<Hint | null>(null);
  const recommendation = ref<Hint | null>(null);
  const coach = ref<CoachNote | null>(null);
  const resignedBy = ref<Color | null>(null);
  let nodeSeq = 0;
  let aiRequestToken = 0;
  let persistTimer: ReturnType<typeof setTimeout> | null = null;

  const currentPosition = computed<Position>(() => nodes.value[currentId.value]?.position ?? createInitialPosition());
  const currentSide = computed<Color>(() => currentPosition.value.side);
  const isReviewing = computed(() => mode.value === "game" && currentId.value !== mainlineTip.value);
  const baseStatus = computed<GameState>(() => getGameStatus(currentPosition.value));
  const status = computed<GameState>(() => {
    // A resignation only decides the game while the position itself is still being played;
    // it must never overwrite a real result (mate, stalemate, draw...).
    if (resignedBy.value !== null && baseStatus.value.status === "playing") {
      return { status: "checkmate", winner: other(resignedBy.value) };
    }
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
  const mainlineNodes = computed<TreeNode[]>(() =>
    pathToRoot(mainlineTip.value)
      .map((id) => nodes.value[id])
      .filter(Boolean),
  );
  const currentNode = computed<TreeNode | undefined>(() => nodes.value[currentId.value]);
  const canUndo = computed<boolean>(() => undoTarget() !== null);

  /**
   * Where undo() would go, or null when there is nothing safe to undo.
   * While reviewing it only walks the pointer back one node; at the mainline tip it
   * skips the AI reply and lands on the previous position where the player was to move.
   */
  function undoTarget(): string | null {
    if (currentId.value === rootId.value) return null;
    const parentId = nodes.value[currentId.value]?.parentId ?? null;
    if (mode.value === "explore") return parentId;
    if (currentId.value !== mainlineTip.value) return parentId;
    let id = parentId;
    while (id) {
      if (nodes.value[id]?.position.side === playerSide.value) return id;
      id = nodes.value[id]?.parentId ?? null;
    }
    return null;
  }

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
    recommendation.value = null;
    coach.value = null;
    resignedBy.value = null;
    aiRequestToken++;
    nodeSeq = 0;
  }

  function newGame(side: Color = RED): void {
    engine?.cancelAll();
    aiThinking.value = false;
    // A fresh game must not leave the previous game behind for the resume dialog.
    clearSaved();
    resetTree(side);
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
    schedulePersist();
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
    const target = undoTarget();
    if (!target) return;
    const wasAtTip = mode.value === "game" && currentId.value === mainlineTip.value;
    cancelThinking();
    hint.value = null;
    coach.value = null;
    recommendation.value = null;
    resignedBy.value = null;
    currentId.value = target;

    // Only a move made at the end of the mainline is truncated. While reviewing, the
    // mainline must stay intact and undo merely walks the pointer back.
    if (wasAtTip) {
      let cursor = mainlineTip.value;
      while (cursor !== target && cursor !== rootId.value) {
        nodes.value[cursor].mainline = false;
        cursor = nodes.value[cursor].parentId ?? rootId.value;
      }
      mainlineTip.value = target;
    }

    evalScore.value = nodes.value[target]?.evalScore ?? null;
    schedulePersist();
    void maybeRequestAi();
  }

  function goToNode(id: string): void {
    if (!nodes.value[id]) return;
    cancelThinking();
    hint.value = null;
    coach.value = null;
    recommendation.value = null;
    resignedBy.value = null;
    currentId.value = id;
    evalScore.value = nodes.value[id].evalScore ?? null;
    schedulePersist();
    // Navigating away used to kill the AI turn for good; re-request it if we landed
    // back on the tip with the AI to move.
    void maybeRequestAi();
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
    recommendation.value = null;
    resignedBy.value = null;
    mode.value = "explore";
    schedulePersist();
  }

  function exitExplore(): void {
    mode.value = "game";
    currentId.value = mainlineTip.value;
    hint.value = null;
    coach.value = null;
    recommendation.value = null;
    resignedBy.value = null;
    evalScore.value = nodes.value[currentId.value]?.evalScore ?? null;
    schedulePersist();
    void maybeRequestAi();
  }

  function adoptVariation(): void {
    const path = pathToRoot(currentId.value);
    for (const node of Object.values(nodes.value)) node.mainline = false;
    for (const id of path) nodes.value[id].mainline = true;
    mainlineTip.value = currentId.value;
    mode.value = "game";
    hint.value = null;
    coach.value = null;
    recommendation.value = null;
    resignedBy.value = null;
    evalScore.value = nodes.value[currentId.value]?.evalScore ?? null;
    schedulePersist();
    void maybeRequestAi();
  }

  function resign(): void {
    // Once the game is decided (including an earlier resignation) this is a no-op.
    if (baseStatus.value.status !== "playing" || resignedBy.value !== null) return;
    cancelThinking();
    resignedBy.value = playerSide.value;
    schedulePersist();
  }

  function setDifficulty(id: DifficultyId): void {
    difficulty.value = id;
    schedulePersist();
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
    settings.value = sanitizeSettings({ ...settings.value, ...patch });
    // Settings live in their own key: changing one must not create a resumable game.
    persistSettings();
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
      nodeSeq,
      resignedBy: resignedBy.value,
    };
  }

  function persistSettings(): void {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings.value));
    } catch {
      /* storage may be unavailable */
    }
  }

  function gameStarted(): boolean {
    return currentId.value !== rootId.value || mode.value === "explore";
  }

  function persistNow(): void {
    persistSettings();
    if (!gameStarted()) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(serialize()));
    } catch {
      /* storage may be unavailable */
    }
  }

  /** Write immediately (used by tests and explicit saves). */
  function persist(): void {
    if (persistTimer !== null) {
      clearTimeout(persistTimer);
      persistTimer = null;
    }
    persistNow();
  }

  function schedulePersist(): void {
    if (persistTimer !== null) clearTimeout(persistTimer);
    persistTimer = setTimeout(() => {
      persistTimer = null;
      persistNow();
    }, PERSIST_DEBOUNCE_MS);
  }

  function hasSavedGame(): boolean {
    try {
      return localStorage.getItem(STORAGE_KEY) !== null;
    } catch {
      return false;
    }
  }

  function restore(): boolean {
    if (persistTimer !== null) {
      clearTimeout(persistTimer);
      persistTimer = null;
    }
    let raw: string | null = null;
    try {
      raw = localStorage.getItem(STORAGE_KEY);
    } catch {
      return false;
    }
    if (!raw) return false;

    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      clearSaved();
      return false;
    }
    if (!isSavedGame(parsed)) {
      clearSaved();
      return false;
    }
    const saved = parsed;

    const restored: Record<string, TreeNode> = {};
    try {
      for (const [id, node] of Object.entries(saved.nodes)) {
        restored[id] = { ...node, position: deserializePosition(node.position) };
      }
    } catch {
      clearSaved();
      return false;
    }

    // Old payloads embedded the settings; move them to their own key.
    if (saved.settings !== undefined) {
      settings.value = sanitizeSettings(saved.settings);
      persistSettings();
      try {
        const { settings: _legacySettings, ...legacyGame } = saved;
        localStorage.setItem(STORAGE_KEY, JSON.stringify(legacyGame));
      } catch {
        /* ignore */
      }
    }

    nodes.value = restored;
    rootId.value = saved.rootId;
    currentId.value = saved.currentId;
    mainlineTip.value = saved.mainlineTip;
    mode.value = saved.mode;
    playerSide.value = saved.playerSide;
    difficulty.value = saved.difficulty;
    nodeSeq = saved.nodeSeq ?? highestNodeSeq(restored);
    resignedBy.value = saved.resignedBy === 0 || saved.resignedBy === 1 ? saved.resignedBy : null;
    evalScore.value = nodes.value[currentId.value]?.evalScore ?? null;
    hint.value = null;
    recommendation.value = null;
    coach.value = null;
    aiThinking.value = false;
    aiRequestToken++;
    return true;
  }

  function clearSaved(): void {
    if (persistTimer !== null) {
      clearTimeout(persistTimer);
      persistTimer = null;
    }
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      /* ignore */
    }
  }

  // start a fresh game on first load
  resetTree(RED);

  return {
    nodes,
    rootId,
    currentId,
    mainlineTip,
    mode,
    playerSide,
    difficulty,
    aiThinking,
    settings,
    evalScore,
    hint,
    recommendation,
    coach,
    resignedBy,
    currentPosition,
    currentSide,
    isReviewing,
    status,
    lastMove,
    inCheck,
    mainlineNodes,
    currentNode,
    canUndo,
    newGame,
    switchSide,
    playMove,
    maybeRequestAi,
    undo,
    goToNode,
    goBack,
    goForward,
    goToTip,
    enterExplore,
    exitExplore,
    adoptVariation,
    resign,
    setDifficulty,
    setEvalScore,
    setHint,
    setRecommendation,
    setCoach,
    setSettings,
    persist,
    restore,
    hasSavedGame,
    clearSaved,
    cancelThinking,
  };
});
