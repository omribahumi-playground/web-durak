import React from 'react';
import { Card, Rank, RANK_LABELS, Suit } from '../game/types';

export const SUIT_NAMES: Record<Suit, string> = {
  spades: 'Spades',
  hearts: 'Hearts',
  diamonds: 'Diamonds',
  clubs: 'Clubs',
};

/**
 * Refined high-contrast geometric SVG suit icons balanced for crisp
 * readability across large hand cards and compact table tiles.
 */
export const SuitIcon: React.FC<{ suit: Suit; className?: string }> = ({
  suit,
  className = '',
}) => {
  switch (suit) {
    case 'spades':
      return (
        <svg
          className={`suit-svg suit-svg-spades ${className}`}
          viewBox="0 0 24 24"
          aria-hidden="true"
        >
          <path
            fill="currentColor"
            d="M12 1.6C9.6 4.7 2.8 9.8 2.8 14.4C2.8 17.4 5.1 19.5 7.8 19.5C9.4 19.5 10.6 18.7 11.4 17.5C11.1 19.7 10.1 21.3 8.1 22.4H15.9C13.9 21.3 12.9 19.7 12.6 17.5C13.4 18.7 14.6 19.5 16.2 19.5C18.9 19.5 21.2 17.4 21.2 14.4C21.2 9.8 14.4 4.7 12 1.6Z"
          />
        </svg>
      );
    case 'hearts':
      return (
        <svg
          className={`suit-svg suit-svg-hearts ${className}`}
          viewBox="0 0 24 24"
          aria-hidden="true"
        >
          <path
            fill="currentColor"
            d="M12 22C12 22 2.4 15.6 2.4 8.9C2.4 5.3 5.1 2.6 8.3 2.6C10.1 2.6 11.3 3.5 12 4.8C12.7 3.5 13.9 2.6 15.7 2.6C18.9 2.6 21.6 5.3 21.6 8.9C21.6 15.6 12 22 12 22Z"
          />
        </svg>
      );
    case 'diamonds':
      return (
        <svg
          className={`suit-svg suit-svg-diamonds ${className}`}
          viewBox="0 0 24 24"
          aria-hidden="true"
        >
          <path
            fill="currentColor"
            d="M12 1.5C14.1 5.3 17.2 8.9 21.3 12C17.2 15.1 14.1 18.7 12 22.5C9.9 18.7 6.8 15.1 2.7 12C6.8 8.9 9.9 5.3 12 1.5Z"
          />
        </svg>
      );
    case 'clubs':
      return (
        <svg
          className={`suit-svg suit-svg-clubs ${className}`}
          viewBox="0 0 24 24"
          aria-hidden="true"
        >
          <circle cx="12" cy="6.6" r="4.3" fill="currentColor" />
          <circle cx="6.8" cy="13.6" r="4.3" fill="currentColor" />
          <circle cx="17.2" cy="13.6" r="4.3" fill="currentColor" />
          <path
            fill="currentColor"
            d="M10.4 13.4H13.6L14.2 18.6C14.6 20.3 15.5 21.5 16.8 22.4H7.2C8.5 21.5 9.4 20.3 9.8 18.6L10.4 13.4Z"
          />
        </svg>
      );
  }
};

interface PlayingCardProps {
  card?: Card;
  faceDown?: boolean;
  isTrump?: boolean;
  selected?: boolean;
  playable?: boolean;
  highlightTarget?: boolean;
  disabled?: boolean;
  isDragging?: boolean;
  isDimmed?: boolean;
  neighborShiftPx?: number;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
  style?: React.CSSProperties;
  fanStyle?: React.CSSProperties;
  interactiveTilt?: boolean;
  dealDelayMs?: number;
  isNew?: boolean;
  onClick?: () => void;
  onPointerDown?: React.PointerEventHandler<HTMLButtonElement>;
  onPointerEnter?: React.PointerEventHandler<HTMLButtonElement>;
  onPointerLeave?: React.PointerEventHandler<HTMLButtonElement>;
  title?: string;
}

