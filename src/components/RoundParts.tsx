import { KIND_META } from '../../shared/config';
import type { RoundKind } from '../../shared/types';
import { KindBadge, PromptText } from './ui';

export function formatTime(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

export function RoundMeta({
  kind,
  number,
  roundCount,
  multiplier,
  remaining,
}: {
  kind: RoundKind;
  number: number;
  roundCount: number;
  multiplier: number;
  remaining: number;
}) {
  const urgent = remaining <= 10_000;
  const seconds = Math.max(0, Math.ceil(remaining / 1000));
  return (
    <div className="round-meta">
      <KindBadge kind={kind} />
      <span className="round-count">
        Round {number} of {roundCount}
      </span>
      {multiplier === 2 && <span className="double-badge">2× points</span>}
      <span
        className={`timer-pill${urgent ? ' timer-pill--urgent' : ''}`}
        role="timer"
        aria-label={`${seconds} seconds left`}
      >
        <span className="timer-dot" aria-hidden="true" />
        {formatTime(remaining)}
      </span>
    </div>
  );
}

export function PromptCard({
  kind,
  text,
  compact = false,
}: {
  kind: RoundKind;
  text: string;
  compact?: boolean;
}) {
  return (
    <article className={`prompt-card prompt-card--${kind}${compact ? ' prompt-card--compact' : ''}`}>
      <div className="prompt-kicker">
        <span>{compact ? 'The prompt' : KIND_META[kind].promptLabel}</span>
        <span className="prompt-spark" aria-hidden="true">
          ✳
        </span>
      </div>
      <p className="prompt-text">
        <PromptText text={text} />
      </p>
    </article>
  );
}

export function WaitingProgress({
  current,
  total,
  label,
  doneLabel,
}: {
  current: number;
  total: number;
  label: string;
  doneLabel?: string;
}) {
  const complete = total > 0 && current >= total;
  return (
    <div className="waiting-progress" aria-live="polite">
      <span className="lock-pips" aria-hidden="true">
        {Array.from({ length: total }, (_, index) => (
          <i key={index} className={index < current ? 'is-on' : ''} />
        ))}
      </span>
      <span>{complete ? (doneLabel ?? 'Everyone’s in — tallying…') : `${current} of ${total} ${label}`}</span>
    </div>
  );
}

export function HostSkip({
  label,
  confirmText,
  onSkip,
  disabled = false,
}: {
  label: string;
  confirmText: string;
  onSkip: () => void;
  disabled?: boolean;
}) {
  return (
    <div className="host-skip">
      <button
        type="button"
        className="text-btn text-btn--small"
        disabled={disabled}
        onClick={() => {
          if (window.confirm(confirmText)) onSkip();
        }}
      >
        Host: {label}
      </button>
    </div>
  );
}
