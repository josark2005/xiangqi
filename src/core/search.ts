import { SIDE_KEY, ZOBRIST } from "./board";
import { evaluate, PIECE_VALUE } from "./eval";
import { generatePseudoMoves } from "./moves";
import { generateLegalMoves, isInCheck } from "./rules";
import { Color, Move, Position, RED, SQUARES, other, pieceType } from "./types";

export interface SearchConfig {
  maxDepth: number;
  timeMs: number;
  /** Softmax temperature in pawn units for human-like weak play (0 = always best). */
  randomness?: number;
  /** How many root moves may be sampled when randomness is on. */
  topK?: number;
}

export interface ScoredMove {
  move: Move;
  /** score from the side-to-move perspective */
  score: number;
}

export interface SearchResult {
  bestMove: Move;
  /** score from the side-to-move perspective */
  score: number;
  pv: Move[];
  depth: number;
  nodes: number;
  timeMs: number;
  rootScores: ScoredMove[];
}

const MATE = 100_000;
const INF = 1_000_000;
const MAX_PLY = 64;
/** Scores above this are mate scores (they encode distance-to-mate and must be re-based by ply). */
const MATE_BOUND = MATE - MAX_PLY - 1;
/** Threefold repetition with perpetual check: the checker loses. Deliberately outside the mate band. */
const RULE_WIN = 10_000;

interface TTEntry {
  depth: number;
  score: number;
  /** 0 exact, 1 lower bound, 2 upper bound */
  flag: number;
  bestMove?: Move;
}

function sameMove(a: Move | undefined, b: Move | undefined): boolean {
  return !!a && !!b && a.from === b.from && a.to === b.to;
}

