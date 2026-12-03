import React, { useId, useState } from 'react';
import type { TableTheme } from '../App';
import {
  BOT_DIFFICULTIES,
  BOT_DIFFICULTY_LABELS,
  BotDifficulty,
  ChatMessage,
  GameSettings,
  LobbyState,
} from '../game/types';
import type { BotSpeed } from '../hooks/useDurakSession';
import { PublicServerInfo } from '../net/publicServer';
import { SignalingStatus } from '../net/webrtc';
import {
  IconBook,
  IconBot,
  IconChevronDown,
  IconClose,
  IconCopy,
  IconMegaphone,
  IconMore,
  IconQr,
  IconShare,
  IconUser,
} from './Icons';
import { QrCodeDisplay, QrScannerModal } from './QrCodeTools';
import { PopoverPanel, SettingsPopover, hidePopoverById } from './UiPopovers';

interface LobbyViewProps {
  role: 'host' | 'guest';
  lobby: LobbyState;
  myPlayerId: string;
  signalingStatus: SignalingStatus;
  guestStatus: string;
  connectionNote: string;
  rttMs: number | null;
  chatMessages: ChatMessage[];
  fourColorDeck: boolean;
  tableTheme: TableTheme;
  soundEnabled: boolean;
  canInstallPwa: boolean;
  isPwaInstalled: boolean;
  isOffline: boolean;
  isPublicTable: boolean;
  publicTableTitle: string;
  activeServer: PublicServerInfo;
  allServers: PublicServerInfo[];
  onTogglePublicTable: (next: boolean) => void;
  onPublicTableTitleChange: (title: string) => void;
  onSelectPublicServer: (serverId: string) => void;
  onPostInviteToServerChat: () => void;
  onToggleFourColorDeck: () => void;
  onSelectTheme: (theme: TableTheme) => void;
  onToggleSound: () => void;
  onInstallPwa: () => void;
  botSpeed: BotSpeed;
  onChangeBotSpeed: (speed: BotSpeed) => void;
  onUpdateSettings: (patch: Partial<GameSettings>) => void;
  onToggleSeatBot: (seatIndex: number) => void;
  onSetSeatBotDifficulty: (seatIndex: number, difficulty: BotDifficulty) => void;
  onFillWithBots: () => void;
  onStartGame: () => void;
  onSendChat: (text: string) => void;
  onCreateManualInvite: () => Promise<{ peerId: string; offerCode: string }>;
  onApplyManualAnswer: (peerId: string, answerCode: string) => Promise<void>;
  onOpenRules: () => void;
  onLeave: () => void;
}

const BOT_SPEED_OPTIONS: { value: BotSpeed; label: string; desc: string }[] = [
  { value: 0.5, label: 'Slow', desc: 'Slow (~2.5s/move) — extra relaxed pace to read every play.' },
  { value: 1, label: 'Normal', desc: 'Normal (~1.2s/move) — comfortable human pace with clear Bito pauses.' },
  { value: 2, label: 'Fast', desc: 'Fast (~0.6s/move) — brisk tempo for experienced players.' },
  { value: 4, label: 'Turbo', desc: 'Turbo (~0.3s/move) — rapid-fire AI turns.' },
];

const DIFFICULTY_DESCRIPTIONS: Record<BotDifficulty, string> = {
  easy: 'Relaxed play with occasional mistakes — great for learning.',
  normal: 'Solid fundamentals: smart trump conservation, pair leads, and tactical takes.',
  hard: 'Strong defense planning, careful card play, and steady endgame pressure.',
  extreme: 'Sharp card tracking, aggressive pressure, and tough endgame play.',
  master: 'Remembers played cards, plans moves ahead, and plays near-perfect endgames.',
};

