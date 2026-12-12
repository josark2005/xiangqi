import { watch } from "vue";
import { ANALYSIS_DEPTH_LABEL, ANALYSIS_CONFIG } from "@/core/difficulty";
import { explainHint } from "@/core/explain";
import { toChineseNotation } from "@/core/notation";
import type { SearchConfig } from "@/core/search";
import { RED, type Color } from "@/core/types";
import { getEngineClient, setEngineClient, useGameStore, type CoachNote } from "@/stores/game";
import { EngineClient } from "@/workers/engineClient";

let shared: EngineClient | null = null;

export function engineClient(): EngineClient {
  // Respect a client injected via setEngineClient() (tests, or the app wiring one up).
  const injected = getEngineClient();
  if (injected) return injected;
  if (!shared) {
    shared = new EngineClient();
    setEngineClient(shared);
  }
  return shared;
}

function redScoreOf(score: number, side: Color): number {
  return side === RED ? score : -score;
}

function gradeFor(loss: number): CoachNote["grade"] {
  if (loss <= 0.1) return "brilliant";
  if (loss <= 0.5) return "good";
  if (loss <= 1.5) return "inaccuracy";
  if (loss <= 4) return "mistake";
  return "blunder";
}

/** Cheap profile for the eval bar and coaching; hints keep the deep ANALYSIS_CONFIG. */
const LIGHT_ANALYSIS: SearchConfig = { maxDepth: 5, timeMs: 600 };
const POSITION_DEBOUNCE_MS = 200;

/** Wires the engine worker to the store: eval bar, coaching and hint generation. */
export function useEngineBridge() {
  const game = useGameStore();
  const client = engineClient();
  let coachToken = 0;
  let analysisToken = 0;
  let debounceTimer: ReturnType<typeof setTimeout> | null = null;
  let running = false;
  let rerun = false;

  async function analyzeCurrent(): Promise<void> {
    const id = game.currentId;
    const node = game.nodes[id];
    if (!node) return;

    // nothing to analyze on the empty opening position or once the game is over
    if (id === game.rootId || game.status.status !== "playing") {
      game.setEvalScore(null);
      game.setRecommendation(null);
      return;
    }

    const token = ++analysisToken;
    const position = node.position;
    game.setRecommendation(null);
    try {
      const result = await client.requestAnalysis(position, LIGHT_ANALYSIS);
      if (token !== analysisToken || game.currentId !== id) return;
      game.setEvalScore(redScoreOf(result.score, position.side), id);
      if (game.settings.coach) {
        game.setRecommendation({
          move: result.bestMove,
          notation: toChineseNotation(position, result.bestMove),
          score: redScoreOf(result.score, position.side),
          reasons: explainHint(position, result),
        });
      }
    } catch {
      return; // cancelled or superseded
    }

    // grade the move that reached this node (both sides, so the game can be reviewed)
    if (!node.move || !node.parentId || !game.settings.coach || node.coach) return;
    if (token !== analysisToken || game.currentId !== id) return;
    const parent = game.nodes[node.parentId];
    if (!parent) return;
    const currentCoachToken = ++coachToken;
    try {
      const [best, played] = await Promise.all([
        client.requestCoach(parent.position, LIGHT_ANALYSIS),
        client.requestCoach(node.position, LIGHT_ANALYSIS),
      ]);
      if (currentCoachToken !== coachToken || game.currentId !== id) return;
      const mover = parent.position.side;
      const sign = mover === RED ? 1 : -1;
      const improvement =
        (redScoreOf(played.score, node.position.side) - redScoreOf(best.score, parent.position.side)) * sign;
      const loss = Math.max(0, -improvement / 100);
      game.setCoach(
        {
          grade: gradeFor(loss),
          loss,
          bestNotation: toChineseNotation(parent.position, best.bestMove),
        },
        id,
      );
    } catch {
      /* cancelled */
    }
  }

  /** Only ever one analysis pipeline runs; a newer position marks it for a rerun instead of queuing. */
  async function drainAnalysis(): Promise<void> {
    if (running) {
      rerun = true;
      return;
    }
    running = true;
    try {
      do {
        rerun = false;
        await analyzeCurrent();
      } while (rerun);
    } finally {
      running = false;
    }
  }

  function scheduleAnalysis(): void {
    if (debounceTimer !== null) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      debounceTimer = null;
      void drainAnalysis();
    }, POSITION_DEBOUNCE_MS);
  }

  watch(() => game.currentPosition, scheduleAnalysis, { immediate: true });

  async function hint(): Promise<void> {
    const id = game.currentId;
    const position = game.currentPosition;
    try {
      const result = await client.requestHint(position, ANALYSIS_CONFIG);
      if (game.currentId !== id) return;
      game.setHint({
        move: result.bestMove,
        notation: toChineseNotation(position, result.bestMove),
        score: redScoreOf(result.score, position.side),
        reasons: explainHint(position, result),
      });
    } catch {
      /* cancelled */
    }
  }

  return { hint, analysisLabel: ANALYSIS_DEPTH_LABEL };
}
