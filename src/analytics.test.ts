import { describe, expect, it } from 'vitest';
import { deriveLocalOutcome, deriveMatchAnalyticsMeta } from './analytics';
import { DEFAULT_SETTINGS, PublicPlayerState } from './game/types';

function makePlayer(overrides: Partial<PublicPlayerState>): PublicPlayerState {
  return {
    id: 'p1',
    name: 'Player',
    seatIndex: 0,
    type: 'human',
    cardCount: 0,
    isOut: true,
    finishOrder: 1,
    connected: true,
    ...overrides,
  };
}

describe('Analytics helpers', () => {
  it('derives solo match metadata with uniform and mixed AI difficulties', () => {
    const uniform = deriveMatchAnalyticsMeta(
      {
        players: [
          makePlayer({ id: 'h1', type: 'human' }),
          makePlayer({ id: 'b1', type: 'bot', botDifficulty: 'hard' }),
          makePlayer({ id: 'b2', type: 'bot', botDifficulty: 'hard' }),
        ],
        settings: { ...DEFAULT_SETTINGS, deckSize: 36, variant: 'classic' },
      },
      false,
    );
    expect(uniform).toEqual({
      mode: 'solo',
      ai_difficulty: 'hard',
      players: 3,
      deck_size: 36,
      variant: 'classic',
    });

    const mixed = deriveMatchAnalyticsMeta(
      {
        players: [
          makePlayer({ id: 'h1', type: 'human' }),
          makePlayer({ id: 'b1', type: 'bot', botDifficulty: 'easy' }),
          makePlayer({ id: 'b2', type: 'bot', botDifficulty: 'master' }),
        ],
        settings: { ...DEFAULT_SETTINGS, deckSize: 24, variant: 'passing' },
      },
      false,
    );
    expect(mixed.mode).toBe('solo');
    expect(mixed.ai_difficulty).toBe('mixed');
    expect(mixed.deck_size).toBe(24);
    expect(mixed.variant).toBe('passing');
  });

  it('distinguishes ai_battle, friends, and public modes', () => {
    const aiBattle = deriveMatchAnalyticsMeta(
      {
        players: [
          makePlayer({ id: 'b1', type: 'bot', botDifficulty: 'normal' }),
          makePlayer({ id: 'b2', type: 'bot', botDifficulty: 'normal' }),
        ],
        settings: DEFAULT_SETTINGS,
      },
      false,
    );
    expect(aiBattle.mode).toBe('ai_battle');

    const friends = deriveMatchAnalyticsMeta(
      {
        players: [
          makePlayer({ id: 'h1', type: 'human' }),
          makePlayer({ id: 'h2', type: 'human' }),
        ],
        settings: DEFAULT_SETTINGS,
      },
      false,
    );
    expect(friends.mode).toBe('friends');
    expect(friends.ai_difficulty).toBe('none');

    const publicMatch = deriveMatchAnalyticsMeta(
      {
        players: [
          makePlayer({ id: 'h1', type: 'human' }),
          makePlayer({ id: 'b1', type: 'bot', botDifficulty: 'normal' }),
        ],
        settings: DEFAULT_SETTINGS,
      },
      true,
    );
    expect(publicMatch.mode).toBe('public');
  });

  it('derives win, loss, draw, and spectate outcomes accurately', () => {
    const players = [
      makePlayer({ id: 'h1', type: 'human' }),
      makePlayer({ id: 'b1', type: 'bot' }),
    ];

    expect(
      deriveLocalOutcome({ players, myPlayerId: 'h1', isDraw: false, durakId: 'b1' }),
    ).toBe('win');
    expect(
      deriveLocalOutcome({ players, myPlayerId: 'h1', isDraw: false, durakId: 'h1' }),
    ).toBe('loss');
    expect(
      deriveLocalOutcome({ players, myPlayerId: 'h1', isDraw: true, durakId: null }),
    ).toBe('draw');
    expect(
      deriveLocalOutcome({ players, myPlayerId: 'spectator', isDraw: false, durakId: 'b1' }),
    ).toBe('spectate');
  });
});
