import React, { useState } from 'react';
import {
  AiDifficultyKey,
  PlayerStats,
  computeWinRate,
  formatPlayTime,
} from '../game/stats';
import { BOT_DIFFICULTIES, BOT_DIFFICULTY_LABELS } from '../game/types';
import { IconClose, IconTrophy } from './Icons';

interface StatsModalProps {
  stats: PlayerStats;
  onReset: () => void;
  onClose: () => void;
}

export const StatsModal: React.FC<StatsModalProps> = ({ stats, onReset, onClose }) => {
  const [confirmReset, setConfirmReset] = useState(false);

  const aiTotal = stats.vsAi.wins + stats.vsAi.losses + stats.vsAi.draws;
  const aiWinRate = computeWinRate(stats.vsAi);
  const overallTotal = stats.overall.wins + stats.overall.losses + stats.overall.draws;
  const overallWinRate = computeWinRate(stats.overall);
  const hasAnyData = stats.matchesPlayed > 0 || stats.totalPlaySeconds > 0;

  const difficultyKeys: AiDifficultyKey[] = [...BOT_DIFFICULTIES];
  if (stats.byDifficulty.mixed) {
    difficultyKeys.push('mixed');
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card stats-modal" onClick={(e) => e.stopPropagation()}>
        <div className="drawer-head">
          <h2 className="stats-modal-title">
            <IconTrophy size={18} />
            <span>Your Personal Stats</span>
          </h2>
          <button
            type="button"
            className="btn btn-ghost btn-xs btn-icon-only"
            aria-label="Close stats"
            onClick={onClose}
          >
            <IconClose size={15} />
          </button>
        </div>

        <p className="muted-small">
          Saved locally on this device — works online and in Airplane Mode.
        </p>

        {/* 3-Card Summary */}
        <div className="stats-summary-grid">
          <div className="stat-tile">
            <span className="stat-tile-label">AI Win Rate</span>
            <strong className="stat-tile-value">
              {aiWinRate !== null ? `${aiWinRate}%` : '—'}
            </strong>
            <span className="stat-tile-sub">
              {aiTotal > 0
                ? `${stats.vsAi.wins}W · ${stats.vsAi.losses}L${stats.vsAi.draws > 0 ? ` · ${stats.vsAi.draws}D` : ''}`
                : 'No AI matches yet'}
            </span>
          </div>

          <div className="stat-tile">
            <span className="stat-tile-label">Play Time</span>
            <strong className="stat-tile-value">
              {formatPlayTime(stats.totalPlaySeconds)}
            </strong>
            <span className="stat-tile-sub">
              {stats.matchesPlayed} {stats.matchesPlayed === 1 ? 'match' : 'matches'}
            </span>
          </div>

          <div className="stat-tile">
            <span className="stat-tile-label">AI Win Streak</span>
            <strong className="stat-tile-value">{stats.currentAiStreak}</strong>
            <span className="stat-tile-sub">Best: {stats.bestAiStreak}</span>
          </div>
        </div>

        {/* Win Rate by AI Difficulty */}
        <div className="stats-section">
          <div className="stats-section-head">
            <h3>Win Rate vs AI Difficulty</h3>
            {overallTotal > aiTotal && overallWinRate !== null && (
              <span className="muted-tiny">
                All Modes: {overallWinRate}% ({stats.overall.wins}W–{stats.overall.losses}L)
              </span>
            )}
          </div>

          <div className="stats-diff-list">
            {difficultyKeys.map((diff) => {
              const bucket = stats.byDifficulty[diff];
              const total = bucket ? bucket.wins + bucket.losses + bucket.draws : 0;
              const rate = computeWinRate(bucket);
              const label = diff === 'mixed' ? 'Mixed AI' : BOT_DIFFICULTY_LABELS[diff];
              const tagClass = diff === 'mixed' ? 'tag-gold' : `tag-bot-${diff}`;

              return (
                <div key={diff} className="stats-diff-row">
                  <span className={`tag tag-bot ${tagClass} stats-diff-badge`}>
                    {label}
                  </span>
                  <div className="stats-bar-track" aria-hidden="true">
                    <div
                      className="stats-bar-fill"
                      style={{ width: `${rate ?? 0}%` }}
                    />
                  </div>
                  <span className="stats-diff-record">
                    {total > 0 ? `${bucket!.wins}W–${bucket!.losses}L` : '0 games'}
                  </span>
                  <strong className="stats-diff-pct">
                    {rate !== null ? `${rate}%` : '—'}
                  </strong>
                </div>
              );
            })}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="stats-modal-footer">
          <div>
            {!confirmReset ? (
              <button
                type="button"
                className="btn btn-ghost btn-xs"
                disabled={!hasAnyData}
                onClick={() => setConfirmReset(true)}
              >
                Reset Stats
              </button>
            ) : (
              <div className="stats-reset-confirm">
                <button
                  type="button"
                  className="btn btn-danger-ghost btn-xs"
                  onClick={() => {
                    onReset();
                    setConfirmReset(false);
                  }}
                >
                  Confirm Reset?
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-xs"
                  onClick={() => setConfirmReset(false)}
                >
                  Cancel
                </button>
              </div>
            )}
          </div>

          <button type="button" className="btn btn-gold btn-sm" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
