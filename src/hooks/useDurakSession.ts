import { useCallback, useEffect, useRef, useState } from 'react';
import { pickNextBotAction } from '../game/ai';
import {
  applyGameAction,
  createInitialGameState,
  PlayerSeed,
  sanitizeGameStateForPlayer,
} from '../game/engine';
import {
  buildGameReplay,
  downloadGameReplay,
  ReplayMove,
} from '../game/replay';
import { soundEngine } from '../game/sound';
import {
  BotDifficulty,
  ChatMessage,
  ClientGameState,
  DEFAULT_SETTINGS,
  GameAction,
  GameSettings,
  GameState,
  LobbySeat,
  LobbyState,
} from '../game/types';
import { HostToPeerMessage, PeerToHostMessage, SoundEvent } from '../net/protocol';
import {
  ClientNetworkManager,
  generateRoomCode,
  HostNetworkManager,
  SignalingStatus,
} from '../net/webrtc';

const BOT_NAMES = ['Alex AI', 'Morgan AI', 'Riley AI', 'Casey AI'];
const AI_BATTLE_PRESETS: BotDifficulty[] = ['master', 'normal', 'extreme', 'easy'];

function pickUniqueBotName(usedNames: Set<string>, preferredIndex = 0): string {
  const preferred = BOT_NAMES[preferredIndex % BOT_NAMES.length];
  if (!usedNames.has(preferred)) {
    usedNames.add(preferred);
    return preferred;
  }
  for (const name of BOT_NAMES) {
    if (!usedNames.has(name)) {
      usedNames.add(name);
      return name;
    }
  }
  const fallback = `Bot ${usedNames.size + 1}`;
  usedNames.add(fallback);
  return fallback;
}

export type BotSpeed = 0.5 | 1 | 2 | 4;
export type SessionRole = 'home' | 'host' | 'guest';

function loadSavedBotSpeed(): BotSpeed {
  if (typeof window === 'undefined') return 1;
  const raw = Number(window.localStorage.getItem('durak_bot_speed'));
  return raw === 0.5 || raw === 1 || raw === 2 || raw === 4 ? raw : 1;
}

function getResolutionPauseMs(soundEvent?: SoundEvent): number {
  if (soundEvent === 'discard') return 1150;
  if (soundEvent === 'take') return 700;
  return 0;
}

function buildInitialSeats(
  hostId: string,
  hostName: string,
  maxPlayers: 2 | 3 | 4,
  defaultBotDifficulty: BotDifficulty,
  fillWithBots: boolean,
  aiOnly = false,
): LobbySeat[] {
  if (aiOnly) {
    const seats: LobbySeat[] = [];
    for (let i = 0; i < maxPlayers; i++) {
      seats.push({
        seatIndex: i,
        kind: 'bot',
        playerId: `bot-${i}`,
        name: BOT_NAMES[i % BOT_NAMES.length],
        botDifficulty: AI_BATTLE_PRESETS[i % AI_BATTLE_PRESETS.length],
        connected: true,
      });
    }
    return seats;
  }

  const seats: LobbySeat[] = [
    {
      seatIndex: 0,
      kind: 'host',
      playerId: hostId,
      name: hostName,
      connected: true,
    },
  ];
  for (let i = 1; i < maxPlayers; i++) {
    if (fillWithBots) {
      seats.push({
        seatIndex: i,
        kind: 'bot',
        playerId: `bot-${i}`,
        name: BOT_NAMES[(i - 1) % BOT_NAMES.length],
        botDifficulty: defaultBotDifficulty,
        connected: true,
      });
    } else {
      seats.push({
        seatIndex: i,
        kind: 'open',
        playerId: `open-${i}`,
        name: 'Open Seat (Human or Bot)',
        connected: false,
      });
    }
  }
  return seats;
}

