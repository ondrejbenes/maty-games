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

export interface SanitizeResultOptions {
  /** Keep a valid active-hero or `'draw'` winner from the input instead of deriving it from scores. */
  trustWinner?: boolean;
}

/**
 * Clamps all four hero counts into sane ranges (inactive heroes become 0). By default `winner` is
 * recomputed from the two active heroes' scores; with `options.trustWinner` a valid active-hero or
 * `'draw'` winner is preserved, falling back to the score winner otherwise.
 */
export function sanitizeResult(input: MatchResult, roster: HeroRoster, options?: SanitizeResultOptions): MatchResult {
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
  const scoreWinner = getWinner(score, roster.leftHero, roster.rightHero);
  const inputWinner = input.winner;
  const validTrustedWinner =
    inputWinner === 'draw' || inputWinner === roster.leftHero || inputWinner === roster.rightHero;
  const winner = options?.trustWinner === true && validTrustedWinner ? inputWinner : scoreWinner;
  const result: MatchResult = { winner, score, hp, maxHp };
  if (reason) result.reason = reason;
  return result;
}

export function makeResult(
  score: Scores,
  hp: HpMap,
  maxHp: HpMap,
  roster: HeroRoster,
  reason?: string,
  winnerOverride?: Winner,
): MatchResult {
  const winner = winnerOverride ?? getWinner(score, roster.leftHero, roster.rightHero);
  return sanitizeResult({ winner, score, hp, maxHp, reason }, roster, {
    trustWinner: winnerOverride !== undefined,
  });
}
