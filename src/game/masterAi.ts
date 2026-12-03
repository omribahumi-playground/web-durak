import {
  applyGameAction,
  canBeat,
  canDefenderTake,
  canPassAttackCard,
  canPlayAttackCard,
  canPlayerPassTurn,
  createDeck,
  getEligibleAttackerIndices,
  getMaxTableAttacks,
  getNextActivePlayerIndex,
  getPrevActivePlayerIndex,
  getTableRanks,
} from './engine';
import { pickHeuristicActionForPlayer } from './ai';
import { DEFAULT_MASTER_WEIGHTS, MasterEvalWeights } from './masterWeights';
import { Card, GameAction, GameState, PlayerState, Rank, Suit, SUIT_SYMBOLS } from './types';

function seededRng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function shuffleInPlace<T>(arr: T[], rng: () => number): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

interface NegativeSuitHint {
  playerId: string;
  suit: Suit;
  minRank: number;
}

interface MasterBelief {
  masterId: string;
  masterIndex: number;
  liveExternalCards: Card[];
  unseenPool: Card[];
  knownByPlayer: Record<string, Card[]>;
  liveRankCounts: Map<number, number>;
  liveTrumpsCount: number;
  negativeHints: NegativeSuitHint[];
}

const CHAR_TO_RANK: Record<string, Rank> = {
  '2': 2,
  '3': 3,
  '4': 4,
  '5': 5,
  '6': 6,
  '7': 7,
  '8': 8,
  '9': 9,
  '10': 10,
  J: 11,
  Q: 12,
  K: 13,
  A: 14,
};

const SYMBOL_TO_SUIT: Record<string, Suit> = {
  [SUIT_SYMBOLS.spades]: 'spades',
  [SUIT_SYMBOLS.hearts]: 'hearts',
  [SUIT_SYMBOLS.diamonds]: 'diamonds',
  [SUIT_SYMBOLS.clubs]: 'clubs',
};

function parseCardToken(rankStr: string, suitChar: string): Card | null {
  const rank = CHAR_TO_RANK[rankStr];
  const suit = SYMBOL_TO_SUIT[suitChar];
  if (!rank || !suit) return null;
  return { id: `${suit}-${rank}`, suit, rank };
}

/**
 * Extracts public-only deductions from the action log:
 * 1) Bout-1 lowest trump reveal (who holds the lowest dealt trump).
 * 2) Recent failed defenses (player took when facing a non-trump attack of suit S, rank R).
 */
function extractPublicLogSignals(
  state: GameState,
  masterId: string,
): { openingTrumpReveal?: { playerId: string; card: Card }; negativeHints: NegativeSuitHint[] } {
  let openingTrumpReveal: { playerId: string; card: Card } | undefined;
  const negativeHints: NegativeSuitHint[] = [];
  const log = state.actionLog ?? [];

  if (log.length > 0) {
    const first = log[0].text;
    const match = first.match(/^(.+) holds lowest trump \((10|[2-9JQKA])([♠♥♦♣])\) and attacks first!$/);
    if (match) {
      const player = state.players.find((p) => p.name === match[1]);
      const card = parseCardToken(match[2], match[3]);
      if (player && player.id !== masterId && card) {
        openingTrumpReveal = { playerId: player.id, card };
      }
    }
  }

  // Scan recent log entries for players who chose to take after failing to beat a non-trump card
  let lastAttackCard: Card | null = null;
  for (let i = Math.max(0, log.length - 12); i < log.length; i++) {
    const txt = log[i].text;
    const atkMatch = txt.match(/(?:attacks with|throws in) (10|[2-9JQKA])([♠♥♦♣])\.$/);
    if (atkMatch) {
      lastAttackCard = parseCardToken(atkMatch[1], atkMatch[2]);
      continue;
    }
    const takeMatch = txt.match(/^(.+) chose to take the cards\./);
    if (takeMatch && lastAttackCard && lastAttackCard.suit !== state.trumpSuit) {
      const taker = state.players.find((p) => p.name === takeMatch[1]);
      if (taker && taker.id !== masterId) {
        negativeHints.push({
          playerId: taker.id,
          suit: lastAttackCard.suit,
          minRank: lastAttackCard.rank,
        });
      }
      lastAttackCard = null;
      continue;
    }
    if (txt.startsWith('Defended!')) {
      lastAttackCard = null;
    }
  }

  return { openingTrumpReveal, negativeHints };
}

/**
 * Builds a strictly fair belief state using ONLY publicly observable info:
 * - Master's own hand
 * - Cards on the table
 * - Cards visibly discarded on past bouts (state.discardedCards)
 * - Cards visibly picked up by opponents on Take or drawn as last face-up trump (state.knownOpponentCards)
 * - Public Bout-1 lowest-trump announcement & take-log negative hints (when parseLog=true)
 * - The face-up bottom trump card when deck.length > 0
 * Never inspects state.deck or opponents' private hands.
 */