export function useDurakSession() {
  const [role, setRole] = useState<SessionRole>('home');
  const [localName, setLocalName] = useState<string>(() => {
    if (typeof window === 'undefined') return 'Player';
    return window.localStorage.getItem('durak_player_name') || 'Player';
  });
  const [myPlayerId, setMyPlayerId] = useState<string>('');
  const [lobby, setLobby] = useState<LobbyState | null>(null);
  const [clientGame, setClientGame] = useState<ClientGameState | null>(null);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [signalingStatus, setSignalingStatus] = useState<SignalingStatus>('idle');
  const [connectionNote, setConnectionNote] = useState<string>('');
  const [guestStatus, setGuestStatus] = useState<
    'idle' | 'connecting' | 'connected' | 'disconnected' | 'error'
  >('idle');
  const [pendingManualAnswer, setPendingManualAnswer] = useState<string | null>(null);
  const [rttMs, setRttMs] = useState<number | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [botSpeed, setBotSpeed] = useState<BotSpeed>(loadSavedBotSpeed);
  const [botsPaused, setBotsPaused] = useState<boolean>(false);

  const hostNetRef = useRef<HostNetworkManager | null>(null);
  const clientNetRef = useRef<ClientNetworkManager | null>(null);
  const lobbyRef = useRef<LobbyState | null>(null);
  const gameRef = useRef<GameState | null>(null);
  const replayInitialStateRef = useRef<GameState | null>(null);
  const replayMovesRef = useRef<ReplayMove[]>([]);
  const botTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const botSpeedRef = useRef<BotSpeed>(botSpeed);
  const botsPausedRef = useRef<boolean>(false);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 3500);
  }, []);

  const updateLocalName = useCallback((name: string) => {
    setLocalName(name);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('durak_player_name', name);
    }
  }, []);

  const toggleSound = useCallback(() => {
    setSoundEnabled((prev) => {
      const next = !prev;
      soundEngine.enabled = next;
      return next;
    });
  }, []);

  const pushChatMessage = useCallback((msg: ChatMessage, broadcastFromHost = false) => {
    setChatMessages((prev) => [...prev.slice(-49), msg]);
    if (broadcastFromHost && hostNetRef.current) {
      hostNetRef.current.broadcast({ type: 'chat_broadcast', message: msg });
    }
  }, []);

  const syncLobbyToPeers = useCallback((nextLobby: LobbyState) => {
    lobbyRef.current = nextLobby;
    setLobby(nextLobby);
    hostNetRef.current?.broadcast({ type: 'lobby_state', lobby: nextLobby });
  }, []);

  const syncGameToAll = useCallback((nextGame: GameState | null, soundEvent?: SoundEvent) => {
    gameRef.current = nextGame;
    const currentLobby = lobbyRef.current;
    if (!nextGame || !currentLobby) {
      setClientGame(null);
      return;
    }

    // Update host's own sanitized view (reveal all bot hands if host is spectating an AI-only match)
    const isAllBotSpectate = nextGame.players.every((p) => p.type === 'bot');
    setClientGame(
      sanitizeGameStateForPlayer(nextGame, currentLobby.hostId, isAllBotSpectate),
    );
    if (soundEvent) {
      soundEngine.play(soundEvent);
    }

    // Send each remote WebRTC peer ONLY their own sanitized view (no hidden opponent hands!)
    const hostNet = hostNetRef.current;
    if (hostNet) {
      for (const seat of currentLobby.seats) {
        if (seat.kind === 'remote' && seat.peerId && seat.connected) {
          hostNet.sendToPeer(seat.peerId, {
            type: 'game_state',
            state: sanitizeGameStateForPlayer(nextGame, seat.playerId, false),
            soundEvent,
          });
        }
      }
    }
  }, []);

  const recordReplayMove = useCallback((stateBefore: GameState, action: GameAction) => {
    const actor = stateBefore.players.find((p) => p.id === action.playerId);
    replayMovesRef.current.push({
      step: replayMovesRef.current.length + 1,
      bout: stateBefore.boutNumber,
      subPhase: stateBefore.subPhase,
      deckCount: stateBefore.deck.length,
      action,
      actorName: actor?.name ?? action.playerId,
      actorType: actor?.type ?? 'human',
      botDifficulty: actor?.type === 'bot' ? (actor.botDifficulty ?? stateBefore.settings.botDifficulty) : undefined,
      timestamp: Date.now(),
    });
  }, []);

  const scheduleBotIfNeeded = useCallback((extraPauseMs = 0) => {
    if (botTimerRef.current) {
      clearTimeout(botTimerRef.current);
      botTimerRef.current = null;
    }
    const currentGame = gameRef.current;
    if (!currentGame || currentGame.phase !== 'playing' || botsPausedRef.current) return;

    const plannedVersion = currentGame.version;
    const plannedAction = pickNextBotAction(currentGame);
    if (!plannedAction) return;

    const rawBaseMs =
      plannedAction.type === 'pass_turn'
        ? 950
        : plannedAction.type === 'take'
          ? 1100
          : plannedAction.type === 'defend' || plannedAction.type === 'pass_attack'
            ? 1150
            : currentGame.subPhase === 'initial_attack'
              ? 1250
              : 1450;
    const baseDelay = Math.max(180, Math.round(rawBaseMs / botSpeedRef.current));
    const boutPause =
      extraPauseMs > 0 ? Math.min(1700, Math.round(extraPauseMs / botSpeedRef.current)) : 0;
    const delayMs = baseDelay + boutPause;

    botTimerRef.current = setTimeout(() => {
      if (botsPausedRef.current) return;
      const latest = gameRef.current;
      if (!latest || latest.phase !== 'playing') return;
      const actionNow =
        latest.version === plannedVersion ? plannedAction : pickNextBotAction(latest);
      if (!actionNow) return;
      const res = applyGameAction(latest, actionNow);
      if (res.ok) {
        recordReplayMove(latest, actionNow);
        syncGameToAll(res.state, res.soundEvent);
        scheduleBotIfNeeded(getResolutionPauseMs(res.soundEvent));
      }
    }, delayMs);
  }, [recordReplayMove, syncGameToAll]);

  const changeBotSpeed = useCallback(
    (speed: BotSpeed) => {
      botSpeedRef.current = speed;
      setBotSpeed(speed);
      if (typeof window !== 'undefined') {
        window.localStorage.setItem('durak_bot_speed', String(speed));
      }
      if (!botsPausedRef.current && gameRef.current?.phase === 'playing') {
        scheduleBotIfNeeded();
      }
    },
    [scheduleBotIfNeeded],
  );

  const toggleBotsPaused = useCallback(() => {
    setBotsPaused((prev) => {
      const next = !prev;
      botsPausedRef.current = next;
      if (next) {
        if (botTimerRef.current) {
          clearTimeout(botTimerRef.current);
          botTimerRef.current = null;
        }
      } else {
        scheduleBotIfNeeded();
      }
      return next;
    });
  }, [scheduleBotIfNeeded]);

  const executeHostAction = useCallback(
    (action: GameAction, fromPeerId?: string) => {
      const currentGame = gameRef.current;
      if (!currentGame) return;

      // Security check: remote peers can only act for their own assigned playerId
      if (fromPeerId && lobbyRef.current) {
        const seat = lobbyRef.current.seats.find((s) => s.peerId === fromPeerId);
        if (!seat || seat.playerId !== action.playerId) {
          hostNetRef.current?.sendToPeer(fromPeerId, {
            type: 'action_error',
            message: 'Unauthorized player action.',
          });
          return;
        }
      }

      const result = applyGameAction(currentGame, action);
      if (!result.ok) {
        if (fromPeerId) {
          hostNetRef.current?.sendToPeer(fromPeerId, {
            type: 'action_error',
            message: result.error || 'Illegal move.',
          });
        } else {
          showToast(result.error || 'Illegal move.');
        }
        return;
      }

      recordReplayMove(currentGame, action);
      syncGameToAll(result.state, result.soundEvent);
      scheduleBotIfNeeded(getResolutionPauseMs(result.soundEvent));
    },
    [recordReplayMove, scheduleBotIfNeeded, showToast, syncGameToAll],
  );

  const cleanupAll = useCallback(() => {
    if (botTimerRef.current) {
      clearTimeout(botTimerRef.current);
      botTimerRef.current = null;
    }
    hostNetRef.current?.dispose();
    hostNetRef.current = null;
    clientNetRef.current?.dispose();
    clientNetRef.current = null;
    lobbyRef.current = null;
    gameRef.current = null;
    replayInitialStateRef.current = null;
    replayMovesRef.current = [];
    setLobby(null);
    setClientGame(null);
    setChatMessages([]);
    setSignalingStatus('idle');
    setGuestStatus('idle');
    setPendingManualAnswer(null);
    setConnectionNote('');
    setRttMs(null);
    botsPausedRef.current = false;
    setBotsPaused(false);
    setRole('home');
  }, []);

  useEffect(() => {
    return () => {
      if (botTimerRef.current) clearTimeout(botTimerRef.current);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      hostNetRef.current?.dispose();
      clientNetRef.current?.dispose();
    };
  }, []);

  const createHostedLobby = useCallback(
    (options?: {
      maxPlayers?: 2 | 3 | 4;
      fillWithBots?: boolean;
      aiOnly?: boolean;
      playerName?: string;
    }) => {
      cleanupAll();
      const hostDisplayName = (options?.playerName ?? localName).trim() || 'Player';
      updateLocalName(hostDisplayName);

      const roomCode = generateRoomCode();
      const settings: GameSettings = {
        ...DEFAULT_SETTINGS,
        maxPlayers: options?.maxPlayers ?? 2,
      };

      const hostNet = new HostNetworkManager(
        {
          onSignalingStatus: (status, note) => {
            setSignalingStatus(status);
            if (note) setConnectionNote(note);
            else if (status === 'connected') setConnectionNote('Room live — share the code with friends!');
          },
          onRoomCodeChanged: (newCode) => {
            const cur = lobbyRef.current;
            if (cur) {
              syncLobbyToPeers({ ...cur, roomCode: newCode });
            }
          },
          onPeerConnected: () => {
            // Wait for peer's 'hello' payload before assigning seat
          },
          onPeerDisconnected: (peerId) => {
            const curLobby = lobbyRef.current;
            if (!curLobby) return;
            const seatIdx = curLobby.seats.findIndex((s) => s.peerId === peerId);
            if (seatIdx === -1) return;
            const departed = curLobby.seats[seatIdx];

            if (curLobby.inGame && gameRef.current) {
              // Convert disconnected remote player into an AI Bot so the match never stalls!
              const updatedSeats = curLobby.seats.map((s, idx) =>
                idx === seatIdx
                  ? {
                      ...s,
                      kind: 'bot' as const,
                      peerId: undefined,
                      name: `${departed.name} (Bot)`,
                      botDifficulty: curLobby.settings.botDifficulty,
                      connected: true,
                    }
                  : s,
              );
              syncLobbyToPeers({ ...curLobby, seats: updatedSeats });

              const g = gameRef.current;
              const nextGame: GameState = {
                ...g,
                players: g.players.map((p) =>
                  p.id === departed.playerId
                    ? {
                        ...p,
                        type: 'bot',
                        name: `${departed.name} (Bot)`,
                        botDifficulty: curLobby.settings.botDifficulty,
                        connected: true,
                      }
                    : p,
                ),
                lastActionText: `${departed.name} disconnected — AI bot took over their seat.`,
                version: g.version + 1,
              };
              syncGameToAll(nextGame);
              scheduleBotIfNeeded();
              pushChatMessage(
                {
                  id: `sys-${Date.now()}`,
                  senderId: 'system',
                  senderName: 'System',
                  text: `${departed.name} disconnected. AI bot took over their hand.`,
                  timestamp: Date.now(),
                  isSystem: true,
                },
                true,
              );
            } else {
              // In lobby: free the seat back to open
              const updatedSeats = curLobby.seats.map((s, idx) =>
                idx === seatIdx
                  ? {
                      seatIndex: idx,
                      kind: 'open' as const,
                      playerId: `open-${idx}`,
                      name: 'Open Seat (Human or Bot)',
                      connected: false,
                    }
                  : s,
              );
              syncLobbyToPeers({ ...curLobby, seats: updatedSeats });
              pushChatMessage(
                {
                  id: `sys-${Date.now()}`,
                  senderId: 'system',
                  senderName: 'System',
                  text: `${departed.name} left the lobby.`,
                  timestamp: Date.now(),
                  isSystem: true,
                },
                true,
              );
            }
          },
          onPeerMessage: (peerId: string, msg: PeerToHostMessage) => {
            const curLobby = lobbyRef.current;
            if (!curLobby) return;

            if (msg.type === 'hello') {
              if (curLobby.inGame) {
                hostNet.disconnectPeer(peerId, 'Game is already in progress.');
                return;
              }
              // Prefer an open seat, or replace a bot seat if all seats are bots
              let targetIdx = curLobby.seats.findIndex((s) => s.kind === 'open');
              if (targetIdx === -1) {
                targetIdx = curLobby.seats.findIndex((s) => s.kind === 'bot');
              }
              if (targetIdx === -1) {
                hostNet.disconnectPeer(peerId, 'Lobby is full of human players.');
                return;
              }

              const cleanName = msg.playerName.trim().slice(0, 20) || `Player ${targetIdx + 1}`;
              const assignedPlayerId = `human-${peerId}`;
              const updatedSeats = curLobby.seats.map((s, idx) =>
                idx === targetIdx
                  ? {
                      seatIndex: idx,
                      kind: 'remote' as const,
                      playerId: assignedPlayerId,
                      peerId,
                      name: cleanName,
                      connected: true,
                    }
                  : s,
              );

              const nextLobby: LobbyState = { ...curLobby, seats: updatedSeats };
              hostNet.sendToPeer(peerId, {
                type: 'welcome',
                assignedPlayerId,
                seatIndex: targetIdx,
              });
              syncLobbyToPeers(nextLobby);
              pushChatMessage(
                {
                  id: `sys-${Date.now()}`,
                  senderId: 'system',
                  senderName: 'System',
                  text: `${cleanName} joined the lobby!`,
                  timestamp: Date.now(),
                  isSystem: true,
                },
                true,
              );
              return;
            }

            if (msg.type === 'game_action') {
              executeHostAction(msg.action, peerId);
              return;
            }

            if (msg.type === 'chat') {
              const seat = curLobby.seats.find((s) => s.peerId === peerId);
              if (!seat) return;
              const text = msg.text.trim().slice(0, 220);
              if (!text) return;
              pushChatMessage(
                {
                  id: `chat-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
                  senderId: seat.playerId,
                  senderName: seat.name,
                  text,
                  timestamp: Date.now(),
                },
                true,
              );
            }
          },
        },
        roomCode,
      );

      hostNetRef.current = hostNet;
      const hostId = hostNet.hostPeerId;
      const initialLobby: LobbyState = {
        roomCode,
        hostId,
        settings,
        seats: buildInitialSeats(
          hostId,
          hostDisplayName,
          settings.maxPlayers,
          settings.botDifficulty,
          options?.fillWithBots ?? false,
          options?.aiOnly ?? false,
        ),
        inGame: false,
      };

      setRole('host');
      setMyPlayerId(hostId);
      lobbyRef.current = initialLobby;
      setLobby(initialLobby);
      hostNet.connectSignaling();
    },
    [
      cleanupAll,
      executeHostAction,
      localName,
      pushChatMessage,
      scheduleBotIfNeeded,
      syncGameToAll,
      syncLobbyToPeers,
      updateLocalName,
    ],
  );

  const handleGuestHostMessage = useCallback(
    (msg: HostToPeerMessage) => {
      if (msg.type === 'welcome') {
        setMyPlayerId(msg.assignedPlayerId);
        return;
      }
      if (msg.type === 'lobby_state') {
        setPendingManualAnswer(null);
        lobbyRef.current = msg.lobby;
        setLobby(msg.lobby);
        if (!msg.lobby.inGame) {
          setClientGame(null);
        }
        return;
      }
      if (msg.type === 'game_state') {
        setClientGame(msg.state);
        if (msg.soundEvent) {
          soundEngine.play(msg.soundEvent);
        }
        return;
      }
      if (msg.type === 'action_error') {
        showToast(msg.message);
        return;
      }
      if (msg.type === 'chat_broadcast') {
        pushChatMessage(msg.message, false);
        return;
      }
      if (msg.type === 'kicked') {
        showToast(msg.reason);
        cleanupAll();
      }
    },
    [cleanupAll, pushChatMessage, showToast],
  );

  const joinRoomByCode = useCallback(
    (roomCode: string, playerName?: string) => {
      cleanupAll();
      const guestName = (playerName ?? localName).trim() || 'Guest';
      updateLocalName(guestName);

      const clientNet = new ClientNetworkManager(guestName, {
        onStatusChange: (status, detail) => {
          setGuestStatus(status);
          if (detail) setConnectionNote(detail);
        },
        onMessage: handleGuestHostMessage,
        onRttUpdate: (ms) => setRttMs(ms),
      });

      clientNetRef.current = clientNet;
      setRole('guest');
      setGuestStatus('connecting');
      clientNet.joinRoom(roomCode);
    },
    [cleanupAll, handleGuestHostMessage, localName, updateLocalName],
  );

  const joinManualOffer = useCallback(
    async (offerCode: string, playerName?: string): Promise<string> => {
      cleanupAll();
      const guestName = (playerName ?? localName).trim() || 'Guest';
      updateLocalName(guestName);

      const clientNet = new ClientNetworkManager(guestName, {
        onStatusChange: (status, detail) => {
          setGuestStatus(status);
          if (detail) setConnectionNote(detail);
        },
        onMessage: handleGuestHostMessage,
        onRttUpdate: (ms) => setRttMs(ms),
      });

      clientNetRef.current = clientNet;
      setRole('guest');
      const { answerCode } = await clientNet.acceptManualOffer(offerCode);
      setPendingManualAnswer(answerCode);
      return answerCode;
    },
    [cleanupAll, handleGuestHostMessage, localName, updateLocalName],
  );

  const createManualInvite = useCallback(async () => {
    if (!hostNetRef.current) {
      throw new Error('Only the host can generate a direct P2P invite.');
    }
    return hostNetRef.current.createManualOffer();
  }, []);

  const applyManualAnswer = useCallback(async (peerId: string, answerCode: string) => {
    if (!hostNetRef.current) {
      throw new Error('Only the host can apply a direct P2P answer.');
    }
    await hostNetRef.current.acceptManualAnswer(peerId, answerCode);
  }, []);

  const updateSettings = useCallback(
    (patch: Partial<GameSettings>) => {
      const cur = lobbyRef.current;
      if (!cur || role !== 'host' || cur.inGame) return;

      const nextSettings: GameSettings = { ...cur.settings, ...patch };
      let nextSeats = [...cur.seats];

      if (patch.maxPlayers && patch.maxPlayers !== cur.seats.length) {
        if (patch.maxPlayers > cur.seats.length) {
          for (let i = cur.seats.length; i < patch.maxPlayers; i++) {
            nextSeats.push({
              seatIndex: i,
              kind: 'open',
              playerId: `open-${i}`,
              name: 'Open Seat (Human or Bot)',
              connected: false,
            });
          }
        } else {
          // Disconnect any remote peers in seats being removed
          const removed = nextSeats.slice(patch.maxPlayers);
          for (const seat of removed) {
            if (seat.kind === 'remote' && seat.peerId) {
              hostNetRef.current?.disconnectPeer(seat.peerId, 'Lobby size was reduced.');
            }
          }
          nextSeats = nextSeats.slice(0, patch.maxPlayers);
        }
      }

      if (patch.botDifficulty) {
        nextSeats = nextSeats.map((s) =>
          s.kind === 'bot' ? { ...s, botDifficulty: patch.botDifficulty } : s,
        );
      }

      syncLobbyToPeers({ ...cur, settings: nextSettings, seats: nextSeats });
    },
    [role, syncLobbyToPeers],
  );

  const toggleSeatBot = useCallback(
    (seatIndex: number) => {
      const cur = lobbyRef.current;
      if (!cur || role !== 'host' || cur.inGame) return;
      const target = cur.seats[seatIndex];
      if (!target) return;

      // Seat 0 toggles between Host Playing and AI Bot (Host Spectating!)
      if (seatIndex === 0) {
        const usedNames = new Set(
          cur.seats.filter((s, i) => i !== 0 && s.kind === 'bot').map((s) => s.name),
        );
        const nextSeats = cur.seats.map((s, idx) => {
          if (idx !== 0) return s;
          if (s.kind === 'bot') {
            return {
              seatIndex: 0,
              kind: 'host' as const,
              playerId: cur.hostId,
              name: localName.trim() || 'Player',
              connected: true,
            };
          }
          return {
            seatIndex: 0,
            kind: 'bot' as const,
            playerId: `bot-0-${Math.random().toString(36).slice(2, 5)}`,
            name: pickUniqueBotName(usedNames, 0),
            botDifficulty: cur.settings.botDifficulty,
            connected: true,
          };
        });
        syncLobbyToPeers({ ...cur, seats: nextSeats });
        return;
      }

      if (target.kind === 'remote' && target.peerId) {
        hostNetRef.current?.disconnectPeer(target.peerId, 'Removed from lobby by host.');
      }

      const usedNames = new Set(
        cur.seats
          .filter((s, i) => i !== seatIndex && s.kind === 'bot')
          .map((s) => s.name),
      );
      const nextSeats = cur.seats.map((s, idx) => {
        if (idx !== seatIndex) return s;
        if (s.kind === 'bot') {
          return {
            seatIndex: idx,
            kind: 'open' as const,
            playerId: `open-${idx}`,
            name: 'Open Seat (Human or Bot)',
            connected: false,
          };
        }
        return {
          seatIndex: idx,
          kind: 'bot' as const,
          playerId: `bot-${idx}-${Math.random().toString(36).slice(2, 5)}`,
          name: pickUniqueBotName(usedNames, idx),
          botDifficulty: cur.settings.botDifficulty,
          connected: true,
        };
      });

      syncLobbyToPeers({ ...cur, seats: nextSeats });
    },
    [localName, role, syncLobbyToPeers],
  );

  const setSeatBotDifficulty = useCallback(
    (seatIndex: number, botDifficulty: BotDifficulty) => {
      const cur = lobbyRef.current;
      if (!cur || role !== 'host' || cur.inGame) return;
      const target = cur.seats[seatIndex];
      if (!target || target.kind !== 'bot') return;

      const nextSeats = cur.seats.map((s, idx) =>
        idx === seatIndex ? { ...s, botDifficulty } : s,
      );
      syncLobbyToPeers({ ...cur, seats: nextSeats });
    },
    [role, syncLobbyToPeers],
  );

  const fillOpenSeatsWithBots = useCallback(() => {
    const cur = lobbyRef.current;
    if (!cur || role !== 'host' || cur.inGame) return;
    const usedNames = new Set(
      cur.seats.filter((s) => s.kind === 'bot').map((s) => s.name),
    );
    const nextSeats = cur.seats.map((s, idx) =>
      s.kind === 'open'
        ? {
            seatIndex: idx,
            kind: 'bot' as const,
            playerId: `bot-${idx}-${Math.random().toString(36).slice(2, 5)}`,
            name: pickUniqueBotName(usedNames, idx),
            botDifficulty: cur.settings.botDifficulty,
            connected: true,
          }
        : s,
    );
    syncLobbyToPeers({ ...cur, seats: nextSeats });
  }, [role, syncLobbyToPeers]);

  const startGame = useCallback(() => {
    const cur = lobbyRef.current;
    if (!cur || role !== 'host') return;

    const filledSeats = cur.seats.filter((s) => s.kind !== 'open');
    if (filledSeats.length < 2) {
      showToast('Add at least 1 bot or wait for a friend to join (minimum 2 players).');
      return;
    }

    const seeds: PlayerSeed[] = filledSeats.map((s) => ({
      id: s.playerId,
      name: s.name,
      type: s.kind === 'bot' ? 'bot' : 'human',
      botDifficulty: s.botDifficulty ?? cur.settings.botDifficulty,
      connected: true,
    }));

    const nextLobby: LobbyState = { ...cur, inGame: true };
    syncLobbyToPeers(nextLobby);

    botsPausedRef.current = false;
    setBotsPaused(false);

    const newGame = createInitialGameState(seeds, {
      ...cur.settings,
      maxPlayers: filledSeats.length as 2 | 3 | 4,
    });
    replayInitialStateRef.current = structuredClone(newGame);
    replayMovesRef.current = [];
    syncGameToAll(newGame, 'play');
    scheduleBotIfNeeded();
  }, [role, scheduleBotIfNeeded, showToast, syncGameToAll, syncLobbyToPeers]);

  const returnToLobby = useCallback(() => {
    const cur = lobbyRef.current;
    if (!cur || role !== 'host') return;
    if (botTimerRef.current) {
      clearTimeout(botTimerRef.current);
      botTimerRef.current = null;
    }
    replayInitialStateRef.current = null;
    replayMovesRef.current = [];
    syncGameToAll(null);
    syncLobbyToPeers({ ...cur, inGame: false });
  }, [role, syncGameToAll, syncLobbyToPeers]);

  const exportReplay = useCallback(() => {
    const initial = replayInitialStateRef.current;
    const current = gameRef.current;
    if (!initial || !current) {
      showToast('No active game replay available to export.');
      return;
    }
    const replay = buildGameReplay(initial, replayMovesRef.current, current);
    downloadGameReplay(replay, lobbyRef.current?.roomCode);
    showToast('Replay exported as JSON!');
  }, [showToast]);

  const sendAction = useCallback(
    (action: GameAction) => {
      if (role === 'host') {
        executeHostAction(action);
      } else if (role === 'guest') {
        clientNetRef.current?.send({ type: 'game_action', action });
      }
    },
    [executeHostAction, role],
  );

  const sendChat = useCallback(
    (text: string) => {
      const clean = text.trim().slice(0, 220);
      if (!clean) return;
      if (role === 'host') {
        const cur = lobbyRef.current;
        pushChatMessage(
          {
            id: `chat-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            senderId: myPlayerId,
            senderName: cur?.seats[0]?.name || localName,
            text: clean,
            timestamp: Date.now(),
          },
          true,
        );
      } else if (role === 'guest') {
        clientNetRef.current?.send({ type: 'chat', text: clean });
      }
    },
    [localName, myPlayerId, pushChatMessage, role],
  );

  return {
    role,
    localName,
    updateLocalName,
    myPlayerId,
    lobby,
    clientGame,
    chatMessages,
    signalingStatus,
    guestStatus,
    pendingManualAnswer,
    connectionNote,
    rttMs,
    toast,
    soundEnabled,
    toggleSound,
    botSpeed,
    botsPaused,
    changeBotSpeed,
    toggleBotsPaused,
    createHostedLobby,
    joinRoomByCode,
    joinManualOffer,
    createManualInvite,
    applyManualAnswer,
    updateSettings,
    toggleSeatBot,
    setSeatBotDifficulty,
    fillOpenSeatsWithBots,
    startGame,
    returnToLobby,
    exportReplay,
    sendAction,
    sendChat,
    leaveSession: cleanupAll,
  };
}
