import { describe, expect, it } from 'vitest';
import {
  computeWinRate,
  createEmptyStats,
  formatPlayTime,
  recordAbandonedPlayTime,
  recordMatchResult,
} from './stats';

describe('Personal player stats', () => {
  it('tracks solo AI wins, losses, draws, difficulties, and streaks', () => {
    let stats = createEmptyStats();

    stats = recordMatchResult(stats, {
      mode: 'solo',
      aiDifficulty: 'normal',
      outcome: 'win',
      durationSec: 125,
    });
    stats = recordMatchResult(stats, {
      mode: 'solo',
      aiDifficulty: 'normal',
      outcome: 'win',
      durationSec: 95,
    });
    expect(stats.currentAiStreak).toBe(2);
    expect(stats.bestAiStreak).toBe(2);

    stats = recordMatchResult(stats, {
      mode: 'solo',
      aiDifficulty: 'mixed',
      outcome: 'draw',
      durationSec: 60,
    });
    expect(stats.currentAiStreak).toBe(2);
    expect(stats.byDifficulty.mixed).toEqual({ wins: 0, losses: 0, draws: 1 });

    stats = recordMatchResult(stats, {
      mode: 'solo',
      aiDifficulty: 'hard',
      outcome: 'loss',
      durationSec: 140,
    });
    expect(stats.currentAiStreak).toBe(0);
    expect(stats.bestAiStreak).toBe(2);
    expect(stats.vsAi).toEqual({ wins: 2, losses: 1, draws: 1 });
    expect(computeWinRate(stats.vsAi)).toBe(50);
    expect(computeWinRate(stats.byDifficulty.normal)).toBe(100);
    expect(computeWinRate(stats.byDifficulty.hard)).toBe(0);
    expect(stats.totalPlaySeconds).toBe(420);
    expect(stats.matchesPlayed).toBe(4);
  });

  it('adds play time for spectate and abandoned games without counting wins/losses', () => {
    let stats = createEmptyStats();
    stats = recordMatchResult(stats, {
      mode: 'ai_battle',
      aiDifficulty: 'mixed',
      outcome: 'spectate',
      durationSec: 80,
    });
    stats = recordAbandonedPlayTime(stats, 45);

    expect(stats.totalPlaySeconds).toBe(125);
    expect(stats.matchesPlayed).toBe(0);
    expect(stats.vsAi).toEqual({ wins: 0, losses: 0, draws: 0 });
    expect(computeWinRate(stats.vsAi)).toBeNull();
  });

  it('formats play time concisely across seconds, minutes, and hours', () => {
    expect(formatPlayTime(0)).toBe('0s');
    expect(formatPlayTime(42)).toBe('42s');
    expect(formatPlayTime(60)).toBe('1m');
    expect(formatPlayTime(185)).toBe('3m');
    expect(formatPlayTime(3600)).toBe('1h');
    expect(formatPlayTime(5460)).toBe('1h 31m');
  });
});
