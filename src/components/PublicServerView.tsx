import React, { useId, useMemo, useState } from 'react';
import type { TableTheme } from '../App';
import {
  PublicPresence,
  PublicServerInfo,
  PublicTableListing,
  ServerChatMessage,
  ServerConnectionStatus,
} from '../net/publicServer';
import { IconBook, IconBot, IconClose, IconUser } from './Icons';
import { PlayingCard } from './PlayingCard';
import { PlayerNamePill, PopoverPanel, SettingsPopover, hidePopoverById } from './UiPopovers';

interface PublicServerViewProps {
  localName: string;
  onNameChange: (name: string) => void;
  activeServer: PublicServerInfo;
  allServers: PublicServerInfo[];
  status: ServerConnectionStatus;
  brokerLabel: string;
  onlinePlayers: PublicPresence[];
  tables: PublicTableListing[];
  chatMessages: ServerChatMessage[];
  tableTheme: TableTheme;
  fourColorDeck: boolean;
  soundEnabled: boolean;
  canInstallPwa: boolean;
  isPwaInstalled: boolean;
  isOffline: boolean;
  onSelectTheme: (theme: TableTheme) => void;
  onToggleFourColorDeck: () => void;
  onToggleSound: () => void;
  onInstallPwa: () => void;
  onSelectServer: (serverId: string) => void;
  onJoinCustomServer: (slug: string) => void;
  onSendChat: (text: string) => void;
  onHostPublicTable: (maxPlayers: 2 | 3 | 4) => void;
  onJoinTable: (roomCode: string) => void;
  onBackHome: () => void;
  onOpenRules: () => void;
}

