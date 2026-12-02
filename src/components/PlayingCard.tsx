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
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
  style?: React.CSSProperties;
  fanStyle?: React.CSSProperties;
  interactiveTilt?: boolean;
  dealDelayMs?: number;
  isNew?: boolean;
  onClick?: () => void;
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

const CardBackArtwork: React.FC = () => (
  <div className="card-back-pattern">
    <svg
      className="card-back-crest"
      viewBox="0 0 60 88"
      fill="none"
      aria-hidden="true"
    >
      {/* Outer & inner engraved brass frames */}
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
      {/* Corner filigree arcs */}
      <path
        d="M5.5 13 A7.5 7.5 0 0 0 13 5.5 M47 5.5 A7.5 7.5 0 0 0 54.5 13 M5.5 75 A7.5 7.5 0 0 1 13 82.5 M47 82.5 A7.5 7.5 0 0 1 54.5 75"
        stroke="rgba(246, 216, 134, 0.75)"
        strokeWidth="0.95"
      />
      {/* Symmetrical diamond lattice */}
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
      {/* Top & bottom crown diamonds */}
      <polygon points="30,19 33,24 30,29 27,24" fill="rgba(246, 216, 134, 0.65)" />
      <polygon points="30,59 33,64 30,69 27,64" fill="rgba(246, 216, 134, 0.65)" />
      {/* Central 8-point imperial compass rose */}
      <circle
        cx="30"
        cy="44"
        r="9.5"
        fill="rgba(68, 11, 20, 0.92)"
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
      <circle cx="30" cy="44" r="1.8" fill="#550f18" stroke="rgba(246, 216, 134, 0.95)" strokeWidth="0.7" />
    </svg>
  </div>
);

