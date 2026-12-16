import { useState, useSyncExternalStore } from 'react';
import { ptsUnit } from '../../shared/config';
import type { ClientMessage, GameView, PlayerView } from '../../shared/types';
import { canInstall, promptInstall, subscribeInstall } from '../lib/install';
import { Avatar, Confetti, Logo } from './ui';

interface PodiumProps {
  view: GameView;
  send: (message: ClientMessage) => void;
  onLeave: () => void;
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

export function Podium({ view, send, onLeave }: PodiumProps) {
  const isHost = view.hostId === view.youId;
  const installable = useSyncExternalStore(subscribeInstall, canInstall, () => false);
  const [installing, setInstalling] = useState(false);
  const ranked = rankPlayers(view.players);
  const topScore = ranked[0]?.player.score ?? 0;
  const winners = topScore > 0 ? ranked.filter((entry) => entry.player.score === topScore).map((entry) => entry.player) : [];
  const host = view.players.find((player) => player.id === view.hostId);

  async function install() {
    if (installing) return;
    setInstalling(true);
    try {
      await promptInstall();
    } finally {
      setInstalling(false);
    }
  }

  return (
    <div className="page podium-page">
      <Confetti />
      <header className="topbar">
        <Logo small />
        <button type="button" className="text-btn" onClick={onLeave}>
          Leave room
        </button>
      </header>

      <main className="podium-main">
        <section className="podium-hero" aria-labelledby="podium-title">
          <span className="eyebrow">
            <span className="eyebrow-dot" aria-hidden="true" />
            That’s a wrap
          </span>
          <h1 id="podium-title" className="podium-title">
            {winners.length === 0
              ? 'A glorious stalemate.'
              : winners.length === 1
                ? `${winners[0].name} takes it!`
                : 'It’s a tie!'}
          </h1>
          {winners.length > 0 ? (
            <>
              <p className="podium-sub">
                {winners.length === 1
                  ? 'Certified sharpest liar and funniest person at this table.'
                  : 'Too close to call. You’ll have to share the crown.'}
              </p>
              <div className="winner-list">
                {winners.map((winner) => (
                  <div key={winner.id} className="winner-card">
                    <div className="winner-crown" aria-hidden="true">
                      ♛
                    </div>
                    <Avatar emoji={winner.avatar} color={winner.color} size="xl" />
                    <div className="winner-copy">
                      <strong>{winner.name}</strong>
                      <span>
                        {winner.score} <small>{ptsUnit(winner.score)}</small>
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <p className="podium-sub">Nobody scored a single point. Honestly, that takes skill.</p>
          )}
        </section>

        <div className="podium-grid">
          <section className="panel standings-panel" aria-labelledby="standings-heading">
            <div className="panel-heading">
              <h2 id="standings-heading">Final standings</h2>
              <span className="count-pill">{view.roundCount} rounds</span>
            </div>
            <ol className="score-list standings-list">
              {ranked.map(({ player, rank }) => (
                <li key={player.id} className={`score-row${player.id === view.youId ? ' score-row--you' : ''}`}>
                  <span className="score-rank" aria-label={`Position ${rank}`}>
                    {rank}
                  </span>
                  <Avatar emoji={player.avatar} color={player.color} size="sm" />
                  <span className="score-name">
                    {player.name}
                    {player.id === view.youId && <span className="you-tag">you</span>}
                  </span>
                  <span className="score-total">
                    {player.score}
                    <small> {ptsUnit(player.score)}</small>
                  </span>
                </li>
              ))}
            </ol>
          </section>

          <section className="panel awards-panel" aria-labelledby="awards-heading">
            <div className="panel-heading">
              <h2 id="awards-heading">Superlatives</h2>
              <span className="count-pill">No trophies, just glory</span>
            </div>
            {view.awards.length > 0 ? (
              <div className="awards-grid">
                {view.awards.map((award) => (
                  <article key={award.id} className="award-card">
                    <span className="award-emoji" aria-hidden="true">
                      {award.emoji}
                    </span>
                    <div className="award-copy">
                      <h3>{award.label}</h3>
                      <p>{award.description}</p>
                      <div className="award-winners">
                        {award.winnerIds.map((id) => {
                          const player = view.players.find((p) => p.id === id);
                          if (!player) return null;
                          return (
                            <span key={id} className="award-winner">
                              <Avatar emoji={player.avatar} color={player.color} size="xs" />
                              {player.name}
                              {id === view.youId ? ' (you)' : ''}
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <p className="empty-note">No superlatives this time — suspiciously well-behaved.</p>
            )}
          </section>
        </div>

        <section className="podium-actions">
          {isHost ? (
            <>
              <button type="button" className="btn btn--primary btn--xl btn--full" onClick={() => send({ type: 'rematch' })}>
                Play again with this lot <span aria-hidden="true">↻</span>
              </button>
              <p className="start-note">
                Same table, fresh lies. Anyone still here stays in the lobby; dropouts are cleared out.
              </p>
            </>
          ) : (
            <>
              <div className="waiting-box waiting-box--compact" aria-live="polite">
                <span className="waiting-dots" aria-hidden="true">
                  <i />
                  <i />
                  <i />
                </span>
                <div>
                  <strong>Waiting for {host?.name ?? 'the host'} to start a rematch…</strong>
                  <p>Or head home — the scores are already legendary.</p>
                </div>
              </div>
              <button type="button" className="btn btn--soft btn--full" onClick={onLeave}>
                Leave room
              </button>
            </>
          )}

          {installable && (
            <div className="podium-extras">
              <button type="button" className="btn btn--soft btn--small" onClick={install} disabled={installing}>
                {installing ? 'Opening install…' : 'Install Made-Up on this phone'}
              </button>
              <span>Next time it opens like a proper app — no browser tabs.</span>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
