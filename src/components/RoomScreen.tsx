import { useEffect } from 'react';
import { FORMATS, isTimedPhase } from '../../shared/config';
import type { ClientMessage, GameView } from '../../shared/types';
import type { ConnectionError, ConnectionStatus } from '../hooks/usePartyConnection';
import { useCountdown } from '../hooks/useCountdown';
import { Lobby } from './Lobby';
import { Podium } from './Podium';
import { RevealRound } from './RevealRound';
import { VotingRound } from './VotingRound';
import { WritingRound } from './WritingRound';
import { ErrorToast, Logo } from './ui';

interface RoomScreenProps {
  view: GameView;
  status: ConnectionStatus;
  clockOffset: number;
  toast: ConnectionError | null;
  onDismissToast: () => void;
  send: (message: ClientMessage) => void;
  onLeave: () => void;
}

function GameHeader({ view, onLeave }: { view: GameView; onLeave: () => void }) {
  const kinds = FORMATS[view.format].rounds;
  const current = view.round?.index ?? 0;
  return (
    <header className="topbar topbar--game">
      <Logo small />
      <div className="progress" role="img" aria-label={`Round ${current + 1} of ${kinds.length}`}>
        {kinds.map((kind, index) => (
          <span
            key={index}
            className={`progress-dot progress-dot--${kind}${
              index < current ? ' is-done' : index === current ? ' is-current' : ''
            }`}
          />
        ))}
      </div>
      <button type="button" className="text-btn" onClick={onLeave}>
        Leave
      </button>
    </header>
  );
}

export function RoomScreen({ view, status, clockOffset, toast, onDismissToast, send, onLeave }: RoomScreenProps) {
  const remaining = useCountdown(view.deadline, clockOffset);
  const timed = isTimedPhase(view.phase);
  const due = timed && view.deadline !== null && remaining <= 0;
  const round = view.round;
  const toastNonce = toast?.nonce ?? 0;

  // When the countdown hits zero every phone nudges the server. The server
  // checks its own clock and makes the transition idempotent, so a vanished
  // host or a slow phone can never stall the table.
  useEffect(() => {
    if (!due) return;
    send({ type: 'advanceIfDue' });
    const timer = window.setInterval(() => send({ type: 'advanceIfDue' }), 1500);
    return () => window.clearInterval(timer);
  }, [due, view.phase, view.round?.index, view.deadline, send]);

  function handleLeave() {
    if (timed && !window.confirm('Leave the game? Your seat will time out and you’ll miss the podium.')) {
      return;
    }
    onLeave();
  }

  return (
    <>
      {status === 'reconnecting' && (
        <div className="reconnect-pill" role="status">
          <span className="spinner spinner--tiny" aria-hidden="true" />
          Reconnecting — your seat is saved…
        </div>
      )}

      {view.phase === 'lobby' ? (
        <Lobby view={view} send={send} onLeave={handleLeave} />
      ) : view.phase === 'finished' ? (
        <Podium view={view} send={send} onLeave={handleLeave} />
      ) : (
        <div className={`page game-page game-page--${view.round?.kind ?? 'bluff'}`}>
          <GameHeader view={view} onLeave={handleLeave} />
          {round ? (
            view.phase === 'writing' ? (
              <WritingRound
                key={`writing-${round.index}`}
                view={view}
                round={round}
                remaining={remaining}
                toastNonce={toastNonce}
                send={send}
              />
            ) : view.phase === 'voting' ? (
              <VotingRound
                key={`voting-${round.index}`}
                view={view}
                round={round}
                remaining={remaining}
                toastNonce={toastNonce}
                send={send}
              />
            ) : (
              <RevealRound key={`reveal-${round.index}`} view={view} round={round} remaining={remaining} send={send} />
            )
          ) : (
            <main className="round-main">
              <div className="panel loading-panel">
                <span className="spinner" aria-hidden="true" /> Catching up with the table…
              </div>
            </main>
          )}
        </div>
      )}

      <ErrorToast error={toast} onDismiss={onDismissToast} />
    </>
  );
}
