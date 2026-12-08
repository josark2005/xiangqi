import { watch } from "vue";
import { ANALYSIS_DEPTH_LABEL, ANALYSIS_CONFIG } from "@/core/difficulty";
import { explainHint } from "@/core/explain";
import { toChineseNotation } from "@/core/notation";
import { RED, type Color } from "@/core/types";
import { setEngineClient, useGameStore, type CoachNote } from "@/stores/game";
import { EngineClient } from "@/workers/engineClient";

let shared: EngineClient | null = null;

export function engineClient(): EngineClient {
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

/** Wires the engine worker to the store: eval bar, coaching and hint generation. */
export function useEngineBridge() {
  const game = useGameStore();
  const client = engineClient();
  let coachToken = 0;

  function isAncestor(id: string, descendant: string): boolean {
    let cursor: string | null = descendant;
    while (cursor) {
      if (cursor === id) return true;
      cursor = game.nodes[cursor]?.parentId ?? null;
    }
    return false;
  }

  watch(
    () => game.currentPosition,
    async (position) => {
      const id = game.currentId;
      const node = game.nodes[id];
      if (!node) return;

      // nothing to analyze on the empty opening position
      if (id === game.rootId) {
        game.setEvalScore(null);
        game.setRecommendation(null);
        return;
      }

      // eval bar + coach recommendation for the current position (not after the game is over)
      const over = game.status.status !== "playing";
      game.setRecommendation(null);
      if (over) {
        game.setEvalScore(null, id);
      } else {
        try {
          const result = await client.requestAnalysis(position, ANALYSIS_CONFIG);
          if (game.currentId === id) {
            game.setEvalScore(redScoreOf(result.score, position.side), id);
            if (game.settings.coach) {
              game.setRecommendation({
                move: result.bestMove,
                notation: toChineseNotation(position, result.bestMove),
                score: redScoreOf(result.score, position.side),
                reasons: explainHint(position, result),
              });
            }
          }
        } catch {
          /* cancelled */
        }
      }

      // grade the move that reached this node (both sides, so the game can be reviewed)
      if (!node.move || !node.parentId || !game.settings.coach || node.coach) return;
      const parent = game.nodes[node.parentId];
      if (!parent) return;
      const token = ++coachToken;
      try {
        const [best, played] = await Promise.all([
          client.requestCoach(parent.position, ANALYSIS_CONFIG),
          client.requestCoach(node.position, ANALYSIS_CONFIG),
        ]);
        if (token !== coachToken || !isAncestor(id, game.currentId)) return;
        const mover = parent.position.side;
        const sign = mover === RED ? 1 : -1;
        const improvement =
          (redScoreOf(played.score, node.position.side) - redScoreOf(best.score, parent.position.side)) * sign;
        const loss = Math.max(0, -improvement / 100);
        game.setCoach({
          grade: gradeFor(loss),
          loss,
          bestNotation: toChineseNotation(parent.position, best.bestMove),
        }, id);
      } catch {
        /* cancelled */
      }
    },
    { immediate: true },
  );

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
