import { useEffect, useState } from 'react';
import { KIND_META } from '../../shared/config';
import type { ClientMessage, GameView, RoundView } from '../../shared/types';
import { HostSkip, PromptCard, RoundMeta, WaitingProgress } from './RoundParts';

interface VotingRoundProps {
  view: GameView;
  round: RoundView;
  remaining: number;
  toastNonce: number;
  send: (message: ClientMessage) => void;
}

export function VotingRound({ view, round, remaining, toastNonce, send }: VotingRoundProps) {
  const isHost = view.hostId === view.youId;
  const [selected, setSelected] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const timesUp = remaining <= 0;
  const options = round.voteOptions ?? [];
  const voted = round.yourVoteId !== null;
  const sitOut = !round.youEligible;
  const locked = voted || sitOut;
  const shownVote = round.yourVoteId ?? selected;

  useEffect(() => {
    if (!pending) return;
    const timer = window.setTimeout(() => setPending(false), 2200);
    return () => window.clearTimeout(timer);
  }, [pending]);

  useEffect(() => {
    if (toastNonce > 0) setPending(false);
  }, [toastNonce]);

  function confirmVote() {
    if (!selected || pending || timesUp || locked) return;
    setPending(true);
    send({ type: 'submitVote', optionId: selected });
  }

  return (
    <main className="round-main">
      <RoundMeta
        kind={round.kind}
        number={round.number}
        roundCount={view.roundCount}
        multiplier={round.multiplier}
        remaining={remaining}
      />
      <PromptCard kind={round.kind} text={round.text} compact />

      <div className="vote-heading">
        <h2>{KIND_META[round.kind].voteQuestion}</h2>
        <p>
          {round.kind === 'bluff'
            ? 'One of these is true. The rest are beautifully made up.'
            : 'Go on — reward your favourite. You can’t pick your own.'}
        </p>
      </div>

      {sitOut ? (
        <div className="inline-banner inline-banner--lime" role="status">
          You spotted the truth — sit tight, you’re sitting this vote out.
        </div>
      ) : (
        voted && (
          <div className="inline-banner inline-banner--lime" role="status">
            <span aria-hidden="true">✓</span> Vote locked in. Waiting for the rest of the table…
          </div>
        )
      )}

      <div className="vote-options" role="group" aria-label="Answers">
        {options.map((option, index) => {
          const isSelected = shownVote === option.id;
          const disabled = locked || pending || timesUp || option.own;
          const classes = [
            'vote-option',
            isSelected ? 'vote-option--selected' : '',
            option.own ? 'vote-option--own' : '',
            voted && !isSelected ? 'vote-option--dimmed' : '',
            locked ? 'vote-option--locked' : '',
          ]
            .filter(Boolean)
            .join(' ');
          return (
            <button
              key={option.id}
              type="button"
              className={classes}
              aria-pressed={isSelected}
              disabled={disabled}
              onClick={() => {
                if (locked || pending || timesUp || option.own) return;
                setSelected(option.id);
              }}
            >
              <span className="option-letter" aria-hidden="true">
                {String.fromCharCode(65 + index)}
              </span>
              <span className="option-text">{option.text}</span>
              <span className="option-tags">
                {option.own && <span className="option-tag option-tag--yours">Yours</span>}
                {isSelected && (voted || sitOut) && !option.own && (
                  <span className="option-tag option-tag--voted">{sitOut ? 'Selected' : 'Your vote'}</span>
                )}
                {option.own && isSelected && !voted && !sitOut && (
                  <span className="option-tag option-tag--yours">Can’t pick this</span>
                )}
              </span>
              {isSelected && !option.own && (
                <span className="option-check" aria-hidden="true">
                  ✓
                </span>
              )}
            </button>
          );
        })}
      </div>

      {!locked && (
        <button
          type="button"
          className="btn btn--primary btn--lg btn--full vote-confirm"
          disabled={!selected || pending || timesUp}
          onClick={confirmVote}
        >
          {timesUp ? 'Time’s up!' : pending ? 'Locking in…' : selected ? 'Lock in vote' : 'Pick an answer first'}
        </button>
      )}

      <WaitingProgress
        current={round.votedCount}
        total={round.eligibleCount}
        label="votes in"
        doneLabel="All votes are in — tallying…"
      />

      {isHost && !timesUp && (
        <HostSkip
          label="reveal now"
          confirmText="Reveal the answers early? Votes that haven’t been cast won’t count."
          onSkip={() => send({ type: 'hostAdvance', roundIndex: round.index, phase: 'voting' })}
        />
      )}
    </main>
  );
}
