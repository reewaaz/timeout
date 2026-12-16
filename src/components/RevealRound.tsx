import { ptsLabel, ptsUnit } from '../../shared/config';
import type { ClientMessage, GameView, PlayerLite, PlayerView, RoundView } from '../../shared/types';
import { Avatar } from './ui';
import { PromptCard, RoundMeta, formatTime } from './RoundParts';

interface RevealRoundProps {
  view: GameView;
  round: RoundView;
  remaining: number;
  send: (message: ClientMessage) => void;
}

function formatVoters(voters: PlayerLite[], youId: string): string {
  return voters.map((voter) => (voter.id === youId ? `${voter.name} (you)` : voter.name)).join(', ');
}

function rankPlayers(players: PlayerView[]): { player: PlayerView; rank: number }[] {
  const sorted = [...players].sort((a, b) => b.score - a.score);
  let lastScore: number | null = null;
  let lastRank = 0;
  return sorted.map((player, index) => {
    if (player.score !== lastScore) {
      lastRank = index + 1;
      lastScore = player.score;
    }
    return { player, rank: lastRank };
  });
}

export function RevealRound({ view, round, remaining, send }: RevealRoundProps) {
  const isHost = view.hostId === view.youId;
  const isLast = round.number === view.roundCount;
  const timesUp = remaining <= 0;
  const reveal = round.revealOptions ?? [];
  const truthOption = reveal.find((option) => option.isTruth) ?? null;
  const rawAnswers = round.kind === 'bluff' ? reveal.filter((option) => !option.isTruth) : reveal;
  const answers = [...rawAnswers].sort(
    (a, b) => b.voters.length - a.voters.length || b.points - a.points,
  );
  const maxVotes = rawAnswers.reduce((max, option) => Math.max(max, option.voters.length), 0);
  const roundPoints = round.points ?? {};
  const yourPoints = roundPoints[view.youId] ?? 0;
  const ranked = rankPlayers(view.players);

  return (
    <main className="round-main reveal-main">
      <RoundMeta
        kind={round.kind}
        number={round.number}
        roundCount={view.roundCount}
        multiplier={round.multiplier}
        remaining={remaining}
      />
      <PromptCard kind={round.kind} text={round.text} compact />

      <div className={`result-banner${yourPoints > 0 ? ' result-banner--scored' : ''}`} aria-live="polite">
        <span className="result-banner-icon" aria-hidden="true">
          {yourPoints > 0 ? '★' : '…'}
        </span>
        <div>
          <strong>{yourPoints > 0 ? `You earned +${yourPoints} this round` : 'No points this round'}</strong>
          <small>
            {round.kind === 'bluff'
              ? `Truth vote +2${round.multiplier === 2 ? ' (doubled)' : ''} · each person fooled +1${round.multiplier === 2 ? ' (doubled)' : ''}`
              : `Each vote for your answer +1${round.multiplier === 2 ? ' (doubled)' : ''}`}
          </small>
        </div>
      </div>

      {round.kind === 'bluff' && truthOption && (
        <section className="truth-card" aria-labelledby="truth-heading">
          <div className="truth-top">
            <span className="truth-flag" id="truth-heading">
              <span aria-hidden="true">✓</span> The truth
            </span>
            <span className="truth-kicker">Actually real</span>
          </div>
          <p className="truth-text">{round.truth}</p>
          {round.note && (
            <p className="truth-note">
              {round.note}
              {round.sourceUrl && (
                <>
                  {' '}
                  <a href={round.sourceUrl} target="_blank" rel="noopener noreferrer">
                    Source <span aria-hidden="true">↗</span>
                  </a>
                </>
              )}
            </p>
          )}
          <div className="truth-spotters">
            {truthOption.voters.length > 0 ? (
              <>
                <span className="voter-stack" aria-hidden="true">
                  {truthOption.voters.map((voter) => (
                    <Avatar key={voter.id} emoji={voter.avatar} color={voter.color} size="xs" />
                  ))}
                </span>
                <span className="spotter-copy">
                  Spotted by <strong>{formatVoters(truthOption.voters, view.youId)}</strong>
                </span>
                <span className="truth-points">+{2 * round.multiplier} each</span>
              </>
            ) : (
              <span className="spotter-copy muted">
                {round.skippedVoting
                  ? 'The vote was skipped this round.'
                  : 'Nobody spotted the truth. Ruthless.'}
              </span>
            )}
          </div>
        </section>
      )}

      <div className="answers-heading">
        <h2>{round.kind === 'bluff' ? 'The made-up answers' : 'The punchlines'}</h2>
        <span>{answers.length === 1 ? '1 answer' : `${answers.length} answers`}</span>
      </div>

      {answers.length === 0 ? (
        <p className="empty-note">
          {round.kind === 'bluff'
            ? 'Nobody wrote a lie — the truth stood alone.'
            : 'Nobody wrote an answer. Tough crowd.'}
        </p>
      ) : (
        <div className="result-list">
          {answers.map((option) => {
            const isYours = option.own;
            const isYourVote = round.yourVoteId === option.id;
            const isTop = maxVotes > 0 && option.voters.length === maxVotes;
            const classes = [
              'result-card',
              isYours ? 'result-card--yours' : '',
              isYourVote ? 'result-card--voted' : '',
              isTop ? 'result-card--top' : '',
            ]
              .filter(Boolean)
              .join(' ');
            return (
              <article key={option.id} className={classes}>
                <div className="result-head">
                  <div className="result-author">
                    {option.author && (
                      <Avatar emoji={option.author.avatar} color={option.author.color} size="sm" />
                    )}
                    <div className="result-author-copy">
                      <span className="result-name">{option.author?.name ?? 'Unknown'}</span>
                      {isYours && <span className="result-you">that’s you</span>}
                    </div>
                  </div>
                  <div className="result-badges">
                    {isTop && (
                      <span className="result-badge result-badge--top">
                        {round.kind === 'bluff' ? 'Top lie' : 'Room favourite'}
                      </span>
                    )}
                    {isYourVote && <span className="result-badge result-badge--vote">Your vote</span>}
                    {option.points > 0 && (
                      <span className="result-badge result-badge--points">+{ptsLabel(option.points)}</span>
                    )}
                  </div>
                </div>
                <p className="result-text">{option.text}</p>
                {option.voters.length > 0 ? (
                  <div className="result-voters">
                    <span className="voter-stack" aria-hidden="true">
                      {option.voters.map((voter) => (
                        <Avatar key={voter.id} emoji={voter.avatar} color={voter.color} size="xs" />
                      ))}
                    </span>
                    <span className="voter-copy">
                      {round.kind === 'bluff' ? 'Fooled: ' : 'Voted for by '}
                      <strong>{formatVoters(option.voters, view.youId)}</strong>
                    </span>
                  </div>
                ) : (
                  <div className="result-voters result-voters--empty">
                    {round.skippedVoting
                      ? round.kind === 'wit' && option.points > 0
                        ? 'Won by walkover — nobody else answered.'
                        : 'No votes were cast this round.'
                      : round.kind === 'bluff'
                        ? 'Nobody fell for it.'
                        : 'No votes for this one.'}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      <section className="panel scoreboard-panel" aria-labelledby="scoreboard-heading">
        <div className="panel-heading">
          <h2 id="scoreboard-heading">{isLast ? 'Final scoreboard' : 'Scoreboard'}</h2>
          <span className="count-pill">{round.multiplier === 2 ? 'Double points' : 'This round'}</span>
        </div>
        <ol className="score-list">
          {ranked.map(({ player, rank }) => {
            const delta = roundPoints[player.id] ?? 0;
            return (
              <li key={player.id} className={`score-row${player.id === view.youId ? ' score-row--you' : ''}`}>
                <span className="score-rank" aria-label={`Position ${rank}`}>
                  {rank}
                </span>
                <Avatar emoji={player.avatar} color={player.color} size="sm" />
                <span className="score-name">
                  {player.name}
                  {player.id === view.youId && <span className="you-tag">you</span>}
                </span>
                {delta > 0 && <span className="score-delta">+{delta}</span>}
                <span className="score-total">
                  {player.score}
                  <small> {ptsUnit(player.score)}</small>
                </span>
              </li>
            );
          })}
        </ol>
      </section>

      <div className="reveal-actions">
        {isHost ? (
          <>
            <button
              type="button"
              className="btn btn--primary btn--lg btn--full"
              disabled={timesUp}
              onClick={() => send({ type: 'hostAdvance', roundIndex: round.index, phase: 'reveal' })}
            >
              {isLast ? 'See the podium' : 'Next round'} <span aria-hidden="true">→</span>
            </button>
            <p className="start-note">
              {timesUp ? 'Moving on…' : `Auto-advances in ${formatTime(remaining)} if you’re busy laughing.`}
            </p>
          </>
        ) : (
          <div className="waiting-box waiting-box--compact" aria-live="polite">
            <span className="waiting-dots" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
            <div>
              <strong>{isLast ? 'Podium coming up…' : 'Next round coming up…'}</strong>
              <p>Auto-advances in {formatTime(remaining)}. The host can skip ahead.</p>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
