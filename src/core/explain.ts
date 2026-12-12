import { PIECE_VALUE } from "./eval";
import { PIECE_NAMES } from "./notation";
import { generateLegalMoves, isAttacked, isInCheck } from "./rules";
import type { SearchResult } from "./search";
import { PieceType, RED, pieceColor, pieceType, type Position } from "./types";
import { applyMoveLike } from "./types";

function name(piece: number): string {
  return PIECE_NAMES[pieceColor(piece)][pieceType(piece)];
}

function formatScore(redScore: number): string {
  const value = redScore / 100;
  const sign = value > 0 ? "+" : "";
  return sign + value.toFixed(1);
}

function scoreLine(redScore: number): string {
  if (redScore > 90_000) return "已形成必胜杀势。";
  if (redScore < -90_000) return "局面已陷入败势。";
  const verdict = redScore > 30 ? "红方占优" : redScore < -30 ? "黑方占优" : "双方均势";
  return `局面评估 ${formatScore(redScore)} · ${verdict}。`;
}

/**
 * Human-readable Chinese reasons for the engine's best move.
 * Every sentence is derived from real search data and board features.
 */
export function explainHint(pos: Position, result: SearchResult): string[] {
  const move = result.bestMove;
  const piece = pos.board[move.from];
  const captured = pos.board[move.to];
  const after = applyMoveLike(pos, move);
  const opponent = after.side;
  const inCheck = isInCheck(after.board, opponent);
  const replies = generateLegalMoves(after);
  const redScore = pos.side === RED ? result.score : -result.score;
  const reasons: string[] = [];

  if (replies.length === 0) {
    reasons.push(inCheck ? "此着一锤定音：对方被将死，胜负已定。" : "此着令对方无子可走（困毙），直接获胜。");
    return reasons;
  }

  if (captured) {
    // A capture the opponent can take back is not a net material gain.
    if (isAttacked(after.board, move.to, opponent)) {
      reasons.push(`吃掉对方的${name(captured)}。`);
    } else {
      const gain = PIECE_VALUE[pieceType(captured)] / 100;
      reasons.push(`吃掉对方${name(captured)}，净得 ${gain.toFixed(1)} 个兵的子力。`);
    }
  }
  if (inCheck) reasons.push("将军，迫使对方先应付威胁。");

  // What does the moved piece threaten from its new home? Ask for the MOVER's moves in the
  // post-move position: after.board with the opponent to move would only list the opponent's.
  const threats: number[] = [];
  for (const target of generateLegalMoves({ board: after.board, side: pos.side })) {
    if (target.from !== move.to) continue;
    const victim = after.board[target.to];
    if (victim && pieceColor(victim) === opponent) threats.push(victim);
  }
  threats.sort((a, b) => PIECE_VALUE[pieceType(b)] - PIECE_VALUE[pieceType(a)]);
  if (threats.length > 0 && !captured) {
    reasons.push(`落子后同时威胁对方的${name(threats[0])}。`);
  }

  // Did it dodge an attack? Only the OPPONENT's moves in the pre-move position can capture it.
  if (!captured && PIECE_VALUE[pieceType(piece)] >= 400) {
    const wasAttacked = generateLegalMoves({ board: pos.board, side: opponent }).some((m) => m.to === move.from);
    if (wasAttacked) reasons.push(`同时避开了对方对${name(piece)}的攻击。`);
  }

  if (reasons.length === 0) {
    const type = pieceType(piece);
    if (type === PieceType.P) reasons.push("推进兵卒，压缩对方空间，也为后续子力让路。");
    else if (type === PieceType.H || type === PieceType.C)
      reasons.push(`${name(piece)}走到更积极的位置，增加出子与配合。`);
    else reasons.push(`${name(piece)}调整到更有利的位置。`);
  }

  reasons.push(scoreLine(redScore));
  return reasons.slice(0, 4);
}