interface PipCoord {
  x: number;
  y: number;
  flip?: boolean;
}

const PIP_LAYOUTS: Partial<Record<Rank, PipCoord[]>> = {
  2: [
    { x: 50, y: 18 },
    { x: 50, y: 82, flip: true },
  ],
  3: [
    { x: 50, y: 18 },
    { x: 50, y: 50 },
    { x: 50, y: 82, flip: true },
  ],
  4: [
    { x: 30, y: 18 },
    { x: 70, y: 18 },
    { x: 30, y: 82, flip: true },
    { x: 70, y: 82, flip: true },
  ],
  5: [
    { x: 30, y: 18 },
    { x: 70, y: 18 },
    { x: 50, y: 50 },
    { x: 30, y: 82, flip: true },
    { x: 70, y: 82, flip: true },
  ],
  6: [
    { x: 30, y: 18 },
    { x: 70, y: 18 },
    { x: 30, y: 50 },
    { x: 70, y: 50 },
    { x: 30, y: 82, flip: true },
    { x: 70, y: 82, flip: true },
  ],
  7: [
    { x: 30, y: 18 },
    { x: 70, y: 18 },
    { x: 50, y: 34 },
    { x: 30, y: 50 },
    { x: 70, y: 50 },
    { x: 30, y: 82, flip: true },
    { x: 70, y: 82, flip: true },
  ],
  8: [
    { x: 30, y: 18 },
    { x: 70, y: 18 },
    { x: 50, y: 34 },
    { x: 30, y: 50 },
    { x: 70, y: 50 },
    { x: 50, y: 66, flip: true },
    { x: 30, y: 82, flip: true },
    { x: 70, y: 82, flip: true },
  ],
  9: [
    { x: 28, y: 15 },
    { x: 72, y: 15 },
    { x: 28, y: 38 },
    { x: 72, y: 38 },
    { x: 50, y: 50 },
    { x: 28, y: 62, flip: true },
    { x: 72, y: 62, flip: true },
    { x: 28, y: 85, flip: true },
    { x: 72, y: 85, flip: true },
  ],
  10: [
    { x: 28, y: 15 },
    { x: 72, y: 15 },
    { x: 50, y: 26 },
    { x: 28, y: 38 },
    { x: 72, y: 38 },
    { x: 28, y: 62, flip: true },
    { x: 72, y: 62, flip: true },
    { x: 50, y: 74, flip: true },
    { x: 28, y: 85, flip: true },
    { x: 72, y: 85, flip: true },
  ],
};

