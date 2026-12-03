import React, { useEffect, useId, useRef, useState } from 'react';
import type { TableTheme } from '../App';
import {
  IconClose,
  IconDownload,
  IconEdit,
  IconEye,
  IconPalette,
  IconQr,
  IconSettings,
  IconSoundOff,
  IconSoundOn,
} from './Icons';

export function hidePopoverById(id: string): void {
  if (typeof document === 'undefined') return;
  const el = document.getElementById(id) as (HTMLElement & { hidePopover?: () => void }) | null;
  if (el && typeof el.hidePopover === 'function') {
    try {
      el.hidePopover();
    } catch {
      // Ignore if popover is already closed
    }
  }
}

interface PopoverPanelProps {
  id: string;
  label: string;
  className?: string;
  children: React.ReactNode;
}

export const PopoverPanel: React.FC<PopoverPanelProps> = ({
  id,
  label,
  className = '',
  children,
}) => (
  <div
    id={id}
    aria-label={label}
    className={`panel popover-panel ${className}`.trim()}
    {...({ popover: 'auto' } as React.HTMLAttributes<HTMLDivElement>)}
  >
    {children}
  </div>
);

interface PlayerNamePillProps {
  localName: string;
  onNameChange: (name: string) => void;
  isOffline?: boolean;
}

export const PlayerNamePill: React.FC<PlayerNamePillProps> = ({
  localName,
  onNameChange,
  isOffline = false,
}) => {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(localName);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!editing) {
      setDraft(localName);
    }
  }, [editing, localName]);

  useEffect(() => {
    if (editing) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [editing]);

  const commit = () => {
    const trimmed = draft.trim();
    if (trimmed) {
      onNameChange(trimmed);
    } else {
      setDraft(localName);
    }
    setEditing(false);
  };

  if (editing) {
    return (
      <form
        className="name-pill name-pill-editing"
        onSubmit={(e) => {
          e.preventDefault();
          commit();
        }}
      >
        <input
          ref={inputRef}
          type="text"
          maxLength={20}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              setDraft(localName);
              setEditing(false);
            }
          }}
          placeholder="Your name"
          aria-label="Your display name"
        />
        <button type="submit" className="btn btn-gold btn-xs">
          Save
        </button>
      </form>
    );
  }

  return (
    <button
      type="button"
      className="name-pill"
      onClick={() => setEditing(true)}
      title="Click to change your display name"
      aria-label={`Player name: ${localName || 'Player'}. Click to edit.`}
    >
      <span className={`status-dot ${isOffline ? 'dot-amber' : 'dot-live'}`} aria-hidden="true" />
      <span className="name-pill-text">{localName.trim() || 'Player'}</span>
      <IconEdit size={12} className="name-pill-edit-icon" />
    </button>
  );
};

interface SettingsPopoverProps {
  tableTheme: TableTheme;
  fourColorDeck: boolean;
  soundEnabled: boolean;
  onSelectTheme: (theme: TableTheme) => void;
  onToggleFourColorDeck: () => void;
  onToggleSound: () => void;
  canInstallPwa?: boolean;
  isPwaInstalled?: boolean;
  onInstallPwa?: () => void;
  onOpenOfflineQr?: () => void;
  onWatchAiBattle?: () => void;
  compact?: boolean;
}

const THEME_OPTIONS: { id: TableTheme; label: string }[] = [
  { id: 'emerald', label: 'Emerald' },
  { id: 'navy', label: 'Monte Carlo' },
  { id: 'obsidian', label: 'Obsidian' },
];

export const SettingsPopover: React.FC<SettingsPopoverProps> = ({
  tableTheme,
  fourColorDeck,
  soundEnabled,
  onSelectTheme,
  onToggleFourColorDeck,
  onToggleSound,
  canInstallPwa = false,
  isPwaInstalled = false,
  onInstallPwa,
  onOpenOfflineQr,
  onWatchAiBattle,
  compact = true,
}) => {
  const rawId = useId();
  const popoverId = `settings-pop-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const showExtrasSection =
    canInstallPwa || isPwaInstalled || Boolean(onOpenOfflineQr) || Boolean(onWatchAiBattle);

  return (
    <div className="popover-anchor-wrap">
      <button
        type="button"
        className={`btn btn-ghost btn-sm ${compact ? 'btn-icon-only' : 'btn-icon-row'}`}
        popoverTarget={popoverId}
        title="Appearance, audio & offline settings"
        aria-label="Settings"
      >
        <IconSettings size={15} />
        {!compact && <span>Settings</span>}
      </button>

      <PopoverPanel id={popoverId} label="Appearance and offline settings" className="settings-popover">
        <div className="popover-head">
          <strong>Appearance &amp; Settings</strong>
          <button
            type="button"
            className="btn btn-ghost btn-xs btn-icon-only"
            onClick={() => hidePopoverById(popoverId)}
            aria-label="Close settings"
          >
            <IconClose size={13} />
          </button>
        </div>

        <div className="popover-section">
          <div className="popover-label">Table Felt Theme</div>
          <div className="segmented-control compact-theme-seg">
            {THEME_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`seg-btn ${tableTheme === opt.id ? 'active' : ''}`}
                onClick={() => onSelectTheme(opt.id)}
              >
                <span className={`theme-swatch swatch-${opt.id}`} aria-hidden="true" />
                <span>{opt.label}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="popover-toggle-list">
          <button
            type="button"
            className={`btn btn-sm btn-full popover-row-btn ${fourColorDeck ? 'btn-gold' : 'btn-secondary'}`}
            onClick={onToggleFourColorDeck}
          >
            <span className="btn-icon-row">
              <IconPalette size={14} />
              <span>4-Color Deck</span>
            </span>
            <span className="popover-pill-val">{fourColorDeck ? 'ON' : 'OFF'}</span>
          </button>

          <button
            type="button"
            className="btn btn-secondary btn-sm btn-full popover-row-btn"
            onClick={onToggleSound}
          >
            <span className="btn-icon-row">
              {soundEnabled ? <IconSoundOn size={14} /> : <IconSoundOff size={14} />}
              <span>Sound Effects</span>
            </span>
            <span className="popover-pill-val">{soundEnabled ? 'ON' : 'Muted'}</span>
          </button>
        </div>

        {showExtrasSection && (
          <div className="popover-section popover-divider">
            <div className="popover-label">Offline &amp; Extras</div>
            <div className="popover-toggle-list">
              {canInstallPwa && onInstallPwa && (
                <button
                  type="button"
                  className="btn btn-gold btn-sm btn-full btn-icon-row"
                  onClick={() => {
                    hidePopoverById(popoverId);
                    onInstallPwa();
                  }}
                >
                  <IconDownload size={14} />
                  <span>Install Offline App (PWA)</span>
                </button>
              )}
              {!canInstallPwa && isPwaInstalled && (
                <div className="offline-installed-badge">Installed for Offline Play</div>
              )}
              {onOpenOfflineQr && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm btn-full btn-icon-row"
                  onClick={() => {
                    hidePopoverById(popoverId);
                    onOpenOfflineQr();
                  }}
                >
                  <IconQr size={14} />
                  <span>Local Hotspot / Wi-Fi QR Pair</span>
                </button>
              )}
              {onWatchAiBattle && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm btn-full btn-icon-row"
                  onClick={() => {
                    hidePopoverById(popoverId);
                    onWatchAiBattle();
                  }}
                >
                  <IconEye size={14} />
                  <span>Watch AI Battle (Bots Only)</span>
                </button>
              )}
            </div>
          </div>
        )}
      </PopoverPanel>
    </div>
  );
};
