import type { SearchConfig } from "./search";

export type DifficultyId = "beginner" | "easy" | "normal" | "hard" | "master";

export interface DifficultyPreset {
  id: DifficultyId;
  label: string;
  maxDepth: number;
  timeMs: number;
  /** softmax temperature (pawn units) for human-like mistakes; 0 = always best */
  randomness: number;
  topK: number;
}

export const DIFFICULTIES: Record<DifficultyId, DifficultyPreset> = {
  beginner: { id: "beginner", label: "入门", maxDepth: 2, timeMs: 200, randomness: 150, topK: 5 },
  easy: { id: "easy", label: "简单", maxDepth: 3, timeMs: 350, randomness: 80, topK: 4 },
  normal: { id: "normal", label: "普通", maxDepth: 4, timeMs: 600, randomness: 20, topK: 3 },
  hard: { id: "hard", label: "困难", maxDepth: 6, timeMs: 1400, randomness: 0, topK: 1 },
  master: { id: "master", label: "大师", maxDepth: 8, timeMs: 3000, randomness: 0, topK: 1 },
};

export const DIFFICULTY_ORDER: DifficultyId[] = ["beginner", "easy", "normal", "hard", "master"];

/** Fixed analysis profile for hints, evaluation and coaching, independent of playing difficulty. */
export const ANALYSIS_CONFIG: SearchConfig = { maxDepth: 7, timeMs: 1500 };
export const ANALYSIS_DEPTH_LABEL = "深度分析";
