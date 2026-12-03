import { applyGameAction, createInitialGameState, getEligibleAttackerIndices } from '../src/game/engine';
import { pickHeuristicActionForPlayer } from '../src/game/ai';
import { pickMasterAction } from '../src/game/masterAi';
import { DEFAULT_MASTER_WEIGHTS, MasterEvalWeights } from '../src/game/masterWeights';
import { DEFAULT_SETTINGS, GameAction, GameState, GameVariant } from '../src/game/types';

function makeRng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function getActorIndex(state: GameState): number | null {
  if (state.phase !== 'playing') return null;
  if (state.subPhase === 'initial_attack') {
    const a = state.players[state.attackerIndex];
    return a && !a.isOut && a.hand.length > 0 ? state.attackerIndex : null;
  }
  const hasUndef = state.table.some((p) => p.defense === null);
  if (state.subPhase === 'battle' && hasUndef) {
    const d = state.players[state.defenderIndex];
    return d && !d.isOut ? state.defenderIndex : null;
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

type AgentSpec =
  | { kind: 'master'; weights: MasterEvalWeights; worldScale: number }
  | { kind: 'extreme' };

interface GameOutcome {
  durakSeat: number | null;
  isDraw: boolean;
  finishOrders: (number | null)[];
  masterTimeMs: number;
  masterMoves: number;
}

function playSingleGame(
  dealSeed: number,
  maxPlayers: 2 | 4,
  variant: GameVariant,
  seatAgents: AgentSpec[],
): GameOutcome {
  const seeds = seatAgents.map((a, idx) => ({
    id: `p${idx}`,
    name: `P${idx}`,
    type: 'bot' as const,
    botDifficulty: a.kind === 'master' ? ('master' as const) : ('extreme' as const),
  }));

  let state = createInitialGameState(
    seeds,
    { ...DEFAULT_SETTINGS, maxPlayers, deckSize: 36, variant },
    makeRng(dealSeed),
  );

  let steps = 0;
  let masterTimeMs = 0;
  let masterMoves = 0;

  while (state.phase === 'playing' && steps < 600) {
    const actorIdx = getActorIndex(state);
    if (actorIdx === null) break;
    const spec = seatAgents[actorIdx];
    let action: GameAction | null = null;
    if (spec.kind === 'master') {
      const t0 = performance.now();
      action = pickMasterAction(state, actorIdx, spec.weights, { worldScale: spec.worldScale });
      masterTimeMs += performance.now() - t0;
      masterMoves += 1;
    } else {
      action = pickHeuristicActionForPlayer(state, actorIdx, 'extreme');
    }
    if (!action) break;
    const res = applyGameAction(state, action);
    if (!res.ok) break;
    state = res.state;
    steps += 1;
  }

  const durakSeat = state.durakId
    ? state.players.findIndex((p) => p.id === state.durakId)
    : null;

  return {
    durakSeat: durakSeat === -1 ? null : durakSeat,
    isDraw: state.isDraw,
    finishOrders: state.players.map((p) => p.finishOrder),
    masterTimeMs,
    masterMoves,
  };
}

/**
 * Duplicate-deal evaluation of Team A vs Team B.
 * Returns normalized score advantage in [-1, 1] for A minus B, plus W/L/D counts for 2P or Durak counts for 4P.
 */
function playDuplicateMatch(
  deals: { seed: number; maxPlayers: 2 | 4; variant: GameVariant }[],
  agentA: AgentSpec,
  agentB: AgentSpec,
): {
  advantage: number;
  p2Wins: number;
  p2Losses: number;
  p2Draws: number;
  p4Games: number;
  p4ADuraks: number;
  p4BDuraks: number;
  avgMoveMs: number;
} {
  let scoreSum = 0;
  let scoreCount = 0;
  let p2Wins = 0;
  let p2Losses = 0;
  let p2Draws = 0;
  let p4Games = 0;
  let p4ADuraks = 0;
  let p4BDuraks = 0;
  let totalMs = 0;
  let totalMoves = 0;

  for (const deal of deals) {
    const configs: { seats: AgentSpec[]; aSeats: number[]; bSeats: number[] }[] =
      deal.maxPlayers === 2
        ? [
            { seats: [agentA, agentB], aSeats: [0], bSeats: [1] },
            { seats: [agentB, agentA], aSeats: [1], bSeats: [0] },
          ]
        : [
            { seats: [agentA, agentB, agentA, agentB], aSeats: [0, 2], bSeats: [1, 3] },
            { seats: [agentB, agentA, agentB, agentA], aSeats: [1, 3], bSeats: [0, 2] },
          ];

    for (const cfg of configs) {
      const out = playSingleGame(deal.seed, deal.maxPlayers, deal.variant, cfg.seats);
      totalMs += out.masterTimeMs;
      totalMoves += out.masterMoves;

      if (deal.maxPlayers === 2) {
        if (out.isDraw || out.durakSeat === null) {
          p2Draws += 1;
          scoreSum += 0;
        } else if (cfg.bSeats.includes(out.durakSeat)) {
          p2Wins += 1;
          scoreSum += 1;
        } else {
          p2Losses += 1;
          scoreSum -= 1;
        }
        scoreCount += 1;
      } else {
        if (!out.isDraw && out.durakSeat !== null) {
          p4Games += 1;
          if (cfg.aSeats.includes(out.durakSeat)) {
            p4ADuraks += 1;
            scoreSum -= 1;
          } else {
            p4BDuraks += 1;
            scoreSum += 1;
          }
          scoreCount += 1;
        }
      }
    }
  }

  return {
    advantage: scoreCount > 0 ? scoreSum / scoreCount : 0,
    p2Wins,
    p2Losses,
    p2Draws,
    p4Games,
    p4ADuraks,
    p4BDuraks,
    avgMoveMs: totalMoves > 0 ? totalMs / totalMoves : 0,
  };
}

function play4pSingleVsThree(
  deals: number[],
  candidate: AgentSpec,
  baseline: AgentSpec,
): { games: number; candidateDuraks: number; avgMoveMs: number } {
  let games = 0;
  let candidateDuraks = 0;
  let totalMs = 0;
  let totalMoves = 0;

  for (const seed of deals) {
    for (let seat = 0; seat < 4; seat++) {
      const seats: AgentSpec[] = [0, 1, 2, 3].map((i) => (i === seat ? candidate : baseline));
      const out = playSingleGame(seed, 4, 'classic', seats);
      totalMs += out.masterTimeMs;
      totalMoves += out.masterMoves;
      if (!out.isDraw && out.durakSeat !== null) {
        games += 1;
        if (out.durakSeat === seat) candidateDuraks += 1;
      }
    }
  }

  return {
    games,
    candidateDuraks,
    avgMoveMs: totalMoves > 0 ? totalMs / totalMoves : 0,
  };
}

type WeightKey = keyof MasterEvalWeights;

const WEIGHT_BOUNDS: Record<WeightKey, { scale: number; min: number; max: number }> = {
  nonTrumpBase: { scale: 1.5, min: -12, max: 0 },
  nonTrumpRankLinear: { scale: 1.8, min: 0, max: 14 },
  nonTrumpRankQuad: { scale: 2.2, min: 0, max: 18 },
  trumpBase: { scale: 2.5, min: 6, max: 26 },
  trumpRankLinear: { scale: 2.2, min: 1, max: 18 },
  trumpRankQuad: { scale: 2.5, min: 1, max: 22 },
  trumpCountSynergy: { scale: 1.0, min: 0, max: 8 },
  zeroTrumpPenalty: { scale: 2.0, min: -18, max: 0 },
  unblockableBonus: { scale: 2.2, min: 0, max: 18 },
  pairBonus: { scale: 1.2, min: 0, max: 10 },
  deadLowSingletonPenalty: { scale: 1.0, min: -8, max: 0 },
  earlyExcessCardPenalty: { scale: 1.2, min: -10, max: 0 },
  midHandDiffWeight: { scale: 1.0, min: 0, max: 9 },
  lateHandDiffWeight: { scale: 2.2, min: 3, max: 20 },
  endgameHandDiffWeight: { scale: 3.0, min: 8, max: 32 },
  initiativeEarly: { scale: 1.5, min: 0, max: 12 },
  initiativeEndgame: { scale: 2.5, min: 2, max: 24 },
  defenderPenaltyEarly: { scale: 1.5, min: -12, max: 0 },
  defenderPenaltyEndgame: { scale: 2.2, min: -20, max: 0 },
  upstreamBloatedBonus: { scale: 0.9, min: 0, max: 7 },
  upstreamDangerPenalty: { scale: 1.2, min: -10, max: 0 },
  knownOppCardWeight: { scale: 0.25, min: 0.1, max: 2.0 },
  talonBottomTrumpWeight: { scale: 0.2, min: 0.0, max: 1.2 },
};

const WEIGHT_KEYS = Object.keys(WEIGHT_BOUNDS) as WeightKey[];

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function roundWeight(v: number): number {
  return Math.round(v * 1000) / 1000;
}

function runSpsa(): MasterEvalWeights {
  const rng = makeRng(20261203);
  let theta: MasterEvalWeights = { ...DEFAULT_MASTER_WEIGHTS };
  const polyakSum: Record<string, number> = Object.fromEntries(WEIGHT_KEYS.map((k) => [k, 0]));
  let polyakCount = 0;

  const totalIters = 52;
  const c0 = 0.36;
  const a0 = 0.55;
  const A = 8;
  const startTime = performance.now();

  console.log(`Starting SPSA self-play tuning (${totalIters} iterations, worldScale=0.28)...`);

  for (let iter = 1; iter <= totalIters; iter++) {
    const ck = c0 / Math.pow(iter, 0.101);
    const ak = a0 / Math.pow(iter + A, 0.602);

    const delta = {} as Record<WeightKey, number>;
    const thetaPlus = { ...theta };
    const thetaMinus = { ...theta };

    for (const k of WEIGHT_KEYS) {
      const d = rng() < 0.5 ? -1 : 1;
      delta[k] = d;
      const b = WEIGHT_BOUNDS[k];
      thetaPlus[k] = clamp(theta[k] + ck * b.scale * d, b.min, b.max);
      thetaMinus[k] = clamp(theta[k] - ck * b.scale * d, b.min, b.max);
    }

    const baseSeed = 100_000 + iter * 977;
    const deals: { seed: number; maxPlayers: 2 | 4; variant: GameVariant }[] = [
      ...Array.from({ length: 6 }, (_, i) => ({
        seed: baseSeed + i * 13,
        maxPlayers: 2 as const,
        variant: 'classic' as const,
      })),
      ...Array.from({ length: 3 }, (_, i) => ({
        seed: baseSeed + 200 + i * 17,
        maxPlayers: 4 as const,
        variant: 'classic' as const,
      })),
      ...Array.from({ length: 3 }, (_, i) => ({
        seed: baseSeed + 400 + i * 19,
        maxPlayers: 2 as const,
        variant: 'passing' as const,
      })),
    ];

    const h2h = playDuplicateMatch(
      deals,
      { kind: 'master', weights: thetaPlus, worldScale: 0.28 },
      { kind: 'master', weights: thetaMinus, worldScale: 0.28 },
    );

    const diff = clamp(h2h.advantage, -1, 1);
    const normGrad = clamp(diff / (2 * ck), -0.65, 0.65);

    for (const k of WEIGHT_KEYS) {
      const b = WEIGHT_BOUNDS[k];
      theta[k] = clamp(theta[k] + ak * b.scale * normGrad * delta[k], b.min, b.max);
    }

    if (iter > Math.floor(totalIters / 2)) {
      for (const k of WEIGHT_KEYS) {
        polyakSum[k] += theta[k];
      }
      polyakCount += 1;
    }

    if (iter % 10 === 0 || iter === totalIters) {
      const elapsedSec = ((performance.now() - startTime) / 1000).toFixed(1);
      console.log(
        `Iter ${iter}/${totalIters} (${elapsedSec}s): batch adv=${diff.toFixed(3)} | ck=${ck.toFixed(3)} ak=${ak.toFixed(3)}`,
      );
    }
  }

  const finalWeights = { ...theta };
  for (const k of WEIGHT_KEYS) {
    finalWeights[k] = roundWeight(polyakSum[k] / Math.max(1, polyakCount));
  }
  return finalWeights;
}

function runHoldoutSuite(tuned: MasterEvalWeights) {
  console.log('\n=== FULL-STRENGTH HOLDOUT VALIDATION (worldScale = 1.0) ===');

  const deals2pClassic = Array.from({ length: 40 }, (_, i) => ({
    seed: 500_000 + i * 29,
    maxPlayers: 2 as const,
    variant: 'classic' as const,
  }));
  const deals4pClassic = Array.from({ length: 20 }, (_, i) => ({
    seed: 600_000 + i * 31,
    maxPlayers: 4 as const,
    variant: 'classic' as const,
  }));
  const deals2pPassing = Array.from({ length: 20 }, (_, i) => ({
    seed: 700_000 + i * 37,
    maxPlayers: 2 as const,
    variant: 'passing' as const,
  }));

  const tunedSpec: AgentSpec = { kind: 'master', weights: tuned, worldScale: 1.0 };
  const baseSpec: AgentSpec = { kind: 'master', weights: DEFAULT_MASTER_WEIGHTS, worldScale: 1.0 };

  const vsBase2pClassic = playDuplicateMatch(deals2pClassic, tunedSpec, baseSpec);
  const vsBase4pClassic = playDuplicateMatch(deals4pClassic, tunedSpec, baseSpec);
  const vsBase2pPassing = playDuplicateMatch(deals2pPassing, tunedSpec, baseSpec);

  const combinedTotal =
    vsBase2pClassic.p2Wins +
    vsBase2pClassic.p2Losses +
    vsBase2pClassic.p2Draws +
    vsBase4pClassic.p4Games +
    vsBase2pPassing.p2Wins +
    vsBase2pPassing.p2Losses +
    vsBase2pPassing.p2Draws;
  const combinedAdv =
    ((vsBase2pClassic.p2Wins - vsBase2pClassic.p2Losses) +
      (vsBase4pClassic.p4BDuraks - vsBase4pClassic.p4ADuraks) +
      (vsBase2pPassing.p2Wins - vsBase2pPassing.p2Losses)) /
    Math.max(1, combinedTotal);

  console.log(
    `Tuned vs Step-1 (2p Classic, 80g): W=${vsBase2pClassic.p2Wins} L=${vsBase2pClassic.p2Losses} D=${vsBase2pClassic.p2Draws} (adv=${vsBase2pClassic.advantage.toFixed(3)})`,
  );
  console.log(
    `Tuned vs Step-1 (4p Classic, ${vsBase4pClassic.p4Games}g): TunedDuraks=${vsBase4pClassic.p4ADuraks} Step1Duraks=${vsBase4pClassic.p4BDuraks} (adv=${vsBase4pClassic.advantage.toFixed(3)})`,
  );
  console.log(
    `Tuned vs Step-1 (2p Passing, 40g): W=${vsBase2pPassing.p2Wins} L=${vsBase2pPassing.p2Losses} D=${vsBase2pPassing.p2Draws} (adv=${vsBase2pPassing.advantage.toFixed(3)})`,
  );
  console.log(`Combined Tuned vs Step-1 advantage across ${combinedTotal} non-draw/2p games: ${(combinedAdv * 100).toFixed(2)}%`);

  const vsExtreme2p = playDuplicateMatch(deals2pClassic, tunedSpec, { kind: 'extreme' });
  const vsExtreme4p = play4pSingleVsThree(
    Array.from({ length: 15 }, (_, i) => 800_000 + i * 43),
    tunedSpec,
    { kind: 'extreme' },
  );

  const winRate2pExt =
    ((vsExtreme2p.p2Wins + 0.5 * vsExtreme2p.p2Draws) /
      Math.max(1, vsExtreme2p.p2Wins + vsExtreme2p.p2Losses + vsExtreme2p.p2Draws)) *
    100;
  const durakRate4pExt = (vsExtreme4p.candidateDuraks / Math.max(1, vsExtreme4p.games)) * 100;

  console.log(
    `Tuned vs Extreme (2p Classic, 80g): W=${vsExtreme2p.p2Wins} L=${vsExtreme2p.p2Losses} D=${vsExtreme2p.p2Draws} (WinRate=${winRate2pExt.toFixed(1)}%, avg=${vsExtreme2p.avgMoveMs.toFixed(2)}ms/move)`,
  );
  console.log(
    `Tuned vs 3x Extreme (4p Classic, ${vsExtreme4p.games}g): Tuned Durak Rate=${durakRate4pExt.toFixed(1)}% (avg=${vsExtreme4p.avgMoveMs.toFixed(2)}ms/move)`,
  );

  console.log('\nTuned weights JSON:');
  console.log(JSON.stringify(tuned, null, 2));
}

const tuned = runSpsa();
runHoldoutSuite(tuned);
