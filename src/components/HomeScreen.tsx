import React, { useState } from 'react';
import type { TableTheme } from '../App';
import { computeWinRate, PlayerStats } from '../game/stats';
import { Card } from '../game/types';
import { IconBook, IconClose, IconGlobe, IconPlane, IconQr, IconTrophy } from './Icons';
import { PlayingCard, SuitIcon } from './PlayingCard';
import { QrScannerModal } from './QrCodeTools';
import { PlayerNamePill, SettingsPopover } from './UiPopovers';

const HERO_ROYAL_CARDS: { card: Card; isTrump?: boolean }[] = [
  { card: { id: 'hero-10s', suit: 'spades', rank: 10 } },
  { card: { id: 'hero-jc', suit: 'clubs', rank: 11 } },
  { card: { id: 'hero-qd', suit: 'diamonds', rank: 12 }, isTrump: true },
  { card: { id: 'hero-kh', suit: 'hearts', rank: 13 } },
  { card: { id: 'hero-as', suit: 'spades', rank: 14 } },
];

interface HomeScreenProps {
  localName: string;
  onNameChange: (name: string) => void;
  initialJoinCode?: string;
  publicOnlineCount: number;
  publicTablesCount: number;
  publicServerName: string;
  canInstallPwa: boolean;
  isPwaInstalled: boolean;
  isOffline: boolean;
  tableTheme: TableTheme;
  fourColorDeck: boolean;
  soundEnabled: boolean;
  onSelectTheme: (theme: TableTheme) => void;
  onToggleFourColorDeck: () => void;
  onToggleSound: () => void;
  onInstallPwa: () => void;
  onOpenPublicServers: () => void;
  onCreateSolo: (maxPlayers: 2 | 3 | 4) => void;
  onCreateAiBattle: (maxPlayers: 2 | 3 | 4) => void;
  onHostRoom: (maxPlayers: 2 | 3 | 4) => void;
  onJoinRoom: (roomCode: string) => void;
  onJoinManualOffer: (offerCode: string) => Promise<string>;
  playerStats: PlayerStats;
  onOpenStats: () => void;
  onOpenRules: () => void;
}

