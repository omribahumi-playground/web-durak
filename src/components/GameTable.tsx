import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  allAttacksDefended,
  canBeat,
  canDefenderTake,
  canPassAttackCard,
  canPlayAttackCard,
  canPlayerPassTurn,
  getEligibleAttackerIndices,
  getMaxTableAttacks,
  sortHand,
} from '../game/engine';
import { soundEngine } from '../game/sound';
import {
  BOT_DIFFICULTY_LABELS,
  Card,
  ChatMessage,
  ClientGameState,
  GameAction,
  PublicPlayerState,
  Suit,
  TablePair,
} from '../game/types';
import {
  IconBook,
  IconBot,
  IconChat,
  IconClose,
  IconCopy,
  IconDownload,
  IconEye,
  IconHand,
  IconMenu,
  IconPalette,
  IconPause,
  IconPlay,
  IconShield,
  IconSort,
  IconSoundOff,
  IconSoundOn,
  IconSword,
  IconTrophy,
  IconUser,
} from './Icons';
import type { TableTheme } from '../App';
import { deriveMatchAnalyticsMeta } from '../analytics';
import { computeWinRate, PlayerStats } from '../game/stats';
import { BotSpeed } from '../hooks/useDurakSession';
import { PlayingCard, SUIT_NAMES, SuitIcon } from './PlayingCard';
import { PopoverPanel, hidePopoverById } from './UiPopovers';

interface GameTableProps {
  role: 'host' | 'guest';
  roomCode: string;
  game: ClientGameState;
  playerStats?: PlayerStats;
  rttMs: number | null;
  soundEnabled: boolean;
  fourColorDeck: boolean;
  tableTheme: TableTheme;
  botSpeed: BotSpeed;
  botsPaused: boolean;
  chatMessages: ChatMessage[];
  onToggleSound: () => void;
  onToggleFourColorDeck: () => void;
  onSelectTheme: (theme: TableTheme) => void;
  onCycleTheme: () => void;
  onChangeBotSpeed: (speed: BotSpeed) => void;
  onToggleBotsPaused: () => void;
  onAction: (action: GameAction) => void;
  onSendChat: (text: string) => void;
  onPlayAgain: () => void;
  onReturnToLobby: () => void;
  onExportReplay?: () => void;
  onOpenRules: () => void;
  onLeave: () => void;
}

const QUICK_EMOTES = ['Nice move!', 'Taking it 😅', 'Clean defense!', 'Good game!'];
const BOT_SPEEDS: BotSpeed[] = [0.5, 1, 2, 4];

type SeatDirection = 'bottom' | 'top' | 'left' | 'right';

interface ExitingBoutSnapshot {
  id: number;
  pairs: TablePair[];
  outcome: 'discard' | 'take';
  targetDir: SeatDirection;
  trumpSuit: Suit;
}

interface ArenaCallout {
  id: number;
  text: string;
  tone: 'gold' | 'emerald' | 'crimson';
}

interface SeatPopup {
  id: number;
  text: string;
  tone: 'gold' | 'emerald' | 'crimson' | 'neutral';
}

interface FinalTrumpFlight {
  id: number;
  card: Card;
  targetDir: SeatDirection;
}

interface DragSession {
  card: Card;
  pointerType: string;
  startX: number;
  startY: number;
  currX: number;
  currY: number;
  isDragging: boolean;
  hoveredTargetIdx: number | null;
  targetCenter: { x: number; y: number } | null;
  overArena: boolean;
  validTargets: number[];
  canPass: boolean;
}

function getDirectionVector(dir: SeatDirection): React.CSSProperties {
  switch (dir) {
    case 'bottom':
      return {
        '--from-x': '0px',
        '--from-y': '110px',
        '--from-rot': '-6deg',
      } as React.CSSProperties;
    case 'top':
      return {
        '--from-x': '0px',
        '--from-y': '-110px',
        '--from-rot': '6deg',
      } as React.CSSProperties;
    case 'left':
      return {
        '--from-x': '-160px',
        '--from-y': '-18px',
        '--from-rot': '-14deg',
      } as React.CSSProperties;
    case 'right':
      return {
        '--from-x': '160px',
        '--from-y': '-18px',
        '--from-rot': '14deg',
      } as React.CSSProperties;
  }
}

const CONFETTI_PIECES = Array.from({ length: 18 }, (_, i) => i);

