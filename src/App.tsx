import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AnalyticsScreen,
  createForegroundTimer,
  deriveLocalOutcome,
  deriveMatchAnalyticsMeta,
  ForegroundTimer,
  MatchAnalyticsMeta,
  trackEvent,
  trackScreenView,
} from './analytics';
import { GameTable } from './components/GameTable';
import { HomeScreen } from './components/HomeScreen';
import { LobbyView } from './components/LobbyView';
import { PublicServerView } from './components/PublicServerView';
import { QrCodeDisplay } from './components/QrCodeTools';
import { RulesModal } from './components/RulesModal';
import { StatsModal } from './components/StatsModal';
import {
  loadPlayerStats,
  PlayerStats,
  recordAbandonedPlayTime,
  recordMatchResult,
  resetPlayerStats,
  savePlayerStats,
} from './game/stats';
import { useDurakSession } from './hooks/useDurakSession';
import { usePublicServer } from './hooks/usePublicServer';
import { usePwaInstall } from './hooks/usePwaInstall';
import { buildTableListingFromLobby } from './net/publicServer';

export type TableTheme = 'emerald' | 'navy' | 'obsidian';

const TABLE_THEMES: TableTheme[] = ['emerald', 'navy', 'obsidian'];

export const App: React.FC = () => {
  const session = useDurakSession();
  const publicServer = usePublicServer(session.localName);
  const pwa = usePwaInstall();

  const [homeView, setHomeView] = useState<'home' | 'servers'>('home');
  const [rulesOpen, setRulesOpen] = useState(false);
  const [statsOpen, setStatsOpen] = useState(false);
  const [playerStats, setPlayerStats] = useState<PlayerStats>(loadPlayerStats);
  const [isPublicTable, setIsPublicTable] = useState(false);
  const [publicTableTitle, setPublicTableTitle] = useState('');
  const [fourColorDeck, setFourColorDeck] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.localStorage.getItem('durak_four_color_deck') === '1';
  });
  const [tableTheme, setTableTheme] = useState<TableTheme>(() => {
    if (typeof window === 'undefined') return 'emerald';
    const saved = window.localStorage.getItem('durak_table_theme');
    return saved === 'navy' || saved === 'obsidian' ? saved : 'emerald';
  });

  const selectTableTheme = (next: TableTheme) => {
    setTableTheme(next);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('durak_table_theme', next);
    }
    trackEvent('setting_changed', { setting: 'theme', value: next });
  };

  const cycleTableTheme = () => {
    const next = TABLE_THEMES[(TABLE_THEMES.indexOf(tableTheme) + 1) % TABLE_THEMES.length];
    selectTableTheme(next);
  };

  const toggleFourColorDeck = () => {
    setFourColorDeck((prev) => {
      const next = !prev;
      if (typeof window !== 'undefined') {
        window.localStorage.setItem('durak_four_color_deck', next ? '1' : '0');
      }
      trackEvent('setting_changed', { setting: 'four_color', value: next ? 'on' : 'off' });
      return next;
    });
  };

  const handleToggleSound = () => {
    const next = !session.soundEnabled;
    session.toggleSound();
    trackEvent('setting_changed', { setting: 'sound', value: next ? 'on' : 'off' });
  };

  const handleInstallPwa = () => {
    trackEvent('feature_used', { feature: 'pwa_install' });
    void pwa.promptInstall();
  };

  const handleOpenRules = () => {
    trackEvent('feature_used', { feature: 'rules' });
    setRulesOpen(true);
  };

  const handleExportReplay =
    session.role === 'host'
      ? () => {
          trackEvent('feature_used', { feature: 'export_replay' });
          session.exportReplay();
        }
      : undefined;

  const lastScreenRef = useRef<AnalyticsScreen | null>(null);
  const lastGuestStatusRef = useRef<string>('idle');
  const activeMatchRef = useRef<{
    gameId: string;
    timer: ForegroundTimer;
    meta: MatchAnalyticsMeta;
    finished: boolean;
    latestBouts: number;
  } | null>(null);

  // Track virtual screen views so GA4 splits active time by screen
  useEffect(() => {
    let screen: AnalyticsScreen = 'home';
    if (session.role === 'home') {
      screen = homeView === 'servers' ? 'public_halls' : 'home';
    } else if (!session.lobby) {
      screen = 'connecting';
    } else if (!session.clientGame) {
      screen = 'lobby';
    } else {
      screen = 'game_table';
    }
    if (lastScreenRef.current !== screen) {
      lastScreenRef.current = screen;
      trackScreenView(screen);
    }
  }, [homeView, session.clientGame, session.lobby, session.role]);

  // Track active match play time and AI win rate
  useEffect(() => {
    const game = session.clientGame;
    if (!game) {
      const cur = activeMatchRef.current;
      if (cur) {
        if (!cur.finished) {
          const durationSec = Math.max(1, cur.timer.getElapsedSeconds());
          trackEvent('match_abandoned', {
            ...cur.meta,
            bouts: cur.latestBouts,
            duration_sec: durationSec,
          });
          setPlayerStats((prevStats) => {
            const next = recordAbandonedPlayTime(prevStats, durationSec);
            savePlayerStats(next);
            return next;
          });
        }
        cur.timer.dispose();
        activeMatchRef.current = null;
      }
      return;
    }

    if (!activeMatchRef.current || activeMatchRef.current.gameId !== game.id) {
      const prev = activeMatchRef.current;
      if (prev) {
        if (!prev.finished) {
          const durationSec = Math.max(1, prev.timer.getElapsedSeconds());
          trackEvent('match_abandoned', {
            ...prev.meta,
            bouts: prev.latestBouts,
            duration_sec: durationSec,
          });
          setPlayerStats((prevStats) => {
            const next = recordAbandonedPlayTime(prevStats, durationSec);
            savePlayerStats(next);
            return next;
          });
        }
        prev.timer.dispose();
      }
      const meta = deriveMatchAnalyticsMeta(game, isPublicTable);
      activeMatchRef.current = {
        gameId: game.id,
        timer: createForegroundTimer(),
        meta,
        finished: false,
        latestBouts: game.boutNumber,
      };
      trackEvent('match_started', {
        ...meta,
        is_pwa: pwa.isInstalled ? 1 : 0,
      });
    }

    const active = activeMatchRef.current;
    active.latestBouts = game.boutNumber;

    if (game.phase === 'finished' && !active.finished) {
      active.finished = true;
      const durationSec = Math.max(1, active.timer.getElapsedSeconds());
      active.timer.dispose();
      const outcome = deriveLocalOutcome(game);

      setPlayerStats((prevStats) => {
        const next = recordMatchResult(prevStats, {
          mode: active.meta.mode,
          aiDifficulty: active.meta.ai_difficulty,
          outcome,
          durationSec,
        });
        savePlayerStats(next);
        return next;
      });

      trackEvent('match_finished', {
        ...active.meta,
        bouts: game.boutNumber,
        duration_sec: durationSec,
        outcome,
        ...(active.meta.mode === 'solo' ? { ai_win: outcome === 'win' ? 1 : 0 } : {}),
      });

      if (active.meta.mode === 'solo' && outcome !== 'spectate') {
        trackEvent(`ai_match_${outcome}`, {
          ai_difficulty: active.meta.ai_difficulty,
          players: active.meta.players,
          deck_size: active.meta.deck_size,
          variant: active.meta.variant,
          duration_sec: durationSec,
          bouts: game.boutNumber,
        });
      }
    }
  }, [isPublicTable, pwa.isInstalled, session.clientGame]);

  // Flush abandoned match duration if the user closes the tab mid-game
  useEffect(() => {
    const flushOnLeave = () => {
      const cur = activeMatchRef.current;
      if (cur && !cur.finished) {
        cur.finished = true;
        const durationSec = Math.max(1, cur.timer.getElapsedSeconds());
        trackEvent('match_abandoned', {
          ...cur.meta,
          bouts: cur.latestBouts,
          duration_sec: durationSec,
        });
        setPlayerStats((prevStats) => {
          const next = recordAbandonedPlayTime(prevStats, durationSec);
          savePlayerStats(next);
          return next;
        });
        cur.timer.dispose();
        activeMatchRef.current = null;
      }
    };
    window.addEventListener('pagehide', flushOnLeave);
    return () => {
      window.removeEventListener('pagehide', flushOnLeave);
      flushOnLeave();
    };
  }, []);

  // Track WebRTC guest room join results
  useEffect(() => {
    if (session.role !== 'guest') {
      lastGuestStatusRef.current = 'idle';
      return;
    }
    const status = session.guestStatus;
    if (status === lastGuestStatusRef.current) return;
    lastGuestStatusRef.current = status;
    if (status === 'connected' || status === 'error' || status === 'disconnected') {
      trackEvent('room_join_result', { status });
    }
  }, [session.guestStatus, session.role]);

  const initialJoinCode = useMemo(() => {
    if (typeof window === 'undefined') return '';
    const params = new URLSearchParams(window.location.search);
    return (params.get('join') || '').trim().toUpperCase();
  }, []);

  // Keep presence synchronized with the active Public Server
  useEffect(() => {
    if (session.clientGame) {
      publicServer.updatePresence('in-game', session.lobby?.roomCode);
    } else if (session.role === 'host' && session.lobby) {
      publicServer.updatePresence('hosting', session.lobby.roomCode);
    } else {
      publicServer.updatePresence('browsing');
    }
  }, [
    session.clientGame,
    session.lobby,
    session.localName,
    session.role,
    publicServer.activeServerId,
    publicServer.updatePresence,
  ]);

  // Publish or unpublish the host's table listing in the active Public Server
  useEffect(() => {
    if (session.role !== 'host' || !session.lobby || !isPublicTable) {
      publicServer.unpublishTable();
      return;
    }
    const listing = buildTableListingFromLobby(
      session.lobby,
      publicServer.activeServerId,
      publicTableTitle || `${session.localName}'s Table`,
    );
    publicServer.publishTable(listing);
  }, [
    isPublicTable,
    publicTableTitle,
    publicServer.activeServerId,
    publicServer.publishTable,
    publicServer.unpublishTable,
    session.lobby,
    session.localName,
    session.role,
  ]);

  const handleHostFromPublicServer = (maxPlayers: 2 | 3 | 4) => {
    setIsPublicTable(true);
    setPublicTableTitle(`${session.localName.trim() || 'Player'}'s Table`);
    session.createHostedLobby({ maxPlayers, fillWithBots: false });
  };

  const handleLeaveSession = () => {
    publicServer.unpublishTable(session.lobby?.roomCode);
    setIsPublicTable(false);
    session.leaveSession();
  };

  const handlePostInviteToServerChat = () => {
    if (!session.lobby) return;
    const title = publicTableTitle.trim() || `${session.localName}'s Table`;
    const open = session.lobby.seats.filter((s) => s.kind === 'open').length;
    publicServer.sendServerChat(
      open > 0
        ? `Looking for ${open} more player${open === 1 ? '' : 's'}! (${session.lobby.settings.deckSize}-card ${session.lobby.settings.variant === 'passing' ? 'Passing' : 'Classic'})`
        : `Join my ${session.lobby.settings.maxPlayers}-player Durak table!`,
      { roomCode: session.lobby.roomCode, title },
    );
  };

  return (
    <div className={`app-root theme-${tableTheme} ${fourColorDeck ? 'four-color-deck' : ''}`}>
      {session.toast && (
        <div className="toast-banner" role="status">
          {session.toast}
        </div>
      )}

      {session.role === 'home' && homeView === 'home' && (
        <HomeScreen
          localName={session.localName}
          onNameChange={session.updateLocalName}
          initialJoinCode={initialJoinCode}
          publicOnlineCount={publicServer.onlinePlayers.length}
          publicTablesCount={publicServer.tables.length}
          publicServerName={publicServer.activeServer.name}
          canInstallPwa={pwa.canInstall}
          isPwaInstalled={pwa.isInstalled}
          isOffline={pwa.isOffline}
          tableTheme={tableTheme}
          fourColorDeck={fourColorDeck}
          soundEnabled={session.soundEnabled}
          onSelectTheme={selectTableTheme}
          onToggleFourColorDeck={toggleFourColorDeck}
          onToggleSound={handleToggleSound}
          onInstallPwa={handleInstallPwa}
          onOpenPublicServers={() => setHomeView('servers')}
          onCreateSolo={(maxPlayers) => {
            setIsPublicTable(false);
            session.createHostedLobby({ maxPlayers, fillWithBots: true });
          }}
          onCreateAiBattle={(maxPlayers) => {
            setIsPublicTable(false);
            session.createHostedLobby({ maxPlayers, fillWithBots: true, aiOnly: true });
          }}
          onHostRoom={(maxPlayers) => {
            setIsPublicTable(false);
            setPublicTableTitle(`${session.localName.trim() || 'Player'}'s Table`);
            session.createHostedLobby({ maxPlayers, fillWithBots: false });
          }}
          onJoinRoom={(code) => session.joinRoomByCode(code)}
          onJoinManualOffer={(offer) => session.joinManualOffer(offer)}
          playerStats={playerStats}
          onOpenStats={() => {
            trackEvent('feature_used', { feature: 'stats' });
            setStatsOpen(true);
          }}
          onOpenRules={handleOpenRules}
        />
      )}

      {session.role === 'home' && homeView === 'servers' && (
        <PublicServerView
          localName={session.localName}
          onNameChange={session.updateLocalName}
          activeServer={publicServer.activeServer}
          allServers={publicServer.allServers}
          status={publicServer.status}
          brokerLabel={publicServer.brokerLabel}
          onlinePlayers={publicServer.onlinePlayers}
          tables={publicServer.tables}
          chatMessages={publicServer.chatMessages}
          tableTheme={tableTheme}
          fourColorDeck={fourColorDeck}
          soundEnabled={session.soundEnabled}
          canInstallPwa={pwa.canInstall}
          isPwaInstalled={pwa.isInstalled}
          isOffline={pwa.isOffline}
          onSelectTheme={selectTableTheme}
          onToggleFourColorDeck={toggleFourColorDeck}
          onToggleSound={handleToggleSound}
          onInstallPwa={handleInstallPwa}
          onSelectServer={publicServer.selectServer}
          onJoinCustomServer={publicServer.joinCustomServer}
          onSendChat={(text) => publicServer.sendServerChat(text)}
          onHostPublicTable={handleHostFromPublicServer}
          onJoinTable={(code) => session.joinRoomByCode(code)}
          onBackHome={() => setHomeView('home')}
          onOpenRules={handleOpenRules}
        />
      )}

      {session.role !== 'home' && !session.lobby && (
        <div className="connecting-screen">
          <div className="panel connecting-card">
            <h2>
              {session.guestStatus === 'error' || session.guestStatus === 'disconnected'
                ? 'Connection Notice'
                : session.pendingManualAnswer
                  ? 'Show Reply QR to Host'
                  : 'Joining Room...'}
            </h2>
            <p className="muted">
              {session.connectionNote || 'Connecting to the table...'}
            </p>
            {session.pendingManualAnswer && (
              <div className="manual-answer-wrap">
                <QrCodeDisplay
                  value={session.pendingManualAnswer}
                  label="Have the host scan this Reply QR code:"
                />
                <label>Or copy &amp; send this Reply Code:</label>
                <textarea readOnly rows={3} value={session.pendingManualAnswer} />
                <button
                  type="button"
                  className="btn btn-gold btn-sm"
                  onClick={() => void navigator.clipboard?.writeText(session.pendingManualAnswer!)}
                >
                  Copy Reply Code
                </button>
              </div>
            )}
            <button type="button" className="btn btn-secondary" onClick={handleLeaveSession}>
              Back to Home
            </button>
          </div>
        </div>
      )}

      {session.role !== 'home' && session.lobby && !session.clientGame && (
        <LobbyView
          role={session.role}
          lobby={session.lobby}
          myPlayerId={session.myPlayerId}
          signalingStatus={session.signalingStatus}
          guestStatus={session.guestStatus}
          connectionNote={session.connectionNote}
          rttMs={session.rttMs}
          chatMessages={session.chatMessages}
          fourColorDeck={fourColorDeck}
          tableTheme={tableTheme}
          soundEnabled={session.soundEnabled}
          canInstallPwa={pwa.canInstall}
          isPwaInstalled={pwa.isInstalled}
          isOffline={pwa.isOffline}
          isPublicTable={isPublicTable}
          publicTableTitle={publicTableTitle}
          activeServer={publicServer.activeServer}
          allServers={publicServer.allServers}
          onTogglePublicTable={setIsPublicTable}
          onPublicTableTitleChange={setPublicTableTitle}
          onSelectPublicServer={publicServer.selectServer}
          onPostInviteToServerChat={handlePostInviteToServerChat}
          onToggleFourColorDeck={toggleFourColorDeck}
          onSelectTheme={selectTableTheme}
          onToggleSound={handleToggleSound}
          onInstallPwa={handleInstallPwa}
          botSpeed={session.botSpeed}
          onChangeBotSpeed={session.changeBotSpeed}
          onUpdateSettings={session.updateSettings}
          onToggleSeatBot={session.toggleSeatBot}
          onSetSeatBotDifficulty={session.setSeatBotDifficulty}
          onFillWithBots={session.fillOpenSeatsWithBots}
          onStartGame={session.startGame}
          onSendChat={session.sendChat}
          onCreateManualInvite={session.createManualInvite}
          onApplyManualAnswer={session.applyManualAnswer}
          onOpenRules={handleOpenRules}
          onLeave={handleLeaveSession}
        />
      )}

      {session.role !== 'home' && session.lobby && session.clientGame && (
        <GameTable
          role={session.role}
          roomCode={session.lobby.roomCode}
          game={session.clientGame}
          playerStats={playerStats}
          rttMs={session.rttMs}
          soundEnabled={session.soundEnabled}
          fourColorDeck={fourColorDeck}
          tableTheme={tableTheme}
          botSpeed={session.botSpeed}
          botsPaused={session.botsPaused}
          chatMessages={session.chatMessages}
          onToggleSound={handleToggleSound}
          onToggleFourColorDeck={toggleFourColorDeck}
          onSelectTheme={selectTableTheme}
          onCycleTheme={cycleTableTheme}
          onChangeBotSpeed={session.changeBotSpeed}
          onToggleBotsPaused={session.toggleBotsPaused}
          onAction={session.sendAction}
          onSendChat={session.sendChat}
          onPlayAgain={session.startGame}
          onReturnToLobby={session.returnToLobby}
          onExportReplay={handleExportReplay}
          onOpenRules={handleOpenRules}
          onLeave={handleLeaveSession}
        />
      )}

      {rulesOpen && <RulesModal onClose={() => setRulesOpen(false)} />}
      {statsOpen && (
        <StatsModal
          stats={playerStats}
          onReset={() => setPlayerStats(resetPlayerStats())}
          onClose={() => setStatsOpen(false)}
        />
      )}
    </div>
  );
};

export default App;
