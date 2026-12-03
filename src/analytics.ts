import { BotDifficulty, ClientGameState } from './game/types';

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

export const GA_MEASUREMENT_ID =
  (import.meta as unknown as { env?: Record<string, string | undefined> }).env
    ?.VITE_GA_MEASUREMENT_ID || 'G-5GX8B9LQ61';

export type AnalyticsScreen =
  | 'home'
  | 'public_halls'
  | 'lobby'
  | 'connecting'
  | 'game_table';

export type MatchMode = 'ai_battle' | 'solo' | 'public' | 'friends';
export type AiDifficultyMeta = BotDifficulty | 'mixed' | 'none';
export type LocalMatchOutcome = 'spectate' | 'draw' | 'loss' | 'win';

export interface MatchAnalyticsMeta {
  mode: MatchMode;
  ai_difficulty: AiDifficultyMeta;
  players: number;
  deck_size: number;
  variant: string;
}

const SCREEN_TITLES: Record<AnalyticsScreen, string> = {
  home: 'DURAK — Home',
  public_halls: 'DURAK — Public Halls',
  lobby: 'DURAK — Lobby',
  connecting: 'DURAK — Connecting',
  game_table: 'DURAK — Game Table',
};

const SCREEN_HASHES: Record<AnalyticsScreen, string> = {
  home: '#home',
  public_halls: '#public-halls',
  lobby: '#lobby',
  connecting: '#connecting',
  game_table: '#game',
};

export function trackEvent(
  name: string,
  params?: Record<string, string | number | boolean>,
): void {
  if (typeof window === 'undefined' || typeof window.gtag !== 'function') return;
  try {
    window.gtag('event', name, params ?? {});
  } catch {
    // Never let analytics break gameplay
  }
}

export function trackScreenView(screen: AnalyticsScreen): void {
  if (typeof window === 'undefined') return;
  const baseUrl = `${window.location.origin}${window.location.pathname}`;
  trackEvent('page_view', {
    page_title: SCREEN_TITLES[screen],
    page_location: `${baseUrl}${SCREEN_HASHES[screen]}`,
    screen_name: screen,
  });
}

export function deriveMatchAnalyticsMeta(
  game: Pick<ClientGameState, 'players' | 'settings'>,
  isPublicTable: boolean,
): MatchAnalyticsMeta {
  const bots = game.players.filter((p) => p.type === 'bot');
  const humans = game.players.filter((p) => p.type === 'human');

  let mode: MatchMode;
  if (humans.length === 0) {
    mode = 'ai_battle';
  } else if (humans.length === 1 && bots.length > 0 && !isPublicTable) {
    mode = 'solo';
  } else if (isPublicTable) {
    mode = 'public';
  } else {
    mode = 'friends';
  }

  let aiDifficulty: AiDifficultyMeta = 'none';
  if (bots.length > 0) {
    const levels = new Set(
      bots.map((b) => b.botDifficulty ?? game.settings.botDifficulty),
    );
    aiDifficulty = levels.size === 1 ? [...levels][0] : 'mixed';
  }

  return {
    mode,
    ai_difficulty: aiDifficulty,
    players: game.players.length,
    deck_size: game.settings.deckSize,
    variant: game.settings.variant,
  };
}

export function deriveLocalOutcome(
  game: Pick<ClientGameState, 'players' | 'myPlayerId' | 'isDraw' | 'durakId'>,
): LocalMatchOutcome {
  const isSpectator = !game.players.some((p) => p.id === game.myPlayerId);
  if (isSpectator) return 'spectate';
  if (game.isDraw) return 'draw';
  if (game.durakId === game.myPlayerId) return 'loss';
  return 'win';
}

export interface ForegroundTimer {
  getElapsedSeconds: () => number;
  pause: () => void;
  resume: () => void;
  dispose: () => void;
}

export function createForegroundTimer(): ForegroundTimer {
  let accumulatedMs = 0;
  let runningSince: number | null =
    typeof document === 'undefined' || document.visibilityState !== 'hidden'
      ? Date.now()
      : null;

  const pause = () => {
    if (runningSince !== null) {
      accumulatedMs += Math.max(0, Date.now() - runningSince);
      runningSince = null;
    }
  };

  const resume = () => {
    if (runningSince === null) {
      runningSince = Date.now();
    }
  };

  const onVisibilityChange = () => {
    if (typeof document === 'undefined') return;
    if (document.visibilityState === 'hidden') {
      pause();
    } else {
      resume();
    }
  };

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onVisibilityChange);
  }

  return {
    getElapsedSeconds: () => {
      const activeMs = runningSince !== null ? Math.max(0, Date.now() - runningSince) : 0;
      return Math.round((accumulatedMs + activeMs) / 1000);
    },
    pause,
    resume,
    dispose: () => {
      pause();
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibilityChange);
      }
    },
  };
}
