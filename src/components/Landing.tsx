import { useState, type FormEvent } from 'react';
import { Logo, KindGlyph } from './ui';
import { normalizeCodeInput, ROOM_CODE_LENGTH } from '../lib/party';

interface LandingProps {
  savedCode: string | null;
  notice: string | null;
  onCreate: () => void;
  onJoinCode: (code: string) => void;
  onRejoin: () => void;
  onDismissNotice: () => void;
}

export function Landing({ savedCode, notice, onCreate, onJoinCode, onRejoin, onDismissNotice }: LandingProps) {
  const [code, setCode] = useState('');
  const [joinHint, setJoinHint] = useState(false);
  const ready = code.length === ROOM_CODE_LENGTH;

  function submitJoin(event: FormEvent) {
    event.preventDefault();
    if (ready) {
      onJoinCode(code);
    } else {
      setJoinHint(true);
    }
  }

  return (
    <div className="page landing-page">
      <header className="topbar topbar--landing">
        <Logo />
        <span className="pill pill--ink pill--hide-xs">3–8 players · 10–15 min</span>
      </header>

      <main className="landing-main">
        {notice && (
          <div className="notice-banner" role="status">
            <span>{notice}</span>
            <button type="button" onClick={onDismissNotice} aria-label="Dismiss notice">
              ×
            </button>
          </div>
        )}

        <section className="hero">
          <div className="hero-copy">
            <span className="eyebrow">
              <span className="eyebrow-dot" aria-hidden="true" />
              A phone-only party game
            </span>
            <h1 className="hero-title">
              Half trivia.
              <br />
              Half <span className="marker">nonsense.</span>
            </h1>
            <p className="hero-lede">
              Invent a lie. Spot the truth. Write something ridiculous. Everyone plays on their own phone — no app,
              no TV, no idea what’s coming.
            </p>

            {savedCode && (
              <button type="button" className="rejoin-card" onClick={onRejoin}>
                <span className="rejoin-icon" aria-hidden="true">
                  ↩
                </span>
                <span>
                  <strong>Back to room {savedCode}?</strong>
                  <small>Pick up where you left off</small>
                </span>
              </button>
            )}

            <div className="hero-actions">
              <button type="button" className="btn btn--primary btn--xl hero-start" onClick={onCreate}>
                Start a room <span aria-hidden="true">→</span>
              </button>

              <form className="join-form" onSubmit={submitJoin} noValidate>
                <label htmlFor="join-code" className="field-label">
                  Got a code?
                </label>
                <div className={`join-row${joinHint && !ready ? ' join-row--warn' : ''}`}>
                  <input
                    id="join-code"
                    className="code-input"
                    value={code}
                    onChange={(event) => {
                      setCode(normalizeCodeInput(event.target.value));
                      setJoinHint(false);
                    }}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' && !ready) {
                        event.preventDefault();
                        setJoinHint(true);
                      }
                    }}
                    placeholder="ABCDE"
                    inputMode="text"
                    autoCapitalize="characters"
                    autoComplete="off"
                    autoCorrect="off"
                    spellCheck={false}
                    maxLength={5}
                    aria-describedby="join-code-hint"
                  />
                  <button type="submit" className="btn btn--ink join-btn">
                    Join
                  </button>
                </div>
                <p id="join-code-hint" className={`join-hint${joinHint && !ready ? ' join-hint--warn' : ''}`}>
                  {joinHint && !ready ? 'Room codes are 5 letters.' : 'Five letters, from the host’s screen.'}
                </p>
              </form>
            </div>

            <p className="hero-meta">
              Free <span aria-hidden="true">·</span> No accounts <span aria-hidden="true">·</span> Works in your
              browser
            </p>
          </div>

          <div className="hero-art" aria-hidden="true">
            <span className="art-spark art-spark--one">✳</span>
            <span className="art-spark art-spark--two">✦</span>

            <div className="art-prompt">
              <span className="art-tag art-tag--wit">
                <KindGlyph kind="wit" /> Quick Wit
              </span>
              <p>
                The worst thing to find in a minibar is <span className="art-blank" />
              </p>
            </div>

            <div className="art-answer art-answer--one">a tiny, judgmental kettle</div>
            <div className="art-answer art-answer--two">
              <span className="art-win" aria-hidden="true">
                ★
              </span>
              a raccoon with a lawyer
              <span className="art-votes">room favourite</span>
            </div>
            <div className="art-answer art-answer--three">someone else’s holiday photos</div>

            <div className="art-sticker">
              <span>NO</span>
              <span>GOOGLING</span>
            </div>
            <div className="art-mini">
              <span className="art-tag art-tag--bluff">
                <KindGlyph kind="bluff" /> True Story
              </span>
              <span>Spot the truth. +2</span>
            </div>
          </div>
        </section>

        <section className="how" aria-labelledby="how-title">
          <div className="section-heading">
            <h2 id="how-title">One tiny game, two ways to win.</h2>
            <p>No rules night required. Everyone gets the hang of it by round two.</p>
          </div>
          <div className="how-grid">
            <article className="how-card how-card--blue">
              <span className="how-number">01</span>
              <h3>Grab your phones</h3>
              <p>One person starts a room. Everyone else scans the code, picks a face and joins the table.</p>
            </article>
            <article className="how-card how-card--lime">
              <span className="how-number">02</span>
              <h3>Make something up</h3>
              <p>
                <strong>True Story:</strong> write a lie that sounds real. <strong>Quick Wit:</strong> write the
                funniest answer you’ve got.
              </p>
            </article>
            <article className="how-card how-card--coral">
              <span className="how-number">03</span>
              <h3>Vote, reveal, gloat</h3>
              <p>Spot the truth for +2, earn +1 for every person your lie fooled, or collect +1 per laugh.</p>
            </article>
          </div>
        </section>
      </main>

      <footer className="landing-footer">
        <span>Made for tea breaks, pub tables and long train rides.</span>
        <span className="footer-dot" aria-hidden="true">
          ✳
        </span>
      </footer>
    </div>
  );
}
