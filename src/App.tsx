import { useCallback, useEffect, useRef, useState } from 'react';
import type { ErrorPayload, Session } from '../shared/types';
import { generateRoomCode, parseHash, type Route } from './lib/party';
import {
  clearSession,
  loadProfile,
  loadSession,
  saveProfile,
  saveSession,
  type Profile,
} from './lib/storage';
import {
  usePartyConnection,
  type Auth,
  type AuthKind,
  type ConnectionStatus,
} from './hooks/usePartyConnection';
import { Landing } from './components/Landing';
import { Logo } from './components/ui';
import { ProfileScreen } from './components/ProfileScreen';
import { RoomScreen } from './components/RoomScreen';

const HOME: Route = { name: 'home' };

function routeHash(route: Route): string {
  return route.name === 'home' ? '#/' : `#/room/${route.code}`;
}

function LoadingScreen({ reconnecting, onCancel }: { reconnecting: boolean; onCancel: () => void }) {
  return (
    <div className="page loading-page">
      <header className="topbar">
        <Logo />
        <button type="button" className="text-btn" onClick={onCancel}>
          Cancel
        </button>
      </header>
      <main className="loading-main">
        <div className="loading-card" role="status" aria-live="polite">
          <span className="spinner spinner--large" aria-hidden="true" />
          <h1>{reconnecting ? 'Reconnecting…' : 'Finding your seat…'}</h1>
          <p>{reconnecting ? 'Your seat is saved. Hang tight while we catch the table.' : 'Hang tight — good nonsense takes a second.'}</p>
        </div>
      </main>
    </div>
  );
}

