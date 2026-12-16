import { useEffect, useState, type FormEvent } from 'react';
import { KIND_META } from '../../shared/config';
import { MAX_ANSWER_LENGTH, type ClientMessage, type GameView, type RoundView } from '../../shared/types';
import { HostSkip, PromptCard, RoundMeta, WaitingProgress } from './RoundParts';

interface WritingRoundProps {
  view: GameView;
  round: RoundView;
  remaining: number;
  toastNonce: number;
  send: (message: ClientMessage) => void;
}

export function WritingRound({ view, round, remaining, toastNonce, send }: WritingRoundProps) {
  const isHost = view.hostId === view.youId;
  const [text, setText] = useState('');
  const [pending, setPending] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const submitted = round.yourSubmission;
  const isSniper = submitted?.kind === 'truth';
  const count = Array.from(text).length;
  const timesUp = remaining <= 0;

  useEffect(() => {
    if (!pending) return;
    const timer = window.setTimeout(() => setPending(false), 2200);
    return () => window.clearTimeout(timer);
  }, [pending]);

  useEffect(() => {
    if (toastNonce > 0) setPending(false);
  }, [toastNonce]);

  function handleChange(value: string) {
    const limited = Array.from(value).slice(0, MAX_ANSWER_LENGTH).join('');
    setText(limited);
    setLocalError(null);
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const clean = text.replace(/\s+/g, ' ').trim();
    if (!clean) {
      setLocalError('Write something first.');
      return;
    }
    if (pending || timesUp) return;
    setPending(true);
    send({ type: 'submitAnswer', text: clean });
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
      <PromptCard kind={round.kind} text={round.text} />

      {submitted ? (
        <section className={`locked-card${isSniper ? ' locked-card--truth' : ''}`} aria-live="polite">
          <div className="locked-head">
            <span className="locked-check" aria-hidden="true">
              ✓
            </span>
            <span>{isSniper ? 'You knew it!' : 'Locked in'}</span>
          </div>
          {isSniper ? (
            <p className="locked-copy">
              You typed the real answer. Enjoy the moral high ground — you sit out the vote and collect{' '}
              <strong>+{2 * round.multiplier}</strong> when the round is revealed.
            </p>
          ) : (
            <>
              <blockquote className="locked-answer">“{submitted.text}”</blockquote>
              <p className="locked-copy">
                {round.kind === 'bluff'
                  ? 'Let’s see who falls for it.'
                  : 'If it made you laugh, that’s all that matters.'}
              </p>
            </>
          )}
        </section>
      ) : (
        <form className="answer-form" onSubmit={handleSubmit} noValidate>
          <label htmlFor="answer-input" className="field-label">
            Your answer
          </label>
          <div className={`answer-field${localError ? ' answer-field--error' : ''}`}>
            <input
              id="answer-input"
              className="answer-input"
              value={text}
              onChange={(event) => handleChange(event.target.value)}
              placeholder={round.kind === 'bluff' ? 'Your most convincing lie…' : 'Your funniest answer…'}
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="sentences"
              spellCheck={false}
              enterKeyHint="send"
              disabled={pending || timesUp}
              aria-describedby="answer-helper"
            />
            <span className={`char-count${count > 70 ? ' char-count--near' : ''}`} aria-hidden="true">
              {count}/{MAX_ANSWER_LENGTH}
            </span>
          </div>
          <p className="answer-helper" id="answer-helper">
            {KIND_META[round.kind].helper}
          </p>
          {localError && (
            <p className="form-error" role="alert">
              {localError}
            </p>
          )}
          <button
            type="submit"
            className="btn btn--primary btn--lg btn--full"
            disabled={pending || timesUp || !text.trim()}
          >
            {timesUp ? 'Time’s up!' : pending ? 'Locking in…' : KIND_META[round.kind].answerCta}
          </button>
        </form>
      )}

      <WaitingProgress
        current={round.submittedCount}
        total={round.playerCount}
        label="locked in"
        doneLabel="Everyone’s in — moving on…"
      />

      {isHost && !timesUp && (
        <HostSkip
          label="skip ahead"
          confirmText="Move everyone on early? Answers that haven’t been locked in won’t count."
          onSkip={() => send({ type: 'hostAdvance', roundIndex: round.index, phase: 'writing' })}
        />
      )}
    </main>
  );
}
