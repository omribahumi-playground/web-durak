import React, { useState } from 'react';
import { Card } from '../game/types';
import { IconBook, IconDownload, IconEye, IconGlobe, IconQr } from './Icons';
import { PlayingCard, SuitIcon } from './PlayingCard';
import { QrScannerModal } from './QrCodeTools';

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
  isOffline: boolean;
  onInstallPwa: () => void;
  onOpenPublicServers: () => void;
  onCreateSolo: (maxPlayers: 2 | 3 | 4) => void;
  onCreateAiBattle: (maxPlayers: 2 | 3 | 4) => void;
  onHostRoom: (maxPlayers: 2 | 3 | 4) => void;
  onJoinRoom: (roomCode: string) => void;
  onJoinManualOffer: (offerCode: string) => Promise<string>;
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
  isOffline,
  onInstallPwa,
  onOpenPublicServers,
  onCreateSolo,
  onCreateAiBattle,
  onHostRoom,
  onJoinRoom,
  onJoinManualOffer,
  onOpenRules,
}) => {
  const [joinCode, setJoinCode] = useState(initialJoinCode);
  const [hostSize, setHostSize] = useState<2 | 3 | 4>(2);
  const [showManual, setShowManual] = useState(false);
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
    } catch (err) {
      setManualError(err instanceof Error ? err.message : 'Invalid invite code.');
      setShowManual(true);
    } finally {
      setManualBusy(false);
    }
  };

  return (
    <div className="home-shell">
      <div className="table-atmosphere" aria-hidden="true">
        <span className="dust-mote mote-1" />
        <span className="dust-mote mote-2" />
        <span className="dust-mote mote-3" />
        <span className="dust-mote mote-4" />
      </div>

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
          Play Durak with friends or challenge computer opponents — 2 to 4 players
        </p>

        <div className="name-bar">
          <label htmlFor="player-name-input">Your Name</label>
          <input
            id="player-name-input"
            type="text"
            maxLength={20}
            value={localName}
            onChange={(e) => onNameChange(e.target.value)}
            placeholder="Enter display name"
          />
          <button type="button" className="btn btn-ghost btn-icon-row" onClick={onOpenRules}>
            <IconBook size={15} />
            <span>How to Play</span>
          </button>
          {canInstallPwa && (
            <button type="button" className="btn btn-gold btn-sm btn-icon-row" onClick={onInstallPwa}>
              <IconDownload size={15} />
              <span>Install Offline App</span>
            </button>
          )}
          {isOffline && (
            <span className="status-pill status-connecting">
              <span className="status-dot" />
              Airplane / Offline Mode
            </span>
          )}
        </div>
      </div>

      <section className="panel public-banner reveal-2">
        <div className="public-banner-info">
          <div className="panel-badge badge-emerald">Public Halls &amp; Chat</div>
          <h2>Browse Public Halls &amp; Open Tables</h2>
          <p className="muted">
            Hang out in public halls (<strong>{publicServerName}</strong>, Casual Lounge, Competitive Arena, or your own custom hall), chat with other players, and jump into live tables in one click.
          </p>
        </div>
        <div className="public-banner-cta">
          <div className="public-banner-stats">
            <span>{publicOnlineCount} online</span>
            <span>·</span>
            <span>{publicTablesCount} live tables</span>
          </div>
          <button
            type="button"
            className="btn btn-primary btn-lg btn-icon-row"
            onClick={onOpenPublicServers}
          >
            <IconGlobe size={17} />
            <span>Enter Public Halls</span>
          </button>
        </div>
      </section>

      <div className="home-grid reveal-3">
        {/* Play vs Computer */}
        <section className="panel home-card">
          <div className="panel-badge">Offline &amp; Instant</div>
          <h2>Play vs Computer</h2>
          <p className="muted">
            Jump straight into a table filled with AI opponents. You can still invite friends or tweak rules in the lobby.
          </p>
          <div className="quick-sizes">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => onCreateSolo(2)}
            >
              1 vs 1 Bot
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => onCreateSolo(3)}
            >
              3 Players (2 Bots)
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => onCreateSolo(4)}
            >
              4 Players (3 Bots)
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-icon-row"
              onClick={() => onCreateAiBattle(4)}
            >
              <IconEye size={15} />
              <span>Watch AI Battle (Bots Only)</span>
            </button>
          </div>
        </section>

        {/* Host Multiplayer Room */}
        <section className="panel home-card">
          <div className="panel-badge badge-gold">Play With Friends</div>
          <h2>Create Multiplayer Room</h2>
          <p className="muted">
            Start a 2–4 player room and share the code with friends. Mix real players and computer opponents in any seat.
          </p>
          <div className="segmented-control" role="group" aria-label="Lobby size">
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
            className="btn btn-gold btn-full"
            onClick={() => onHostRoom(hostSize)}
          >
            Host {hostSize}-Player Room
          </button>
        </section>

        {/* Join Room */}
        <section className="panel home-card">
          <div className="panel-badge badge-emerald">Join Friend</div>
          <h2>Join a Room</h2>
          <p className="muted">
            Enter a 6-character Room Code from your friend, or scan their QR code when playing on local Wi-Fi.
          </p>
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

          <button
            type="button"
            className="btn btn-secondary btn-full btn-icon-row"
            disabled={manualBusy}
            onClick={() => setScannerOpen(true)}
          >
            <IconQr size={15} />
            <span>Scan Invite QR Code (Offline / Wi-Fi)</span>
          </button>

          <button
            type="button"
            className="link-toggle"
            onClick={() => setShowManual((v) => !v)}
          >
            {showManual ? 'Hide' : 'Paste'} Offline Invite Code
          </button>

          {showManual && (
            <div className="manual-box">
              <textarea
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
          )}
        </section>
      </div>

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
