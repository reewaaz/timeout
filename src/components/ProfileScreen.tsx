import { useEffect, useState, type FormEvent } from 'react';
import { AVATARS, avatarMeta } from '../../shared/config';
import { MAX_NAME_LENGTH } from '../../shared/types';
import { Logo, Avatar } from './ui';
import type { Profile } from '../lib/storage';

interface ProfileScreenProps {
  mode: 'create' | 'join';
  code?: string;
  profile: Profile;
  busy: boolean;
  error: string | null;
  notice?: string | null;
  onSubmit: (profile: Profile) => void;
  onBack: () => void;
}

export function ProfileScreen({ mode, code, profile, busy, error, notice, onSubmit, onBack }: ProfileScreenProps) {
  const [name, setName] = useState(profile.name);
  const [avatar, setAvatar] = useState(profile.avatar);
  const [localError, setLocalError] = useState<string | null>(null);
  const [slow, setSlow] = useState(false);
  const isCreate = mode === 'create';
  const shownError = localError ?? error;

  useEffect(() => {
    if (!busy) {
      setSlow(false);
      return;
    }
    const timer = window.setTimeout(() => setSlow(true), 6500);
    return () => window.clearTimeout(timer);
  }, [busy]);

  function submit(event: FormEvent) {
    event.preventDefault();
    const clean = name.replace(/\s+/g, ' ').trim();
    if (!clean) {
      setLocalError('Pick a name first.');
      return;
    }
    setLocalError(null);
    onSubmit({ name: clean, avatar });
  }

  return (
    <div className="page profile-page">
      <header className="topbar">
        <Logo />
        <button type="button" className="text-btn" onClick={onBack} disabled={busy}>
          <span aria-hidden="true">←</span> Back
        </button>
      </header>

      <main className="profile-main">
        <section className="profile-card" aria-labelledby="profile-title">
          {isCreate ? (
            <span className="eyebrow">
              <span className="eyebrow-dot" aria-hidden="true" />
              You’re hosting
            </span>
          ) : (
            <div className="profile-code">
              <span>Joining room</span>
              <strong>{code}</strong>
            </div>
          )}

          <h1 id="profile-title">{isCreate ? 'First things first: who are you?' : 'Who’s joining?'}</h1>
          <p className="profile-lede">
            {isCreate
              ? 'Pick a name and a face. Your friends will see them at the table — nothing else is needed.'
              : 'Pick a name and a face so the table knows who just walked in.'}
          </p>

          {notice && (
            <div className="inline-banner inline-banner--warn" role="status">
              {notice}
            </div>
          )}
          {shownError && (
            <div className="inline-banner inline-banner--error" role="alert">
              {shownError}
            </div>
          )}

          <form onSubmit={submit} noValidate>
            <label htmlFor="player-name" className="field-label">
              Your name
            </label>
            <input
              id="player-name"
              className={`text-input${shownError && !name.trim() ? ' text-input--error' : ''}`}
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                setLocalError(null);
              }}
              placeholder="e.g. Sam, Dr Q, Table 4"
              maxLength={MAX_NAME_LENGTH}
              autoComplete="nickname"
              autoCapitalize="words"
              spellCheck={false}
              enterKeyHint="done"
            />

            <div className="avatar-label-row">
              <span className="field-label" id="avatar-label">
                Pick your face
              </span>
              <span className="avatar-picked">{avatarMeta(avatar).name}</span>
            </div>
            <div className="avatar-grid" role="group" aria-labelledby="avatar-label">
              {AVATARS.map((option) => {
                const selected = option.emoji === avatar;
                return (
                  <button
                    key={option.emoji}
                    type="button"
                    className={`avatar-choice${selected ? ' avatar-choice--selected' : ''}`}
                    aria-label={option.name}
                    aria-pressed={selected}
                    onClick={() => setAvatar(option.emoji)}
                  >
                    <Avatar emoji={option.emoji} color={option.color} size="md" />
                  </button>
                );
              })}
            </div>

            <div className="profile-preview" aria-live="polite">
              <Avatar emoji={avatar} color={avatarMeta(avatar).color} size="sm" />
              <span>
                <small>You’ll show up as</small>
                <strong>{name.trim() || 'Your name'}</strong>
              </span>
            </div>

            <button type="submit" className="btn btn--primary btn--lg btn--full" disabled={busy}>
              {busy ? (
                <>
                  <span className="spinner" aria-hidden="true" /> Opening room…
                </>
              ) : isCreate ? (
                <>
                  Create my room <span aria-hidden="true">→</span>
                </>
              ) : (
                <>
                  Join room {code} <span aria-hidden="true">→</span>
                </>
              )}
            </button>
            {busy && slow && (
              <p className="slow-hint" role="status">
                Still trying to reach the room… check your signal and give it a moment.
              </p>
            )}
          </form>
        </section>

        <aside className="profile-aside" aria-hidden="true">
          <div className="aside-slip aside-slip--one">
            <span className="aside-tag">True Story</span>
            <p>Make a lie sound so real that everyone else votes for it.</p>
          </div>
          <div className="aside-slip aside-slip--two">
            <span className="aside-tag">Quick Wit</span>
            <p>One blank. One punchline. The table decides if you’re funny.</p>
          </div>
        </aside>
      </main>
    </div>
  );
}
