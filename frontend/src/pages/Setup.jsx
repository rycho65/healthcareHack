import { useEffect, useState } from 'react';
import Page from '../components/Page.jsx';
import Logo from '../components/Logo.jsx';
import { apiGet, apiPost } from '../lib/api.js';
import { useSession } from '../state/session.jsx';

// A new doctor's first visit: who they are and where their clinic is.
export default function Setup() {
  const session = useSession();
  const [specialties, setSpecialties] = useState([]);
  const [form, setForm] = useState({ name: '', specialty: '', address: '' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(session.status === 'error' ? session.error : '');

  useEffect(() => { apiGet('/specialties').then(setSpecialties, (e) => setError(e.message)); }, []);

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const ready = Object.values(form).every((v) => v.trim());

  const submit = async (e) => {
    e.preventDefault();
    if (!ready || saving) return;
    setSaving(true);
    setError('');
    try {
      session.signIn(await apiPost('/users', form));
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  };

  return (
    <Page header={<header className="px-6 py-5 md:px-12"><Logo /></header>}>
      <main className="flex flex-1 flex-col items-center px-6 pt-8 pb-12 text-center">
        <h1 className="wide mb-2 text-h1 leading-[1.1] font-book">Welcome to Relay</h1>
        <p className="mb-6 text-muted">Tell us who you are, then start referring.</p>
        <form onSubmit={submit} className="sheet w-full max-w-[520px] px-8 py-6">
          <label className="block">
            <span className="label">Your name</span>
            <input className="field" value={form.name} onChange={set('name')} placeholder="Dr Jordan Lee" />
          </label>
          <label className="mt-4 block">
            <span className="label">Your specialty</span>
            <select className="field" value={form.specialty} onChange={set('specialty')}>
              <option value="" disabled>Choose one</option>
              {specialties.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </label>
          <label className="mt-4 block">
            <span className="label">Clinic address, with city and ZIP</span>
            <input className="field" value={form.address} onChange={set('address')} placeholder="200 W 20th St, New York, NY 10011" />
          </label>
          {error && <p role="alert" className="mt-3 font-medium text-accent-ink">{error}</p>}
          <button type="submit" className="btn-primary mt-6" disabled={!ready || saving}>{saving ? 'Setting up...' : 'Start'}</button>
        </form>
      </main>
    </Page>
  );
}