export const CardBackArtwork: React.FC = () => (
  <div className="card-back-pattern">
    <svg
      className="card-back-crest"
      viewBox="0 0 60 88"
      fill="none"
      aria-hidden="true"
    >
      <rect
        x="2.5"
        y="2.5"
        width="55"
        height="83"
        rx="4.5"
        stroke="rgba(246, 216, 134, 0.72)"
        strokeWidth="0.9"
      />
      <rect
        x="5.5"
        y="5.5"
        width="49"
        height="77"
        rx="2.5"
        stroke="rgba(246, 216, 134, 0.36)"
        strokeWidth="0.65"
        strokeDasharray="2 1.5"
      />
      <path
        d="M5.5 13 A7.5 7.5 0 0 0 13 5.5 M47 5.5 A7.5 7.5 0 0 0 54.5 13 M5.5 75 A7.5 7.5 0 0 1 13 82.5 M47 82.5 A7.5 7.5 0 0 1 54.5 75"
        stroke="rgba(246, 216, 134, 0.75)"
        strokeWidth="0.95"
      />
      <polygon
        points="30,10 50,44 30,78 10,44"
        fill="rgba(224, 185, 99, 0.06)"
        stroke="rgba(246, 216, 134, 0.56)"
        strokeWidth="0.9"
      />
      <polygon
        points="30,17 44.5,44 30,71 15.5,44"
        stroke="rgba(246, 216, 134, 0.34)"
        strokeWidth="0.7"
      />
      <path
        d="M30 10 V78 M10 44 H50"
        stroke="rgba(246, 216, 134, 0.2)"
        strokeWidth="0.65"
      />
      <polygon points="30,19 33,24 30,29 27,24" fill="rgba(246, 216, 134, 0.65)" />
      <polygon points="30,59 33,64 30,69 27,64" fill="rgba(246, 216, 134, 0.65)" />
      <circle
        cx="30"
        cy="44"
        r="9.5"
        fill="rgba(24, 10, 14, 0.72)"
        stroke="rgba(246, 216, 134, 0.85)"
        strokeWidth="1"
      />
      <circle
        cx="30"
        cy="44"
        r="7"
        stroke="rgba(246, 216, 134, 0.4)"
        strokeWidth="0.6"
      />
      <path
        d="M30 34.5 L32 42 L39.5 44 L32 46 L30 53.5 L28 46 L20.5 44 L28 42 Z"
        fill="rgba(246, 216, 134, 0.92)"
      />
      <path
        d="M24.2 38.2 L29 43 L35.8 38.2 L31 44 L35.8 49.8 L30 45 L24.2 49.8 L29 44 Z"
        fill="rgba(246, 216, 134, 0.45)"
      />
      <circle
        cx="30"
        cy="44"
        r="1.8"
        fill="rgba(24, 10, 14, 0.9)"
        stroke="rgba(246, 216, 134, 0.95)"
        strokeWidth="0.7"
      />
    </svg>
  </div>
);

/**
 * Symmetrical double-ended royal court portrait (King, Queen, Jack),
 * mirrored top-to-bottom like classic European/Russian playing cards.
 */
