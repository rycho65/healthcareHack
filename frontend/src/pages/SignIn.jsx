import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import Page from '../components/Page.jsx';
import Logo from '../components/Logo.jsx';
import Avatar from '../components/Avatar.jsx';
import { apiGet } from '../lib/api.js';
import { useSession } from '../state/session.jsx';

// Wait this long after the last keystroke before searching.
const DEBOUNCE_MS = 200;

// Shown on every doctor page until this tab is signed in. A demo stand-in for
// a real login: start typing your name and pick yourself from the doctors on
// file (GET /api/sign-in/search). There is no password. Each browser tab
// remembers its own doctor, so two doctors can be open side by side.
export default function SignIn() {
  const session = useSession();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [matches, setMatches] = useState([]);
  const [searching, setSearching] = useState(false);
  const [active, setActive] = useState(0); // highlighted match, for the arrow keys
  const [error, setError] = useState(session.status === 'error' ? session.error : null);

  const q = query.trim();

  useEffect(() => {
    if (q.length < 2) {
      setMatches([]);
      setSearching(false);
      return;
    }
    setSearching(true);
    const controller = new AbortController();
    const timer = setTimeout(() => {
      apiGet('/sign-in/search?q=' + encodeURIComponent(q), { signal: controller.signal })
        .then((list) => { setMatches(list); setActive(0); setError(null); })
        .catch((e) => { if (!controller.signal.aborted) setError(e.message); })
        .finally(() => { if (!controller.signal.aborted) setSearching(false); });
    }, DEBOUNCE_MS);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [q]);

  // Whichever page asked for sign-in, the doctor starts on the home page.
  const choose = (d) => { session.signIn(d); navigate('/'); };

  const onKeyDown = (e) => {
    if (matches.length === 0) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((i) => (i + 1) % matches.length); }
    if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => (i - 1 + matches.length) % matches.length); }
    if (e.key === 'Enter') { e.preventDefault(); choose(matches[active]); }
  };

  return (
    <Page header={<header className="px-6 py-5 md:px-12"><Logo /></header>}>
      <main className="flex flex-1 flex-col items-center px-6 pt-10 pb-12 text-center md:px-12">
        <div className="label">Doctor sign-in</div>
        <h1 className="wide mt-1.5 mb-3 text-h1 leading-[1.1] font-book text-balance md:text-display">Who are you?</h1>
        <p className="mb-8 max-w-[560px] text-muted text-balance">
          Start typing your name. This tab stays signed in as you; open another tab to be a different doctor.
        </p>

        <div className="w-full max-w-[560px] text-left">
          <input
            className="field text-center"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder="Your name, e.g. FeeFee"
            aria-label="Your name"
            role="combobox"
            aria-expanded={matches.length > 0}
            aria-controls="sign-in-matches"
            autoComplete="off"
            autoFocus
          />

          {error && <p role="alert" className="mt-4 text-center font-semibold text-accent-ink">{error}</p>}

          {matches.length > 0 && (
            <ul id="sign-in-matches" role="listbox" className="sheet mt-3 overflow-hidden">
              {matches.map((d, i) => (
                <li key={d.id} role="option" aria-selected={i === active} className="border-t border-line-soft first:border-t-0">
                  <button
                    type="button"
                    onClick={() => choose(d)}
                    onMouseEnter={() => setActive(i)}
                    className={'flex w-full items-center gap-4 px-5 py-3 text-left text-ink ' + (i === active ? 'bg-[#f5f7fa]' : '')}
                  >
                    <Avatar src={d.portrait} size={44} />
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold">{d.name}</span>
                      <span className="label block truncate">
                        {[d.specialty, d.clinic || d.institution, d.location].filter(Boolean).join(', ')}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          {!error && q.length >= 2 && !searching && matches.length === 0 && (
            <p className="mt-4 text-center text-muted">No doctor on file matches "{q}".</p>
          )}
        </div>
      </main>
    </Page>
  );
}