export default function App() {
  const [route, setRoute] = useState<Route>(() => parseHash());
  const [session, setSession] = useState<Session | null>(() => loadSession());
  const [profile, setProfile] = useState<Profile>(() => loadProfile());
  const [createMode, setCreateMode] = useState(false);
  const [busy, setBusy] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileNotice, setProfileNotice] = useState<string | null>(null);
  const [homeNotice, setHomeNotice] = useState<string | null>(null);
  const [needRefresh, setNeedRefresh] = useState(false);

  const sessionRef = useRef<Session | null>(session);
  sessionRef.current = session;
  const routeRef = useRef<Route>(route);
  routeRef.current = route;
  const activeRoomRef = useRef<string | null>(null);
  const statusRef = useRef<ConnectionStatus>('idle');

  const replaceRoute = useCallback((next: Route) => {
    routeRef.current = next;
    setRoute(next);
    const hash = routeHash(next);
    if (window.location.hash !== hash) {
      window.history.replaceState(null, '', hash);
    }
  }, []);

  const handleSession = useCallback(
    (nextSession: Session) => {
      saveSession(nextSession);
      sessionRef.current = nextSession;
      activeRoomRef.current = nextSession.code;
      setSession(nextSession);
      setBusy(false);
      setProfileError(null);
      setProfileNotice(null);
      setCreateMode(false);
      replaceRoute({ name: 'room', code: nextSession.code });
    },
    [replaceRoute],
  );

  const handleAuthFailure = useCallback((error: ErrorPayload, kind: AuthKind) => {
    setBusy(false);
    activeRoomRef.current = null;
    if (kind === 'resume') {
      clearSession();
      sessionRef.current = null;
      setSession(null);
      setCreateMode(false);
      setProfileNotice(error.message);
      setProfileError(null);
    } else {
      setProfileError(error.message);
    }
  }, []);

  const handleTerminated = useCallback(
    (reason: 'removed' | 'replaced', message?: string) => {
      activeRoomRef.current = null;
      if (reason === 'removed') {
        clearSession();
        sessionRef.current = null;
        setSession(null);
        setHomeNotice(message ?? 'You were removed from the room.');
      } else {
        setHomeNotice('This room is open in another tab now. Carry on over there — or start fresh here.');
      }
      setBusy(false);
      setCreateMode(false);
      setProfileError(null);
      setProfileNotice(null);
      replaceRoute(HOME);
    },
    [replaceRoute],
  );

  const conn = usePartyConnection({
    onSession: handleSession,
    onAuthFailure: handleAuthFailure,
    onTerminated: handleTerminated,
  });
  statusRef.current = conn.status;

  const beginConnect = useCallback(
    (code: string, auth: Auth, existing: Session | null = null) => {
      activeRoomRef.current = code;
      setBusy(true);
      setProfileError(null);
      setProfileNotice(null);
      conn.connect(code, auth, existing);
    },
    [conn.connect],
  );

  const goHome = useCallback(() => {
    conn.disconnect();
    activeRoomRef.current = null;
    setCreateMode(false);
    setBusy(false);
    setProfileError(null);
    setProfileNotice(null);
    replaceRoute(HOME);
  }, [conn.disconnect, replaceRoute]);

  // Resume a saved seat when the page loads directly on a room URL.
  useEffect(() => {
    const initial = parseHash();
    if (initial.name !== 'room') return;
    const saved = sessionRef.current;
    if (saved && saved.code === initial.code) {
      beginConnect(initial.code, { type: 'resume', playerId: saved.playerId, secret: saved.secret }, saved);
    }
    // Runs once on mount; later hash changes are handled by the listener below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep the screen and the connection in step when the hash changes
  // (typed room link, QR deep link, back/forward, Rejoin button).
  useEffect(() => {
    function handleHashChange() {
      const next = parseHash();
      routeRef.current = next;
      setRoute(next);
      setProfileError(null);
      setProfileNotice(null);

      if (next.name === 'room') {
        setCreateMode(false);
        const saved = sessionRef.current;
        if (saved && saved.code === next.code) {
          const resume: Auth = { type: 'resume', playerId: saved.playerId, secret: saved.secret };
          if (statusRef.current === 'idle') {
            beginConnect(next.code, resume, saved);
          } else if (activeRoomRef.current !== next.code) {
            conn.disconnect();
            beginConnect(next.code, resume, saved);
          }
        } else {
          if (statusRef.current !== 'idle') {
            conn.disconnect();
            activeRoomRef.current = null;
          }
          setBusy(false);
        }
      } else {
        if (statusRef.current !== 'idle') {
          conn.disconnect();
          activeRoomRef.current = null;
        }
        setBusy(false);
        setCreateMode(false);
      }
    }
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, [beginConnect, conn.disconnect]);

  useEffect(() => {
    const onNeedRefresh = () => setNeedRefresh(true);
    window.addEventListener('madeup:need-refresh', onNeedRefresh);
    return () => window.removeEventListener('madeup:need-refresh', onNeedRefresh);
  }, []);

  const handleProfileSubmit = useCallback(
    (nextProfile: Profile) => {
      const clean: Profile = {
        name: nextProfile.name.replace(/\s+/g, ' ').trim().slice(0, 16),
        avatar: nextProfile.avatar,
      };
      setProfile(clean);
      saveProfile(clean);
      setProfileError(null);
      setProfileNotice(null);

      if (createMode) {
        const code = generateRoomCode();
        beginConnect(code, { type: 'create', name: clean.name, avatar: clean.avatar });
        return;
      }
      if (routeRef.current.name === 'room') {
        beginConnect(routeRef.current.code, { type: 'join', name: clean.name, avatar: clean.avatar });
      }
    },
    [beginConnect, createMode],
  );

  const handleLeave = useCallback(() => {
    conn.disconnect();
    clearSession();
    sessionRef.current = null;
    activeRoomRef.current = null;
    setSession(null);
    setBusy(false);
    setCreateMode(false);
    setProfileError(null);
    setProfileNotice(null);
    replaceRoute(HOME);
  }, [conn.disconnect, replaceRoute]);

  const handleProfileBack = useCallback(() => {
    if (createMode) {
      setCreateMode(false);
      setProfileError(null);
      setProfileNotice(null);
      return;
    }
    goHome();
  }, [createMode, goHome]);

  const handleCreate = useCallback(() => {
    setHomeNotice(null);
    setProfileError(null);
    setProfileNotice(null);
    setCreateMode(true);
  }, []);

  const handleJoinCode = useCallback((code: string) => {
    setHomeNotice(null);
    setProfileError(null);
    setProfileNotice(null);
    window.location.hash = `#/room/${code}`;
  }, []);

  const handleRejoin = useCallback(() => {
    const saved = sessionRef.current;
    if (!saved) return;
    setHomeNotice(null);
    window.location.hash = `#/room/${saved.code}`;
  }, []);

  function renderScreen() {
    if (route.name === 'home') {
      if (createMode) {
        return (
          <ProfileScreen
            mode="create"
            profile={profile}
            busy={busy}
            error={profileError}
            onSubmit={handleProfileSubmit}
            onBack={handleProfileBack}
          />
        );
      }
      return (
        <Landing
          savedCode={session?.code ?? null}
          notice={homeNotice}
          onCreate={handleCreate}
          onJoinCode={handleJoinCode}
          onRejoin={handleRejoin}
          onDismissNotice={() => setHomeNotice(null)}
        />
      );
    }

    const saved = session && session.code === route.code ? session : null;
    if (saved) {
      if (conn.view && conn.view.code === route.code) {
        return (
          <RoomScreen
            view={conn.view}
            status={conn.status}
            clockOffset={conn.clockOffset}
            toast={conn.error}
            onDismissToast={conn.clearError}
            send={conn.send}
            onLeave={handleLeave}
          />
        );
      }
      return <LoadingScreen reconnecting={conn.status === 'reconnecting'} onCancel={goHome} />;
    }

    return (
      <ProfileScreen
        mode="join"
        code={route.code}
        profile={profile}
        busy={busy}
        error={profileError}
        notice={profileNotice}
        onSubmit={handleProfileSubmit}
        onBack={handleProfileBack}
      />
    );
  }

  return (
    <>
      {renderScreen()}
      {needRefresh && (
        <div className="update-toast" role="status">
          <span>A new version of Made-Up is ready.</span>
          <button
            type="button"
            className="btn btn--small btn--ink"
            onClick={() => {
              setNeedRefresh(false);
              window.dispatchEvent(new Event('madeup:refresh-app'));
            }}
          >
            Refresh
          </button>
          <button
            type="button"
            className="toast-close"
            aria-label="Not now"
            onClick={() => setNeedRefresh(false)}
          >
            ×
          </button>
        </div>
      )}
    </>
  );
}