function buildMasterBelief(
  state: GameState,
  masterIndex: number,
  parseLog = true,
): MasterBelief {
  const master = state.players[masterIndex];
  const fullDeck = createDeck(state.settings.deckSize ?? 36);

  const accountedIds = new Set<string>();
  for (const c of master.hand) accountedIds.add(c.id);
  for (const p of state.table) {
    accountedIds.add(p.attack.id);
    if (p.defense) accountedIds.add(p.defense.id);
  }
  for (const c of state.discardedCards ?? []) {
    accountedIds.add(c.id);
  }

  const trumpInDeck = state.deck.length > 0 && !accountedIds.has(state.trumpCard.id);
  if (trumpInDeck) {
    accountedIds.add(state.trumpCard.id);
  }

  const knownByPlayer: Record<string, Card[]> = {};
  for (const p of state.players) {
    if (p.id === master.id || p.isOut) {
      knownByPlayer[p.id] = [];
      continue;
    }
    const rawKnown = state.knownOpponentCards?.[p.id] ?? [];
    const validKnown: Card[] = [];
    for (const c of rawKnown) {
      if (!accountedIds.has(c.id) && validKnown.length < p.hand.length) {
        validKnown.push(c);
        accountedIds.add(c.id);
      }
    }
    knownByPlayer[p.id] = validKnown;
  }

  let negativeHints: NegativeSuitHint[] = [];
  if (parseLog) {
    const signals = extractPublicLogSignals(state, master.id);
    negativeHints = signals.negativeHints;
    if (signals.openingTrumpReveal) {
      const { playerId, card } = signals.openingTrumpReveal;
      const owner = state.players.find((p) => p.id === playerId);
      if (
        owner &&
        !owner.isOut &&
        !accountedIds.has(card.id) &&
        (knownByPlayer[playerId]?.length ?? 0) < owner.hand.length
      ) {
        knownByPlayer[playerId] = [...(knownByPlayer[playerId] ?? []), card];
        accountedIds.add(card.id);
      }
    }
  }

  const unseenPool = fullDeck.filter((c) => !accountedIds.has(c.id));
  const liveExternalCards: Card[] = [
    ...unseenPool,
    ...(trumpInDeck ? [state.trumpCard] : []),
    ...Object.values(knownByPlayer).flat(),
  ];

  const liveRankCounts = new Map<number, number>();
  let liveTrumpsCount = 0;
  for (const c of liveExternalCards) {
    liveRankCounts.set(c.rank, (liveRankCounts.get(c.rank) ?? 0) + 1);
    if (c.suit === state.trumpSuit) liveTrumpsCount += 1;
  }

  return {
    masterId: master.id,
    masterIndex,
    liveExternalCards,
    unseenPool,
    knownByPlayer,
    liveRankCounts,
    liveTrumpsCount,
    negativeHints,
  };
}

function countLiveBeaters(card: Card, belief: MasterBelief, trumpSuit: Suit): number {
  let count = 0;
  for (const ext of belief.liveExternalCards) {
    if (canBeat(card, ext, trumpSuit)) count += 1;
  }
  return count;
}

function cardStrength(card: Card, trumpSuit: Suit, deckCount: number): number {
  const isTrump = card.suit === trumpSuit;
  const trumpBonus = deckCount > 6 ? 19 : 15;
  return card.rank + (isTrump ? trumpBonus : 0);
}

function getActiveActorIndex(state: GameState): number | null {
  if (state.phase !== 'playing') return null;

  if (state.subPhase === 'initial_attack') {
    const a = state.players[state.attackerIndex];
    return a && !a.isOut && a.hand.length > 0 ? state.attackerIndex : null;
  }

  const hasUndefended = state.table.some((p) => p.defense === null);
  if (state.subPhase === 'battle' && hasUndefended) {
    const d = state.players[state.defenderIndex];
    if (d && !d.isOut) return state.defenderIndex;
  }

  const eligible = getEligibleAttackerIndices(state);
  const ordered = [
    ...eligible.filter((i) => i === state.attackerIndex),
    ...eligible.filter((i) => i !== state.attackerIndex),
  ];
  for (const idx of ordered) {
    const p = state.players[idx];
    if (!p.isOut && p.hand.length > 0 && !state.passedPlayerIds.includes(p.id)) {
      return idx;
    }
  }
  return null;
}

/**
 * Generates clean, tactically pruned candidate actions for Master (and Alpha-Beta).
 */