export const HomeScreen: React.FC<HomeScreenProps> = ({
  localName,
  onNameChange,
  initialJoinCode = '',
  publicOnlineCount,
  publicTablesCount,
  publicServerName,
  canInstallPwa,
  isPwaInstalled,
  isOffline,
  tableTheme,
  fourColorDeck,
  soundEnabled,
  onSelectTheme,
  onToggleFourColorDeck,
  onToggleSound,
  onInstallPwa,
  onOpenPublicServers,
  onCreateSolo,
  onCreateAiBattle,
  onHostRoom,
  onJoinRoom,
  onJoinManualOffer,
  playerStats,
  onOpenStats,
  onOpenRules,
}) => {
  const [soloSize, setSoloSize] = useState<2 | 3 | 4>(2);
  const [hostSize, setHostSize] = useState<2 | 3 | 4>(4);
  const [friendsTab, setFriendsTab] = useState<'host' | 'join'>(
    initialJoinCode ? 'join' : 'host',
  );
  const [joinCode, setJoinCode] = useState(initialJoinCode);
  const [offlineQrOpen, setOfflineQrOpen] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [manualOffer, setManualOffer] = useState('');
  const [manualError, setManualError] = useState('');
  const [manualBusy, setManualBusy] = useState(false);

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = joinCode.trim().toUpperCase();
    if (!cleaned) return;
    onJoinRoom(cleaned);
  };

  const handleManualJoin = async (codeOverride?: string) => {
    const code = (codeOverride ?? manualOffer).trim();
    if (!code) return;
    setManualError('');
    setManualBusy(true);
    try {
      await onJoinManualOffer(code);
      setOfflineQrOpen(false);
    } catch (err) {
      setManualError(err instanceof Error ? err.message : 'Invalid invite code.');
      setOfflineQrOpen(true);
    } finally {
      setManualBusy(false);
    }
  };

  const tableWord = publicTablesCount === 1 ? 'table' : 'tables';
  const aiWinRate = computeWinRate(playerStats.vsAi);

  return (
    <div className="home-shell">
      <div className="table-atmosphere" aria-hidden="true">
        <span className="dust-mote mote-1" />
        <span className="dust-mote mote-2" />
        <span className="dust-mote mote-3" />
        <span className="dust-mote mote-4" />
      </div>

      {/* Slim Top Utility Bar */}
      <header className="home-topbar">
        <PlayerNamePill
          localName={localName}
          onNameChange={onNameChange}
          isOffline={isOffline}
        />

        <div className="home-topbar-actions">
          <button
            type="button"
            className="btn btn-ghost btn-sm btn-icon-row"
            onClick={onOpenStats}
            title="View your personal win rate and play time"
          >
            <IconTrophy size={14} />
            <span>Stats</span>
            {aiWinRate !== null && (
              <span className="stats-badge-pct">{aiWinRate}%</span>
            )}
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm btn-icon-row"
            onClick={onOpenRules}
          >
            <IconBook size={14} />
            <span className="home-rules-label-full">How to Play</span>
            <span className="home-rules-label-short">Rules</span>
          </button>
          <SettingsPopover
            tableTheme={tableTheme}
            fourColorDeck={fourColorDeck}
            soundEnabled={soundEnabled}
            onSelectTheme={onSelectTheme}
            onToggleFourColorDeck={onToggleFourColorDeck}
            onToggleSound={onToggleSound}
            canInstallPwa={canInstallPwa}
            isPwaInstalled={isPwaInstalled}
            onInstallPwa={onInstallPwa}
            onOpenOfflineQr={() => setOfflineQrOpen(true)}
            onWatchAiBattle={() => onCreateAiBattle(4)}
          />
        </div>
      </header>

      {/* Contextual Offline / Airplane Banner (auto-surfaces only when offline) */}
      {isOffline && (
        <div className="offline-context-bar" role="status">
          <span className="offline-context-text">
            <IconPlane size={15} />
            <span>
              <strong>Offline / Airplane Mode</strong> — Play vs AI or pair on a local hotspot
            </span>
          </span>
          <button
            type="button"
            className="btn btn-gold btn-xs btn-icon-row"
            onClick={() => setOfflineQrOpen(true)}
          >
            <IconQr size={13} />
            <span>Hotspot QR Pair</span>
          </button>
        </div>
      )}

      {/* Compact Royal Hero */}
      <div className="home-hero reveal-1">
        <div className="hero-card-fan" aria-hidden="true">
          {HERO_ROYAL_CARDS.map((item, idx) => {
            const offset = idx - 2;
            return (
              <div
                key={item.card.id}
                className="hero-fan-slot"
                style={
                  {
                    '--hero-rot': `${offset * 9}deg`,
                    '--hero-x': `${offset * 30}px`,
                    '--hero-y': `${Math.abs(offset) * Math.abs(offset) * 5}px`,
                    '--hero-delay': `${idx * 0.28}s`,
                  } as React.CSSProperties
                }
              >
                <PlayingCard
                  card={item.card}
                  isTrump={item.isTrump}
                  size="sm"
                  className="hero-showcase-card"
                />
              </div>
            );
          })}
        </div>

        <h1 className="home-title">DURAK</h1>
        <div className="hero-brass-divider" aria-hidden="true">
          <span className="divider-line" />
          <SuitIcon suit="spades" className="divider-suit" />
          <SuitIcon suit="hearts" className="divider-suit divider-suit-red" />
          <SuitIcon suit="diamonds" className="divider-suit divider-suit-red" />
          <SuitIcon suit="clubs" className="divider-suit" />
          <span className="divider-line" />
        </div>
        <p className="home-subtitle">
          Classic Russian card game — 2 to 4 players
        </p>
      </div>

      {/* 2-Column Primary Action Deck */}
      <div className="home-action-deck reveal-2">
        {/* Card 1: Play vs AI */}
        <section className="panel home-card">
          <div className="home-card-head">
            <span className="panel-badge">Instant Solo</span>
          </div>
          <h2>Play vs AI</h2>
          <p className="muted home-card-desc">
            Jump straight into a table with computer opponents. Tweak rules or invite friends inside.
          </p>

          <div className="home-card-controls">
            <div className="segmented-control" role="group" aria-label="Solo match size">
              {([2, 3, 4] as const).map((size) => (
                <button
                  key={size}
                  type="button"
                  className={`seg-btn ${soloSize === size ? 'active' : ''}`}
                  onClick={() => setSoloSize(size)}
                >
                  {size === 2 ? '1 vs 1' : `${size} Players`}
                </button>
              ))}
            </div>

            <button
              type="button"
              className="btn btn-gold btn-full"
              onClick={() => onCreateSolo(soloSize)}
            >
              Start {soloSize}-Player Match
            </button>
          </div>
        </section>

        {/* Card 2: Play with Friends */}
        <section className="panel home-card">
          <div className="home-card-head">
            <span className="panel-badge badge-gold">Multiplayer</span>
            <div className="segmented-control compact-mode-seg" role="tablist" aria-label="Multiplayer mode">
              <button
                type="button"
                role="tab"
                aria-selected={friendsTab === 'host'}
                className={`seg-btn ${friendsTab === 'host' ? 'active' : ''}`}
                onClick={() => setFriendsTab('host')}
              >
                Host
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={friendsTab === 'join'}
                className={`seg-btn ${friendsTab === 'join' ? 'active' : ''}`}
                onClick={() => setFriendsTab('join')}
              >
                Join
              </button>
            </div>
          </div>

          <h2>Play with Friends</h2>
          <p className="muted home-card-desc">
            Create a 2–4 seat room to share with friends, or enter a 6-character room code to join.
          </p>

          <div className="home-card-controls">
            {friendsTab === 'host' ? (
              <>
                <div className="segmented-control" role="group" aria-label="Lobby seats">
                  {([2, 3, 4] as const).map((size) => (
                    <button
                      key={size}
                      type="button"
                      className={`seg-btn ${hostSize === size ? 'active' : ''}`}
                      onClick={() => setHostSize(size)}
                    >
                      {size} Seats
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  className="btn btn-primary btn-full"
                  onClick={() => onHostRoom(hostSize)}
                >
                  Create {hostSize}-Seat Room
                </button>
              </>
            ) : (
              <form className="join-form" onSubmit={handleJoinSubmit}>
                <input
                  type="text"
                  className="code-input"
                  maxLength={8}
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  placeholder="ROOM CODE"
                  aria-label="Room code"
                />
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={!joinCode.trim()}
                >
                  Join
                </button>
              </form>
            )}
          </div>
        </section>
      </div>

      {/* Compact Public Halls Strip */}
      <section className={`panel public-strip reveal-3 ${isOffline ? 'public-strip-offline' : ''}`}>
        <div className="public-strip-info">
          <div className="public-strip-title">
            <span className={`status-dot ${isOffline ? 'dot-muted' : 'dot-live'}`} aria-hidden="true" />
            <strong>Public Halls &amp; Open Tables</strong>
          </div>
          <div className="public-strip-meta">
            {isOffline
              ? 'Requires internet connection — unavailable in Airplane Mode'
              : `${publicOnlineCount} online · ${publicTablesCount} live ${tableWord} · ${publicServerName}`}
          </div>
        </div>
        <button
          type="button"
          className="btn btn-primary btn-sm btn-icon-row"
          disabled={isOffline}
          onClick={onOpenPublicServers}
        >
          <IconGlobe size={15} />
          <span>{isOffline ? 'Offline' : 'Browse Halls'}</span>
        </button>
      </section>

      {/* Offline Hotspot / Wi-Fi QR Pairing Modal (opened from Settings or Offline Banner) */}
      {offlineQrOpen && (
        <div className="modal-backdrop" onClick={() => setOfflineQrOpen(false)}>
          <div className="modal-card offline-qr-modal" onClick={(e) => e.stopPropagation()}>
            <div className="drawer-head">
              <h2>Offline Hotspot / Wi-Fi QR Pair</h2>
              <button
                type="button"
                className="btn btn-ghost btn-xs btn-icon-only"
                aria-label="Close offline pairing"
                onClick={() => setOfflineQrOpen(false)}
              >
                <IconClose size={15} />
              </button>
            </div>
            <p className="muted-small">
              Join a friend&apos;s table on the same local hotspot or airplane Wi-Fi with no internet.
              To host an offline table, start a room and open <strong>Share / Hotspot QR</strong> in the lobby.
            </p>

            <button
              type="button"
              className="btn btn-gold btn-full btn-icon-row"
              disabled={manualBusy}
              onClick={() => setScannerOpen(true)}
            >
              <IconQr size={16} />
              <span>Scan Host&apos;s Invite QR Code</span>
            </button>

            <div className="manual-box">
              <label htmlFor="offline-invite-code" className="muted-small">
                Or paste friend&apos;s invite code:
              </label>
              <textarea
                id="offline-invite-code"
                rows={3}
                value={manualOffer}
                onChange={(e) => setManualOffer(e.target.value)}
                placeholder="Paste your friend's invite code here..."
              />
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={!manualOffer.trim() || manualBusy}
                onClick={() => void handleManualJoin()}
              >
                {manualBusy ? 'Creating Reply QR...' : 'Create Reply QR & Code'}
              </button>
              {manualError && <p className="error-text">{manualError}</p>}
            </div>
          </div>
        </div>
      )}

      {scannerOpen && (
        <QrScannerModal
          title="Scan Invite QR Code"
          hint="Point your camera at your friend's invite QR code to connect over Wi-Fi."
          onClose={() => setScannerOpen(false)}
          onScan={(decoded) => {
            setScannerOpen(false);
            setManualOffer(decoded);
            void handleManualJoin(decoded);
          }}
        />
      )}
    </div>
  );
};