const CourtIcon: React.FC<{ rank: 11 | 12 | 13 }> = ({ rank }) => {
  const gradId = React.useId();
  if (rank === 13) {
    return (
      <svg className="court-svg" viewBox="0 0 44 38" aria-hidden="true">
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#fff0b8" />
            <stop offset="50%" stopColor="#e5b84b" />
            <stop offset="100%" stopColor="#b07c1c" />
          </linearGradient>
        </defs>
        {/* Radiant sunburst rays */}
        <path
          d="M22 3 V8 M13 5.5 L16 9.5 M31 5.5 L28 9.5"
          stroke="#f6d886"
          strokeWidth="1.2"
          strokeLinecap="round"
          opacity="0.75"
        />
        {/* Crossed royal scepters */}
        <path
          d="M9 32 L35 10 M35 32 L9 10"
          stroke="#f6d886"
          strokeWidth="1.35"
          strokeLinecap="round"
          opacity="0.45"
        />
        {/* Imperial Sovereign 5-point crown */}
        <path
          d="M8 26.5 L6 12.5 L14 18 L22 8.5 L30 18 L38 12.5 L36 26.5 Z"
          fill={`url(#${gradId})`}
          stroke="#4d3206"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
        <path
          d="M12.5 25 C14.5 16.5, 29.5 16.5, 31.5 25"
          fill="none"
          stroke="#fff6d6"
          strokeWidth="1"
          opacity="0.75"
        />
        <circle cx="22" cy="7.5" r="2.1" fill="#fff3c4" stroke="#4d3206" strokeWidth="1" />
        <circle cx="6" cy="11.5" r="1.6" fill="#fff3c4" stroke="#4d3206" strokeWidth="0.9" />
        <circle cx="38" cy="11.5" r="1.6" fill="#fff3c4" stroke="#4d3206" strokeWidth="0.9" />
        <polygon points="22,17 24.5,20.5 22,24 19.5,20.5" fill="currentColor" />
        <rect x="8" y="28" width="28" height="3.6" rx="1.4" fill="#f6d886" stroke="#4d3206" strokeWidth="1" />
      </svg>
    );
  }
  if (rank === 12) {
    return (
      <svg className="court-svg" viewBox="0 0 44 38" aria-hidden="true">
        {/* Filigree halo arc */}
        <path
          d="M10 15 A14 14 0 0 1 34 15"
          fill="none"
          stroke="#f6d886"
          strokeWidth="0.95"
          strokeDasharray="2 2"
          opacity="0.65"
        />
        {/* Pearl Diadem / Coronet */}
        <path
          d="M9 26.5 L10.5 14 L16 18.5 L22 9.5 L28 18.5 L33.5 14 L35 26.5 Z"
          fill="#f1ca69"
          stroke="#4d3206"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
        {/* Tudor Rose centerpiece */}
        <circle cx="22" cy="20.5" r="3.1" fill="currentColor" stroke="#fff6d6" strokeWidth="0.9" />
        <circle cx="22" cy="20.5" r="1.2" fill="#fff3c4" />
        {/* Pearl finials */}
        <circle cx="22" cy="8" r="2.2" fill="#fffdf6" stroke="#4d3206" strokeWidth="0.9" />
        <circle cx="10.5" cy="12.5" r="1.8" fill="#fffdf6" stroke="#4d3206" strokeWidth="0.9" />
        <circle cx="33.5" cy="12.5" r="1.8" fill="#fffdf6" stroke="#4d3206" strokeWidth="0.9" />
        <rect x="9" y="28" width="26" height="3.4" rx="1.4" fill="#f6d886" stroke="#4d3206" strokeWidth="1" />
      </svg>
    );
  }
  return (
    <svg className="court-svg" viewBox="0 0 40 38" aria-hidden="true">
      {/* Crossed halberds behind shield */}
      <path
        d="M8 33 L32 6 M32 33 L8 6"
        stroke="#f6d886"
        strokeWidth="1.5"
        strokeLinecap="round"
        opacity="0.6"
      />
      <path d="M29 5 L34 5 L33 10 Z" fill="#f6d886" opacity="0.7" />
      <path d="M11 5 L6 5 L7 10 Z" fill="#f6d886" opacity="0.7" />
      {/* Quartered Heraldic Heater Shield */}
      <path
        d="M20 6.5 L31 10.5 V19 C31 26.2 26 31 20 33.5 C14 31 9 26.2 9 19 V10.5 Z"
        fill="#f1ca69"
        stroke="#4d3206"
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
      <path
        d="M20 9.5 L28.5 12.6 V19 C28.5 24.6 24.6 28.4 20 30.5 C15.4 28.4 11.5 24.6 11.5 19 V12.6 Z"
        fill="currentColor"
        opacity="0.88"
      />
      {/* Diagonal gilded sash */}
      <path
        d="M12.5 13 L27 26.5"
        stroke="#fff3c4"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <path
        d="M20 11 V28.5 M13 18.5 H27"
        stroke="rgba(255, 243, 196, 0.5)"
        strokeWidth="1"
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
  size = 'md',
  className = '',
  style,
  fanStyle,
  interactiveTilt = false,
  dealDelayMs,
  isNew = false,
  onClick,
  title,
}) => {
  const mergedStyle: React.CSSProperties | undefined =
    style || fanStyle || dealDelayMs !== undefined
      ? {
          ...fanStyle,
          ...style,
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

  const handlePointerLeave = enableTilt
    ? (e: React.PointerEvent<HTMLButtonElement>) => {
        e.currentTarget.style.removeProperty('--tilt-x');
        e.currentTarget.style.removeProperty('--tilt-y');
        e.currentTarget.style.removeProperty('--glare-x');
        e.currentTarget.style.removeProperty('--glare-y');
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
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      disabled={!onClick || disabled}
      title={title ?? `${rankLabel} of ${SUIT_NAMES[card.suit]}${isTrump ? ' (Trump)' : ''}`}
      aria-label={`${rankLabel} of ${SUIT_NAMES[card.suit]}${isTrump ? ', trump' : ''}`}
    >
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
          <span className="card-ace-ring">
            <svg className="card-ace-guilloche" viewBox="0 0 64 64">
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
            </svg>
            <SuitIcon suit={card.suit} className="card-ace-svg" />
          </span>
        </span>
      )}

      {isCourt && (
        <span className="card-court-frame" aria-hidden="true">
          <span className="court-inner-border" />
          <SuitIcon suit={card.suit} className="court-mini-svg court-mini-tl" />
          <CourtIcon rank={card.rank as 11 | 12 | 13} />
          <span className="court-letter">{rankLabel}</span>
          <SuitIcon suit={card.suit} className="court-mini-svg court-mini-br" />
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