export const PublicServerView: React.FC<PublicServerViewProps> = ({
  localName,
  onNameChange,
  activeServer,
  allServers,
  status,
  brokerLabel,
  onlinePlayers,
  tables,
  chatMessages,
  tableTheme,
  fourColorDeck,
  soundEnabled,
  canInstallPwa,
  isPwaInstalled,
  isOffline,
  onSelectTheme,
  onToggleFourColorDeck,
  onToggleSound,
  onInstallPwa,
  onSelectServer,
  onJoinCustomServer,
  onSendChat,
  onHostPublicTable,
  onJoinTable,
  onBackHome,
  onOpenRules,
}) => {
  const [customInput, setCustomInput] = useState('');
  const [chatInput, setChatInput] = useState('');
  const [openOnly, setOpenOnly] = useState(false);

  const rawCustomId = useId();
  const customPopoverId = `custom-hall-pop-${rawCustomId.replace(/[^a-zA-Z0-9_-]/g, '')}`;

  const filteredTables = useMemo(() => {
    if (!openOnly) return tables;
    return tables.filter((t) => !t.inGame && (t.openSeats > 0 || t.botCount > 0));
  }, [openOnly, tables]);

  const handleCustomSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customInput.trim()) return;
    onJoinCustomServer(customInput);
    setCustomInput('');
    hidePopoverById(customPopoverId);
  };

  const handleChatSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim()) return;
    onSendChat(chatInput);
    setChatInput('');
  };

  return (
    <div className="server-shell">
      {/* Header */}
      <header className="lobby-header server-header">
        <div className="lobby-title-cluster">
          <button type="button" className="btn btn-secondary btn-sm" onClick={onBackHome}>
            ← Home
          </button>
          <div>
            <span className="eyebrow">Public Halls</span>
            <h1>
              {activeServer.icon} {activeServer.name}
            </h1>
          </div>
        </div>

        <div className="lobby-header-actions">
          <PlayerNamePill
            localName={localName}
            onNameChange={onNameChange}
            isOffline={isOffline}
          />
          <div
            className={`status-pill status-${
              status === 'connected' ? 'connected' : status === 'connecting' ? 'connecting' : 'offline'
            }`}
            title={brokerLabel ? `Status: ${brokerLabel}` : 'Connection status'}
          >
            <span className="status-dot" />
            {status === 'connected'
              ? `Live · ${onlinePlayers.length} Online`
              : status === 'connecting'
                ? 'Connecting...'
                : `Offline · ${onlinePlayers.length} Online`}
          </div>
          <button type="button" className="btn btn-ghost btn-sm btn-icon-row" onClick={onOpenRules}>
            <IconBook size={14} />
            <span>Rules</span>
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
          />
        </div>
      </header>

      {/* Server Switcher Strip + "+ Custom" Popover */}
      <section className="panel server-switcher-bar">
        <div className="server-pills" role="tablist" aria-label="Public servers">
          {allServers.map((srv) => (
            <button
              key={srv.id}
              type="button"
              role="tab"
              aria-selected={srv.id === activeServer.id}
              className={`server-pill ${srv.id === activeServer.id ? 'active' : ''}`}
              onClick={() => onSelectServer(srv.id)}
            >
              <span>{srv.icon}</span>
              <span>{srv.name}</span>
            </button>
          ))}
        </div>

        <div className="popover-anchor-wrap">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            popoverTarget={customPopoverId}
          >
            + Custom Hall
          </button>
          <PopoverPanel id={customPopoverId} label="Join custom public hall" className="custom-hall-popover">
            <div className="popover-head">
              <strong>Join Custom Hall</strong>
              <button
                type="button"
                className="btn btn-ghost btn-xs btn-icon-only"
                onClick={() => hidePopoverById(customPopoverId)}
                aria-label="Close custom hall form"
              >
                <IconClose size={13} />
              </button>
            </div>
            <p className="muted-tiny">Enter any hall slug to share with a group (e.g. friday-club).</p>
            <form className="custom-server-form" onSubmit={handleCustomSubmit}>
              <input
                type="text"
                value={customInput}
                onChange={(e) => setCustomInput(e.target.value)}
                placeholder="e.g. friday-club"
                maxLength={32}
                aria-label="Custom hall name"
              />
              <button type="submit" className="btn btn-primary btn-sm" disabled={!customInput.trim()}>
                Go
              </button>
            </form>
          </PopoverPanel>
        </div>
      </section>

      {/* Balanced Split: Tables Directory + Online & Chat */}
      <div className="server-grid">
        {/* Left: Live Tables */}
        <section className="panel server-tables-panel">
          <div className="section-head">
            <div>
              <h2>Public Tables ({filteredTables.length})</h2>
              <p className="muted-small">{activeServer.description}</p>
            </div>

            <div className="table-toolbar">
              <label className="checkbox-inline">
                <input
                  type="checkbox"
                  checked={openOnly}
                  onChange={(e) => setOpenOnly(e.target.checked)}
                />
                <span>Joinable only</span>
              </label>
              <button
                type="button"
                className="btn btn-gold btn-sm"
                onClick={() => onHostPublicTable(4)}
              >
                + Host Public Table
              </button>
            </div>
          </div>

          <div className="server-tables-scroll">
            {filteredTables.length === 0 ? (
              <div className="empty-tables-box">
                <div className="empty-tables-cards" aria-hidden="true">
                  <PlayingCard faceDown size="sm" className="empty-card-left" />
                  <PlayingCard
                    card={{ id: 'empty-ace', suit: 'spades', rank: 14 }}
                    isTrump
                    size="sm"
                    className="empty-card-right"
                  />
                </div>
                <h3>No open tables in {activeServer.name} yet</h3>
                <p className="muted">
                  Start a public table here and anyone browsing <strong>{activeServer.name}</strong> can join in one click—or fill remaining seats with AI bots.
                </p>
                <div className="empty-tables-actions">
                  <button
                    type="button"
                    className="btn btn-gold btn-sm"
                    onClick={() => onHostPublicTable(2)}
                  >
                    Host 2-Player Table
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => onHostPublicTable(3)}
                  >
                    Host 3-Player Table
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => onHostPublicTable(4)}
                  >
                    Host 4-Player Table
                  </button>
                </div>
              </div>
            ) : (
              <div className="public-tables-list">
                {filteredTables.map((t) => {
                  const canJoin = !t.inGame && (t.openSeats > 0 || t.botCount > 0);
                  return (
                    <div
                      key={t.roomCode}
                      className={`public-table-card ${t.inGame ? 'table-in-game' : ''}`}
                    >
                      <div className="public-table-info">
                        <div className="public-table-top">
                          <strong>{t.title}</strong>
                          <span className={`tag ${t.inGame ? 'tag-bot' : 'tag-rtc'}`}>
                            {t.inGame ? 'In Progress' : 'Open'}
                          </span>
                          <span className="tag tag-gold">{t.roomCode}</span>
                        </div>
                        <div className="public-table-meta">
                          <span>Host: {t.hostName}</span>
                          <span>· {t.deckSize}-Card Deck</span>
                          <span>· {t.variant === 'passing' ? 'Passing Mode' : 'Classic'}</span>
                          <span className="meta-seat-counts">
                            · {t.humanCount} <IconUser size={12} />{' '}
                            {t.botCount > 0 ? (
                              <>
                                {t.botCount} <IconBot size={12} />{' '}
                              </>
                            ) : null}
                            ({t.filledSeats}/{t.maxPlayers} seats)
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        className={`btn btn-sm ${canJoin ? 'btn-primary' : 'btn-ghost'}`}
                        disabled={!canJoin}
                        onClick={() => onJoinTable(t.roomCode)}
                      >
                        {t.inGame ? 'Playing' : canJoin ? 'Join Table' : 'Full'}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* Right: Online Players & Server Lobby Chat */}
        <aside className="server-side-col">
          <section className="panel server-online-panel">
            <div className="online-head">
              <h2>Online ({onlinePlayers.length})</h2>
              <span className="muted-tiny">Name synced in top bar</span>
            </div>

            <div className="online-chips">
              {onlinePlayers.map((p) => (
                <span key={p.clientId} className={`online-chip presence-${p.status}`}>
                  <span className="presence-dot" />
                  <span>{p.name}</span>
                  {p.status !== 'browsing' && (
                    <small>{p.status === 'hosting' ? 'Hosting' : 'Playing'}</small>
                  )}
                </span>
              ))}
            </div>
          </section>

          <section className="panel server-chat-panel">
            <h2>{activeServer.name} Chat</h2>
            <div className="server-chat-feed">
              {chatMessages.length === 0 ? (
                <p className="muted-tiny">
                  Welcome to {activeServer.name}! Say hello, organize a 4-player game, or share a table invite.
                </p>
              ) : (
                chatMessages.map((m) => (
                  <div key={m.id} className={`chat-line ${m.isSystem ? 'chat-system' : ''}`}>
                    {!m.isSystem && <strong>{m.senderName}: </strong>}
                    <span>{m.text}</span>
                    {m.inviteRoomCode && (
                      <div className="chat-invite-card">
                        <div>
                          <strong>{m.inviteTitle || 'Public Table'}</strong>
                          <span className="muted-tiny"> · Code {m.inviteRoomCode}</span>
                        </div>
                        <button
                          type="button"
                          className="btn btn-primary btn-xs"
                          onClick={() => onJoinTable(m.inviteRoomCode!)}
                        >
                          Join
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>

            <form className="chat-form" onSubmit={handleChatSubmit}>
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder={`Message #${activeServer.id}...`}
                maxLength={260}
              />
              <button type="submit" className="btn btn-secondary btn-sm">
                Send
              </button>
            </form>
          </section>
        </aside>
      </div>
    </div>
  );
};
