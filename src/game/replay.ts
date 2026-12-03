import { applyGameAction } from './engine';
import {
  BotDifficulty,
  BoutSubPhase,
  GameAction,
  GameSettings,
  GameState,
  PlayerType,
} from './types';

export interface ReplayMove {
  step: number;
  bout: number;
  subPhase: BoutSubPhase;
  deckCount: number;
  action: GameAction;
  actorName: string;
  actorType: PlayerType;
  botDifficulty?: BotDifficulty;
  timestamp: number;
}

export interface GameReplay {
  formatVersion: 1;
  exportedAt: string;
  gameId: string;
  settings: GameSettings;
  initialState: GameState;
  moves: ReplayMove[];
  result: {
    phase: GameState['phase'];
    boutsPlayed: number;
    durakId: string | null;
    durakName: string | null;
    isDraw: boolean;
    winnerIds: string[];
  };
}

export function buildGameReplay(
  initialState: GameState,
  moves: ReplayMove[],
  finalState: GameState,
): GameReplay {
  const durakPlayer = finalState.durakId
    ? finalState.players.find((p) => p.id === finalState.durakId)
    : undefined;

  return {
    formatVersion: 1,
    exportedAt: new Date().toISOString(),
    gameId: initialState.id,
    settings: structuredClone(initialState.settings),
    initialState: structuredClone(initialState),
    moves: structuredClone(moves),
    result: {
      phase: finalState.phase,
      boutsPlayed: finalState.boutNumber,
      durakId: finalState.durakId,
      durakName: durakPlayer?.name ?? null,
      isDraw: finalState.isDraw,
      winnerIds: [...finalState.winnerIds],
    },
  };
}

export function verifyReplay(replay: GameReplay): {
  ok: boolean;
  finalState: GameState;
  failedStep?: number;
  error?: string;
} {
  let sim = structuredClone(replay.initialState);
  for (let i = 0; i < replay.moves.length; i++) {
    const move = replay.moves[i];
    const res = applyGameAction(sim, move.action);
    if (!res.ok) {
      return {
        ok: false,
        finalState: sim,
        failedStep: i + 1,
        error: res.error ?? 'Failed to apply replay move.',
      };
    }
    sim = res.state;
  }
  return { ok: true, finalState: sim };
}

export function downloadGameReplay(replay: GameReplay, roomCode?: string): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const json = JSON.stringify(replay, null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const prefix = roomCode ? `durak-replay-${roomCode}` : 'durak-replay';
  const a = document.createElement('a');
  a.href = url;
  a.download = `${prefix}-${stamp}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