function getOrderedLegalActions(
  state: GameState,
  playerIndex: number,
  maxActions = 10,
  belief?: MasterBelief,
  forMasterRoot = false,
): GameAction[] {
  const player = state.players[playerIndex];
  if (!player || player.isOut) return [];
  const deckCount = state.deck.length;
  const actions: { action: GameAction; priority: number }[] = [];

  if (state.subPhase === 'initial_attack') {
    if (playerIndex !== state.attackerIndex) return [];
    const rankCounts = new Map<number, number>();
    for (const c of player.hand) {
      if (c.suit !== state.trumpSuit) {
        rankCounts.set(c.rank, (rankCounts.get(c.rank) ?? 0) + 1);
      }
    }

    const nonTrumps = player.hand.filter((c) => c.suit !== state.trumpSuit);
    const hasLowMidNonTrump = nonTrumps.some((c) => c.rank <= 11);
    let candidateCards = player.hand;

    if (forMasterRoot && deckCount > 6) {
      if (nonTrumps.length > 0) {
        candidateCards = nonTrumps;
        if (hasLowMidNonTrump) {
          const filtered = candidateCards.filter(
            (c) => c.rank < 13 || (rankCounts.get(c.rank) ?? 0) >= 2,
          );
          if (filtered.length > 0) candidateCards = filtered;
        }
      }
    }

    for (const card of candidateCards) {
      let prio = cardStrength(card, state.trumpSuit, deckCount);
      const pairCount = rankCounts.get(card.rank) ?? 0;
      if (card.suit !== state.trumpSuit && pairCount >= 2) prio -= pairCount >= 3 ? 8 : 6;
      if (belief && deckCount === 0 && countLiveBeaters(card, belief, state.trumpSuit) === 0) {
        prio -= 18;
      }
      actions.push({
        action: { type: 'attack', playerId: player.id, cardId: card.id },
        priority: prio,
      });
    }
    actions.sort((a, b) => a.priority - b.priority);
    return actions.slice(0, maxActions).map((a) => a.action);
  }

  if (state.subPhase === 'battle' && playerIndex === state.defenderIndex) {
    const undefendedIndices: number[] = [];
    state.table.forEach((p, idx) => {
      if (!p.defense) undefendedIndices.push(idx);
    });
    if (undefendedIndices.length === 0) return [];

    // 1. Passing mode options
    if (state.settings.variant === 'passing') {
      for (const card of player.hand) {
        if (
          canPassAttackCard(
            state,
            playerIndex,
            card,
            (idx) => state.players[idx].hand.length,
          )
        ) {
          if (
            forMasterRoot &&
            deckCount > 6 &&
            card.suit === state.trumpSuit &&
            card.rank >= 12 &&
            state.table.length === 1
          ) {
            continue;
          }
          const prio = cardStrength(card, state.trumpSuit, deckCount) - 9;
          actions.push({
            action: { type: 'pass_attack', playerId: player.id, cardId: card.id },
            priority: prio,
          });
        }
      }
    }

    // 2. Defend most constrained undefended attack first to minimize branching
    const targetIdx = [...undefendedIndices].sort((a, b) => {
      const aOpts = player.hand.filter((c) => canBeat(state.table[a].attack, c, state.trumpSuit)).length;
      const bOpts = player.hand.filter((c) => canBeat(state.table[b].attack, c, state.trumpSuit)).length;
      if (aOpts !== bOpts) return aOpts - bOpts;
      return (
        cardStrength(state.table[b].attack, state.trumpSuit, deckCount) -
        cardStrength(state.table[a].attack, state.trumpSuit, deckCount)
      );
    })[0];
    const attackCard = state.table[targetIdx].attack;
    const tableRanks = getTableRanks(state);

    const legalBeaters = player.hand.filter((c) => canBeat(attackCard, c, state.trumpSuit));
    let defenseCards = legalBeaters;

    // Prune strictly dominated over-defenses in early/mid-game
    if (forMasterRoot && deckCount > 4 && legalBeaters.length > 1) {
      const nonTrumpBeaters = legalBeaters
        .filter((c) => c.suit !== state.trumpSuit)
        .sort((a, b) => a.rank - b.rank);
      const trumpBeaters = legalBeaters
        .filter((c) => c.suit === state.trumpSuit)
        .sort((a, b) => a.rank - b.rank);

      const kept = new Map<string, Card>();
      if (nonTrumpBeaters.length > 0) {
        kept.set(nonTrumpBeaters[0].id, nonTrumpBeaters[0]);
        for (const c of nonTrumpBeaters) {
          const isTableRank = tableRanks.has(c.rank);
          const isZeroLive = belief ? (belief.liveRankCounts.get(c.rank) ?? 0) === 0 : false;
          if (isTableRank || isZeroLive) {
            kept.set(c.id, c);
          }
        }
        // Only consider low table-rank trump over non-trump
        for (const c of trumpBeaters) {
          if (tableRanks.has(c.rank) && c.rank <= 9) {
            kept.set(c.id, c);
          }
        }
      } else if (trumpBeaters.length > 0) {
        const cheapestTrump = trumpBeaters[0];
        kept.set(cheapestTrump.id, cheapestTrump);
        for (const c of trumpBeaters) {
          if (tableRanks.has(c.rank) && c.rank <= cheapestTrump.rank + 2) {
            kept.set(c.id, c);
          }
        }
      }
      if (kept.size > 0) {
        defenseCards = [...kept.values()];
      }
    }

    for (const card of defenseCards) {
      let prio = cardStrength(card, state.trumpSuit, deckCount);
      if (card.suit === state.trumpSuit && attackCard.suit !== state.trumpSuit) {
        prio += 9;
      }
      if (tableRanks.has(card.rank)) {
        prio -= 5;
      } else if (belief) {
        prio += (belief.liveRankCounts.get(card.rank) ?? 0) * 1.5;
      }
      actions.push({
        action: {
          type: 'defend',
          playerId: player.id,
          cardId: card.id,
          targetIndex: targetIdx,
        },
        priority: prio,
      });
    }

    // 3. Always include Take as a candidate (ensure it isn't sliced off)
    if (canDefenderTake(state, playerIndex)) {
      actions.push({
        action: { type: 'take', playerId: player.id },
        priority: 38,
      });
    }

    actions.sort((a, b) => a.priority - b.priority);
    const sliced = actions.slice(0, maxActions);
    const takeAction = actions.find((a) => a.action.type === 'take');
    if (takeAction && !sliced.some((a) => a.action.type === 'take')) {
      sliced[sliced.length - 1] = takeAction;
    }
    return sliced.map((a) => a.action);
  }

  // Attacker throw-in or pass
  const maxAttacks = getMaxTableAttacks(state);
  const defender = state.players[state.defenderIndex];
  const activeCount = state.players.filter((p) => !p.isOut).length;
  const tacticalSeatPressure =
    activeCount >= 3 &&
    getNextActivePlayerIndex(state.players, state.defenderIndex) === playerIndex;
  const nonTrumpRankCounts = new Map<number, number>();
  for (const c of player.hand) {
    if (c.suit !== state.trumpSuit) {
      nonTrumpRankCounts.set(c.rank, (nonTrumpRankCounts.get(c.rank) ?? 0) + 1);
    }
  }

  if (state.table.length < maxAttacks) {
    for (const card of player.hand) {
      if (!canPlayAttackCard(state, playerIndex, card)) continue;
      const isTrump = card.suit === state.trumpSuit;

      if (forMasterRoot) {
        if (state.subPhase === 'taking') {
          if (deckCount > 6) {
            if (isTrump) continue;
            const maxRank = player.hand.length >= 6 || tacticalSeatPressure ? 11 : 10;
            if (card.rank > maxRank) continue;
          } else if (deckCount > 0) {
            if (isTrump) continue;
            const maxRank = player.hand.length <= 3 ? 13 : 12;
            if (card.rank > maxRank) continue;
          } else if (isTrump && player.hand.length > 1) {
            continue;
          }
        } else {
          // Battle throw-ins: stop feeding face cards & trumps early unless tactical!
          if (deckCount > 6) {
            if (isTrump) continue;
            if (card.rank === 14 && defender.hand.length > 2) continue;
            if (
              (card.rank === 12 || card.rank === 13) &&
              !tacticalSeatPressure &&
              defender.hand.length > 3 &&
              !((nonTrumpRankCounts.get(card.rank) ?? 0) >= 2 && defender.hand.length <= 4) &&
              player.hand.length < 8
            ) {
              continue;
            }
          } else if (deckCount > 0) {
            if (isTrump) {
              if (card.rank > 9 || (!tacticalSeatPressure && defender.hand.length > 2)) {
                continue;
              }
            } else if (card.rank === 14 && !tacticalSeatPressure && defender.hand.length > 3) {
              continue;
            }
          }
        }
      }

      let prio = cardStrength(card, state.trumpSuit, deckCount);
      if (isTrump && deckCount > 0) {
        prio += 14;
      }
      actions.push({
        action: { type: 'attack', playerId: player.id, cardId: card.id },
        priority: prio,
      });
    }
  }

  if (canPlayerPassTurn(state, playerIndex, player.hand.length)) {
    actions.push({
      action: { type: 'pass_turn', playerId: player.id },
      priority: state.subPhase === 'taking' ? 19 : 21,
    });
  }

  actions.sort((a, b) => a.priority - b.priority);
  const sliced = actions.slice(0, maxActions);
  const passAction = actions.find((a) => a.action.type === 'pass_turn');
  if (passAction && !sliced.some((a) => a.action.type === 'pass_turn')) {
    sliced[sliced.length - 1] = passAction;
  }
  return sliced.map((a) => a.action);
}

