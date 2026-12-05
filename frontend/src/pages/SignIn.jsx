import { useEffect, useState } from 'react';
import Page from '../components/Page.jsx';
import Logo from '../components/Logo.jsx';
import Avatar from '../components/Avatar.jsx';
import { apiGet } from '../lib/api.js';
import { useSession } from '../state/session.jsx';

const ROLE = {
  'Doctor A': 'Refers a patient',
  'Doctor B': 'Receives the referral and approves the time',
};

// Shown on every doctor page until this tab is signed in. A demo stand-in for
// a real login: pick one of the demo doctors. Each browser tab remembers its
// own choice, so Doctor A and Doctor B can be open side by side.
export default function SignIn() {
  const session = useSession();
  const [doctors, setDoctors] = useState(null);
  const [error, setError] = useState(session.status === 'error' ? session.error : null);

  useEffect(() => {
    apiGet('/demo-doctors').then(setDoctors, (e) => setError(e.message));
  }, []);

  return (
    <Page header={<header className="px-6 py-5 md:px-12"><Logo /></header>}>
      <main className="flex flex-1 flex-col items-center px-6 pt-10 pb-12 text-center md:px-12">
        <div className="label">Demo sign-in</div>
        <h1 className="wide mt-1.5 mb-3 text-h1 leading-[1.1] font-book text-balance md:text-display">Which doctor are you?</h1>
        <p className="mb-10 max-w-[560px] text-muted text-balance">
          This tab stays signed in as the doctor you pick. Open a second tab to be the other one.
        </p>

        {error && (
          <div className="sheet max-w-[560px] px-6 py-5">
            <p className="font-semibold text-accent-ink">{error}</p>
            <button type="button" className="link mt-2" onClick={() => window.location.reload()}>Try again</button>
          </div>
        )}
        {!error && doctors === null && <p className="text-muted">Loading…</p>}
        {doctors?.length === 0 && (
          <p className="text-muted">No demo doctors yet. Run <code>npm run seed:demo</code> in the project folder.</p>
        )}

        {doctors?.length > 0 && (
          <div className="grid w-full max-w-[880px] gap-6 sm:grid-cols-2">
            {doctors.map((d) => (
              <button
                key={d.id}
                type="button"
                onClick={() => session.signIn(d)}
                className="sheet group flex flex-col items-center px-8 py-9 text-ink hover:shadow-[0_0_0_2px_var(--color-brand)]"
              >
                <span className="label">{d.label}</span>
                <Avatar src={d.portrait} alt="" size={88} className="mt-3" />
                <span className="wide mt-4 text-h3 leading-[1.15] font-demi group-hover:text-brand">{d.name}</span>
                <span className="text-muted">{d.specialty}, {d.clinic}</span>
                <span className="mt-4 text-small font-medium text-brand">{ROLE[d.label]}</span>
              </button>
            ))}
          </div>
        )}
      </main>
    </Page>
  );
}
