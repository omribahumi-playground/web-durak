import type { AiDifficultyMeta, LocalMatchOutcome, MatchMode } from '../analytics';
import { BotDifficulty } from './types';

export const PLAYER_STATS_STORAGE_KEY = 'durak_player_stats_v1';

export interface RecordBucket {
  wins: number;
  losses: number;
  draws: number;
}

export type AiDifficultyKey = BotDifficulty | 'mixed';

export interface PlayerStats {
  totalPlaySeconds: number;
  matchesPlayed: number;
  overall: RecordBucket;
  vsAi: RecordBucket;
  byDifficulty: Partial<Record<AiDifficultyKey, RecordBucket>>;
  currentAiStreak: number;
  bestAiStreak: number;
}

function emptyBucket(): RecordBucket {
  return { wins: 0, losses: 0, draws: 0 };
}

export function createEmptyStats(): PlayerStats {
  return {
    totalPlaySeconds: 0,
    matchesPlayed: 0,
    overall: emptyBucket(),
    vsAi: emptyBucket(),
    byDifficulty: {},
    currentAiStreak: 0,
    bestAiStreak: 0,
  };
}

function sanitizeBucket(raw: unknown): RecordBucket {
  if (!raw || typeof raw !== 'object') return emptyBucket();
  const rec = raw as Record<string, unknown>;
  return {
    wins: typeof rec.wins === 'number' && rec.wins >= 0 ? Math.floor(rec.wins) : 0,
    losses: typeof rec.losses === 'number' && rec.losses >= 0 ? Math.floor(rec.losses) : 0,
    draws: typeof rec.draws === 'number' && rec.draws >= 0 ? Math.floor(rec.draws) : 0,
  };
}

export function loadPlayerStats(): PlayerStats {
  if (typeof window === 'undefined') return createEmptyStats();
  try {
    const raw = window.localStorage.getItem(PLAYER_STATS_STORAGE_KEY);
    if (!raw) return createEmptyStats();
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const byDiffRaw =
      parsed.byDifficulty && typeof parsed.byDifficulty === 'object'
        ? (parsed.byDifficulty as Record<string, unknown>)
        : {};
    const byDifficulty: Partial<Record<AiDifficultyKey, RecordBucket>> = {};
    const validKeys: AiDifficultyKey[] = [
      'easy',
      'normal',
      'hard',
      'extreme',
      'master',
      'mixed',
    ];
    for (const k of validKeys) {
      if (byDiffRaw[k]) {
        byDifficulty[k] = sanitizeBucket(byDiffRaw[k]);
      }
    }

    return {
      totalPlaySeconds:
        typeof parsed.totalPlaySeconds === 'number' && parsed.totalPlaySeconds >= 0
          ? Math.floor(parsed.totalPlaySeconds)
          : 0,
      matchesPlayed:
        typeof parsed.matchesPlayed === 'number' && parsed.matchesPlayed >= 0
          ? Math.floor(parsed.matchesPlayed)
          : 0,
      overall: sanitizeBucket(parsed.overall),
      vsAi: sanitizeBucket(parsed.vsAi),
      byDifficulty,
      currentAiStreak:
        typeof parsed.currentAiStreak === 'number' && parsed.currentAiStreak >= 0
          ? Math.floor(parsed.currentAiStreak)
          : 0,
      bestAiStreak:
        typeof parsed.bestAiStreak === 'number' && parsed.bestAiStreak >= 0
          ? Math.floor(parsed.bestAiStreak)
          : 0,
    };
  } catch {
    return createEmptyStats();
  }
}

export function savePlayerStats(stats: PlayerStats): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PLAYER_STATS_STORAGE_KEY, JSON.stringify(stats));
  } catch {
    // Ignore storage quota or private-browsing errors
  }
}

export function resetPlayerStats(): PlayerStats {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(PLAYER_STATS_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }
  return createEmptyStats();
}

function addOutcomeToBucket(
  bucket: RecordBucket | undefined,
  outcome: Exclude<LocalMatchOutcome, 'spectate'>,
): RecordBucket {
  const base = bucket ?? emptyBucket();
  if (outcome === 'win') return { ...base, wins: base.wins + 1 };
  if (outcome === 'loss') return { ...base, losses: base.losses + 1 };
  return { ...base, draws: base.draws + 1 };
}

export function recordMatchResult(
  stats: PlayerStats,
  entry: {
    mode: MatchMode;
    aiDifficulty: AiDifficultyMeta;
    outcome: LocalMatchOutcome;
    durationSec: number;
  },
): PlayerStats {
  const addedSec = Math.max(0, Math.round(entry.durationSec));
  if (entry.outcome === 'spectate') {
    return {
      ...stats,
      totalPlaySeconds: stats.totalPlaySeconds + addedSec,
    };
  }

  const nextOverall = addOutcomeToBucket(stats.overall, entry.outcome);
  let nextVsAi = stats.vsAi;
  let nextByDiff = stats.byDifficulty;
  let nextStreak = stats.currentAiStreak;
  let nextBestStreak = stats.bestAiStreak;

  if (entry.mode === 'solo') {
    nextVsAi = addOutcomeToBucket(stats.vsAi, entry.outcome);
    if (entry.aiDifficulty !== 'none') {
      nextByDiff = {
        ...stats.byDifficulty,
        [entry.aiDifficulty]: addOutcomeToBucket(
          stats.byDifficulty[entry.aiDifficulty],
          entry.outcome,
        ),
      };
    }
    if (entry.outcome === 'win') {
      nextStreak += 1;
      if (nextStreak > nextBestStreak) {
        nextBestStreak = nextStreak;
      }
    } else if (entry.outcome === 'loss') {
      nextStreak = 0;
    }
  }

  return {
    totalPlaySeconds: stats.totalPlaySeconds + addedSec,
    matchesPlayed: stats.matchesPlayed + 1,
    overall: nextOverall,
    vsAi: nextVsAi,
    byDifficulty: nextByDiff,
    currentAiStreak: nextStreak,
    bestAiStreak: nextBestStreak,
  };
}

export function recordAbandonedPlayTime(
  stats: PlayerStats,
  durationSec: number,
): PlayerStats {
  const addedSec = Math.max(0, Math.round(durationSec));
  if (addedSec === 0) return stats;
  return {
    ...stats,
    totalPlaySeconds: stats.totalPlaySeconds + addedSec,
  };
}

export function computeWinRate(bucket?: RecordBucket): number | null {
  if (!bucket) return null;
  const total = bucket.wins + bucket.losses + bucket.draws;
  if (total === 0) return null;
  return Math.round((bucket.wins / total) * 100);
}

export function formatPlayTime(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  if (safe < 60) return `${safe}s`;
  const totalMinutes = Math.floor(safe / 60);
  if (totalMinutes < 60) return `${totalMinutes}m`;
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
}