/**
 * Evaluates a finished (or escaped) game outcome from Master's perspective.
 * Heavily prioritizes NOT being the Durak, with secondary reward for finishing earlier.
 */
function scoreGameOutcome(state: GameState, masterId: string): number {
  const master = state.players.find((p) => p.id === masterId);
  if (!master) return 0;

  if (state.phase === 'finished') {
    if (state.isDraw) return 15;
    if (state.durakId === masterId) return -140;
    const order = master.finishOrder ?? 2;
    return 100 + Math.max(0, 4 - order) * 14;
  }

  if (master.isOut) {
    const order = master.finishOrder ?? 1;
    return 100 + Math.max(0, 4 - order) * 14;
  }

  const deckCount = state.deck.length;
  const activeOpps = state.players.filter((p) => p.id !== masterId && !p.isOut);
  const avgOpp =
    activeOpps.reduce((sum, p) => sum + p.hand.length, 0) / Math.max(1, activeOpps.length);
  const myTrumps = master.hand.filter((c) => c.suit === state.trumpSuit).length;
  return (avgOpp - master.hand.length) * (deckCount === 0 ? 18 : 9) + myTrumps * 8;
}

function getMinRankForDeck(deckSize: number): number {
  if (deckSize === 24) return 9;
  if (deckSize === 52) return 2;
  return 6;
}

function cardQualityScore(
  card: Card,
  trumpSuit: Suit,
  minRank: number,
  weights: MasterEvalWeights,
): number {
  const span = Math.max(1, 14 - minRank);
  const r = Math.max(0, Math.min(1, (card.rank - minRank) / span));
  if (card.suit === trumpSuit) {
    return weights.trumpBase + weights.trumpRankLinear * r + weights.trumpRankQuad * r * r;
  }
  return weights.nonTrumpBase + weights.nonTrumpRankLinear * r + weights.nonTrumpRankQuad * r * r;
}

/**
 * Estimates whether Master is currently lined up to draw the face-up bottom trump card.
 */
