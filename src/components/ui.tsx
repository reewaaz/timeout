import { useEffect, type CSSProperties } from 'react';
import { KIND_META } from '../../shared/config';
import type { ConnectionError } from '../hooks/usePartyConnection';
import type { RoundKind } from '../../shared/types';

export function Logo({ small = false }: { small?: boolean }) {
  return (
    <div className={`logo${small ? ' logo--small' : ''}`} role="img" aria-label="Made-Up">
      <span className="logo-badge" aria-hidden="true">
        M
      </span>
      <span className="logo-word" aria-hidden="true">
        made-up<span className="logo-spark">✳</span>
      </span>
    </div>
  );
}

export function Avatar({
  emoji,
  color,
  size = 'md',
  className = '',
}: {
  emoji: string;
  color: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}) {
  return (
    <span
      className={`avatar avatar--${size} ${className}`.trim()}
      style={{ backgroundColor: color }}
      aria-hidden="true"
    >
      {emoji}
    </span>
  );
}

export function PromptText({ text }: { text: string }) {
  const parts = text.split(/(_{2,})/g);
  return (
    <>
      {parts.map((part, index) =>
        /^_{2,}$/.test(part) ? (
          <span key={index} className="blank" role="img" aria-label="blank" />
        ) : (
          <span key={index}>{part}</span>
        ),
      )}
    </>
  );
}

export function KindBadge({ kind, short = false }: { kind: RoundKind; short?: boolean }) {
  return (
    <span className={`kind-badge kind-badge--${kind}`}>
      <span className="kind-glyph" aria-hidden="true">
        {kind === 'bluff' ? 'T' : 'W'}
      </span>
      {short ? KIND_META[kind].label.split(' ')[0] : KIND_META[kind].label}
    </span>
  );
}

export function KindGlyph({ kind }: { kind: RoundKind }) {
  return (
    <span className={`kind-glyph kind-glyph--${kind}`} aria-hidden="true">
      {kind === 'bluff' ? 'T' : 'W'}
    </span>
  );
}

export function ErrorToast({ error, onDismiss }: { error: ConnectionError | null; onDismiss: () => void }) {
  useEffect(() => {
    if (!error) return;
    const timer = window.setTimeout(onDismiss, 4200);
    return () => window.clearTimeout(timer);
  }, [error, onDismiss]);

  if (!error) return null;
  return (
    <div className="toast" role="alert" key={error.nonce}>
      <span>{error.payload.message}</span>
      <button type="button" className="toast-close" onClick={onDismiss} aria-label="Dismiss message">
        ×
      </button>
    </div>
  );
}

const CONFETTI_COLORS = ['#F2532F', '#2E5BFF', '#D8F36B', '#FFD64D', '#F7A8C4', '#FFFFFF'];

export function Confetti() {
  const pieces = Array.from({ length: 28 }, (_, index) => {
    const left = (index * 37 + 7) % 100;
    const delay = ((index * 13) % 20) / 10;
    const duration = 3.2 + ((index * 7) % 18) / 10;
    const drift = ((index * 29) % 80) - 40;
    const rotate = ((index * 53) % 360) - 180;
    const color = CONFETTI_COLORS[index % CONFETTI_COLORS.length];
    const rounded = index % 3 === 0;
    return { left, delay, duration, drift, rotate, color, rounded, index };
  });
  return (
    <div className="confetti" aria-hidden="true">
      {pieces.map((piece) => (
        <span
          key={piece.index}
          className={`confetti-piece${piece.rounded ? ' confetti-piece--round' : ''}`}
          style={
            {
              left: `${piece.left}%`,
              backgroundColor: piece.color,
              animationDelay: `${piece.delay}s`,
              animationDuration: `${piece.duration}s`,
              '--drift': `${piece.drift}px`,
              '--spin': `${piece.rotate}deg`,
            } as CSSProperties
          }
        />
      ))}
    </div>
  );
}
