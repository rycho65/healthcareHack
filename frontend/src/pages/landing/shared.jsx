/*
  FILE DESCRIPTION
  Small pieces the landing slide is built from.

  FUNCTION DICTIONARY
  useEnterApp()   returns a function that leaves the landing slide and opens
                  the app's first page ("/"). Also binds Enter so a
                  presenter's clicker or keyboard works.
                  /welcome?to=ray instead signs this tab in as the first
                  demo doctor (Doctor A, who refers) and opens Ray's chat
                  at /refer, so the demo can start on Ray.
  EnterButton     the call to action.
  Mark            the Relay glyph and word.
  PulseLine       a line that draws itself once, with a heartbeat spike either
                  side of whatever sits in the middle (Ray). An orange pulse
                  then runs along it in time with Ray's heartbeat (2.4s).
*/
import { useCallback, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { apiGet } from '../../lib/api.js';
import { useSession } from '../../state/session.jsx';

// Where the call to action goes: the app's real first page.
export const APP_START = '/';
// Where it goes from /welcome?to=ray: Ray's chat, already signed in.
export const RAY_START = '/refer';

const SPIKE = 'M0 40 H40 L52 22 L66 68 L80 8 L94 52 L104 40 H160';

export function useEnterApp() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const session = useSession();
  const toRay = params.get('to') === 'ray';
  const go = useCallback(async () => {
    if (!toRay) return navigate(APP_START);
    // Sign in as the first demo doctor unless this tab already has one. If
    // the server cannot be reached, /refer shows the usual sign-in screen.
    if (session.status !== 'signedIn') {
      try {
        const [first] = await apiGet('/demo-doctors');
        if (first) session.signIn(first);
      } catch { /* fall through to the sign-in screen */ }
    }
    return navigate(RAY_START);
  }, [navigate, toRay, session]);
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Enter' && !e.metaKey && !e.ctrlKey) go();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go]);
  return go;
}

export function EnterButton({ className = '', label = 'Start the demo' }) {
  const go = useEnterApp();
  return (
    <button type="button" onClick={go} className={'lp-cta ' + className}>
      <span>{label}</span>
      <svg viewBox="0 0 22 12" aria-hidden="true" className="lp-cta-arrow">
        <line x1="1" y1="6" x2="19" y2="6" stroke="currentColor" strokeWidth="1.8" />
        <path d="M14 1.5 19.5 6 14 10.5" fill="none" stroke="currentColor" strokeWidth="1.8" />
      </svg>
    </button>
  );
}

export function Mark() {
  return (
    <span className="lp-mark">
      <svg viewBox="0 0 34 14" aria-hidden="true">
        <line x1="8" y1="7" x2="26" y2="7" stroke="#15181D" strokeWidth="1.5" />
        <circle cx="5" cy="7" r="4.5" fill="#1B4DE4" />
        <circle cx="29" cy="7" r="3.75" fill="none" stroke="#15181D" strokeWidth="1.5" />
      </svg>
      <span className="wide">Relay</span>
    </span>
  );
}

function Spike({ side }) {
  return (
    <svg className={'pl-spike ' + side} viewBox="0 0 160 80" aria-hidden="true">
      <path className="base" d={SPIKE} />
      <path className="hot" d={SPIKE} />
    </svg>
  );
}

export function PulseLine({ children }) {
  return (
    <div className="pl">
      <span className="pl-flat l"><i /></span>
      <Spike side="l" />
      <span className="pl-mid">{children}</span>
      <Spike side="r" />
      <span className="pl-flat r"><i /></span>
    </div>
  );
}