function estimateBottomTrumpParity(state: GameState, masterIndex: number): number {
  const deckCount = state.deck.length;
  if (deckCount <= 0 || deckCount > 5) return 0;

  const total = state.players.length;
  const drawOrder: number[] = [];
  for (let offset = 0; offset < total; offset++) {
    const idx = (state.attackerIndex + offset) % total;
    if (idx !== state.defenderIndex && !state.players[idx].isOut) {
      drawOrder.push(idx);
    }
  }
  if (!state.players[state.defenderIndex]?.isOut) {
    drawOrder.push(state.defenderIndex);
  }

  let drawnSoFar = 0;
  for (const idx of drawOrder) {
    const p = state.players[idx];
    const need = Math.max(0, 6 - p.hand.length);
    const prev = drawnSoFar;
    drawnSoFar += need;
    if (idx === masterIndex) {
      if (need > 0 && prev < deckCount && drawnSoFar >= deckCount) {
        return 1;
      }
      return -0.25;
    }
    if (drawnSoFar >= deckCount) {
      return -0.35;
    }
  }
  return 0;
}

/**
 * Rich, phase-aware Durak position evaluator using only public + Master hand info.
 */
function evaluatePosition(
  state: GameState,
  masterIndex: number,
  belief: MasterBelief,
  weights: MasterEvalWeights,
): number {
  const master = state.players[masterIndex];
  if (!master) return 0;

  if (state.phase === 'finished' || master.isOut) {
    return scoreGameOutcome(state, master.id) * 2.5;
  }

  const deckCount = state.deck.length;
  const minRank = getMinRankForDeck(state.settings.deckSize ?? 36);
  const span = Math.max(1, 14 - minRank);
  let score = 0;

  // 1. Hand card quality, trump synergy, pairs, and dead low singletons
  let trumpCount = 0;
  const nonTrumpRankCounts = new Map<number, number>();
  const nonTrumpRankNorm = new Map<number, number>();

  for (const c of master.hand) {
    score += cardQualityScore(c, state.trumpSuit, minRank, weights);
    if (c.suit === state.trumpSuit) {
      trumpCount += 1;
    } else {
      nonTrumpRankCounts.set(c.rank, (nonTrumpRankCounts.get(c.rank) ?? 0) + 1);
      nonTrumpRankNorm.set(c.rank, Math.max(0, Math.min(1, (c.rank - minRank) / span)));
    }
    if (deckCount <= 4 && countLiveBeaters(c, belief, state.trumpSuit) === 0) {
      score += weights.unblockableBonus;
    }
  }

  score += Math.min(4, trumpCount) * weights.trumpCountSynergy;
  if (trumpCount === 0 && belief.liveTrumpsCount > 0) {
    score += weights.zeroTrumpPenalty;
  }

  for (const [rank, count] of nonTrumpRankCounts.entries()) {
    if (count === 2) {
      score += weights.pairBonus;
    } else if (count >= 3) {
      score += weights.pairBonus * 1.8;
    } else if (count === 1 && (nonTrumpRankNorm.get(rank) ?? 1) <= 0.38) {
      score += weights.deadLowSingletonPenalty;
    }
  }

  // 2. Hand size & phase-weighted relative card count
  if (deckCount > 0 && master.hand.length > 6) {
    score += (master.hand.length - 6) * weights.earlyExcessCardPenalty;
  }

  const activeOpps = state.players.filter((p) => p.id !== master.id && !p.isOut);
  const avgOpp =
    activeOpps.reduce((sum, p) => sum + p.hand.length, 0) / Math.max(1, activeOpps.length);
  const handDiffWeight =
    deckCount > 6
      ? weights.midHandDiffWeight
      : deckCount > 0
        ? weights.lateHandDiffWeight
        : weights.endgameHandDiffWeight;
  score += (avgOpp - master.hand.length) * handDiffWeight;

  // 3. Tempo, initiative & 3-4p upstream-attacker politics
  if (state.attackerIndex === masterIndex) {
    score += deckCount === 0 ? weights.initiativeEndgame : weights.initiativeEarly;
  } else if (state.defenderIndex === masterIndex) {
    score += deckCount === 0 ? weights.defenderPenaltyEndgame : weights.defenderPenaltyEarly;
  }

  let upstreamOppId: string | null = null;
  if (activeOpps.length >= 2) {
    const upstreamIdx = getPrevActivePlayerIndex(state.players, masterIndex);
    const upstream = state.players[upstreamIdx];
    if (upstream && upstreamIdx !== masterIndex && !upstream.isOut) {
      upstreamOppId = upstream.id;
      if (upstream.hand.length > 6) {
        score += (upstream.hand.length - 6) * weights.upstreamBloatedBonus;
      }
      if (upstream.hand.length <= 3) {
        score += weights.upstreamDangerPenalty;
      }
    }
  }

  // 4. Known opponent card quality (penalizes feeding high cards/trumps on Take!)
  for (const opp of activeOpps) {
    const known = belief.knownByPlayer[opp.id] ?? [];
    if (known.length === 0) continue;
    const oppMult = opp.id === upstreamOppId ? 1.15 : 1.0;
    for (const kc of known) {
      score -= weights.knownOppCardWeight * oppMult * cardQualityScore(kc, state.trumpSuit, minRank, weights);
    }
  }

  // 5. Talon-parity control near bottom trump
  if (deckCount >= 1 && deckCount <= 5) {
    const parity = estimateBottomTrumpParity(state, masterIndex);
    if (parity !== 0) {
      const trumpQual = cardQualityScore(state.trumpCard, state.trumpSuit, minRank, weights);
      score += parity * weights.talonBottomTrumpWeight * trumpQual;
    }
  }

  return score;
}

