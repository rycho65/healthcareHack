import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Phone } from '../../components/Page.jsx';
import { Glyph } from '../../components/Logo.jsx';
import Avatar from '../../components/Avatar.jsx';
import { apiGet, apiPost } from '../../lib/api.js';
import { groupByDay, planCoverage, slotLabel } from '../../lib/format.js';

function Row({ label, children, first = false, last = false }) {
  return (
    <div className={'flex justify-between gap-4 py-[9px] ' + (first ? '' : 'border-t border-[#dcdfe4] ') + (last ? 'border-b border-[#dcdfe4]' : '')}>
      <dt className="label">{label}</dt>
      <dd className="text-right font-medium">{children}</dd>
    </div>
  );
}

// On the patient's phone: the link from the text opens this, as
// /patient?r=<token>. The token is the patient's key to their referral; no
// sign-in is needed. The patient picks a time; the specialist then approves it.
// While waiting, the page checks back every few seconds for the answer.
export default function PickTime() {
  const [params] = useSearchParams();
  const token = params.get('r');
  const [referral, setReferral] = useState(null);
  const [error, setError] = useState(token ? '' : 'Open this page from the link in your text message.');
  const [sel, setSel] = useState(null); // the chosen slot's start time
  const [busy, setBusy] = useState(false);

  const path = '/patient-link/' + encodeURIComponent(token ?? '');
  const load = useCallback(() => apiGet(path).then(setReferral, (e) => setError(e.message)), [path]);

  useEffect(() => { if (token) load(); }, [token, load]);

  // While the specialist decides, check back so the page updates by itself.
  useEffect(() => {
    if (referral?.status !== 'picked') return;
    const timer = setInterval(load, 5000);
    return () => clearInterval(timer);
  }, [referral?.status, load]);

  const act = async (action, body) => {
    setBusy(true);
    setError('');
    try {
      setReferral(await apiPost(path + '/' + action, body));
      setSel(null);
    } catch (e) {
      setError(e.message);
      load(); // the open times may have changed
    } finally {
      setBusy(false);
    }
  };

  if (!referral) {
    return (
      <Phone>
        <div className="flex items-center gap-2"><Glyph /><span className="wide font-bold">Relay</span></div>
        <p className="mt-10 text-center text-muted">{error || 'Loading…'}</p>
      </Phone>
    );
  }

  const { doctor, referringDoctor, patient, status } = referral;
  const zone = doctor.timezone;
  const cover = planCoverage(doctor.insurance, patient.insurance);
  const slotText = referral.slot ? slotLabel(referral.slot.start, zone) : '';
  const days = groupByDay(referral.openSlots, zone);

  return (
    <Phone>
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2"><Glyph /><span className="wide font-bold">Relay</span></div>
        <span className="label">For {patient.name}</span>
      </div>

      <div className="mt-[18px] flex flex-col items-center text-center">
        <div className="flex items-center">
          <Avatar src={referringDoctor.portrait} size={44} className="shadow-[0_0_0_2px_#fff]" />
          <div className="h-0.5 w-14 bg-brand" />
          <Avatar src={doctor.portrait} size={72} className="shadow-[0_0_0_2px_#fff]" />
        </div>
        <div className="label mt-3">{referringDoctor.name} {status === 'approved' ? 'referred you to' : 'is referring you to'}</div>
        <h1 className="wide text-h2 leading-[1.15] font-demi">{doctor.name}</h1>
        <div className="label">{doctor.specialty}{doctor.clinic ? ' at ' + doctor.clinic : ''}</div>
      </div>

      <dl className="mt-3.5 rounded-[14px] bg-white px-4 shadow-card">
        <Row label="Where" first>{doctor.location}</Row>
        <Row label="Your plan">{cover.status === 'in' ? 'Covered by ' + patient.insurance : cover.status === 'out' ? 'Check with your plan' : 'No plan on file'}</Row>
      </dl>

      {error && <p className="mt-3 text-center text-small font-semibold text-accent-ink">{error}</p>}

      {status === 'sent' && (
        <div className="mt-[18px] flex min-h-0 flex-1 flex-col">
          <h2 className="mb-1 text-center text-lead font-semibold">Pick a time that works for you</h2>
          {days.length === 0 && <p className="py-6 text-center text-muted">No open times right now. Please check back soon.</p>}
          {days.length > 0 && doctor.madeUpHours && <p className="mb-1 text-center text-small text-muted">Demo times, not the doctor's real calendar.</p>}
          <div className="min-h-0 overflow-y-auto">
            {days.map((d) => (
              <div key={d.key} className="flex items-center gap-3 border-t border-[#dcdfe4] py-2">
                <div className="w-[62px] flex-none">
                  <div className="font-semibold">{d.dow}</div>
                  <div className="label">{d.date}</div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {d.slots.map((s) => {
                    const on = sel === s.start;
                    return (
                      <button
                        key={s.start}
                        type="button"
                        aria-pressed={on}
                        onClick={() => setSel(s.start)}
                        className={'h-11 rounded-[10px] px-3 text-small font-semibold ' + (on ? 'bg-brand text-white' : 'bg-white shadow-outline')}
                      >
                        {s.time}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
          <button
            type="button"
            disabled={!sel || busy}
            onClick={() => act('pick', { start: sel })}
            className={'mt-auto h-[54px] flex-none rounded-xl text-[16px] font-semibold ' + (sel && !busy ? 'bg-brand text-white' : 'cursor-default bg-[#dcdfe4] text-muted')}
          >
            {busy ? 'Asking…' : sel ? 'Ask for ' + slotLabel(sel, zone) : 'Tap a time above'}
          </button>
        </div>
      )}

      {status === 'picked' && (
        <div className="mt-7 flex flex-1 flex-col items-center text-center">
          <div className="label">You asked for</div>
          <div className="wide text-h2 leading-[1.2] font-demi">{slotText}</div>
          <div className="mt-3.5 flex items-center gap-2 font-medium text-accent-ink">
            <span className="size-2 animate-blink rounded-full bg-accent" />
            Waiting on {doctor.name} to approve
          </div>
          <button type="button" className="link mt-auto h-12" disabled={busy} onClick={() => act('giveback')}>
            Pick a different time
          </button>
        </div>
      )}

      {status === 'approved' && (
        <div className="mt-6 flex flex-1 flex-col items-center text-center">
          <div className="font-semibold text-brand">You're booked</div>
          <div className="wide text-h2 leading-[1.2] font-demi">{slotText}</div>
          <dl className="mt-4 w-full text-left">
            <Row label="Where">{doctor.location}</Row>
            <Row label="With" last>{doctor.name}</Row>
          </dl>
          <Link
            to="/patient/feedback"
            className="mt-auto flex h-[50px] w-full items-center justify-center rounded-xl font-semibold shadow-[0_0_0_1.5px_var(--color-brand)]"
          >
            After the visit: tell us how it went
          </Link>
        </div>
      )}
    </Phone>
  );
}
