import { useEffect, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { FORMAT_ORDER, FORMATS } from '../../shared/config';
import { MAX_PLAYERS, MIN_PLAYERS, type ClientMessage, type GameView } from '../../shared/types';
import { joinUrl } from '../lib/party';
import { Avatar, KindGlyph, Logo } from './ui';

interface LobbyProps {
  view: GameView;
  send: (message: ClientMessage) => void;
  onLeave: () => void;
}

async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to the textarea fallback (or a prompt as a last resort).
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

export function Lobby({ view, send, onLeave }: LobbyProps) {
  const isHost = view.hostId === view.youId;
  const [copied, setCopied] = useState(false);
  const copiedTimer = useRef<number | null>(null);
  const url = joinUrl(view.code);
  const count = view.players.length;
  const missing = Math.max(0, MIN_PLAYERS - count);
  const you = view.players.find((p) => p.id === view.youId);

  useEffect(() => {
    return () => {
      if (copiedTimer.current) window.clearTimeout(copiedTimer.current);
    };
  }, []);

  async function copyInvite() {
    const ok = await copyToClipboard(url);
    if (!ok) return;
    setCopied(true);
    if (copiedTimer.current) window.clearTimeout(copiedTimer.current);
    copiedTimer.current = window.setTimeout(() => setCopied(false), 2200);
  }

  return (
    <div className="page lobby-page">
      <header className="topbar">
        <Logo small />
        <button type="button" className="text-btn" onClick={onLeave}>
          Leave room
        </button>
      </header>

      <main className="lobby-main">
        <div className="lobby-heading">
          <span className="eyebrow">
            <span className="eyebrow-dot" aria-hidden="true" />
            Lobby · Room {view.code}
          </span>
          <h1>Gather round.</h1>
          <p>Get everyone in, pick a format, then let the nonsense begin.</p>
        </div>

        <div className="lobby-grid">
          <div className="lobby-col">
            <section className="invite-ticket" aria-labelledby="invite-title">
              <div className="invite-code-row">
                <span className="ticket-label" id="invite-title">
                  Room code
                </span>
                <div className="room-code" aria-label={`Room code ${view.code}`}>
                  {view.code.split('').map((letter, index) => (
                    <span key={`${letter}-${index}`} className="code-letter">
                      {letter}
                    </span>
                  ))}
                </div>
              </div>
              <div className="ticket-divider" aria-hidden="true" />
              <div className="invite-bottom">
                <div className="invite-copy">
                  <p className="invite-hint">Scan the code, or type these five letters into the app.</p>
                  <button type="button" className="btn btn--small copy-btn" onClick={copyInvite}>
                    {copied ? 'Copied!' : 'Copy link'}
                  </button>
                </div>
                <div className="invite-qr" role="img" aria-label={`QR code to join room ${view.code}`}>
                  <div className="qr-frame">
                    <QRCodeSVG value={url} size={132} bgColor="#FFFDF7" fgColor="#1C1B18" level="M" />
                  </div>
                  <span className="qr-caption">Point a camera here</span>
                </div>
              </div>
            </section>

            <section className="panel roster-panel" aria-labelledby="roster-title">
              <div className="panel-heading">
                <h2 id="roster-title">At the table</h2>
                <span className="count-pill">
                  {count} / {MAX_PLAYERS}
                </span>
              </div>
              <ul className="roster-list">
                {view.players.map((player) => (
                  <li
                    key={player.id}
                    className={`roster-item${player.connected ? '' : ' roster-item--offline'}`}
                  >
                    <Avatar emoji={player.avatar} color={player.color} size="sm" />
                    <span className="roster-name">
                      {player.name}
                      {player.id === view.youId && <span className="you-tag">you</span>}
                    </span>
                    <span className="roster-tags">
                      {player.isHost && <span className="host-tag">★ Host</span>}
                      {!player.connected && <span className="offline-tag">offline</span>}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="roster-hint">
                {missing > 0
                  ? `Waiting for ${missing} more ${missing === 1 ? 'player' : 'players'} — the game needs at least ${MIN_PLAYERS}.`
                  : count < MAX_PLAYERS
                    ? 'Enough to start. There’s room for a few more if someone wanders in.'
                    : 'Full house. Let’s go.'}
              </p>
            </section>
          </div>

          <div className="lobby-col">
            <section className="panel formats-panel" aria-labelledby="formats-title">
              <div className="panel-heading">
                <h2 id="formats-title">Pick the vibe</h2>
                <span className="count-pill">{isHost ? 'Your call, host' : 'Host’s call'}</span>
              </div>
              <div className="format-list" role="group" aria-label="Game format">
                {FORMAT_ORDER.map((formatId) => {
                  const meta = FORMATS[formatId];
                  const selected = view.format === formatId;
                  return (
                    <button
                      key={formatId}
                      type="button"
                      className={`format-card${selected ? ' format-card--selected' : ''}`}
                      aria-pressed={selected}
                      disabled={!isHost}
                      onClick={() => send({ type: 'setFormat', format: formatId })}
                    >
                      <span className="format-radio" aria-hidden="true">
                        {selected ? '✓' : ''}
                      </span>
                      <span className="format-content">
                        <span className="format-name">{meta.label}</span>
                        <span className="format-seq" aria-hidden="true">
                          {meta.rounds.map((kind, index) => (
                            <KindGlyph key={index} kind={kind} />
                          ))}
                        </span>
                        <span className="format-blurb">{meta.blurb}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
              {!isHost && <p className="panel-note">The host picks the format. You can heckle from here.</p>}
            </section>

            <section className="start-panel" aria-live="polite">
              {isHost ? (
                <>
                  <button
                    type="button"
                    className="btn btn--primary btn--xl btn--full"
                    disabled={missing > 0}
                    onClick={() => send({ type: 'start' })}
                  >
                    {missing > 0 ? (
                      `Need ${missing} more ${missing === 1 ? 'player' : 'players'}`
                    ) : (
                      <>
                        Start the game <span aria-hidden="true">→</span>
                      </>
                    )}
                  </button>
                  <p className="start-note">
                    {missing > 0
                      ? 'Share the code above and watch the table fill up.'
                      : `You’re playing as ${you?.name ?? 'host'}. Timer starts when you tap.`}
                  </p>
                </>
              ) : (
                <div className="waiting-box">
                  <span className="waiting-dots" aria-hidden="true">
                    <i />
                    <i />
                    <i />
                  </span>
                  <div>
                    <strong>Waiting for the host to start…</strong>
                    <p>Pick your best poker face. You’ll need it.</p>
                  </div>
                </div>
              )}
            </section>

            <section className="house-rules" aria-labelledby="rules-title">
              <h3 id="rules-title">The whole rulebook</h3>
              <ul>
                <li>
                  <KindGlyph kind="bluff" />
                  <span>
                    <strong>True Story:</strong> write a believable lie. Spot the truth for +2, or earn +1 for every
                    person your lie fools.
                  </span>
                </li>
                <li>
                  <KindGlyph kind="wit" />
                  <span>
                    <strong>Quick Wit:</strong> write the funniest answer. Every vote is worth +1.
                  </span>
                </li>
                <li>
                  <span className="rule-no" aria-hidden="true">
                    !</span>
                  <span>
                    No voting for your own answer. No googling. The final round is worth double.
                  </span>
                </li>
              </ul>
            </section>
          </div>
        </div>
      </main>
    </div>
  );
}