function stateHash(state: GameState): string {
  const handsKey = state.players
    .map((p) => (p.isOut ? 'X' : p.hand.map((c) => c.id).sort().join(',')))
    .join('|');
  const tableKey = state.table
    .map((t) => `${t.attack.id}:${t.defense?.id ?? '_'}`)
    .join(',');
  return `${state.subPhase}|${state.attackerIndex}|${state.defenderIndex}|${state.passedPlayerIds.join(',')}|${handsKey}|${tableKey}`;
}

function actionKey(a: GameAction): string {
  if (a.type === 'defend') return `d:${a.cardId}:${a.targetIndex}`;
  if (a.type === 'attack' || a.type === 'pass_attack') return `${a.type}:${a.cardId}`;
  return a.type;
}

type TTFlag = 'EXACT' | 'LOWER' | 'UPPER';

interface TTEntry {
  depth: number;
  score: number;
  flag: TTFlag;
  bestMoveKey?: string;
}

/**
 * Exact Iterative-Deepening Alpha-Beta Minimax solver for 1v1 endgames (deck === 0).
 * Uses ONLY the opponent hand deduced via fair public card counting!
 */
function solveEndgame1v1(
  state: GameState,
  masterIndex: number,
  belief: MasterBelief,
  weights: MasterEvalWeights,
): GameAction | null {
  const activeIndices = state.players
    .map((p, idx) => (p.isOut ? -1 : idx))
    .filter((idx) => idx !== -1);
  if (activeIndices.length !== 2 || state.deck.length !== 0) return null;

  const oppIndex = activeIndices.find((idx) => idx !== masterIndex);
  if (oppIndex === undefined) return null;
  const opp = state.players[oppIndex];

  const deducedOppHand = [...(belief.knownByPlayer[opp.id] ?? []), ...belief.unseenPool];
  if (deducedOppHand.length !== opp.hand.length) {
    return null;
  }

  const perfectState: GameState = {
    ...state,
    players: state.players.map((p, idx) =>
      idx === oppIndex ? { ...p, hand: deducedOppHand } : { ...p, hand: [...p.hand] },
    ),
  };

  const masterId = state.players[masterIndex].id;
  let rootActions = getOrderedLegalActions(perfectState, masterIndex, 10, belief, false);
  if (rootActions.length === 0) return null;
  if (rootActions.length === 1) return rootActions[0];

  const tt = new Map<string, TTEntry>();
  let nodesVisited = 0;
  const NODE_LIMIT = 14_000;
  let aborted = false;

  const alphabeta = (
    sim: GameState,
    depth: number,
    alpha: number,
    beta: number,
  ): number => {
    nodesVisited += 1;
    if (nodesVisited >= NODE_LIMIT) {
      aborted = true;
    }

    if (sim.phase === 'finished') {
      if (sim.isDraw) return 0;
      return sim.durakId === masterId ? -10_000 - depth : 10_000 + depth;
    }
    if (depth <= 0 || aborted) {
      return evaluatePosition(sim, masterIndex, buildMasterBelief(sim, masterIndex, false), weights) * 10;
    }

    const origAlpha = alpha;
    const origBeta = beta;
    const key = stateHash(sim);
    const cached = tt.get(key);
    if (cached && cached.depth >= depth) {
      if (cached.flag === 'EXACT') return cached.score;
      if (cached.flag === 'LOWER' && cached.score > alpha) alpha = cached.score;
      else if (cached.flag === 'UPPER' && cached.score < beta) beta = cached.score;
      if (alpha >= beta) return cached.score;
    }

    const actorIdx = getActiveActorIndex(sim);
    if (actorIdx === null) {
      return evaluatePosition(sim, masterIndex, buildMasterBelief(sim, masterIndex, false), weights) * 10;
    }

    const isMax = actorIdx === masterIndex;
    const moves = getOrderedLegalActions(sim, actorIdx, 8, isMax ? belief : undefined, false);
    if (moves.length === 0) {
      return evaluatePosition(sim, masterIndex, buildMasterBelief(sim, masterIndex, false), weights) * 10;
    }

    if (cached?.bestMoveKey) {
      const idx = moves.findIndex((m) => actionKey(m) === cached.bestMoveKey);
      if (idx > 0) {
        const [pv] = moves.splice(idx, 1);
        moves.unshift(pv);
      }
    }

    let bestScore = isMax ? -Infinity : Infinity;
    let bestMoveKey: string | undefined;

    for (const move of moves) {
      const res = applyGameAction(sim, move);
      if (!res.ok) continue;
      const val = alphabeta(res.state, depth - 1, alpha, beta);
      if (aborted) break;

      if (isMax) {
        if (val > bestScore) {
          bestScore = val;
          bestMoveKey = actionKey(move);
        }
        if (bestScore > alpha) alpha = bestScore;
      } else {
        if (val < bestScore) {
          bestScore = val;
          bestMoveKey = actionKey(move);
        }
        if (bestScore < beta) beta = bestScore;
      }
      if (beta <= alpha) break;
    }

    if (!aborted && bestScore !== -Infinity && bestScore !== Infinity) {
      let flag: TTFlag = 'EXACT';
      if (bestScore <= origAlpha) flag = 'UPPER';
      else if (bestScore >= origBeta) flag = 'LOWER';
      if (tt.size < 8000) {
        tt.set(key, { depth, score: bestScore, flag, bestMoveKey });
      }
    }
    return bestScore;
  };

  let overallBestAction = rootActions[0];

  for (let maxDepth = 4; maxDepth <= 16; maxDepth += 2) {
    let iterBestAction = rootActions[0];
    let iterBestVal = -Infinity;
    let alpha = -Infinity;
    let completedAll = true;

    for (const action of rootActions) {
      const res = applyGameAction(perfectState, action);
      if (!res.ok) continue;
      const val = alphabeta(res.state, maxDepth - 1, alpha, Infinity);
      if (aborted) {
        completedAll = false;
        break;
      }
      if (val > iterBestVal) {
        iterBestVal = val;
        iterBestAction = action;
      }
      if (iterBestVal > alpha) alpha = iterBestVal;
    }

    if (completedAll) {
      overallBestAction = iterBestAction;
      // Reorder root actions so PV goes first on next depth
      const pvIdx = rootActions.findIndex((a) => actionKey(a) === actionKey(overallBestAction));
      if (pvIdx > 0) {
        const [pv] = rootActions.splice(pvIdx, 1);
        rootActions.unshift(pv);
      }
      if (Math.abs(iterBestVal) >= 10_000) break;
    } else {
      break;
    }
  }

  return overallBestAction;
}

