import { PLAYER_IDS } from './config';
import type { HeroRoster } from './config';
import type { HpMap, MatchResult, PlayerId, Scores, Winner } from './types';

const toCount = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;

/** Higher score between the two active heroes wins; equal scores are a draw. Inactive heroes never win. */
export function getWinner(score: Scores, leftHero: PlayerId, rightHero: PlayerId): Winner {
  const left = toCount(score?.[leftHero]);
  const right = toCount(score?.[rightHero]);
  if (left === right) return 'draw';
  return left > right ? leftHero : rightHero;
}

/**
 * Clamps all four hero counts into sane ranges (inactive heroes become 0) and recomputes `winner`
 * from the two active heroes' scores, so the results screen can never show negative hearts,
 * fractional points or a winner that disagrees with the scoreboard.
 */
export function sanitizeResult(input: MatchResult, roster: HeroRoster): MatchResult {
  const active = new Set<PlayerId>([roster.leftHero, roster.rightHero]);
  const score = {} as Scores;
  const maxHp = {} as HpMap;
  const hp = {} as HpMap;
  for (const player of PLAYER_IDS) {
    if (!active.has(player)) {
      score[player] = 0;
      maxHp[player] = 0;
      hp[player] = 0;
      continue;
    }
    score[player] = toCount(input.score?.[player]);
    maxHp[player] = toCount(input.maxHp?.[player]);
    hp[player] = Math.min(maxHp[player], toCount(input.hp?.[player]));
  }
  const reason = typeof input.reason === 'string' && input.reason.trim() ? input.reason.trim() : undefined;
  const result: MatchResult = { winner: getWinner(score, roster.leftHero, roster.rightHero), score, hp, maxHp };
  if (reason) result.reason = reason;
  return result;
}

export function makeResult(
  score: Scores,
  hp: HpMap,
  maxHp: HpMap,
  roster: HeroRoster,
  reason?: string,
): MatchResult {
  return sanitizeResult({ winner: getWinner(score, roster.leftHero, roster.rightHero), score, hp, maxHp, reason }, roster);
}