export const LobbyView: React.FC<LobbyViewProps> = ({
  role,
  lobby,
  myPlayerId,
  signalingStatus,
  guestStatus,
  connectionNote,
  chatMessages,
  fourColorDeck,
  tableTheme,
  soundEnabled,
  canInstallPwa,
  isPwaInstalled,
  isOffline,
  isPublicTable,
  publicTableTitle,
  activeServer,
  allServers,
  onTogglePublicTable,
  onPublicTableTitleChange,
  onSelectPublicServer,
  onPostInviteToServerChat,
  onToggleFourColorDeck,
  onSelectTheme,
  onToggleSound,
  onInstallPwa,
  botSpeed,
  onChangeBotSpeed,
  onUpdateSettings,
  onToggleSeatBot,
  onSetSeatBotDifficulty,
  onFillWithBots,
  onStartGame,
  onSendChat,
  onCreateManualInvite,
  onApplyManualAnswer,
  onOpenRules,
  onLeave,
}) => {
  const [copied, setCopied] = useState<'code' | 'link' | 'offer' | 'invite' | null>(null);
  const [chatInput, setChatInput] = useState('');
  const [rightTab, setRightTab] = useState<'rules' | 'chat'>('rules');
  const [mobileTab, setMobileTab] = useState<'seats' | 'rules' | 'chat'>('seats');
  const [offlineQrModalOpen, setOfflineQrModalOpen] = useState(false);
  const [scanAnswerOpen, setScanAnswerOpen] = useState(false);
  const [manualPending, setManualPending] = useState<{ peerId: string; offerCode: string } | null>(null);
  const [manualAnswerInput, setManualAnswerInput] = useState('');
  const [manualMsg, setManualMsg] = useState('');
  const [manualBusy, setManualBusy] = useState(false);

  const rawId = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const sharePopoverId = `lobby-share-${rawId}`;
  const seatMenuPopoverId = `lobby-seat-menu-${rawId}`;

  const isHost = role === 'host';
  const filledCount = lobby.seats.filter((s) => s.kind !== 'open').length;
  const openCount = lobby.seats.length - filledCount;
  const isAiOnlyLobby =
    filledCount >= 2 &&
    lobby.seats.every((s) => s.kind === 'bot' || s.kind === 'open');
  const showDirectHotspotBtn = isHost && (isOffline || signalingStatus === 'offline');

  const copyText = (text: string, which: 'code' | 'link' | 'offer') => {
    void navigator.clipboard?.writeText(text);
    setCopied(which);
    setTimeout(() => setCopied(null), 2000);
  };

  const shareUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}?join=${lobby.roomCode}`
      : '';

  const handleGenerateOffer = async () => {
    setManualMsg('');
    setManualBusy(true);
    try {
      const offer = await onCreateManualInvite();
      setManualPending(offer);
    } catch (err) {
      setManualMsg(err instanceof Error ? err.message : 'Failed to create invite.');
    } finally {
      setManualBusy(false);
    }
  };

  const handleApplyAnswer = async (codeOverride?: string) => {
    if (!manualPending) return;
    const code = (codeOverride ?? manualAnswerInput).trim();
    if (!code) return;
    setManualMsg('');
    setManualBusy(true);
    try {
      await onApplyManualAnswer(manualPending.peerId, code);
      setManualPending(null);
      setManualAnswerInput('');
      setManualMsg('Connecting... Your friend will appear in a seat shortly.');
    } catch (err) {
      setManualMsg(err instanceof Error ? err.message : 'Invalid reply code.');
    } finally {
      setManualBusy(false);
    }
  };

  const handleChatSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim()) return;
    onSendChat(chatInput);
    setChatInput('');
  };

  const statusTone = isHost
    ? signalingStatus === 'connected'
      ? 'connected'
      : signalingStatus === 'connecting'
        ? 'connecting'
        : 'offline'
    : guestStatus === 'connected'
      ? 'connected'
      : 'connecting';

  const statusLabel = isHost
    ? signalingStatus === 'connected'
      ? 'Room Live'
      : signalingStatus === 'connecting'
        ? 'Opening...'
        : 'Offline'
    : guestStatus === 'connected'
      ? 'Connected'
      : guestStatus;

  const renderRulesContent = () => (
    <div className="lobby-rules-content">
      <div className="lobby-rules-2col">
        <div className="setting-group">
          <label>Lobby Size</label>
          <div className="segmented-control">
            {([2, 3, 4] as const).map((n) => (
              <button
                key={n}
                type="button"
                disabled={!isHost}
                className={`seg-btn ${lobby.settings.maxPlayers === n ? 'active' : ''}`}
                onClick={() => onUpdateSettings({ maxPlayers: n })}
              >
                {n}P
              </button>
            ))}
          </div>
        </div>

        <div className="setting-group">
          <label>Deck Size</label>
          <div className="segmented-control">
            {([24, 36, 52] as const).map((size) => (
              <button
                key={size}
                type="button"
                disabled={!isHost}
                className={`seg-btn ${lobby.settings.deckSize === size ? 'active' : ''}`}
                onClick={() => onUpdateSettings({ deckSize: size })}
              >
                {size}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="setting-group">
        <label>Game Mode</label>
        <div className="segmented-control">
          <button
            type="button"
            disabled={!isHost}
            className={`seg-btn ${lobby.settings.variant === 'classic' ? 'active' : ''}`}
            onClick={() => onUpdateSettings({ variant: 'classic' })}
          >
            Classic (Throw-in)
          </button>
          <button
            type="button"
            disabled={!isHost}
            className={`seg-btn ${lobby.settings.variant === 'passing' ? 'active' : ''}`}
            onClick={() => onUpdateSettings({ variant: 'passing' })}
          >
            Passing Mode
          </button>
        </div>
        <p className="muted-tiny">
          {lobby.settings.variant === 'passing'
            ? 'Defender can pass an undefended attack to the next player with a matching rank.'
            : 'Classic throw-in rules: attackers may add cards matching any rank on the table.'}
        </p>
      </div>

      <div className="setting-group">
        <label>Computer AI Strength</label>
        <div className="segmented-control">
          {BOT_DIFFICULTIES.map((lvl) => (
            <button
              key={lvl}
              type="button"
              disabled={!isHost}
              className={`seg-btn ${lobby.settings.botDifficulty === lvl ? 'active' : ''}`}
              onClick={() => onUpdateSettings({ botDifficulty: lvl })}
            >
              {BOT_DIFFICULTY_LABELS[lvl]}
            </button>
          ))}
        </div>
        <p className="muted-tiny">
          {DIFFICULTY_DESCRIPTIONS[lobby.settings.botDifficulty]}
        </p>
      </div>

      <details className="advanced-rules-details">
        <summary>
          <span>Advanced Rules &amp; AI Speed</span>
          <IconChevronDown size={14} className="advanced-chevron" />
        </summary>
        <div className="advanced-rules-body">
          <div className="setting-group">
            <label>Computer AI Speed</label>
            <div className="segmented-control">
              {BOT_SPEED_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  disabled={!isHost}
                  className={`seg-btn ${botSpeed === opt.value ? 'active' : ''}`}
                  onClick={() => onChangeBotSpeed(opt.value)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <p className="muted-tiny">
              {BOT_SPEED_OPTIONS.find((o) => o.value === botSpeed)?.desc}
            </p>
          </div>

          <label className="checkbox-row">
            <input
              type="checkbox"
              disabled={!isHost}
              checked={lobby.settings.firstBoutLimitFive}
              onChange={(e) => onUpdateSettings({ firstBoutLimitFive: e.target.checked })}
            />
            <span>First bout capped at 5 attacks (until first discard)</span>
          </label>

          {lobby.settings.maxPlayers === 4 && (
            <label className="checkbox-row">
              <input
                type="checkbox"
                disabled={!isHost}
                checked={lobby.settings.neighborsOnlyThrowIn}
                onChange={(e) => onUpdateSettings({ neighborsOnlyThrowIn: e.target.checked })}
              />
              <span>Only defender&apos;s neighbors can throw in</span>
            </label>
          )}
        </div>
      </details>
    </div>
  );

  const renderChatContent = () => (
    <div className="lobby-chat-content">
      <div className="chat-feed">
        {chatMessages.length === 0 ? (
          <p className="muted-tiny">Say hello to everyone at the table.</p>
        ) : (
          chatMessages.map((m) => (
            <div key={m.id} className={`chat-line ${m.isSystem ? 'chat-system' : ''}`}>
              {!m.isSystem && <strong>{m.senderName}: </strong>}
              <span>{m.text}</span>
            </div>
          ))
        )}
      </div>
      <form className="chat-form" onSubmit={handleChatSubmit}>
        <input
          type="text"
          value={chatInput}
          onChange={(e) => setChatInput(e.target.value)}
          placeholder="Say hello..."
          maxLength={220}
        />
        <button type="submit" className="btn btn-secondary btn-sm">
          Send
        </button>
      </form>
    </div>
  );

  return (
    <div className="lobby-shell">
      {/* Unified Single-Row Topbar */}
      <header className="lobby-topbar">
        <div className="lobby-title-cluster">
          <button type="button" className="btn btn-danger-ghost btn-sm" onClick={onLeave}>
            ← Leave
          </button>
          <div>
            <span className="eyebrow">Multiplayer Table</span>
            <h1>Durak Lobby</h1>
          </div>
        </div>

        <div className="lobby-topbar-controls">
          {/* Room Code + Share / Hotspot QR */}
          <div className={`room-code-pill status-${statusTone}`} title={connectionNote || statusLabel}>
            <span className="status-dot" />
            <button
              type="button"
              className="room-code-copy-btn"
              onClick={() => copyText(lobby.roomCode, 'code')}
              title="Click to copy room code"
            >
              <span className="room-code-label">
                {showDirectHotspotBtn ? 'Offline' : 'Code'}
              </span>
              <strong className="room-code-inline">{lobby.roomCode}</strong>
              {copied === 'code' ? (
                <span className="copied-pill">Copied!</span>
              ) : (
                <IconCopy size={12} />
              )}
            </button>

            {showDirectHotspotBtn && (
              <button
                type="button"
                className="btn btn-gold btn-xs btn-icon-row"
                onClick={() => setOfflineQrModalOpen(true)}
              >
                <IconQr size={13} />
                <span>Hotspot QR</span>
              </button>
            )}

            <div className="popover-anchor-wrap">
              <button
                type="button"
                className="btn btn-secondary btn-xs btn-icon-row"
                popoverTarget={sharePopoverId}
              >
                <IconShare size={12} />
                <span>Share</span>
              </button>
              <PopoverPanel id={sharePopoverId} label="Share or invite friends" className="share-popover">
                <div className="popover-head">
                  <strong>Invite Friends</strong>
                  <button
                    type="button"
                    className="btn btn-ghost btn-xs btn-icon-only"
                    onClick={() => hidePopoverById(sharePopoverId)}
                    aria-label="Close invite menu"
                  >
                    <IconClose size={13} />
                  </button>
                </div>
                <div className="popover-toggle-list">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm btn-full btn-icon-row"
                    onClick={() => {
                      copyText(lobby.roomCode, 'code');
                      hidePopoverById(sharePopoverId);
                    }}
                  >
                    <IconCopy size={14} />
                    <span>{copied === 'code' ? 'Copied Code!' : `Copy Code (${lobby.roomCode})`}</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm btn-full btn-icon-row"
                    onClick={() => {
                      copyText(shareUrl, 'link');
                      hidePopoverById(sharePopoverId);
                    }}
                  >
                    <IconShare size={14} />
                    <span>{copied === 'link' ? 'Copied Link!' : 'Copy Invite Link'}</span>
                  </button>
                  {isHost && (
                    <button
                      type="button"
                      className="btn btn-gold btn-sm btn-full btn-icon-row"
                      onClick={() => {
                        hidePopoverById(sharePopoverId);
                        setOfflineQrModalOpen(true);
                      }}
                    >
                      <IconQr size={14} />
                      <span>Local Hotspot / Wi-Fi QR Pair</span>
                    </button>
                  )}
                </div>
              </PopoverPanel>
            </div>
          </div>

          {/* Inline Private | Public Pill */}
          {isHost && (
            <div className="segmented-control compact-seg" role="group" aria-label="Room visibility">
              <button
                type="button"
                className={`seg-btn ${!isPublicTable ? 'active' : ''}`}
                onClick={() => onTogglePublicTable(false)}
              >
                Private
              </button>
              <button
                type="button"
                className={`seg-btn ${isPublicTable ? 'active' : ''}`}
                onClick={() => onTogglePublicTable(true)}
              >
                Public
              </button>
            </div>
          )}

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
            onOpenOfflineQr={isHost ? () => setOfflineQrModalOpen(true) : undefined}
          />

          <button type="button" className="btn btn-ghost btn-sm btn-icon-row" onClick={onOpenRules}>
            <IconBook size={14} />
            <span className="hud-desktop-only">Rules</span>
          </button>
        </div>
      </header>

      {/* Conditional Public Listing Bar (only when Public is toggled ON) */}
      {isHost && isPublicTable && (
        <section className="panel public-listing-strip">
          <div className="public-listing-strip-fields">
            <select
              id="public-server-select"
              aria-label="Public Hall"
              className="bot-level-select"
              value={activeServer.id}
              onChange={(e) => onSelectPublicServer(e.target.value)}
            >
              {allServers.map((srv) => (
                <option key={srv.id} value={srv.id}>
                  {srv.icon} {srv.name}
                </option>
              ))}
            </select>

            <input
              id="public-table-title"
              type="text"
              maxLength={40}
              aria-label="Public table title"
              value={publicTableTitle}
              onChange={(e) => onPublicTableTitleChange(e.target.value)}
              placeholder="e.g. Friendly 4-Player Table"
            />
          </div>

          <button
            type="button"
            className="btn btn-primary btn-sm btn-icon-row"
            onClick={() => {
              onPostInviteToServerChat();
              setCopied('invite');
              setTimeout(() => setCopied(null), 2200);
            }}
          >
            <IconMegaphone size={14} />
            <span>
              {copied === 'invite'
                ? `Posted to ${activeServer.name}!`
                : `Post Invite to ${activeServer.name}`}
            </span>
          </button>
        </section>
      )}

      {/* Mobile Segmented Tabs */}
      <div className="segmented-control lobby-mobile-tabs" role="tablist" aria-label="Lobby sections">
        <button
          type="button"
          role="tab"
          aria-selected={mobileTab === 'seats'}
          className={`seg-btn ${mobileTab === 'seats' ? 'active' : ''}`}
          onClick={() => setMobileTab('seats')}
        >
          Seats ({filledCount}/{lobby.seats.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mobileTab === 'rules'}
          className={`seg-btn ${mobileTab === 'rules' ? 'active' : ''}`}
          onClick={() => setMobileTab('rules')}
        >
          Rules
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mobileTab === 'chat'}
          className={`seg-btn ${mobileTab === 'chat' ? 'active' : ''}`}
          onClick={() => setMobileTab('chat')}
        >
          Chat{chatMessages.length > 0 ? ` (${chatMessages.length})` : ''}
        </button>
      </div>

      {/* Main 2-Column Lobby Grid */}
      <div className="lobby-grid">
        {/* Left Column: Seats + Deal & Start CTA */}
        <div className={`lobby-main ${mobileTab !== 'seats' ? 'mobile-tab-hidden' : ''}`}>
          <section className="panel seats-panel">
            <div className="section-head">
              <div>
                <h2>
                  Table Seats ({filledCount}/{lobby.seats.length})
                </h2>
                <p className="muted-small">
                  Mix friends and computer players in any seat.
                </p>
              </div>
              {isHost && openCount > 0 && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={onFillWithBots}
                >
                  Fill Open with Bots
                </button>
              )}
            </div>

            <div className="seats-list">
              {lobby.seats.map((seat) => {
                const isMe = seat.playerId === myPlayerId;
                return (
                  <div key={seat.seatIndex} className={`seat-row seat-${seat.kind}`}>
                    <div className="seat-avatar">
                      {seat.kind === 'bot' ? (
                        <IconBot size={17} />
                      ) : seat.kind === 'open' ? (
                        '+'
                      ) : (
                        <IconUser size={17} />
                      )}
                    </div>
                    <div className="seat-info">
                      <div className="seat-name">
                        {seat.name}
                        {isMe && <span className="tag tag-you">You</span>}
                        {seat.kind === 'host' && <span className="tag tag-gold">Host</span>}
                        {seat.kind === 'remote' && <span className="tag tag-rtc">Friend</span>}
                        {seat.kind === 'bot' && (
                          <span className={`tag tag-bot tag-bot-${seat.botDifficulty ?? lobby.settings.botDifficulty}`}>
                            AI · {BOT_DIFFICULTY_LABELS[seat.botDifficulty ?? lobby.settings.botDifficulty]}
                          </span>
                        )}
                      </div>
                      <div className="seat-sub">
                        Seat {seat.seatIndex + 1} ·{' '}
                        {seat.kind === 'open'
                          ? 'Open for friend or AI bot'
                          : seat.kind === 'bot'
                            ? 'Computer player'
                            : seat.kind === 'host'
                              ? 'Room host'
                              : 'Connected player'}
                      </div>
                    </div>

                    {isHost && (
                      <div
                        className={`seat-controls ${
                          seat.seatIndex === 0 && seat.kind === 'host'
                            ? 'seat-controls-compact'
                            : ''
                        }`}
                      >
                        {seat.seatIndex === 0 && seat.kind === 'host' && (
                          <div className="popover-anchor-wrap">
                            <button
                              type="button"
                              className="btn btn-ghost btn-xs btn-icon-only"
                              popoverTarget={seatMenuPopoverId}
                              title="Host seat options"
                              aria-label="Host seat options"
                            >
                              <IconMore size={15} />
                            </button>
                            <PopoverPanel
                              id={seatMenuPopoverId}
                              label="Host seat options"
                              className="seat-overflow-popover"
                            >
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm btn-full"
                                onClick={() => {
                                  hidePopoverById(seatMenuPopoverId);
                                  onToggleSeatBot(0);
                                }}
                              >
                                Spectate (Use Bot)
                              </button>
                            </PopoverPanel>
                          </div>
                        )}
                        {seat.seatIndex === 0 && seat.kind === 'bot' && (
                          <>
                            <select
                              className="bot-level-select"
                              aria-label={`${seat.name} difficulty`}
                              value={seat.botDifficulty ?? lobby.settings.botDifficulty}
                              onChange={(e) =>
                                onSetSeatBotDifficulty(0, e.target.value as BotDifficulty)
                              }
                            >
                              {BOT_DIFFICULTIES.map((lvl) => (
                                <option key={lvl} value={lvl}>
                                  {BOT_DIFFICULTY_LABELS[lvl]}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => onToggleSeatBot(0)}
                            >
                              Take Seat
                            </button>
                          </>
                        )}
                        {seat.seatIndex > 0 && seat.kind === 'open' && (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => onToggleSeatBot(seat.seatIndex)}
                          >
                            + Add Bot
                          </button>
                        )}
                        {seat.seatIndex > 0 && seat.kind === 'bot' && (
                          <>
                            <select
                              className="bot-level-select"
                              aria-label={`${seat.name} difficulty`}
                              value={seat.botDifficulty ?? lobby.settings.botDifficulty}
                              onChange={(e) =>
                                onSetSeatBotDifficulty(
                                  seat.seatIndex,
                                  e.target.value as BotDifficulty,
                                )
                              }
                            >
                              {BOT_DIFFICULTIES.map((lvl) => (
                                <option key={lvl} value={lvl}>
                                  {BOT_DIFFICULTY_LABELS[lvl]}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              onClick={() => onToggleSeatBot(seat.seatIndex)}
                            >
                              Open Seat
                            </button>
                          </>
                        )}
                        {seat.seatIndex > 0 && seat.kind === 'remote' && (
                          <button
                            type="button"
                            className="btn btn-danger-ghost btn-sm"
                            onClick={() => onToggleSeatBot(seat.seatIndex)}
                          >
                            Replace w/ Bot
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* Desktop Start Bar (mobile uses sticky footer below) */}
          <div className="lobby-start-bar lobby-desktop-start">
            {isHost ? (
              <button
                type="button"
                className="btn btn-gold btn-lg btn-full"
                disabled={filledCount < 2}
                onClick={onStartGame}
              >
                {filledCount < 2
                  ? 'Add a Bot or Wait for a Friend (Min 2 Players)'
                  : isAiOnlyLobby
                    ? `Watch ${filledCount}-Bot AI Battle`
                    : `Deal Cards & Start ${filledCount}-Player Match`}
              </button>
            ) : (
              <div className="waiting-banner">
                Waiting for the host to start the match...
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Desktop Tabbed Rules | Chat (Mobile splits into Rules / Chat tabs) */}
        <div className={`lobby-side ${mobileTab === 'seats' ? 'mobile-tab-hidden' : ''}`}>
          {/* Desktop unified panel */}
          <section className="panel lobby-right-panel lobby-desktop-right">
            <div className="segmented-control" role="tablist" aria-label="Lobby configuration">
              <button
                type="button"
                role="tab"
                aria-selected={rightTab === 'rules'}
                className={`seg-btn ${rightTab === 'rules' ? 'active' : ''}`}
                onClick={() => setRightTab('rules')}
              >
                Match Rules
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={rightTab === 'chat'}
                className={`seg-btn ${rightTab === 'chat' ? 'active' : ''}`}
                onClick={() => setRightTab('chat')}
              >
                Table Chat{chatMessages.length > 0 ? ` (${chatMessages.length})` : ''}
              </button>
            </div>

            {rightTab === 'rules' ? renderRulesContent() : renderChatContent()}
          </section>

          {/* Mobile Rules / Chat panel */}
          <section className="panel lobby-right-panel lobby-mobile-right">
            {mobileTab === 'rules' ? renderRulesContent() : renderChatContent()}
          </section>
        </div>
      </div>

      {/* Sticky Mobile Start Footer (always pinned within thumb reach) */}
      <div className="lobby-mobile-sticky-start">
        {isHost ? (
          <button
            type="button"
            className="btn btn-gold btn-lg btn-full"
            disabled={filledCount < 2}
            onClick={onStartGame}
          >
            {filledCount < 2
              ? 'Add a Bot or Wait for a Friend'
              : isAiOnlyLobby
                ? `Watch ${filledCount}-Bot AI Battle`
                : `Deal Cards & Start ${filledCount}-Player Match`}
          </button>
        ) : (
          <div className="waiting-banner">
            Waiting for the host to start the match...
          </div>
        )}
      </div>

      {/* Offline Hotspot / Wi-Fi QR Pairing Modal */}
      {isHost && offlineQrModalOpen && (
        <div className="modal-backdrop" onClick={() => setOfflineQrModalOpen(false)}>
          <div className="modal-card offline-qr-modal" onClick={(e) => e.stopPropagation()}>
            <div className="drawer-head">
              <h2>Offline Hotspot / Wi-Fi QR Pair</h2>
              <button
                type="button"
                className="btn btn-ghost btn-xs btn-icon-only"
                aria-label="Close offline pairing"
                onClick={() => setOfflineQrModalOpen(false)}
              >
                <IconClose size={15} />
              </button>
            </div>
            <p className="muted-small">
              Play with friends on the same Wi-Fi or airplane hotspot without internet by scanning each other&apos;s QR codes.
            </p>
            {!manualPending ? (
              <button
                type="button"
                className="btn btn-gold btn-full"
                disabled={manualBusy}
                onClick={() => void handleGenerateOffer()}
              >
                {manualBusy ? 'Preparing QR Code...' : '1. Show Invite QR Code'}
              </button>
            ) : (
              <div className="manual-steps">
                <QrCodeDisplay
                  value={manualPending.offerCode}
                  label="1. Have your friend scan this Invite QR:"
                />
                <div>
                  <div className="manual-row-head">
                    <label>Invite Code (text option)</label>
                    <button
                      type="button"
                      className="btn btn-ghost btn-xs"
                      onClick={() => copyText(manualPending.offerCode, 'offer')}
                    >
                      {copied === 'offer' ? 'Copied!' : 'Copy Code'}
                    </button>
                  </div>
                  <textarea readOnly rows={2} value={manualPending.offerCode} />
                </div>
                <div className="manual-answer-block">
                  <div className="manual-row-head">
                    <label>2. Scan or paste your friend&apos;s reply:</label>
                    <button
                      type="button"
                      className="btn btn-gold btn-xs btn-icon-row"
                      disabled={manualBusy}
                      onClick={() => setScanAnswerOpen(true)}
                    >
                      <IconQr size={13} />
                      <span>Scan Reply QR</span>
                    </button>
                  </div>
                  <textarea
                    rows={2}
                    value={manualAnswerInput}
                    onChange={(e) => setManualAnswerInput(e.target.value)}
                    placeholder="Or paste your friend's reply code here..."
                  />
                </div>
                <div className="manual-actions">
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={!manualAnswerInput.trim() || manualBusy}
                    onClick={() => void handleApplyAnswer()}
                  >
                    Connect Friend
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => {
                      setManualPending(null);
                      setManualAnswerInput('');
                    }}
                  >
                    Reset
                  </button>
                </div>
              </div>
            )}
            {manualMsg && <p className="muted-small">{manualMsg}</p>}
          </div>
        </div>
      )}

      {scanAnswerOpen && manualPending && (
        <QrScannerModal
          title="Scan Friend's Reply QR"
          hint="Point your camera at your friend's reply QR code to connect."
          onClose={() => setScanAnswerOpen(false)}
          onScan={(decoded) => {
            setScanAnswerOpen(false);
            setManualAnswerInput(decoded);
            void handleApplyAnswer(decoded);
          }}
        />
      )}
    </div>
  );
};