/**
 * Samples a single consistent world (determinization) from Master's public belief state,
 * gently respecting soft negative-inference hints from failed opponent defenses.
 */
function sampleConsistentWorld(
  state: GameState,
  belief: MasterBelief,
  rng: () => number,
): GameState {
  const pool = shuffleInPlace([...belief.unseenPool], rng);
  let cursor = 0;

  const players: PlayerState[] = state.players.map((p, idx) => {
    if (idx === belief.masterIndex || p.isOut) {
      return { ...p, hand: [...p.hand] };
    }
    const known = [...(belief.knownByPlayer[p.id] ?? [])];
    const needed = Math.max(0, p.hand.length - known.length);
    const hints = belief.negativeHints.filter((h) => h.playerId === p.id);

    const sampled: Card[] = [];
    for (let k = 0; k < needed && cursor < pool.length; k++) {
      let chosenIdx = cursor;
      if (hints.length > 0 && cursor + 1 < pool.length) {
        const candidate = pool[cursor];
        const conflicts = hints.some(
          (h) => candidate.suit === h.suit && candidate.rank > h.minRank,
        );
        if (conflicts && rng() < 0.72) {
          // Look ahead a few slots in the shuffled pool for a non-conflicting card
          const limit = Math.min(pool.length, cursor + 6);
          for (let j = cursor + 1; j < limit; j++) {
            const alt = pool[j];
            const altConflicts = hints.some(
              (h) => alt.suit === h.suit && alt.rank > h.minRank,
            );
            if (!altConflicts) {
              chosenIdx = j;
              break;
            }
          }
        }
      }
      if (chosenIdx !== cursor) {
        [pool[cursor], pool[chosenIdx]] = [pool[chosenIdx], pool[cursor]];
      }
      sampled.push(pool[cursor]);
      cursor += 1;
    }

    return { ...p, hand: [...known, ...sampled] };
  });

  const deck: Card[] = [];
  if (state.deck.length > 0) {
    const unknownDeckCount = Math.max(0, state.deck.length - 1);
    const topCards = pool.slice(cursor, cursor + unknownDeckCount);
    deck.push(...topCards, state.trumpCard);
  }

  return {
    ...state,
    deck,
    players,
  };
}

/**
 * Early & Mid-Game Short-Horizon Lookahead (deck.length > 6).
 * Evaluates 1–2 bouts ahead across sampled worlds using the rich phase-aware position
 * evaluator, eliminating binary full-game rollout noise that drowned out card quality.
 */
function searchShortHorizonPimc(
  state: GameState,
  masterIndex: number,
  belief: MasterBelief,
  weights: MasterEvalWeights,
  worldScale: number,
): GameAction | null {
  const candidates = getOrderedLegalActions(state, masterIndex, 7, belief, true);
  if (candidates.length === 0) return null;
  if (candidates.length === 1) return candidates[0];

  const rng = seededRng(
    (state.version * 73856093) ^ (state.boutNumber * 19349663) ^ (state.table.length * 83492791),
  );

  const baseWorlds = candidates.length <= 3 ? 40 : 28;
  const worldCount = Math.max(8, Math.round(baseWorlds * worldScale));
  const worlds: GameState[] = [];
  for (let w = 0; w < worldCount; w++) {
    worlds.push(sampleConsistentWorld(state, belief, rng));
  }

  const targetBout1 = state.boutNumber + 1;
  const targetBout2 = state.boutNumber + 2;

  let bestAction = candidates[0];
  let bestAvgScore = -Infinity;

  for (const candidate of candidates) {
    let totalScore = 0;
    let validCount = 0;

    for (const world of worlds) {
      const firstStep = applyGameAction(world, candidate);
      if (!firstStep.ok) continue;
      validCount += 1;

      let sim = firstStep.state;
      let plies = 0;
      let eval1: number | null = null;

      while (sim.phase === 'playing' && plies < 24) {
        if (sim.players[masterIndex]?.isOut) break;
        if (eval1 === null && sim.boutNumber >= targetBout1) {
          eval1 = evaluatePosition(
            sim,
            masterIndex,
            buildMasterBelief(sim, masterIndex, false),
            weights,
          );
        }
        if (sim.boutNumber >= targetBout2) break;

        const actorIdx = getActiveActorIndex(sim);
        if (actorIdx === null) break;
        const nextAction = pickHeuristicActionForPlayer(sim, actorIdx, 'extreme');
        if (!nextAction) break;
        const nextRes = applyGameAction(sim, nextAction);
        if (!nextRes.ok) break;
        sim = nextRes.state;
        plies += 1;
      }

      const eval2 = evaluatePosition(
        sim,
        masterIndex,
        buildMasterBelief(sim, masterIndex, false),
        weights,
      );
      if (eval1 === null) eval1 = eval2;

      totalScore += 0.55 * eval1 + 0.45 * eval2;
    }

    if (validCount === 0) continue;
    let avgScore = totalScore / validCount;

    // Subtle card-counting tie-breaker on defense when evaluations are virtually identical
    if (candidate.type === 'defend') {
      const card = state.players[masterIndex].hand.find((c) => c.id === candidate.cardId);
      if (card) {
        const liveCopies = belief.liveRankCounts.get(card.rank) ?? 0;
        if (liveCopies === 0) avgScore += 1.2;
      }
    }

    if (avgScore > bestAvgScore) {
      bestAvgScore = avgScore;
      bestAction = candidate;
    }
  }

  return bestAction;
}