export const GameTable: React.FC<GameTableProps> = ({
  role,
  roomCode,
  game,
  playerStats,
  rttMs,
  soundEnabled,
  fourColorDeck,
  tableTheme,
  botSpeed,
  botsPaused,
  chatMessages,
  onToggleSound,
  onToggleFourColorDeck,
  onSelectTheme,
  onCycleTheme: _onCycleTheme,
  onChangeBotSpeed,
  onToggleBotsPaused,
  onAction,
  onSendChat,
  onPlayAgain,
  onReturnToLobby,
  onExportReplay,
  onOpenRules,
  onLeave,
}) => {
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const [sortMode, setSortMode] = useState<'suit' | 'rank'>('rank');
  const [chatOpen, setChatOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<'chat' | 'log'>('chat');
  const [copiedRoom, setCopiedRoom] = useState(false);
  const [showAllHands, setShowAllHands] = useState(true);
  const [chatInput, setChatInput] = useState('');
  const [hoveredHandIdx, setHoveredHandIdx] = useState<number | null>(null);
  const [dragSession, setDragSession] = useState<DragSession | null>(null);

  const rawMatchMenuId = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const matchMenuId = `match-menu-${rawMatchMenuId}`;

  // Motion & Choreography state (boolean pulse flags — never remount containers with key!)
  const [exitingBout, setExitingBout] = useState<ExitingBoutSnapshot | null>(null);
  const [callout, setCallout] = useState<ArenaCallout | null>(null);
  const [newHandCardIds, setNewHandCardIds] = useState<Set<string>>(() => new Set());
  const [isDeckPulsing, setIsDeckPulsing] = useState(false);
  const [isDiscardPulsing, setIsDiscardPulsing] = useState(false);
  const [isArenaShaking, setIsArenaShaking] = useState(false);
  const [isTrumpRevealing, setIsTrumpRevealing] = useState(false);
  const [finalTrumpFlight, setFinalTrumpFlight] = useState<FinalTrumpFlight | null>(null);
  const [seatPopups, setSeatPopups] = useState<Record<number, SeatPopup>>({});

  const arenaRef = useRef<HTMLElement | null>(null);
  const pairRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  const suppressClickRef = useRef(false);
  const prevGameRef = useRef<ClientGameState | null>(null);
  const prevHandIdsRef = useRef<Set<string>>(new Set());
  const attackOriginsRef = useRef<Map<string, SeatDirection>>(new Map());
  const defenseOriginsRef = useRef<Map<string, SeatDirection>>(new Map());
  const exitingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const calloutTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const newCardsTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const deckPulseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const discardPulseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const shakeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const trumpRevealTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const finalTrumpTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seatPopupTimersRef = useRef<Map<number, ReturnType<typeof setTimeout>>>(new Map());

  const myIndex = game.players.findIndex((p) => p.id === game.myPlayerId);
  const isSpectator = myIndex === -1;
  const bottomIndex = isSpectator ? 0 : myIndex;
  const me = game.players[bottomIndex];
  const isDefender = !isSpectator && myIndex === game.defenderIndex;
  const isMainAttacker = !isSpectator && myIndex === game.attackerIndex;

  const bottomCardsRaw = isSpectator
    ? showAllHands && game.revealedHands && me
      ? game.revealedHands[me.id] ?? []
      : []
    : game.myHand;

  const sortedHand = useMemo(
    () => sortHand(bottomCardsRaw, game.trumpSuit, sortMode),
    [bottomCardsRaw, game.trumpSuit, sortMode],
  );

  // Clear selection if selected card left hand
  const selectedCard = sortedHand.find((c) => c.id === selectedCardId) ?? null;

  const undefendedIndices = useMemo(() => {
    const out: number[] = [];
    game.table.forEach((pair, idx) => {
      if (!pair.defense) out.push(idx);
    });
    return out;
  }, [game.table]);

  // Arrange opponents clockwise starting after the bottom seat
  const opponents = useMemo(() => {
    const list: { player: PublicPlayerState; seatIdx: number; position: 'left' | 'top' | 'right' }[] = [];
    const total = game.players.length;
    if (bottomIndex === -1 || total === 0) return list;

    const ordered: { player: PublicPlayerState; seatIdx: number }[] = [];
    for (let offset = 1; offset < total; offset++) {
      const seatIdx = (bottomIndex + offset) % total;
      ordered.push({ player: game.players[seatIdx], seatIdx });
    }

    if (ordered.length === 1) {
      list.push({ ...ordered[0], position: 'top' });
    } else if (ordered.length === 2) {
      list.push({ ...ordered[0], position: 'left' });
      list.push({ ...ordered[1], position: 'right' });
    } else if (ordered.length === 3) {
      list.push({ ...ordered[0], position: 'left' });
      list.push({ ...ordered[1], position: 'top' });
      list.push({ ...ordered[2], position: 'right' });
    }
    return list;
  }, [bottomIndex, game.players]);

  const getSeatDirection = (seatIdx: number): SeatDirection => {
    if (seatIdx === bottomIndex) return 'bottom';
    const opp = opponents.find((o) => o.seatIdx === seatIdx);
    return opp?.position ?? 'top';
  };

  useEffect(() => {
    return () => {
      if (exitingTimerRef.current) clearTimeout(exitingTimerRef.current);
      if (calloutTimerRef.current) clearTimeout(calloutTimerRef.current);
      if (newCardsTimerRef.current) clearTimeout(newCardsTimerRef.current);
      if (deckPulseTimerRef.current) clearTimeout(deckPulseTimerRef.current);
      if (discardPulseTimerRef.current) clearTimeout(discardPulseTimerRef.current);
      if (shakeTimerRef.current) clearTimeout(shakeTimerRef.current);
      if (trumpRevealTimerRef.current) clearTimeout(trumpRevealTimerRef.current);
      if (finalTrumpTimerRef.current) clearTimeout(finalTrumpTimerRef.current);
      seatPopupTimersRef.current.forEach((t) => clearTimeout(t));
      seatPopupTimersRef.current.clear();
    };
  }, []);

  useEffect(() => {
    const prev = prevGameRef.current;
    const currentHandIds = new Set(bottomCardsRaw.map((c) => c.id));

    const triggerSeatPopup = (
      seatIdx: number,
      text: string,
      tone: SeatPopup['tone'],
      durationMs = 1150,
    ) => {
      const existing = seatPopupTimersRef.current.get(seatIdx);
      if (existing) clearTimeout(existing);
      setSeatPopups((p) => ({
        ...p,
        [seatIdx]: { id: Date.now() + Math.random(), text, tone },
      }));
      const timer = setTimeout(() => {
        setSeatPopups((p) => {
          const next = { ...p };
          delete next[seatIdx];
          return next;
        });
      }, durationMs);
      seatPopupTimersRef.current.set(seatIdx, timer);
    };

    if (!prev || prev.id !== game.id) {
      // Fresh deal or game reset
      if (exitingTimerRef.current) clearTimeout(exitingTimerRef.current);
      if (calloutTimerRef.current) clearTimeout(calloutTimerRef.current);
      if (newCardsTimerRef.current) clearTimeout(newCardsTimerRef.current);
      if (deckPulseTimerRef.current) clearTimeout(deckPulseTimerRef.current);
      if (discardPulseTimerRef.current) clearTimeout(discardPulseTimerRef.current);
      if (shakeTimerRef.current) clearTimeout(shakeTimerRef.current);
      if (trumpRevealTimerRef.current) clearTimeout(trumpRevealTimerRef.current);
      if (finalTrumpTimerRef.current) clearTimeout(finalTrumpTimerRef.current);
      seatPopupTimersRef.current.forEach((t) => clearTimeout(t));
      seatPopupTimersRef.current.clear();

      attackOriginsRef.current.clear();
      defenseOriginsRef.current.clear();
      setExitingBout(null);
      setCallout(null);
      setIsDeckPulsing(false);
      setIsDiscardPulsing(false);
      setIsArenaShaking(false);
      setFinalTrumpFlight(null);
      setSeatPopups({});
      setHoveredHandIdx(null);
      setDragSession(null);

      // Opening shuffle & trump reveal ceremony
      soundEngine.play('shuffle');
      setIsTrumpRevealing(true);
      trumpRevealTimerRef.current = setTimeout(() => setIsTrumpRevealing(false), 680);

      if (currentHandIds.size > 0) {
        setNewHandCardIds(new Set(currentHandIds));
        newCardsTimerRef.current = setTimeout(() => {
          setNewHandCardIds(new Set());
        }, 820);
      } else {
        setNewHandCardIds(new Set());
      }

      prevGameRef.current = game;
      prevHandIdsRef.current = currentHandIds;
      return;
    }

    const getDirForPlayer = (seatIdx: number): SeatDirection => {
      if (seatIdx === bottomIndex) return 'bottom';
      const total = game.players.length;
      const orderedCount = total - 1;
      const offset = (seatIdx - bottomIndex + total) % total;
      if (orderedCount === 1) return 'top';
      if (orderedCount === 2) return offset === 1 ? 'left' : 'right';
      if (orderedCount === 3) {
        if (offset === 1) return 'left';
        if (offset === 2) return 'top';
        return 'right';
      }
      return 'top';
    };

    const showCallout = (text: string, tone: ArenaCallout['tone'], durationMs = 1150) => {
      if (calloutTimerRef.current) clearTimeout(calloutTimerRef.current);
      setCallout({ id: Date.now() + Math.random(), text, tone });
      calloutTimerRef.current = setTimeout(() => setCallout(null), durationMs);
    };

    let trumpPlayed = false;
    let newDefensePlaced = false;

    // Detect new attack / throw-in / pass-attack cards
    if (game.table.length > prev.table.length) {
      const prevIds = new Set(prev.table.map((p) => p.attack.id));
      let actingSeat = prev.attackerIndex;
      for (let i = 0; i < game.players.length; i++) {
        const prevCount = prev.players[i]?.cardCount ?? 0;
        const currCount = game.players[i]?.cardCount ?? 0;
        if (currCount < prevCount) {
          actingSeat = i;
          break;
        }
      }
      const originDir = getDirForPlayer(actingSeat);
      for (const pair of game.table) {
        if (!prevIds.has(pair.attack.id)) {
          attackOriginsRef.current.set(pair.attack.id, originDir);
          if (pair.attack.suit === game.trumpSuit) trumpPlayed = true;
        }
      }

      if (prev.table.length > 0 && prev.defenderIndex !== game.defenderIndex) {
        showCallout('ATTACK PASSED!', 'gold', 1200);
        triggerSeatPopup(prev.defenderIndex, 'PASSED ATTACK', 'gold');
      }
    }

    // Detect new defense cards
    for (let i = 0; i < game.table.length; i++) {
      const currDef = game.table[i]?.defense;
      const prevDef = prev.table[i]?.defense;
      if (currDef && !prevDef) {
        defenseOriginsRef.current.set(currDef.id, getDirForPlayer(prev.defenderIndex));
        newDefensePlaced = true;
        if (currDef.suit === game.trumpSuit) trumpPlayed = true;
      }
    }

    if (trumpPlayed) {
      if (shakeTimerRef.current) clearTimeout(shakeTimerRef.current);
      setIsArenaShaking(false);
      requestAnimationFrame(() => setIsArenaShaking(true));
      shakeTimerRef.current = setTimeout(() => setIsArenaShaking(false), 320);
      soundEngine.haptic([12, 20, 12]);
    } else if (newDefensePlaced) {
      soundEngine.play('clash');
    }

    // Detect newly passed players & players finishing out
    for (let i = 0; i < game.players.length; i++) {
      const currP = game.players[i];
      const prevP = prev.players[i];
      if (!currP || !prevP) continue;

      if (!prevP.isOut && currP.isOut && currP.finishOrder) {
        triggerSeatPopup(i, `SAFE #${currP.finishOrder}!`, 'emerald', 1500);
      } else if (
        !prev.passedPlayerIds.includes(currP.id) &&
        game.passedPlayerIds.includes(currP.id)
      ) {
        triggerSeatPopup(i, 'PASSED', 'neutral', 950);
      }
    }

    // Detect bout resolution (table cleared)
    if (prev.table.length > 0 && game.table.length === 0) {
      const outcome: 'discard' | 'take' =
        game.discardCount > prev.discardCount ? 'discard' : 'take';
      const resolvedPairs = game.lastResolvedBout?.pairs ?? prev.table;
      const resolvedDefenderIdx = game.lastResolvedBout?.defenderIndex ?? prev.defenderIndex;
      const targetDir: SeatDirection =
        outcome === 'discard' ? 'right' : getDirForPlayer(resolvedDefenderIdx);
      const prevDefenderName = prev.players[resolvedDefenderIdx]?.name ?? 'Defender';
      const tableCardTotal = resolvedPairs.reduce(
        (acc, p) => acc + 1 + (p.defense ? 1 : 0),
        0,
      );

      if (exitingTimerRef.current) clearTimeout(exitingTimerRef.current);
      setExitingBout({
        id: game.version,
        pairs: resolvedPairs,
        outcome,
        targetDir,
        trumpSuit: prev.trumpSuit,
      });
      exitingTimerRef.current = setTimeout(() => {
        setExitingBout(null);
      }, outcome === 'discard' ? 1320 : 820);

      if (outcome === 'discard') {
        if (discardPulseTimerRef.current) clearTimeout(discardPulseTimerRef.current);
        setIsDiscardPulsing(false);
        requestAnimationFrame(() => setIsDiscardPulsing(true));
        discardPulseTimerRef.current = setTimeout(() => setIsDiscardPulsing(false), 440);
        showCallout('DEFENDED · BITO', 'emerald', 1550);
      } else {
        showCallout(`${prevDefenderName.toUpperCase()} TAKES`, 'crimson', 1200);
        triggerSeatPopup(resolvedDefenderIdx, `+${tableCardTotal} CARDS`, 'crimson', 1250);
        soundEngine.haptic([14, 24, 14]);
      }

      attackOriginsRef.current.clear();
      defenseOriginsRef.current.clear();
    }

    if (game.deckCount < prev.deckCount) {
      if (deckPulseTimerRef.current) clearTimeout(deckPulseTimerRef.current);
      setIsDeckPulsing(false);
      requestAnimationFrame(() => setIsDeckPulsing(true));
      deckPulseTimerRef.current = setTimeout(() => setIsDeckPulsing(false), 400);

      // Final Trump pickup & Endgame callout
      if (prev.deckCount > 0 && game.deckCount === 0) {
        let drawerIdx = prev.defenderIndex;
        const defenderTook =
          prev.table.length > 0 &&
          game.table.length === 0 &&
          game.discardCount === prev.discardCount;
        // Defender draws last unless defender took and had >=6 cards already or is out
        if (
          defenderTook ||
          game.players[drawerIdx]?.isOut ||
          (game.players[drawerIdx]?.cardCount ?? 0) === 0
        ) {
          for (let offset = game.players.length - 1; offset >= 0; offset--) {
            const idx = (prev.attackerIndex + offset) % game.players.length;
            const prevCount = prev.players[idx]?.cardCount ?? 0;
            const currCount = game.players[idx]?.cardCount ?? 0;
            if (currCount > prevCount && !(defenderTook && idx === prev.defenderIndex)) {
              drawerIdx = idx;
              break;
            }
          }
        }

        if (finalTrumpTimerRef.current) clearTimeout(finalTrumpTimerRef.current);
        setFinalTrumpFlight({
          id: Date.now(),
          card: prev.trumpCard,
          targetDir: getDirForPlayer(drawerIdx),
        });
        finalTrumpTimerRef.current = setTimeout(() => setFinalTrumpFlight(null), 750);
        triggerSeatPopup(drawerIdx, 'DREW TRUMP ★', 'gold', 1500);
        showCallout('DECK EMPTY · ENDGAME', 'gold', 1500);
        soundEngine.play('endgame');
      }
    }

    // Detect newly drawn cards entering player's hand
    const addedIds = new Set<string>();
    for (const id of currentHandIds) {
      if (!prevHandIdsRef.current.has(id)) {
        addedIds.add(id);
      }
    }
    if (addedIds.size > 0) {
      if (newCardsTimerRef.current) clearTimeout(newCardsTimerRef.current);
      setNewHandCardIds(addedIds);
      newCardsTimerRef.current = setTimeout(() => {
        setNewHandCardIds(new Set());
      }, 820);
    }

    prevGameRef.current = game;
    prevHandIdsRef.current = currentHandIds;
  }, [bottomCardsRaw, bottomIndex, game]);

  const engineAdapter = useMemo(
    () => ({
      ...game,
      players: game.players.map((p) => ({ ...p, hand: [] as Card[] })),
    }),
    [game],
  );

  const canTakeNow = myIndex !== -1 && canDefenderTake(engineAdapter, myIndex);
  const canPassTurnNow =
    myIndex !== -1 &&
    canPlayerPassTurn(engineAdapter, myIndex, game.myHand.length);

  const isCardPlayable = (card: Card): boolean => {
    if (game.phase !== 'playing' || myIndex === -1 || me?.isOut) return false;
    if (isDefender) {
      if (game.subPhase !== 'battle') return false;
      const canBeatAny = undefendedIndices.some((idx) =>
        canBeat(game.table[idx].attack, card, game.trumpSuit),
      );
      const canPass = canPassAttackCard(
        engineAdapter,
        myIndex,
        card,
        (idx) => game.players[idx].cardCount,
      );
      return canBeatAny || canPass;
    }
    return canPlayAttackCard(engineAdapter, myIndex, card);
  };

  const selectedCanPassAttack =
    selectedCard !== null &&
    isDefender &&
    canPassAttackCard(
      engineAdapter,
      myIndex,
      selectedCard,
      (idx) => game.players[idx].cardCount,
    );

  const validTargetsForSelected = useMemo(() => {
    if (!selectedCard || !isDefender || game.subPhase !== 'battle') return new Set<number>();
    const set = new Set<number>();
    undefendedIndices.forEach((idx) => {
      if (canBeat(game.table[idx].attack, selectedCard, game.trumpSuit)) {
        set.add(idx);
      }
    });
    return set;
  }, [game.subPhase, game.table, game.trumpSuit, isDefender, selectedCard, undefendedIndices]);

  const handleCardClick = (card: Card) => {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    if (!isCardPlayable(card) || myIndex === -1) return;

    // Attack / throw-in: single click plays immediately!
    if (!isDefender) {
      setSelectedCardId(null);
      soundEngine.haptic(8);
      onAction({ type: 'attack', playerId: game.myPlayerId, cardId: card.id });
      return;
    }

    // Defender logic
    const canPass = canPassAttackCard(
      engineAdapter,
      myIndex,
      card,
      (idx) => game.players[idx].cardCount,
    );
    const beatTargets = undefendedIndices.filter((idx) =>
      canBeat(game.table[idx].attack, card, game.trumpSuit),
    );

    // If card can ONLY pass (cannot beat any attack), pass immediately!
    if (canPass && beatTargets.length === 0) {
      setSelectedCardId(null);
      soundEngine.haptic(10);
      onAction({ type: 'pass_attack', playerId: game.myPlayerId, cardId: card.id });
      return;
    }

    // If card can beat exactly 1 target and cannot also pass, defend immediately!
    if (!canPass && beatTargets.length === 1) {
      setSelectedCardId(null);
      soundEngine.haptic(10);
      onAction({
        type: 'defend',
        playerId: game.myPlayerId,
        cardId: card.id,
        targetIndex: beatTargets[0],
      });
      return;
    }

    // Otherwise select the card so player picks which attack card to beat or clicks Pass Attack
    soundEngine.play('select');
    soundEngine.haptic(5);
    setSelectedCardId((prev) => (prev === card.id ? null : card.id));
  };

  const handleHandCardPointerDown = (
    card: Card,
    e: React.PointerEvent<HTMLButtonElement>,
  ) => {
    if (isSpectator || !isCardPlayable(card) || myIndex === -1) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    const validTargets = isDefender
      ? undefendedIndices.filter((idx) =>
          canBeat(game.table[idx].attack, card, game.trumpSuit),
        )
      : [];
    const canPass = isDefender
      ? canPassAttackCard(
          engineAdapter,
          myIndex,
          card,
          (idx) => game.players[idx].cardCount,
        )
      : false;

    setDragSession({
      card,
      pointerType: e.pointerType,
      startX: e.clientX,
      startY: e.clientY,
      currX: e.clientX,
      currY: e.clientY,
      isDragging: false,
      hoveredTargetIdx: null,
      targetCenter: null,
      overArena: false,
      validTargets,
      canPass,
    });
  };

  const isDragActive = Boolean(dragSession);
  useEffect(() => {
    if (!isDragActive) return;

    const handleMove = (e: PointerEvent) => {
      setDragSession((prev) => {
        if (!prev) return null;
        const dx = e.clientX - prev.startX;
        const dy = e.clientY - prev.startY;
        const dist = Math.hypot(dx, dy);

        // On touch, allow horizontal hand swiping without triggering drag-to-play
        if (!prev.isDragging && prev.pointerType === 'touch') {
          if (Math.abs(dx) > 14 && -dy < 14) {
            return null;
          }
          if (-dy < 22 || Math.abs(dy) <= Math.abs(dx) * 1.1) {
            return { ...prev, currX: e.clientX, currY: e.clientY };
          }
        } else if (!prev.isDragging && dist < 9) {
          return { ...prev, currX: e.clientX, currY: e.clientY };
        }

        if (!prev.isDragging) {
          setHoveredHandIdx(null);
        }

        let overArena = false;
        const arenaRect = arenaRef.current?.getBoundingClientRect();
        if (
          arenaRect &&
          e.clientX >= arenaRect.left &&
          e.clientX <= arenaRect.right &&
          e.clientY >= arenaRect.top &&
          e.clientY <= arenaRect.bottom
        ) {
          overArena = true;
        }

        let hoveredTargetIdx: number | null = null;
        let targetCenter: { x: number; y: number } | null = null;
        if (prev.validTargets.length > 0) {
          for (const idx of prev.validTargets) {
            const el = pairRefs.current.get(idx);
            if (!el) continue;
            const r = el.getBoundingClientRect();
            const pad = 12;
            if (
              e.clientX >= r.left - pad &&
              e.clientX <= r.right + pad &&
              e.clientY >= r.top - pad &&
              e.clientY <= r.bottom + pad
            ) {
              hoveredTargetIdx = idx;
              targetCenter = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
              break;
            }
          }
        }

        return {
          ...prev,
          currX: e.clientX,
          currY: e.clientY,
          isDragging: true,
          hoveredTargetIdx,
          targetCenter,
          overArena,
        };
      });
    };

    const handleUp = () => {
      setDragSession((prev) => {
        if (!prev) return null;
        if (prev.isDragging) {
          suppressClickRef.current = true;
          requestAnimationFrame(() => {
            suppressClickRef.current = false;
          });

          if (!isDefender) {
            if (prev.overArena || prev.currY < prev.startY - 72) {
              setSelectedCardId(null);
              soundEngine.haptic(10);
              onAction({
                type: 'attack',
                playerId: game.myPlayerId,
                cardId: prev.card.id,
              });
            }
          } else {
            if (prev.hoveredTargetIdx !== null) {
              setSelectedCardId(null);
              soundEngine.haptic(12);
              onAction({
                type: 'defend',
                playerId: game.myPlayerId,
                cardId: prev.card.id,
                targetIndex: prev.hoveredTargetIdx,
              });
            } else if (prev.overArena || prev.currY < prev.startY - 82) {
              if (prev.canPass && prev.validTargets.length === 0) {
                setSelectedCardId(null);
                soundEngine.haptic(10);
                onAction({
                  type: 'pass_attack',
                  playerId: game.myPlayerId,
                  cardId: prev.card.id,
                });
              } else if (!prev.canPass && prev.validTargets.length === 1) {
                setSelectedCardId(null);
                soundEngine.haptic(12);
                onAction({
                  type: 'defend',
                  playerId: game.myPlayerId,
                  cardId: prev.card.id,
                  targetIndex: prev.validTargets[0],
                });
              }
            }
          }
        }
        return null;
      });
    };

    window.addEventListener('pointermove', handleMove, { passive: true });
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
    };
  }, [game.myPlayerId, isDefender, isDragActive, onAction]);

  const handleTableAttackClick = (pairIndex: number) => {
    if (!isDefender || game.subPhase !== 'battle') return;
    if (game.table[pairIndex]?.defense !== null) return;

    if (selectedCard && validTargetsForSelected.has(pairIndex)) {
      onAction({
        type: 'defend',
        playerId: game.myPlayerId,
        cardId: selectedCard.id,
        targetIndex: pairIndex,
      });
      setSelectedCardId(null);
    }
  };

  // Precisely determine which seat(s) are currently expected to act!
  const activeTurnIndices = useMemo(() => {
    const set = new Set<number>();
    if (game.phase !== 'playing') return set;
    if (game.subPhase === 'initial_attack') {
      set.add(game.attackerIndex);
      return set;
    }
    if (game.subPhase === 'battle' && undefendedIndices.length > 0) {
      set.add(game.defenderIndex);
      return set;
    }
    // All attacks defended OR defender taking -> eligible attackers who haven't passed and still hold cards
    const eligible = getEligibleAttackerIndices(engineAdapter);
    for (const idx of eligible) {
      const p = game.players[idx];
      if (p && !p.isOut && p.cardCount > 0 && !game.passedPlayerIds.includes(p.id)) {
        set.add(idx);
      }
    }
    return set;
  }, [
    engineAdapter,
    game.attackerIndex,
    game.defenderIndex,
    game.passedPlayerIds,
    game.phase,
    game.players,
    game.subPhase,
    undefendedIndices.length,
  ]);

  const getRoleBadge = (seatIdx: number, player: PublicPlayerState) => {
    if (game.phase === 'finished') {
      if (game.durakId === player.id) {
        return { icon: null, text: 'DURAK', cls: 'role-durak' };
      }
      if (player.finishOrder) {
        return { icon: <IconTrophy size={12} />, text: `#${player.finishOrder}`, cls: 'role-winner' };
      }
    }
    if (player.isOut) {
      return { icon: <IconTrophy size={12} />, text: `Out #${player.finishOrder}`, cls: 'role-winner' };
    }
    if (seatIdx === game.defenderIndex) {
      return game.subPhase === 'taking'
        ? { icon: <IconHand size={12} />, text: 'Taking', cls: 'role-taking' }
        : { icon: <IconShield size={12} />, text: 'Defender', cls: 'role-defender' };
    }
    if (seatIdx === game.attackerIndex) {
      return { icon: <IconSword size={12} />, text: 'Attacker', cls: 'role-attacker' };
    }
    if (game.passedPlayerIds.includes(player.id)) {
      return { icon: null, text: 'Passed', cls: 'role-passed' };
    }
    return null;
  };

  const getTurnPrompt = (): string => {
    if (game.phase === 'finished') {
      return game.lastActionText;
    }
    if (isSpectator) {
      return botsPaused
        ? 'AI Battle Paused — press Resume to continue.'
        : game.lastActionText;
    }
    const attackerName = game.players[game.attackerIndex]?.name ?? 'Attacker';
    const defenderName = game.players[game.defenderIndex]?.name ?? 'Defender';

    if (game.subPhase === 'initial_attack') {
      return isMainAttacker
        ? 'Your turn to lead the attack — play any card from your hand.'
        : `Waiting for ${attackerName} to start the attack...`;
    }
    if (game.subPhase === 'taking') {
      if (isDefender) {
        return 'You called Take — waiting for attackers to throw in or finish...';
      }
      if (canPassTurnNow) {
        const hasThrowIn = sortedHand.some((c) => isCardPlayable(c));
        return hasThrowIn
          ? `${defenderName} is taking! Throw in matching ranks or click "Done".`
          : `${defenderName} is taking! No matching ranks to add — click "Done".`;
      }
      return `${defenderName} is taking the table...`;
    }
    // battle
    if (!allAttacksDefended(game)) {
      if (isDefender) {
        if (selectedCard) {
          return selectedCanPassAttack
            ? 'Click a glowing attack card to defend, or click "Pass Attack".'
            : 'Click a glowing attack card on the table to beat it.';
        }
        return 'Defend! Click a highlighted card in your hand to beat an attack, or Take.';
      }
      return `${defenderName} is defending...`;
    }
    // all attacks defended
    if (canPassTurnNow) {
      const hasThrowIn = sortedHand.some((c) => isCardPlayable(c));
      return hasThrowIn
        ? 'All defended! Throw in a matching rank or click "Discard (Pass)".'
        : 'All defended! Click "Discard (Pass)" to end the bout.';
    }
    return 'All attacks defended — waiting for attackers to pass...';
  };

  const maxAttacks = getMaxTableAttacks(game);
  const hasBots = game.players.some((p) => p.type === 'bot');
  const durakPlayer = game.players.find((p) => p.id === game.durakId);
  const moodClass =
    game.subPhase === 'taking'
      ? 'mood-taking'
      : game.subPhase === 'battle' && undefendedIndices.length > 0
        ? 'mood-def'
        : 'mood-atk';
  const isMyActiveTurn = !isSpectator && activeTurnIndices.has(bottomIndex);

  const handleCopyRoomCode = () => {
    void navigator.clipboard?.writeText(roomCode);
    setCopiedRoom(true);
    setTimeout(() => setCopiedRoom(false), 1800);
  };

  const handleChatSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim()) return;
    onSendChat(chatInput);
    setChatInput('');
  };

  return (
    <div
      className={`table-shell ${moodClass} ${
        game.deckCount === 0 && game.phase === 'playing' ? 'table-endgame' : ''
      }`}
    >
      <div className="table-atmosphere" aria-hidden="true">
        <span className="dust-mote mote-1" />
        <span className="dust-mote mote-2" />
        <span className="dust-mote mote-3" />
        <span className="dust-mote mote-4" />
        <span className="dust-mote mote-5" />
        <span className="dust-mote mote-6" />
      </div>

      {/* Top HUD — Clean 5-Item Single-Row Bar */}
      <header className="table-hud">
        <div className="hud-left">
          <span className="hud-brand">DURAK</span>
          <span className="hud-chip hud-bout-chip">#{game.boutNumber}</span>
          <span className={`hud-chip hud-trump hud-suit-${game.trumpSuit}`}>
            <SuitIcon suit={game.trumpSuit} className="hud-suit-svg" />
            <strong>{SUIT_NAMES[game.trumpSuit]}</strong>
          </span>
          <span className="hud-chip hud-desktop-only">
            {game.settings.deckSize}-Card · {game.settings.variant === 'passing' ? 'Passing' : 'Classic'}
          </span>
        </div>

        <div className="hud-right">
          <button
            type="button"
            className="btn btn-ghost btn-xs btn-icon-only"
            onClick={onToggleSound}
            title={soundEnabled ? 'Mute sound effects' : 'Enable sound effects'}
            aria-label={soundEnabled ? 'Mute sound effects' : 'Enable sound effects'}
          >
            {soundEnabled ? <IconSoundOn size={15} /> : <IconSoundOff size={15} />}
          </button>

          <button
            type="button"
            className={`btn btn-xs btn-icon-row ${chatOpen ? 'btn-gold' : 'btn-ghost'}`}
            onClick={() => {
              hidePopoverById(matchMenuId);
              setChatOpen((v) => !v);
            }}
            title="Table chat & play log"
            aria-label="Table chat and play log"
          >
            <IconChat size={14} />
            {chatMessages.length > 0 && <span>{chatMessages.length}</span>}
          </button>

          <div className="popover-anchor-wrap">
            <button
              type="button"
              className="btn btn-secondary btn-xs btn-icon-only"
              popoverTarget={matchMenuId}
              aria-label="Match menu"
              title="Match menu"
              onClick={() => setChatOpen(false)}
            >
              <IconMenu size={15} />
            </button>

            <PopoverPanel id={matchMenuId} label="Match options and settings" className="match-menu-popover">
              <div className="popover-head">
                <div className="match-menu-meta">
                  <button
                    type="button"
                    className="match-room-copy"
                    onClick={handleCopyRoomCode}
                    title="Copy room code"
                  >
                    <span>Room <strong>{roomCode}</strong></span>
                    <IconCopy size={12} />
                    {copiedRoom && <span className="copied-pill">Copied!</span>}
                  </button>
                  <span className="muted-tiny">
                    {game.settings.deckSize}-Card {game.settings.variant === 'passing' ? 'Passing' : 'Classic'}
                    {role === 'guest' && rttMs !== null ? ' · Online' : ''}
                  </span>
                </div>
                <button
                  type="button"
                  className="btn btn-ghost btn-xs btn-icon-only"
                  onClick={() => hidePopoverById(matchMenuId)}
                  aria-label="Close match menu"
                >
                  <IconClose size={13} />
                </button>
              </div>

              {role === 'host' && hasBots && !isSpectator && (
                <div className="popover-section">
                  <div className="popover-label">Computer AI Speed</div>
                  <div className="speed-pills full-width-pills" role="group" aria-label="AI speed">
                    {BOT_SPEEDS.map((spd) => (
                      <button
                        key={spd}
                        type="button"
                        className={`speed-pill ${botSpeed === spd ? 'active' : ''}`}
                        onClick={() => onChangeBotSpeed(spd)}
                      >
                        {spd}×
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="popover-section">
                <div className="popover-label">Parlor Felt Theme</div>
                <div className="segmented-control compact-theme-seg">
                  {(['emerald', 'navy', 'obsidian'] as const).map((th) => (
                    <button
                      key={th}
                      type="button"
                      className={`seg-btn ${tableTheme === th ? 'active' : ''}`}
                      onClick={() => onSelectTheme(th)}
                    >
                      <span className={`theme-swatch swatch-${th}`} aria-hidden="true" />
                      <span>{th === 'emerald' ? 'Emerald' : th === 'navy' ? 'Monte Carlo' : 'Obsidian'}</span>
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                className={`btn btn-sm btn-full popover-row-btn ${fourColorDeck ? 'btn-gold' : 'btn-secondary'}`}
                onClick={onToggleFourColorDeck}
              >
                <span className="btn-icon-row">
                  <IconPalette size={14} />
                  <span>4-Color Suits</span>
                </span>
                <span className="popover-pill-val">{fourColorDeck ? 'ON' : 'OFF'}</span>
              </button>

              <div className="match-menu-grid">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm btn-icon-row"
                  onClick={() => {
                    hidePopoverById(matchMenuId);
                    onOpenRules();
                  }}
                >
                  <IconBook size={14} />
                  <span>Rules</span>
                </button>
                {onExportReplay && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm btn-icon-row"
                    onClick={() => {
                      hidePopoverById(matchMenuId);
                      onExportReplay();
                    }}
                  >
                    <IconDownload size={14} />
                    <span>Replay</span>
                  </button>
                )}
                {role === 'host' && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => {
                      hidePopoverById(matchMenuId);
                      onReturnToLobby();
                    }}
                  >
                    Back to Lobby
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-danger-ghost btn-sm"
                  onClick={() => {
                    hidePopoverById(matchMenuId);
                    onLeave();
                  }}
                >
                  Leave Match
                </button>
              </div>
            </PopoverPanel>
          </div>
        </div>
      </header>

      {/* Main Felt Arena */}
      <main className={`felt-board players-${game.players.length}`}>
        {/* Compact mobile-only opponents + deck top bar (hidden on desktop) */}
        <div className={`mobile-top-strip ${isSpectator ? 'mobile-spectator' : ''}`}>
          <div className="mobile-opponents-row">
            {opponents.map(({ player, seatIdx }) => {
              const badge = getRoleBadge(seatIdx, player);
              const isActing = activeTurnIndices.has(seatIdx);
              const activeCls = isActing
                ? seatIdx === game.defenderIndex
                  ? 'seat-acting-def'
                  : 'seat-acting-atk'
                : '';
              const popup = seatPopups[seatIdx];
              return (
                <div key={`m-${player.id}`} className={`mobile-opp-pill ${activeCls}`}>
                  {popup && (
                    <span
                      key={popup.id}
                      className={`seat-popup seat-popup-mobile popup-${popup.tone}`}
                      role="status"
                    >
                      {popup.text}
                    </span>
                  )}
                  <div className="mobile-opp-line">
                    <span className="seat-type-icon">
                      {player.type === 'bot' ? <IconBot size={13} /> : <IconUser size={13} />}
                    </span>
                    <span className="mobile-opp-name">{player.name}</span>
                    {isActing && player.type === 'bot' && (
                      <span className="thinking-dots" aria-label="Thinking">
                        <i />
                        <i />
                        <i />
                      </span>
                    )}
                    <span className="opponent-count">{player.cardCount}</span>
                  </div>
                  <div className="mobile-opp-role-slot">
                    {badge && (
                      <span className={`role-pill role-pill-xs ${badge.cls}`}>
                        {badge.icon}
                        <span>{badge.text}</span>
                      </span>
                    )}
                  </div>
                  {isSpectator && showAllHands && game.revealedHands?.[player.id] && (
                    <div className="mobile-revealed-chips" aria-label={`${player.name}'s cards`}>
                      {sortHand(game.revealedHands[player.id], game.trumpSuit, sortMode).map((c) => (
                        <span
                          key={c.id}
                          className={`mini-card-chip hud-suit-${c.suit} ${
                            c.suit === game.trumpSuit ? 'mini-chip-trump' : ''
                          }`}
                        >
                          {c.rank <= 10 ? c.rank : ['J', 'Q', 'K', 'A'][c.rank - 11]}
                          <SuitIcon suit={c.suit} className="mini-chip-suit" />
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="mobile-deck-strip">
            <span className="mobile-deck-pill">
              Deck: <strong>{game.deckCount}</strong>
            </span>
            {game.deckCount > 0 && (
              <span className={`mobile-deck-pill mobile-trump-mini hud-suit-${game.trumpSuit}`}>
                <SuitIcon suit={game.trumpSuit} className="mobile-mini-suit-svg" />
                <strong>{game.trumpCard.rank <= 10 ? game.trumpCard.rank : ['J', 'Q', 'K', 'A'][game.trumpCard.rank - 11]}</strong>
              </span>
            )}
            <span className="mobile-deck-pill">
              Discard: <strong>{game.discardCount}</strong>
            </span>
          </div>
        </div>

        {/* Desktop Opponent seats */}
        {opponents.map(({ player, seatIdx, position }) => {
          const badge = getRoleBadge(seatIdx, player);
          const isActing = activeTurnIndices.has(seatIdx);
          const activeCls = isActing
            ? seatIdx === game.defenderIndex
              ? 'seat-acting-def'
              : 'seat-acting-atk'
            : '';
          const fanCount = Math.min(player.cardCount, 9);
          const popup = seatPopups[seatIdx];
          return (
            <div
              key={player.id}
              className={`opponent-seat opponent-${position} ${activeCls}`}
            >
              {popup && (
                <span
                  key={popup.id}
                  className={`seat-popup popup-${popup.tone}`}
                  role="status"
                >
                  {popup.text}
                </span>
              )}
              <div className="opponent-header">
                <span className="opponent-icon">
                  {player.type === 'bot' ? <IconBot size={15} /> : <IconUser size={15} />}
                </span>
                <span className="opponent-name">{player.name}</span>
                {player.type === 'bot' && player.botDifficulty && (
                  <span className={`tag tag-bot tag-bot-${player.botDifficulty}`}>
                    {BOT_DIFFICULTY_LABELS[player.botDifficulty]}
                  </span>
                )}
                <span className="opponent-count">{player.cardCount}</span>
              </div>
              <div className="opponent-role-row">
                {badge && (
                  <div className={`role-pill ${badge.cls}`}>
                    {badge.icon}
                    <span>{badge.text}</span>
                  </div>
                )}
                {isActing && player.type === 'bot' && (
                  <span className="thinking-dots" aria-label="Thinking">
                    <i />
                    <i />
                    <i />
                  </span>
                )}
              </div>
              {isSpectator && showAllHands && game.revealedHands?.[player.id] ? (
                <div className="opponent-revealed-fan" aria-label={`${player.name}'s revealed hand`}>
                  {sortHand(game.revealedHands[player.id], game.trumpSuit, sortMode).map((c) => (
                    <span
                      key={c.id}
                      className={`spec-mini-card hud-suit-${c.suit} ${
                        c.suit === game.trumpSuit ? 'spec-mini-trump' : ''
                      }`}
                    >
                      <span>{c.rank <= 10 ? c.rank : ['J', 'Q', 'K', 'A'][c.rank - 11]}</span>
                      <SuitIcon suit={c.suit} className="spec-mini-suit" />
                    </span>
                  ))}
                </div>
              ) : (
                <div className="opponent-fan" aria-label={`${player.cardCount} cards`}>
                  {Array.from({ length: fanCount }).map((_, idx) => {
                    const step = Math.min(11, 76 / Math.max(1, fanCount - 1));
                    return (
                      <PlayingCard
                        key={idx}
                        faceDown
                        size="xs"
                        className="fan-mini-card"
                        style={{
                          transform: `translateX(${(idx - (fanCount - 1) / 2) * step}px) rotate(${(idx - (fanCount - 1) / 2) * 3}deg)`,
                        }}
                      />
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}

        {/* Left Deck / Talon */}
        <aside className="deck-zone">
          <div className="zone-caption">Draw Pile</div>
          <div className={`talon-wrap ${isDeckPulsing ? 'talon-pulse' : ''}`}>
            {finalTrumpFlight && (
              <div
                key={finalTrumpFlight.id}
                className={`final-trump-flight fly-to-${finalTrumpFlight.targetDir}`}
                aria-hidden="true"
              >
                <PlayingCard
                  card={finalTrumpFlight.card}
                  isTrump
                  size="sm"
                />
              </div>
            )}
            {game.deckCount > 0 ? (
              <>
                <PlayingCard
                  card={game.trumpCard}
                  isTrump
                  size="sm"
                  className={`trump-peek-card ${isTrumpRevealing ? 'trump-reveal-in' : ''}`}
                  title={`Trump card: ${game.trumpCard.rank} of ${game.trumpSuit}`}
                />
                {game.deckCount > 1 && (
                  <div
                    className={`talon-stack ${
                      game.deckCount >= 14
                        ? 'stack-thick'
                        : game.deckCount >= 6
                          ? 'stack-med'
                          : 'stack-thin'
                    }`}
                  >
                    <PlayingCard faceDown size="sm" />
                    <span className="talon-count">{game.deckCount}</span>
                  </div>
                )}
                {game.deckCount === 1 && (
                  <span className="talon-count talon-count-last">1</span>
                )}
              </>
            ) : (
              <div className={`empty-talon hud-suit-${game.trumpSuit}`} title="Deck is empty">
                <SuitIcon suit={game.trumpSuit} className="empty-talon-svg" />
                <span className="empty-talon-label">{SUIT_NAMES[game.trumpSuit]}</span>
              </div>
            )}
          </div>
        </aside>

        {/* Right Side (Desktop Symmetry): Clean Discard Pile */}
        <aside className="side-right-zone">
          <div className="zone-caption">Discard ({game.discardCount})</div>
          <div
            className={`discard-visual ${isDiscardPulsing ? 'discard-absorb' : ''}`}
            title={`${game.discardCount} cards discarded`}
          >
            {game.discardCount > 0 ? (
              <div className="discard-stack">
                {game.discardCount >= 6 && (
                  <PlayingCard faceDown size="sm" className="discard-ghost discard-ghost-2" />
                )}
                {game.discardCount >= 2 && (
                  <PlayingCard faceDown size="sm" className="discard-ghost discard-ghost-1" />
                )}
                <PlayingCard faceDown size="sm" className="discard-top-card" />
                <span className="discard-count-badge">{game.discardCount}</span>
              </div>
            ) : (
              <div className="empty-discard-slot">
                <span>None</span>
              </div>
            )}
          </div>
        </aside>

        {/* Center Table Pairs */}
        <section
          ref={arenaRef}
          className={`battle-arena ${isArenaShaking ? 'arena-trump-impact' : ''} ${
            dragSession?.isDragging && dragSession.overArena ? 'arena-drop-ready' : ''
          }`}
          aria-label="Battle table"
        >
          <span className="arena-corner arena-corner-tl" aria-hidden="true" />
          <span className="arena-corner arena-corner-tr" aria-hidden="true" />
          <span className="arena-corner arena-corner-bl" aria-hidden="true" />
          <span className="arena-corner arena-corner-br" aria-hidden="true" />
          <div className={`arena-watermark hud-suit-${game.trumpSuit}`} aria-hidden="true">
            <SuitIcon suit={game.trumpSuit} className="arena-watermark-svg" />
          </div>

          {callout && (
            <div key={callout.id} className={`arena-callout callout-${callout.tone}`} role="status">
              {callout.text}
            </div>
          )}

          <div className="arena-stage">
            {exitingBout && game.table.length === 0 ? (
              <div
                key={`exit-${exitingBout.id}`}
                className={`table-pairs exiting-bout ${
                  exitingBout.outcome === 'discard'
                    ? 'sweep-discard'
                    : `sweep-take-${exitingBout.targetDir}`
                }`}
                aria-hidden="true"
              >
                {exitingBout.pairs.map((pair, idx) => (
                  <div key={`exit-${pair.attack.id}-${idx}`} className="table-pair table-pair-ghost">
                    <PlayingCard
                      card={pair.attack}
                      isTrump={pair.attack.suit === exitingBout.trumpSuit}
                      size="md"
                    />
                    {pair.defense && (
                      <div className="defense-overlay defense-overlay-ghost">
                        <PlayingCard
                          card={pair.defense}
                          isTrump={pair.defense.suit === exitingBout.trumpSuit}
                          size="md"
                        />
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ) : game.table.length === 0 ? (
              <div className="empty-arena-hint">
                <div className={`arena-emblem hud-suit-${game.trumpSuit}`}>
                  <SuitIcon suit={game.trumpSuit} className="arena-emblem-svg" />
                </div>
                <p>Bout #{game.boutNumber} · Trump: {SUIT_NAMES[game.trumpSuit]}</p>
              </div>
            ) : (
              <div className="table-pairs" data-pairs={game.table.length}>
                {game.table.map((pair, idx) => {
                  const isDraggingDefense = Boolean(
                    dragSession?.isDragging && isDefender && dragSession.validTargets.length > 0,
                  );
                  const isValidDragTarget =
                    isDraggingDefense && dragSession!.validTargets.includes(idx);
                  const isTargetable = validTargetsForSelected.has(idx) || isValidDragTarget;
                  const isPairDimmed =
                    (isDraggingDefense && !isValidDragTarget) ||
                    (selectedCard !== null &&
                      isDefender &&
                      validTargetsForSelected.size > 0 &&
                      !validTargetsForSelected.has(idx));
                  const attackDir =
                    attackOriginsRef.current.get(pair.attack.id) ??
                    getSeatDirection(game.attackerIndex);
                  const defenseDir = pair.defense
                    ? defenseOriginsRef.current.get(pair.defense.id) ??
                      getSeatDirection(game.defenderIndex)
                    : null;
                  const attackIsTrump = pair.attack.suit === game.trumpSuit;
                  const defenseIsTrump = pair.defense?.suit === game.trumpSuit;

                  return (
                    <div
                      key={`${pair.attack.id}-${idx}`}
                      ref={(el) => {
                        if (el) pairRefs.current.set(idx, el);
                        else pairRefs.current.delete(idx);
                      }}
                      className={`table-pair ${
                        dragSession?.hoveredTargetIdx === idx ? 'pair-snap-target' : ''
                      }`}
                      style={getDirectionVector(attackDir)}
                    >
                      <span
                        className={`card-impact-ring ${attackIsTrump ? 'impact-trump' : ''}`}
                        aria-hidden="true"
                      />
                      <PlayingCard
                        card={pair.attack}
                        isTrump={attackIsTrump}
                        highlightTarget={isTargetable}
                        isDimmed={isPairDimmed}
                        size="md"
                        onClick={
                          validTargetsForSelected.has(idx)
                            ? () => handleTableAttackClick(idx)
                            : undefined
                        }
                      />
                      {pair.defense && defenseDir && (
                        <div
                          className="defense-overlay"
                          style={getDirectionVector(defenseDir)}
                        >
                          <span
                            className={`card-impact-ring ${defenseIsTrump ? 'impact-trump' : ''}`}
                            aria-hidden="true"
                          />
                          <span
                            className={`clash-sparks ${defenseIsTrump ? 'clash-trump' : ''}`}
                            aria-hidden="true"
                          >
                            <i />
                            <i />
                            <i />
                            <i />
                            <i />
                            <i />
                          </span>
                          <PlayingCard
                            card={pair.defense}
                            isTrump={defenseIsTrump}
                            size="md"
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="arena-meta">
            <span className="arena-last-text">{game.lastActionText}</span>
            <span className="arena-cap">
              Table {game.table.length}/{maxAttacks}
            </span>
          </div>
        </section>

        {/* Bottom Player Dock */}
        <section
          className={`player-dock ${
            activeTurnIndices.has(bottomIndex)
              ? bottomIndex === game.defenderIndex
                ? 'dock-acting-def'
                : 'dock-acting-atk'
              : ''
          }`}
        >
          {seatPopups[bottomIndex] && (
            <span
              key={seatPopups[bottomIndex].id}
              className={`seat-popup seat-popup-dock popup-${seatPopups[bottomIndex].tone}`}
              role="status"
            >
              {seatPopups[bottomIndex].text}
            </span>
          )}
          <div className="prompt-strip">
            <div className="prompt-text">{getTurnPrompt()}</div>
            <div className="action-buttons">
              {isSpectator && (
                <>
                  <button
                    type="button"
                    className={`btn btn-xs btn-icon-row ${botsPaused ? 'btn-gold' : 'btn-secondary'}`}
                    onClick={onToggleBotsPaused}
                  >
                    {botsPaused ? <IconPlay size={12} /> : <IconPause size={12} />}
                    <span>{botsPaused ? 'Resume' : 'Pause'}</span>
                  </button>
                  <div className="speed-pills" role="group" aria-label="AI playback speed">
                    {BOT_SPEEDS.map((spd) => (
                      <button
                        key={spd}
                        type="button"
                        className={`speed-pill ${botSpeed === spd ? 'active' : ''}`}
                        onClick={() => onChangeBotSpeed(spd)}
                      >
                        {spd}×
                      </button>
                    ))}
                  </div>
                  {game.revealedHands && (
                    <button
                      type="button"
                      className={`btn btn-xs btn-icon-row ${showAllHands ? 'btn-primary' : 'btn-ghost'}`}
                      onClick={() => setShowAllHands((v) => !v)}
                    >
                      <IconEye size={13} />
                      <span>{showAllHands ? 'Hands: Open' : 'Hands: Hidden'}</span>
                    </button>
                  )}
                </>
              )}

              {selectedCard && selectedCanPassAttack && (
                <button
                  type="button"
                  className="btn btn-gold btn-sm btn-action-pulse"
                  onClick={() => {
                    onAction({
                      type: 'pass_attack',
                      playerId: game.myPlayerId,
                      cardId: selectedCard.id,
                    });
                    setSelectedCardId(null);
                  }}
                >
                  Pass Attack
                </button>
              )}

              {canTakeNow && (
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  onClick={() => {
                    setSelectedCardId(null);
                    onAction({ type: 'take', playerId: game.myPlayerId });
                  }}
                >
                  Take Cards
                </button>
              )}

              {canPassTurnNow && (
                <button
                  type="button"
                  className="btn btn-primary btn-sm btn-action-pulse"
                  onClick={() => {
                    setSelectedCardId(null);
                    onAction({ type: 'pass_turn', playerId: game.myPlayerId });
                  }}
                >
                  {game.subPhase === 'taking' ? 'Done Throwing In' : 'Discard (Pass)'}
                </button>
              )}
            </div>
          </div>

          <div className="my-info-bar">
            <div className="my-identity">
              {isSpectator && (
                <span className="tag tag-gold">Spectating</span>
              )}
              <strong>{me?.name ?? 'You'}</strong>
              {isSpectator && me?.botDifficulty && (
                <span className={`tag tag-bot tag-bot-${me.botDifficulty}`}>
                  {BOT_DIFFICULTY_LABELS[me.botDifficulty]}
                </span>
              )}
              <span className="muted-tiny">({me?.cardCount ?? sortedHand.length} cards)</span>
              {me && (() => {
                const badge = getRoleBadge(bottomIndex, me);
                return badge ? (
                  <span className={`role-pill ${badge.cls}`}>
                    {badge.icon}
                    <span>{badge.text}</span>
                  </span>
                ) : null;
              })()}
              {isSpectator && activeTurnIndices.has(bottomIndex) && !botsPaused && (
                <span className="thinking-dots" aria-label="Thinking">
                  <i />
                  <i />
                  <i />
                </span>
              )}
            </div>

            <button
              type="button"
              className="btn btn-ghost btn-xs btn-icon-row"
              onClick={() => setSortMode((m) => (m === 'suit' ? 'rank' : 'suit'))}
            >
              <IconSort size={13} />
              <span>{sortMode === 'suit' ? 'By Suit' : 'By Rank'}</span>
            </button>
          </div>

          <div
            className={`hand-tray ${sortedHand.length >= 11 ? 'hand-tray-dense' : ''} ${sortedHand.length >= 16 ? 'hand-tray-ultra' : ''}`.trim()}
            style={
              {
                '--hand-overlap':
                  sortedHand.length > 10
                    ? '-30px'
                    : sortedHand.length > 8
                      ? '-20px'
                      : sortedHand.length > 6
                        ? '-10px'
                        : '0px',
                '--mobile-hand-overlap':
                  sortedHand.length >= 10
                    ? '-28px'
                    : sortedHand.length >= 9
                      ? '-24px'
                      : sortedHand.length >= 8
                        ? '-19px'
                        : sortedHand.length >= 7
                          ? '-13px'
                          : sortedHand.length >= 6
                            ? '-4px'
                            : '2px',
              } as React.CSSProperties
            }
          >
            {isSpectator && !showAllHands ? (
              Array.from({ length: Math.min(me?.cardCount ?? 0, 10) }).map((_, idx) => (
                <PlayingCard
                  key={`spec-back-${idx}`}
                  faceDown
                  size="lg"
                  className="hand-card"
                />
              ))
            ) : sortedHand.length === 0 ? (
              <div className="empty-hand-msg">
                {me?.isOut
                  ? isSpectator
                    ? `${me.name} emptied their hand!`
                    : 'You emptied your hand — safe from being the Durak!'
                  : 'No cards in hand.'}
              </div>
            ) : (
              sortedHand.map((card, idx) => {
                const playable = !isSpectator && isCardPlayable(card);
                const total = sortedHand.length;
                const mid = (total - 1) / 2;
                const offset = idx - mid;
                const maxStepAngle = total <= 1 ? 0 : Math.min(2.6, 11 / Math.max(1, mid));
                const fanAngle = offset * maxStepAngle;
                const normDist = mid > 0 ? Math.abs(offset) / mid : 0;
                const fanY = Math.round(normDist * normDist * 13);
                const isNew = newHandCardIds.has(card.id);
                const isCardDragging = Boolean(
                  dragSession?.isDragging && dragSession.card.id === card.id,
                );
                let neighborShiftPx = 0;
                if (hoveredHandIdx !== null && !dragSession?.isDragging) {
                  const d = idx - hoveredHandIdx;
                  if (d === -1) neighborShiftPx = -12;
                  else if (d === 1) neighborShiftPx = 12;
                  else if (d === -2) neighborShiftPx = -4;
                  else if (d === 2) neighborShiftPx = 4;
                }

                return (
                  <PlayingCard
                    key={card.id}
                    card={card}
                    isTrump={card.suit === game.trumpSuit}
                    selected={!isSpectator && selectedCardId === card.id}
                    playable={playable}
                    disabled={!isSpectator && !playable}
                    isDragging={isCardDragging}
                    isDimmed={isMyActiveTurn && !playable}
                    neighborShiftPx={neighborShiftPx}
                    interactiveTilt={!isSpectator}
                    isNew={isNew}
                    dealDelayMs={isNew ? Math.min(idx * 65, 390) : undefined}
                    fanStyle={
                      {
                        '--fan-angle': `${fanAngle.toFixed(2)}deg`,
                        '--fan-y': `${fanY}px`,
                      } as React.CSSProperties
                    }
                    size="lg"
                    className="hand-card"
                    onClick={isSpectator ? undefined : () => handleCardClick(card)}
                    onPointerDown={
                      playable ? (e) => handleHandCardPointerDown(card, e) : undefined
                    }
                    onPointerEnter={
                      !isSpectator
                        ? (e) => {
                            if (e.pointerType !== 'touch') {
                              setHoveredHandIdx(idx);
                              if (playable) soundEngine.play('hover');
                            }
                          }
                        : undefined
                    }
                    onPointerLeave={
                      !isSpectator
                        ? () => setHoveredHandIdx((prev) => (prev === idx ? null : prev))
                        : undefined
                    }
                  />
                );
              })
            )}
          </div>
        </section>
      </main>

      {/* Drag-to-Play Ghost Card & SVG Bezier Targeting Arrow */}
      {dragSession?.isDragging && (() => {
        const showTargetingArrow = isDefender && dragSession.validTargets.length > 0;
        if (showTargetingArrow) {
          const sx = dragSession.startX;
          const sy = dragSession.startY;
          const ex = dragSession.targetCenter ? dragSession.targetCenter.x : dragSession.currX;
          const ey = dragSession.targetCenter ? dragSession.targetCenter.y : dragSession.currY;
          const cx = (sx + ex) / 2;
          const cy = Math.min(sy, ey) - Math.min(120, Math.abs(ex - sx) * 0.25 + 64);
          const snapped = dragSession.hoveredTargetIdx !== null;
          return (
            <svg className="targeting-arc-overlay" aria-hidden="true">
              <defs>
                <marker
                  id="durak-arrow-head"
                  markerWidth="10"
                  markerHeight="10"
                  refX="7"
                  refY="5"
                  orient="auto"
                >
                  <path
                    d="M1 1.5 L8.5 5 L1 8.5 Z"
                    fill={snapped ? '#3be095' : '#f6d886'}
                  />
                </marker>
              </defs>
              <path
                d={`M ${sx} ${sy} Q ${cx} ${cy} ${ex} ${ey}`}
                className={`targeting-arc-path ${snapped ? 'arc-snapped' : ''}`}
                markerEnd="url(#durak-arrow-head)"
              />
              <circle
                cx={ex}
                cy={ey}
                r={snapped ? 18 : 11}
                className={`targeting-reticle ${snapped ? 'reticle-snapped' : ''}`}
              />
            </svg>
          );
        }

        const velRot = Math.max(-14, Math.min(14, (dragSession.currX - dragSession.startX) * 0.08));
        return (
          <div
            className="drag-card-ghost"
            style={{
              left: dragSession.currX,
              top: dragSession.currY,
              transform: `translate(-50%, -62%) rotate(${velRot.toFixed(1)}deg) scale(1.08)`,
            }}
            aria-hidden="true"
          >
            <PlayingCard
              card={dragSession.card}
              isTrump={dragSession.card.suit === game.trumpSuit}
              size="lg"
            />
          </div>
        );
      })()}

      {/* Collapsible Chat & Play Log Drawer */}
      {chatOpen && (
        <aside className="chat-drawer">
          <div className="drawer-head">
            <div className="segmented-control drawer-tabs" role="tablist" aria-label="Drawer tabs">
              <button
                type="button"
                role="tab"
                aria-selected={drawerTab === 'chat'}
                className={`seg-btn ${drawerTab === 'chat' ? 'active' : ''}`}
                onClick={() => setDrawerTab('chat')}
              >
                Chat
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={drawerTab === 'log'}
                className={`seg-btn ${drawerTab === 'log' ? 'active' : ''}`}
                onClick={() => setDrawerTab('log')}
              >
                Play Log
              </button>
            </div>
            <button
              type="button"
              className="btn btn-ghost btn-xs btn-icon-only"
              aria-label="Close drawer"
              onClick={() => setChatOpen(false)}
            >
              <IconClose size={14} />
            </button>
          </div>

          {drawerTab === 'chat' ? (
            <>
              <div className="chat-feed">
                {chatMessages.length === 0 ? (
                  <p className="muted-tiny">No messages yet — send a quick emote below.</p>
                ) : (
                  chatMessages.map((m) => (
                    <div key={m.id} className={`chat-line ${m.isSystem ? 'chat-system' : ''}`}>
                      {!m.isSystem && <strong>{m.senderName}: </strong>}
                      <span>{m.text}</span>
                    </div>
                  ))
                )}
              </div>
              <div className="quick-emotes">
                {QUICK_EMOTES.map((q) => (
                  <button
                    key={q}
                    type="button"
                    className="emote-chip"
                    onClick={() => onSendChat(q)}
                  >
                    {q}
                  </button>
                ))}
              </div>
              <form className="chat-form" onSubmit={handleChatSubmit}>
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Message table..."
                  maxLength={220}
                />
                <button type="submit" className="btn btn-secondary btn-sm">
                  Send
                </button>
              </form>
            </>
          ) : (
            <div className="chat-feed drawer-log-feed">
              {game.actionLog.length === 0 ? (
                <p className="muted-tiny">No plays recorded yet.</p>
              ) : (
                game.actionLog.map((entry) => (
                  <div key={entry.id} className="chat-line drawer-log-line">
                    {entry.text}
                  </div>
                ))
              )}
            </div>
          )}
        </aside>
      )}

      {/* Game Over Overlay */}
      {game.phase === 'finished' && (() => {
        const isLocalDurak = !game.isDraw && !isSpectator && game.durakId === game.myPlayerId;
        const showCelebration = game.isDraw || !isLocalDurak;
        return (
          <div className="modal-backdrop">
            {showCelebration && (
              <div className="confetti-burst" aria-hidden="true">
                {CONFETTI_PIECES.map((i) => (
                  <span
                    key={i}
                    className={`confetti-piece confetti-c-${i % 4}`}
                    style={
                      {
                        '--cx': `${((i * 37) % 94) + 3}%`,
                        '--cdelay': `${((i * 73) % 900)}ms`,
                        '--cdur': `${1900 + ((i * 193) % 1100)}ms`,
                        '--crot': `${(i * 67) % 360}deg`,
                      } as React.CSSProperties
                    }
                  />
                ))}
              </div>
            )}
            <div className={`modal-card gameover-card ${isLocalDurak ? 'gameover-durak' : 'gameover-victory'}`}>
              <div className="gameover-crest-wrap">
                {showCelebration && <span className="gameover-sunburst" aria-hidden="true" />}
                <div className="gameover-emblem">
                  {game.isDraw ? (
                    <SuitIcon suit={game.trumpSuit} className="gameover-emblem-svg" />
                  ) : isLocalDurak ? (
                    <svg className="gameover-emblem-svg" viewBox="0 0 48 48" fill="none" aria-hidden="true">
                      <path
                        d="M10 34 L8 18 L17 24 L24 10 L31 24 L40 18 L38 34 Z"
                        fill="rgba(201,54,60,0.35)"
                        stroke="currentColor"
                        strokeWidth="2.4"
                        strokeLinejoin="round"
                      />
                      <circle cx="8" cy="15" r="2.6" fill="currentColor" />
                      <circle cx="24" cy="7.5" r="2.8" fill="currentColor" />
                      <circle cx="40" cy="15" r="2.6" fill="currentColor" />
                      <rect x="10" y="36" width="28" height="4" rx="2" fill="currentColor" />
                    </svg>
                  ) : (
                    <IconTrophy size={42} />
                  )}
                </div>
              </div>

              <h2>
                {game.isDraw
                  ? 'It’s a Draw!'
                  : `${durakPlayer?.name ?? 'Someone'} is the Durak!`}
              </h2>
              <p className="muted">
                {game.isDraw
                  ? 'Everyone cleared their hand on the final bout.'
                  : isSpectator
                    ? 'AI battle complete! Deal again or tweak bot difficulties in the lobby.'
                    : isLocalDurak
                      ? 'You were the last player holding cards — better luck next deal!'
                      : 'Well played! You escaped being the Durak.'}
              </p>

              <div className="standings-list">
                {game.winnerIds.map((wid, i) => {
                  const p = game.players.find((pl) => pl.id === wid);
                  return (
                    <div
                      key={wid}
                      className="standing-row"
                      style={{ animationDelay: `${i * 75}ms` }}
                    >
                      <span className="standing-rank">
                        <IconTrophy size={14} /> #{i + 1}
                      </span>
                      <strong>{p?.name}</strong>
                      <span className="muted-tiny">Winner</span>
                    </div>
                  );
                })}
                {durakPlayer && (
                  <div
                    className="standing-row standing-durak"
                    style={{ animationDelay: `${game.winnerIds.length * 75}ms` }}
                  >
                    <span className="standing-rank">
                      <SuitIcon suit={game.trumpSuit} className="standing-suit-svg" /> Last
                    </span>
                    <strong>{durakPlayer.name}</strong>
                    <span className="muted-tiny">Durak ({durakPlayer.cardCount} left)</span>
                  </div>
                )}
              </div>

              <div className="gameover-stats">
                <span>Bouts: {game.boutNumber}</span>
                <span>Discarded: {game.discardCount}</span>
              </div>

              {playerStats && (() => {
                const meta = deriveMatchAnalyticsMeta(game, false);
                if (meta.mode !== 'solo' || meta.ai_difficulty === 'none') return null;
                const bucket = playerStats.byDifficulty[meta.ai_difficulty];
                const rate = computeWinRate(bucket);
                if (!bucket || rate === null) return null;
                const diffLabel =
                  meta.ai_difficulty === 'mixed'
                    ? 'Mixed AI'
                    : `${BOT_DIFFICULTY_LABELS[meta.ai_difficulty]} AI`;
                return (
                  <div className="gameover-ai-record">
                    Record vs {diffLabel}: <strong>{rate}%</strong> ({bucket.wins}W–{bucket.losses}L)
                  </div>
                );
              })()}

              <div className="modal-actions">
                {role === 'host' ? (
                  <>
                    <button type="button" className="btn btn-gold" onClick={onPlayAgain}>
                      Deal Again
                    </button>
                    {onExportReplay && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-icon-row"
                        onClick={onExportReplay}
                      >
                        <IconDownload size={15} />
                        <span>Export Replay</span>
                      </button>
                    )}
                    <button type="button" className="btn btn-secondary" onClick={onReturnToLobby}>
                      Back to Lobby
                    </button>
                  </>
                ) : (
                  <p className="muted-small">Waiting for host to deal again or return to lobby...</p>
                )}
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