export function search(pos: Position, config: SearchConfig, onInfo?: (r: SearchResult) => void): SearchResult {
  const board = pos.board.slice();
  const start = Date.now();
  const timeMs = Math.max(20, config.timeMs);
  const maxDepth = Math.max(1, config.maxDepth);
  const fullWindow = (config.randomness ?? 0) > 0;

  let side: Color = pos.side;
  let hash = pos.hash;
  let nodes = 0;
  let timeUp = false;

  const tt = new Map<number, TTEntry>();
  const killers: Array<[Move | undefined, Move | undefined]> = Array.from({ length: MAX_PLY }, () => [
    undefined,
    undefined,
  ]);
  const history = new Int32Array(SQUARES * SQUARES);
  // Repetition detection along the current search path: for every position on the
  // path, the check flag of each occurrence. A position's occurrence count is the
  // array length. Seeded with the real game history so the engine does not walk
  // into a threefold (or a perpetual-check loss) it cannot see inside the tree.
  const path = new Map<number, boolean[]>();
  function pushPath(h: number, checked: boolean): void {
    const occurrences = path.get(h);
    if (occurrences) occurrences.push(checked);
    else path.set(h, [checked]);
  }
  function popPath(h: number): void {
    const occurrences = path.get(h);
    if (!occurrences) return;
    occurrences.pop();
    if (occurrences.length === 0) path.delete(h);
  }
  for (let i = 0; i < pos.history.length; i++) pushPath(pos.history[i], pos.checkHistory[i] ?? false);
  pushPath(pos.hash, isInCheck(board, side));
  const pv: Move[][] = [];
  /**
   * Whether the score most recently returned by negamax() depends on the search
   * path (a repetition). Such scores must never be stored in the transposition table.
   */
  let lastRepetition = false;

  function doMove(move: Move): number {
    const piece = board[move.from];
    const captured = board[move.to];
    board[move.to] = piece;
    board[move.from] = 0;
    hash = (hash ^ ZOBRIST[move.from * 16 + piece] ^ ZOBRIST[move.to * 16 + piece]) >>> 0;
    if (captured) hash = (hash ^ ZOBRIST[move.to * 16 + captured]) >>> 0;
    hash = (hash ^ SIDE_KEY) >>> 0;
    side = other(side);
    return captured;
  }

  function undoMove(move: Move, captured: number): void {
    const piece = board[move.to];
    board[move.from] = piece;
    board[move.to] = captured;
    hash = (hash ^ ZOBRIST[move.from * 16 + piece] ^ ZOBRIST[move.to * 16 + piece]) >>> 0;
    if (captured) hash = (hash ^ ZOBRIST[move.to * 16 + captured]) >>> 0;
    hash = (hash ^ SIDE_KEY) >>> 0;
    side = other(side);
  }

  function checkTime(): boolean {
    if (timeUp) return true;
    if ((nodes & 1023) === 0 && Date.now() - start >= timeMs) timeUp = true;
    return timeUp;
  }

  function evalForSide(): number {
    const score = evaluate({ board });
    return side === RED ? score : -score;
  }

  function orderMoves(moves: Move[], ttMove: Move | undefined, ply: number): Move[] {
    const killer = killers[Math.min(ply, MAX_PLY - 1)];
    const scored = moves.map((move) => {
      let s = history[move.from * SQUARES + move.to];
      const victim = board[move.to];
      if (victim) s += 10_000 + PIECE_VALUE[pieceType(victim)] * 10 - PIECE_VALUE[pieceType(board[move.from])];
      if (sameMove(move, ttMove)) s += 1_000_000;
      else if (sameMove(move, killer[0])) s += 900_000;
      else if (sameMove(move, killer[1])) s += 800_000;
      return { move, s };
    });
    scored.sort((a, b) => b.s - a.s);
    return scored.map((x) => x.move);
  }

  function quiescence(alpha: number, beta: number, ply: number, qDepth: number): number {
    if (checkTime()) return 0;
    nodes++;
    const inCheck = isInCheck(board, side);
    if (!inCheck) {
      const standPat = evalForSide();
      if (standPat >= beta) return standPat;
      if (standPat > alpha) alpha = standPat;
      if (qDepth <= 0) return standPat;
    } else if (qDepth <= -4) {
      return evalForSide();
    }

    const moves = orderMoves(
      generatePseudoMoves({ board, side }).filter((m) => board[m.to] !== 0 || inCheck),
      undefined,
      Math.min(ply, MAX_PLY - 1),
    );
    const mover = side;
    let best = inCheck ? -MATE : alpha;
    for (const move of moves) {
      const captured = doMove(move);
      if (isInCheck(board, mover)) {
        undoMove(move, captured);
        continue;
      }
      const score = -quiescence(-beta, -alpha, ply + 1, qDepth - 1);
      undoMove(move, captured);
      if (timeUp) return 0;
      if (score > best) best = score;
      if (score > alpha) alpha = score;
      if (alpha >= beta) break;
    }
    return best;
  }

  /**
   * Score of a repeated position. An ordinary repetition is a draw (0). Only when
   * the position has actually occurred three times and the side to move was in
   * check on every occurrence is the opponent perpetually checking, which loses
   * by rule: the checked side scores RULE_WIN.
   */
  function repetitionScore(occurrences: boolean[]): number {
    return occurrences.length >= 3 && occurrences.every(Boolean) ? RULE_WIN : 0;
  }

  function negamax(depth: number, alpha: number, beta: number, ply: number): number {
    const inCheck = isInCheck(board, side);
    const seen = path.get(hash);
    if (seen) {
      lastRepetition = true;
      return repetitionScore([...seen, inCheck]);
    }
    pushPath(hash, inCheck);
    const score = negamaxInner(depth, alpha, beta, ply);
    popPath(hash);
    return score;
  }

  function negamaxInner(depth: number, alpha: number, beta: number, ply: number): number {
    lastRepetition = false;
    if (checkTime()) return 0;
    nodes++;
    pv[ply] = [];

    if (depth <= 0) return quiescence(alpha, beta, ply, 6);

    let ttMove: Move | undefined;
    const entry = tt.get(hash);
    if (entry) {
      ttMove = entry.bestMove;
      if (entry.depth >= depth) {
        // Mate scores are stored relative to the root; convert them back to this ply.
        let score = entry.score;
        if (score > MATE_BOUND) score -= ply;
        else if (score < -MATE_BOUND) score += ply;
        if (entry.flag === 0) return score;
        if (entry.flag === 1 && score > alpha) alpha = score;
        else if (entry.flag === 2 && score < beta) beta = score;
        if (alpha >= beta) return score;
      }
    }

    const mover = side;
    const moves = orderMoves(generatePseudoMoves({ board, side }), ttMove, ply);
    let best = -INF;
    let bestMove: Move | undefined;
    let bestRepetition = false;
    let legal = 0;
    const alphaOrig = alpha;

    for (const move of moves) {
      const captured = doMove(move);
      if (isInCheck(board, mover)) {
        undoMove(move, captured);
        continue;
      }
      legal++;
      const score = -negamax(depth - 1, -beta, -alpha, ply + 1);
      const scoreRepetition = lastRepetition;
      undoMove(move, captured);
      if (timeUp) return 0;
      if (score > best) {
        best = score;
        bestMove = move;
        bestRepetition = scoreRepetition;
      }
      if (score > alpha) {
        alpha = score;
        pv[ply] = [move, ...(pv[ply + 1] ?? [])];
      }
      if (alpha >= beta) {
        if (!captured) {
          const killer = killers[Math.min(ply, MAX_PLY - 1)];
          if (!sameMove(move, killer[0])) {
            killer[1] = killer[0];
            killer[0] = move;
          }
          history[move.from * SQUARES + move.to] += depth * depth;
        }
        break;
      }
    }

    if (legal === 0) return -(MATE - ply); // checkmate or stalemate: both a loss

    const flag = best <= alphaOrig ? 2 : best >= beta ? 1 : 0;
    // Path-dependent scores (repetitions) are meaningless in another subtree.
    lastRepetition = bestRepetition;
    if (!bestRepetition && tt.size < 300_000) {
      // Store mate scores relative to the root, not to this ply.
      let stored = best;
      if (stored > MATE_BOUND) stored += ply;
      else if (stored < -MATE_BOUND) stored -= ply;
      tt.set(hash, { depth, score: stored, flag, bestMove });
    }
    return best;
  }

  /* ---------------- root ---------------- */

  const rootMoves = generateLegalMoves(pos);
  if (rootMoves.length === 0) throw new Error("search() called on a finished position");

  let completed: SearchResult | null = null;
  let orderedRoot = rootMoves;

  for (let depth = 1; depth <= maxDepth; depth++) {
    let alpha = -INF;
    let bestScore = -INF;
    let bestMove: Move | null = null;
    const rootScores: ScoredMove[] = [];
    pv[0] = [];

    for (const move of orderedRoot) {
      const captured = doMove(move);
      const score = -negamax(depth - 1, -INF, fullWindow ? INF : -alpha, 1);
      undoMove(move, captured);
      if (timeUp) break;
      rootScores.push({ move, score });
      if (score > bestScore) {
        bestScore = score;
        bestMove = move;
        pv[0] = [move, ...(pv[1] ?? [])];
      }
      if (score > alpha) alpha = score;
    }

    if (timeUp || !bestMove) break;

    completed = {
      bestMove,
      score: bestScore,
      pv: pv[0],
      depth,
      nodes,
      timeMs: Date.now() - start,
      rootScores: [...rootScores].sort((a, b) => b.score - a.score),
    };
    onInfo?.(completed);
    // search the previous best move first next iteration
    orderedRoot = [bestMove, ...orderedRoot.filter((m) => !sameMove(m, bestMove))];
    if (bestScore >= MATE - 100) break; // forced mate found
  }

  if (!completed) {
    const move = rootMoves[0];
    return { bestMove: move, score: 0, pv: [move], depth: 0, nodes, timeMs: Date.now() - start, rootScores: [] };
  }
  return completed;
}

/** Pick a move for the AI: full strength, or a human-like softmax sample on lower difficulties. */
export function selectMove(pos: Position, config: SearchConfig, random: () => number = Math.random): SearchResult {
  const result = search(pos, config);
  const temperature = config.randomness ?? 0;
  if (temperature <= 0 || result.rootScores.length < 2) return result;

  const topK = Math.max(1, config.topK ?? 3);
  const candidates = result.rootScores.slice(0, topK);
  const bestScore = candidates[0].score;
  const weights = candidates.map((c) => Math.exp((c.score - bestScore) / temperature));
  const total = weights.reduce((a, b) => a + b, 0);
  let roll = random() * total;
  let picked = candidates[0];
  for (let i = 0; i < candidates.length; i++) {
    roll -= weights[i];
    if (roll <= 0) {
      picked = candidates[i];
      break;
    }
  }
  return { ...result, bestMove: picked.move, score: picked.score, pv: [picked.move] };
}