const CourtPortrait: React.FC<{ rank: 11 | 12 | 13 }> = ({ rank }) => {
  const gradId = React.useId();

  const renderHalf = () => {
    if (rank === 13) {
      return (
        <g>
          {/* Radiant imperial halo */}
          <path
            d="M32 6 V11 M21 8.5 L24 12.5 M43 8.5 L40 12.5 M14 14 L18 16.5 M50 14 L46 16.5"
            stroke="#f6d886"
            strokeWidth="1"
            strokeLinecap="round"
            opacity="0.6"
          />
          {/* Sovereign 5-point crown */}
          <path
            d="M16 32 L13 17 L22 22.5 L32 12 L42 22.5 L51 17 L48 32 Z"
            fill={`url(#${gradId})`}
            stroke="#4d3206"
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <circle cx="32" cy="10.8" r="2.1" fill="#fff4c8" stroke="#4d3206" strokeWidth="0.9" />
          <circle cx="13" cy="15.8" r="1.5" fill="#fff4c8" stroke="#4d3206" strokeWidth="0.8" />
          <circle cx="51" cy="15.8" r="1.5" fill="#fff4c8" stroke="#4d3206" strokeWidth="0.8" />
          <polygon points="32,20 34.8,24 32,28 29.2,24" fill="currentColor" />
          {/* Royal collar & Tsar mantle shoulders */}
          <path
            d="M14 52 C14 40, 21 35, 32 35 C43 35, 50 40, 50 52 Z"
            fill="currentColor"
            opacity="0.82"
            stroke="#f6d886"
            strokeWidth="1.1"
          />
          <path
            d="M20 36 L32 45 L44 36"
            fill="none"
            stroke="#fff0be"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <rect x="17" y="32" width="30" height="3.2" rx="1.2" fill="#f6d886" stroke="#4d3206" strokeWidth="0.8" />
        </g>
      );
    }

    if (rank === 12) {
      return (
        <g>
          {/* Filigree arch */}
          <path
            d="M17 20 A16 16 0 0 1 47 20"
            fill="none"
            stroke="#f6d886"
            strokeWidth="0.9"
            strokeDasharray="2 2"
            opacity="0.58"
          />
          {/* Pearl Imperial Diadem */}
          <path
            d="M17 32 L19 19 L25.5 24 L32 13.5 L38.5 24 L45 19 L47 32 Z"
            fill={`url(#${gradId})`}
            stroke="#4d3206"
            strokeWidth="1.15"
            strokeLinejoin="round"
          />
          <circle cx="32" cy="12" r="2.2" fill="#fffdf6" stroke="#4d3206" strokeWidth="0.9" />
          <circle cx="19" cy="17.5" r="1.7" fill="#fffdf6" stroke="#4d3206" strokeWidth="0.85" />
          <circle cx="45" cy="17.5" r="1.7" fill="#fffdf6" stroke="#4d3206" strokeWidth="0.85" />
          <circle cx="32" cy="25.5" r="2.8" fill="currentColor" stroke="#fff4cc" strokeWidth="0.9" />
          {/* Empress collar & floral brooch */}
          <path
            d="M16 52 C17 41, 23 36, 32 36 C41 36, 47 41, 48 52 Z"
            fill="currentColor"
            opacity="0.78"
            stroke="#f6d886"
            strokeWidth="1.1"
          />
          <path
            d="M22 37 Q32 46 42 37"
            fill="none"
            stroke="#fff0be"
            strokeWidth="1.3"
          />
          <circle cx="32" cy="43" r="3" fill="#f6d886" stroke="#4d3206" strokeWidth="0.8" />
          <circle cx="32" cy="43" r="1.2" fill="currentColor" />
        </g>
      );
    }

    // Jack (11)
    return (
      <g>
        {/* Plumed crest & halberd tips */}
        <path
          d="M13 30 L21 12 M51 30 L43 12"
          stroke="#f6d886"
          strokeWidth="1.2"
          strokeLinecap="round"
          opacity="0.6"
        />
        <path
          d="M20 31 L22 18 L32 13 L42 18 L44 31 Z"
          fill={`url(#${gradId})`}
          stroke="#4d3206"
          strokeWidth="1.15"
          strokeLinejoin="round"
        />
        <path d="M32 13 V31" stroke="#4d3206" strokeWidth="1" opacity="0.55" />
        <circle cx="32" cy="11.5" r="2" fill="currentColor" stroke="#f6d886" strokeWidth="1" />
        {/* Knight heraldic tunic & sash */}
        <path
          d="M15 52 C16 40, 22 35, 32 35 C42 35, 48 40, 49 52 Z"
          fill="currentColor"
          opacity="0.82"
          stroke="#f6d886"
          strokeWidth="1.1"
        />
        <path
          d="M20 36 L44 50"
          stroke="#fff0be"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
      </g>
    );
  };

  return (
    <svg className="court-portrait-svg" viewBox="0 0 64 112" aria-hidden="true">
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fff3c4" />
          <stop offset="52%" stopColor="#e5b84b" />
          <stop offset="100%" stopColor="#b07c1c" />
        </linearGradient>
      </defs>

      {/* Top royal portrait half */}
      {renderHalf()}

      {/* Mirrored bottom royal portrait half */}
      <g transform="rotate(180 32 56)">{renderHalf()}</g>

      {/* Center heraldic divider & medallion */}
      <line
        x1="6"
        y1="56"
        x2="58"
        y2="56"
        stroke="rgba(246, 216, 134, 0.55)"
        strokeWidth="1"
      />
      <polygon
        points="32,42 46,56 32,70 18,56"
        fill="#141115"
        stroke="#f6d886"
        strokeWidth="1.4"
      />
      <polygon
        points="32,45.5 42.5,56 32,66.5 21.5,56"
        fill="none"
        stroke="rgba(246, 216, 134, 0.45)"
        strokeWidth="0.7"
      />
    </svg>
  );
};