/**
 * Late Mid-Game / Multi-Player Endgame Full-Game PIMC (deck.length <= 6).
 */
function searchFullGamePimc(
  state: GameState,
  masterIndex: number,
  belief: MasterBelief,
  weights: MasterEvalWeights,
  worldScale: number,
): GameAction | null {
  const candidates = getOrderedLegalActions(state, masterIndex, 7, belief, true);
  if (candidates.length === 0) return null;
  if (candidates.length === 1) return candidates[0];

  const masterId = state.players[masterIndex].id;
  const rng = seededRng(
    (state.version * 73856093) ^ (state.boutNumber * 19349663) ^ (state.table.length * 83492791),
  );

  const baseWorlds = candidates.length <= 3 ? 32 : 22;
  const worldCount = Math.max(10, Math.round(baseWorlds * worldScale));
  const worlds: GameState[] = [];
  for (let w = 0; w < worldCount; w++) {
    worlds.push(sampleConsistentWorld(state, belief, rng));
  }

  const targetBout1 = state.boutNumber + 1;
  let bestAction = candidates[0];
  let bestAvgScore = -Infinity;

  for (const candidate of candidates) {
    let totalScore = 0;
    let validCount = 0;

    for (const world of worlds) {
      const firstStep = applyGameAction(world, candidate);
      if (!firstStep.ok) continue;
      validCount += 1;

      let sim = firstStep.state;
      let plies = 0;
      let eval1: number | null = null;

      while (sim.phase === 'playing' && plies < 120) {
        if (sim.players[masterIndex]?.isOut) break;
        if (state.deck.length > 0 && eval1 === null && sim.boutNumber >= targetBout1) {
          eval1 = evaluatePosition(
            sim,
            masterIndex,
            buildMasterBelief(sim, masterIndex, false),
            weights,
          );
        }
        const actorIdx = getActiveActorIndex(sim);
        if (actorIdx === null) break;
        const nextAction = pickHeuristicActionForPlayer(sim, actorIdx, 'extreme');
        if (!nextAction) break;
        const nextRes = applyGameAction(sim, nextAction);
        if (!nextRes.ok) break;
        sim = nextRes.state;
        plies += 1;
      }

      const outcomeScore = scoreGameOutcome(sim, masterId) * 2.5;
      if (state.deck.length > 0 && eval1 !== null) {
        totalScore += 0.85 * outcomeScore + 0.15 * eval1;
      } else {
        totalScore += outcomeScore;
      }
    }

    if (validCount === 0) continue;
    let avgScore = totalScore / validCount;

    if (candidate.type === 'defend') {
      const card = state.players[masterIndex].hand.find((c) => c.id === candidate.cardId);
      if (card) {
        const liveCopies = belief.liveRankCounts.get(card.rank) ?? 0;
        if (liveCopies === 0) avgScore += 1.5;
      }
    }

    if (avgScore > bestAvgScore) {
      bestAvgScore = avgScore;
      bestAction = candidate;
    }
  }

  return bestAction;
}

/**
 * Main entry point for Master AI level.
 */
export function pickMasterAction(
  state: GameState,
  playerIndex: number,
  weights: MasterEvalWeights = DEFAULT_MASTER_WEIGHTS,
  options?: { worldScale?: number },
): GameAction | null {
  const belief = buildMasterBelief(state, playerIndex, true);
  const worldScale = options?.worldScale ?? 1;

  // 1. In 1v1 endgame (deck empty), run Exact Iterative-Deepening Alpha-Beta Solver
  const activeCount = state.players.filter((p) => !p.isOut).length;
  if (state.deck.length === 0 && activeCount === 2) {
    const solved = solveEndgame1v1(state, playerIndex, belief, weights);
    if (solved) return solved;
  }

  // 2. In early & mid-game (deck > 6), run Short-Horizon Bout Lookahead with Position Evaluator
  if (state.deck.length > 6) {
    return searchShortHorizonPimc(state, playerIndex, belief, weights, worldScale);
  }

  // 3. In late mid-game / multi-player endgame (deck <= 6), run Full-Game PIMC
  return searchFullGamePimc(state, playerIndex, belief, weights, worldScale);
}
