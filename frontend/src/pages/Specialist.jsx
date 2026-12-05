// The specialist's screen, at /specialist?doctor=<id>. It asks the server for
// changes every few seconds. A patient's pick shows as a pending request with
// Accept and Decline, and in the calendar below. No password: local demo only.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import Logo from '../components/Logo.jsx';
import { apiGet, apiPost } from '../lib/api.js';
import { groupByDay, slotLabel, timeLabel } from '../lib/format.js';

const REFRESH_MS = 3000;

const STATUS = { requested: 'Waiting for your answer', confirmed: 'Accepted', declined: 'Declined', cancelled: 'Withdrawn by the patient' };

const CELL = {
  open: 'text-muted',
  busy: 'bg-phone text-faint',
  pending: 'bg-white font-semibold text-accent-ink shadow-outline',
  booked: 'bg-brand font-semibold text-white',
};

function Request({ item, zone, busy, onAnswer }) {
  return (
    <li className="rounded-xl bg-white p-4 shadow-card">
      <div className="label">New referral</div>
      <div className="text-lead font-semibold">{item.patient}</div>
      <div className="label">{item.insurance}</div>
      {item.referredBy && <div>Referred by {item.referredBy}</div>}
      {item.reason && <div>Reason: {item.reason}</div>}
      <div className="mt-1 font-semibold">{slotLabel(item.start, zone)}</div>
      <div className="mt-3 flex gap-3">
        <button type="button" className="btn-primary" disabled={busy} onClick={() => onAnswer(item, 'accept')}>Accept</button>
        <button type="button" className="btn-ghost" disabled={busy} onClick={() => onAnswer(item, 'decline')}>Decline</button>
      </div>
    </li>
  );
}

function Calendar({ slots, zone }) {
  return (
    <div className="flex gap-2 overflow-x-auto pb-2">
      {groupByDay(slots, zone).map((day) => (
        <div key={day.key} className="w-[112px] flex-none">
          <div className="border-b border-line pb-1 text-center text-small font-semibold">{day.dow} {day.date}</div>
          {day.slots.map((s) => (
            <div key={s.start} className={'mt-1 rounded px-1 py-1 text-center text-small ' + CELL[s.state]}>
              <div>{timeLabel(s.start, zone)}</div>
              <div className="truncate">{s.patient || s.state}</div>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

export default function Specialist() {
  const [params] = useSearchParams();
  const id = params.get('doctor');
  const [view, setView] = useState(null);
  const [error, setError] = useState(id ? '' : 'Open this page with "View as this specialist" on a sent referral.');
  const [notice, setNotice] = useState('');
  const [outcome, setOutcome] = useState('');
  const [busy, setBusy] = useState(false);
  const known = useRef(null); // appointment id -> status, from the last look

  const path = '/specialist/' + encodeURIComponent(id ?? '');

  const load = useCallback(async () => {
    try {
      const next = await apiGet(path);
      const before = known.current;
      known.current = new Map(next.appointments.map((a) => [a.id, a.status]));
      const zone = next.doctor.timezone;
      for (const a of next.appointments) {
        if (before && a.status === 'requested' && !before.has(a.id)) setNotice(a.patient + ' asked for ' + slotLabel(a.start, zone) + '.');
        if (before && a.status === 'cancelled' && before.get(a.id) !== 'cancelled') setNotice(a.patient + ' gave up ' + slotLabel(a.start, zone) + '.');
      }
      setView(next);
      setError('');
    } catch (e) {
      setError(e.message);
    }
  }, [path]);

  useEffect(() => {
    if (!id) return;
    load();
    const timer = setInterval(load, REFRESH_MS);
    return () => clearInterval(timer);
  }, [id, load]);

  const waiting = view?.appointments.filter((a) => a.status === 'requested') ?? [];
  useEffect(() => { document.title = (waiting.length ? '(' + waiting.length + ') ' : '') + 'Relay'; }, [waiting.length]);

  const answer = async (item, action) => {
    setBusy(true);
    setNotice('');
    setOutcome('');
    try {
      const result = await apiPost(path + '/appointments/' + item.id + '/' + action);
      if (action === 'accept') setOutcome('Accepted. ' + item.patient + ' is booked.');
      else {
        setOutcome(
          'Declined. ' + (result.text.sent ? 'A new text with fresh choices went to ' + result.text.to + '.' : 'New choices are on the patient\'s link, but no text went out: ' + result.text.reason)
            + (result.message ? '\n\n' + result.message : ''),
        );
      }
    } catch (e) {
      setOutcome(e.message);
    } finally {
      await load();
      setBusy(false);
    }
  };

  if (!view) {
    return <main className="min-h-screen bg-ground p-8 text-center text-muted">{error || 'Loading...'}</main>;
  }
  const { doctor, appointments, calendar } = view;
  const answered = appointments.filter((a) => a.status !== 'requested');

  return (
    <div className="min-h-screen bg-ground">
      <header className="flex flex-wrap items-center justify-between gap-4 px-6 py-4 md:px-12">
        <Logo />
        <div className="text-right">
          <div className="font-semibold">{doctor.name}</div>
          <div className="label">{doctor.specialty}, {doctor.location}</div>
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-[1160px] flex-col gap-5 px-4 pb-8">
        {notice && <div role="alert" className="rounded-xl bg-brand px-4 py-3 font-semibold text-white">{notice}</div>}
        {outcome && <div role="status" className="rounded-xl bg-white px-4 py-3 break-words whitespace-pre-wrap shadow-card">{outcome}</div>}
        {error && <p role="alert" className="font-medium text-accent-ink">{error}</p>}

        <section>
          <h2 className="mb-2 text-lead font-semibold">Requests ({waiting.length})</h2>
          {waiting.length === 0 && <p className="text-muted">Nothing waiting. New requests appear here on their own.</p>}
          <ul className="grid gap-3 md:grid-cols-2">
            {waiting.map((a) => <Request key={a.id} item={a} zone={doctor.timezone} busy={busy} onAnswer={answer} />)}
          </ul>
        </section>

        <section className="rounded-xl bg-white p-4 shadow-card">
          <h2 className="text-lead font-semibold">Calendar, next two weeks</h2>
          <p className="label mb-3">The shared Google Calendar. Other bookings show as busy.</p>
          <Calendar slots={calendar} zone={doctor.timezone} />
        </section>

        {answered.length > 0 && (
          <section>
            <h2 className="mb-2 text-lead font-semibold">Earlier</h2>
            <ul className="space-y-1">
              {answered.map((a) => <li key={a.id}>{a.patient}, {slotLabel(a.start, doctor.timezone)}: {STATUS[a.status]}</li>)}
            </ul>
          </section>
        )}
      </main>
    </div>
  );
}
