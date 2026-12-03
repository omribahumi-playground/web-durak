export interface MasterEvalWeights {
  nonTrumpBase: number;
  nonTrumpRankLinear: number;
  nonTrumpRankQuad: number;
  trumpBase: number;
  trumpRankLinear: number;
  trumpRankQuad: number;
  trumpCountSynergy: number;
  zeroTrumpPenalty: number;
  unblockableBonus: number;
  pairBonus: number;
  deadLowSingletonPenalty: number;
  earlyExcessCardPenalty: number;
  midHandDiffWeight: number;
  lateHandDiffWeight: number;
  endgameHandDiffWeight: number;
  initiativeEarly: number;
  initiativeEndgame: number;
  defenderPenaltyEarly: number;
  defenderPenaltyEndgame: number;
  upstreamBloatedBonus: number;
  upstreamDangerPenalty: number;
  knownOppCardWeight: number;
  talonBottomTrumpWeight: number;
}

export const DEFAULT_MASTER_WEIGHTS: MasterEvalWeights = {
  nonTrumpBase: -4.5,
  nonTrumpRankLinear: 5.5,
  nonTrumpRankQuad: 8.5,
  trumpBase: 14.5,
  trumpRankLinear: 8.5,
  trumpRankQuad: 10.5,
  trumpCountSynergy: 2.8,
  zeroTrumpPenalty: -7.5,
  unblockableBonus: 8.5,
  pairBonus: 3.8,
  deadLowSingletonPenalty: -2.4,
  earlyExcessCardPenalty: -4.2,
  midHandDiffWeight: 3.2,
  lateHandDiffWeight: 10.5,
  endgameHandDiffWeight: 19.0,
  initiativeEarly: 5.5,
  initiativeEndgame: 12.0,
  defenderPenaltyEarly: -4.5,
  defenderPenaltyEndgame: -9.5,
  upstreamBloatedBonus: 2.2,
  upstreamDangerPenalty: -3.5,
  knownOppCardWeight: 0.72,
  talonBottomTrumpWeight: 0.35,
};
