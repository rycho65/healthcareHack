import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import Logo from '../components/Logo.jsx';
import Avatar from '../components/Avatar.jsx';
import { apiGet } from '../lib/api.js';
import { useSession } from '../state/session.jsx';

// Wait this long after the last keystroke before searching.
const DEBOUNCE_MS = 200;

// Shown on every doctor page until this tab is signed in. The doctor types
// their name, picks themselves from the doctors on file (GET
// /api/sign-in/search) and presses Sign in. There is no password. Each browser
// tab remembers its own doctor, so two doctors can be open side by side.
export default function SignIn() {
  const session = useSession();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [matches, setMatches] = useState([]);
  const [searching, setSearching] = useState(false);
  const [active, setActive] = useState(0); // highlighted match, for the arrow keys
  const [chosen, setChosen] = useState(null); // the doctor picked from the list
  const [error, setError] = useState(session.status === 'error' ? session.error : null);

  const q = query.trim();
  // The list shows while typing, and hides once a name is picked.
  const open = !chosen && matches.length > 0;

  useEffect(() => {
    if (chosen || q.length < 2) {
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
  }, [q, chosen]);

  const choose = (d) => {
    setChosen(d);
    setQuery(d.name);
    setError(null);
  };

  const type = (value) => {
    setQuery(value);
    setChosen(null); // editing the name undoes the pick
  };

  // Whichever page asked for sign-in, the doctor starts on the home page.
  const submit = (e) => {
    e.preventDefault();
    const doctor = chosen ?? (open ? matches[active] : null);
    if (!doctor) {
      setError(q ? 'Choose your name from the list.' : 'Enter your name.');
      return;
    }
    session.signIn(doctor);
    navigate('/');
  };

  const onKeyDown = (e) => {
    if (!open) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((i) => (i + 1) % matches.length); }
    if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => (i - 1 + matches.length) % matches.length); }
    if (e.key === 'Enter') { e.preventDefault(); choose(matches[active]); }
    if (e.key === 'Escape') setMatches([]);
  };

  return (
<<<<<<< HEAD
    <Page header={<header className="px-6 py-5 md:px-12"><Logo /></header>}>
      <main className="flex flex-1 flex-col items-center px-6 pt-10 pb-12 text-center md:px-12">
        <div className="label">Doctor sign-in</div>
        <h1 className="wide mt-1.5 mb-3 text-h1 leading-[1.1] font-book text-balance md:text-display">Who are you?</h1>
        <div className="mb-8" />

        <div className="w-full max-w-[560px] text-left">
          <input
            className="field text-center"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder="Start typing your name"
            aria-label="Your name"
            role="combobox"
            aria-expanded={matches.length > 0}
            aria-controls="sign-in-matches"
            autoComplete="off"
            autoFocus
          />
=======
    <div className="flex min-h-screen flex-col items-center bg-ground px-6">
      <div className="flex w-full flex-1 flex-col items-center justify-center py-12">
        <Logo />

        <form onSubmit={submit} className="sheet mt-8 w-full max-w-[400px] px-8 pt-8 pb-9" noValidate>
          <h1 className="text-h2 leading-[1.15] font-demi">Sign in</h1>
          <p className="mt-1.5 text-muted">Welcome back. Sign in to manage your referrals.</p>
>>>>>>> origin/main

          <label htmlFor="sign-in-name" className="mt-7 mb-2 block font-semibold">Name</label>
          <div className="relative">
            <div className="flex items-center gap-2.5 rounded-lg bg-white px-3 shadow-[0_0_0_1.5px_#c3c7ce] focus-within:shadow-[0_0_0_2px_var(--color-brand)]">
              {chosen && <Avatar src={chosen.portrait} size={28} />}
              <input
                id="sign-in-name"
                className="h-12 min-w-0 flex-1 bg-transparent text-ink placeholder:text-faint focus:outline-none"
                value={query}
                onChange={(e) => type(e.target.value)}
                onKeyDown={onKeyDown}
                placeholder="Start typing your name"
                role="combobox"
                aria-expanded={open}
                aria-controls="sign-in-matches"
                aria-autocomplete="list"
                autoComplete="off"
                autoFocus
              />
            </div>

            {open && (
              <ul
                id="sign-in-matches"
                role="listbox"
                className="absolute inset-x-0 top-full z-10 mt-1.5 max-h-[320px] overflow-y-auto rounded-lg bg-white shadow-sheet"
              >
                {matches.map((d, i) => (
                  <li key={d.id} role="option" aria-selected={i === active} className="border-t border-line-soft first:border-t-0">
                    <button
                      type="button"
                      onClick={() => choose(d)}
                      onMouseEnter={() => setActive(i)}
                      className={'flex w-full items-center gap-3 px-3 py-2.5 text-left text-ink ' + (i === active ? 'bg-[#f5f7fa]' : '')}
                    >
                      <Avatar src={d.portrait} size={36} />
                      <span className="min-w-0 flex-1">
                        <span className="block font-semibold">{d.name}</span>
                        <span className="label block truncate">
                          {[d.specialty, d.clinic || d.institution].filter(Boolean).join(', ')}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {!error && !chosen && q.length >= 2 && !searching && matches.length === 0 && (
            <p className="label mt-2">No account matches "{q}".</p>
          )}
          {error && <p role="alert" className="mt-2 text-small font-semibold text-accent-ink">{error}</p>}

          <button type="submit" className="btn-primary mt-7 w-full">Sign in</button>
        </form>
      </div>

      <footer className="pb-5 text-small text-muted">© {new Date().getFullYear()} Relay</footer>
    </div>
  );
}