export const PlayingCard: React.FC<PlayingCardProps> = ({
  card,
  faceDown = false,
  isTrump = false,
  selected = false,
  playable = false,
  highlightTarget = false,
  disabled = false,
  isDragging = false,
  isDimmed = false,
  neighborShiftPx = 0,
  size = 'md',
  className = '',
  style,
  fanStyle,
  interactiveTilt = false,
  dealDelayMs,
  isNew = false,
  onClick,
  onPointerDown,
  onPointerEnter,
  onPointerLeave,
  title,
}) => {
  const mergedStyle: React.CSSProperties | undefined =
    style || fanStyle || dealDelayMs !== undefined || neighborShiftPx !== 0
      ? {
          ...fanStyle,
          ...style,
          ...(neighborShiftPx !== 0
            ? ({ '--neighbor-x': `${neighborShiftPx}px` } as React.CSSProperties)
            : {}),
          ...(dealDelayMs !== undefined
            ? ({ animationDelay: `${dealDelayMs}ms` } as React.CSSProperties)
            : {}),
        }
      : undefined;

  if (faceDown || !card) {
    return (
      <div
        className={`card card-back card-${size} ${className}`}
        style={mergedStyle}
        title={title}
      >
        <CardBackArtwork />
      </div>
    );
  }

  const isRed = card.suit === 'hearts' || card.suit === 'diamonds';
  const rankLabel = RANK_LABELS[card.rank];
  const pips = PIP_LAYOUTS[card.rank];
  const isAce = card.rank === 14;
  const isAceOfSpades = isAce && card.suit === 'spades';
  const isCourt = card.rank >= 11 && card.rank <= 13;
  const enableTilt = interactiveTilt && !disabled && Boolean(onClick);

  const handlePointerMove = enableTilt
    ? (e: React.PointerEvent<HTMLButtonElement>) => {
        if (e.pointerType === 'touch') return;
        const rect = e.currentTarget.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const nx = (e.clientX - rect.left) / rect.width;
        const ny = (e.clientY - rect.top) / rect.height;
        const tiltY = ((nx - 0.5) * 14).toFixed(2);
        const tiltX = ((0.5 - ny) * 14).toFixed(2);
        e.currentTarget.style.setProperty('--tilt-x', `${tiltX}deg`);
        e.currentTarget.style.setProperty('--tilt-y', `${tiltY}deg`);
        e.currentTarget.style.setProperty('--glare-x', `${(nx * 100).toFixed(1)}%`);
        e.currentTarget.style.setProperty('--glare-y', `${(ny * 100).toFixed(1)}%`);
      }
    : undefined;

  const handlePointerLeave: React.PointerEventHandler<HTMLButtonElement> | undefined =
    enableTilt || onPointerLeave
      ? (e) => {
          if (enableTilt) {
            e.currentTarget.style.removeProperty('--tilt-x');
            e.currentTarget.style.removeProperty('--tilt-y');
            e.currentTarget.style.removeProperty('--glare-x');
            e.currentTarget.style.removeProperty('--glare-y');
          }
          onPointerLeave?.(e);
        }
      : undefined;

  const classes = [
    'card',
    'card-face',
    `card-${size}`,
    `card-suit-${card.suit}`,
    isRed ? 'card-red' : 'card-black',
    isTrump ? 'card-trump' : '',
    selected ? 'card-selected' : '',
    playable ? 'card-playable' : '',
    highlightTarget ? 'card-target' : '',
    disabled ? 'card-disabled' : '',
    isDragging ? 'card-dragging-origin' : '',
    isDimmed ? 'card-dimmed' : '',
    onClick ? 'card-clickable' : '',
    enableTilt ? 'card-tiltable' : '',
    isNew ? 'card-deal-in' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <button
      type="button"
      className={classes}
      style={mergedStyle}
      onClick={onClick}
      onPointerDown={onPointerDown}
      onPointerEnter={onPointerEnter}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      disabled={!onClick || disabled}
      title={title ?? `${rankLabel} of ${SUIT_NAMES[card.suit]}${isTrump ? ' (Trump)' : ''}`}
      aria-label={`${rankLabel} of ${SUIT_NAMES[card.suit]}${isTrump ? ', trump' : ''}`}
    >
      {isNew && (
        <span className="card-flip-back" aria-hidden="true">
          <CardBackArtwork />
        </span>
      )}

      {isTrump && <span className="card-trump-foil" aria-hidden="true" />}
      {isTrump && <span className="card-trump-frame" aria-hidden="true" />}
      {enableTilt && <span className="card-glare" aria-hidden="true" />}

      <span className="card-corner card-corner-tl">
        <span className="card-rank">{rankLabel}</span>
        <SuitIcon suit={card.suit} className="card-corner-suit-svg" />
      </span>

      {pips && (
        <>
          <span
            className={`card-pips ${card.rank >= 9 ? 'card-pips-dense' : ''}`}
            aria-hidden="true"
          >
            {pips.map((pip, idx) => (
              <span
                key={idx}
                className={`card-pip ${pip.flip ? 'card-pip-flip' : ''}`}
                style={{ left: `${pip.x}%`, top: `${pip.y}%` }}
              >
                <SuitIcon suit={card.suit} className="card-pip-svg" />
              </span>
            ))}
          </span>
          <span className="card-compact-center" aria-hidden="true">
            <SuitIcon suit={card.suit} className="card-compact-suit-svg" />
          </span>
        </>
      )}

      {isAce && (
        <span className="card-ace-center" aria-hidden="true">
          <span className={`card-ace-ring ${isAceOfSpades ? 'card-ace-spades-ring' : ''}`}>
            <svg className="card-ace-guilloche" viewBox="0 0 64 64">
              {isAceOfSpades ? (
                <>
                  <circle
                    cx="32"
                    cy="32"
                    r="30"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.2"
                    strokeDasharray="1.5 2.4"
                    opacity="0.65"
                  />
                  <circle
                    cx="32"
                    cy="32"
                    r="25"
                    fill="none"
                    stroke="#c6952e"
                    strokeWidth="1.3"
                    opacity="0.7"
                  />
                  <path
                    d="M32 1 L34 6 L32 9 L30 6 Z M32 63 L34 58 L32 55 L30 58 Z M1 32 L6 30 L9 32 L6 34 Z M63 32 L58 30 L55 32 L58 34 Z"
                    fill="#c6952e"
                    opacity="0.85"
                  />
                  <path
                    d="M11 11 L16 16 M53 11 L48 16 M11 53 L16 48 M53 53 L48 48"
                    stroke="currentColor"
                    strokeWidth="1.2"
                    opacity="0.5"
                  />
                </>
              ) : (
                <>
                  <circle
                    cx="32"
                    cy="32"
                    r="29"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.1"
                    strokeDasharray="1.8 3.2"
                    opacity="0.45"
                  />
                  <circle
                    cx="32"
                    cy="32"
                    r="24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="0.9"
                    opacity="0.3"
                  />
                  <path
                    d="M32 2 V8 M32 56 V62 M2 32 H8 M56 32 H62"
                    stroke="currentColor"
                    strokeWidth="1.2"
                    opacity="0.45"
                  />
                </>
              )}
            </svg>
            <SuitIcon suit={card.suit} className="card-ace-svg" />
          </span>
        </span>
      )}

      {isCourt && (
        <span className="card-court-frame" aria-hidden="true">
          <span className="court-inner-border" />
          <CourtPortrait rank={card.rank as 11 | 12 | 13} />
          <span className="court-letter">{rankLabel}</span>
        </span>
      )}

      <span className="card-corner card-corner-br">
        <span className="card-rank">{rankLabel}</span>
        <SuitIcon suit={card.suit} className="card-corner-suit-svg" />
      </span>

      {isTrump && (
        <span className="card-trump-pip" title="Trump suit" aria-hidden="true">
          <svg viewBox="0 0 16 16" className="trump-star-svg">
            <path
              fill="currentColor"
              d="M8 1.2 L9.7 6.3 L14.8 8 L9.7 9.7 L8 14.8 L6.3 9.7 L1.2 8 L6.3 6.3 Z"
            />
          </svg>
        </span>
      )}
    </button>
  );
};
