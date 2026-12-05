import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Phone } from '../../components/Page.jsx';
import { Glyph } from '../../components/Logo.jsx';
import { Initials } from '../../components/Avatar.jsx';
import { apiGet, apiPost } from '../../lib/api.js';
import { groupByDay, nameParts, planCoverage, slotLabel } from '../../lib/format.js';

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
// sign-in is needed. The patient taps a recommended option (or another time)
// and the specialist then accepts or declines it.
export default function PickTime() {
  const [params] = useSearchParams();
  const token = params.get('r');
  const [referral, setReferral] = useState(null);
  const [error, setError] = useState(token ? '' : 'Open this page from the link in your text message.');
  const [sel, setSel] = useState(null); // the chosen { start, doctor }
  const [others, setOthers] = useState(false); // showing more than the recommendations
  const [busy, setBusy] = useState(false);

  const path = '/patient-link/' + encodeURIComponent(token ?? '');
  const load = useCallback(() => apiGet(path).then(setReferral, (e) => setError(e.message)), [path]);

  // Look again every few seconds, so the specialist's answer shows up.
  useEffect(() => {
    if (!token) return;
    load();
    const timer = setInterval(load, 4000);
    return () => clearInterval(timer);
  }, [token, load]);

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
  const recommended = referral.options ?? [];
  // Before a choice is made, several doctors may be on offer.
  const several = status === 'sent' && new Set(recommended.map((o) => o.doctor.id)).size > 1;

  return (
    <Phone>
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2"><Glyph /><span className="wide font-bold">Relay</span></div>
        <span className="label">For {patient.name}</span>
      </div>

      <div className="mt-[18px] flex flex-col items-center text-center">
        <div className="flex items-center">
          <Initials text={nameParts(referringDoctor.name.replace(/^Dr\.?\s+/i, '')).initials} size={44} />
          <div className="h-0.5 w-14 bg-brand" />
          <Initials text={several ? '3' : nameParts(doctor.name.split(',')[0]).initials} size={56} />
        </div>
        <div className="label mt-3">{referringDoctor.name} {status === 'sent' ? 'is referring you to' : 'referred you to'}</div>
        <h1 className="wide text-h2 leading-[1.15] font-demi">{several ? 'a specialist' : doctor.name}</h1>
        {!several && <div className="label">{doctor.specialty}{doctor.clinic ? ' at ' + doctor.clinic : ''}</div>}
      </div>

      {!several && (
        <dl className="mt-3.5 rounded-[14px] bg-white px-4 shadow-card">
          <Row label="Where" first>{doctor.location}</Row>
          <Row label="Your plan">{cover.status === 'in' ? 'Covered by ' + patient.insurance : cover.status === 'out' ? 'Check with your plan' : 'No plan on file'}</Row>
        </dl>
      )}

      {error && <p className="mt-3 text-center text-small font-semibold text-accent-ink">{error}</p>}

      {status === 'sent' && (
        <div className="mt-[18px] flex min-h-0 flex-1 flex-col">
          {referral.declined && (
            <p className="mb-2 text-center text-small font-semibold text-accent-ink">
              {referral.declined.doctorName} couldn't do {slotLabel(referral.declined.start, zone)}. Here are new choices.
            </p>
          )}
          <h2 className="mb-1 text-center text-lead font-semibold">Pick a time that works for you</h2>
          <div className="min-h-0 overflow-y-auto px-0.5 pb-2">
            {recommended.map((o, i) => {
              const on = sel?.start === o.start && sel.doctor.id === o.doctor.id;
              return (
                <button
                  key={o.doctor.id + o.start}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setSel(o)}
                  className={'mt-2 block w-full rounded-[12px] px-3.5 py-3 text-left ' + (on ? 'bg-brand text-white' : 'bg-white shadow-outline')}
                >
                  <span className="block text-small font-semibold">Option {i + 1}</span>
                  <span className="block font-semibold">{slotLabel(o.start, o.doctor.timezone)}</span>
                  <span className="block text-small">{o.doctor.name}, {o.doctor.specialty}</span>
                  <span className="block text-small">{o.doctor.location}</span>
                </button>
              );
            })}
            {recommended.length > 0 && !others && (
              <button type="button" className="link mt-3 w-full text-center" onClick={() => setOthers(true)}>
                Other times with {doctor.name}
              </button>
            )}
            {(others || recommended.length === 0) && (
              <>
                {recommended.length > 0 && <div className="label mt-4">Other times with {doctor.name}</div>}
                {days.length === 0 && <p className="py-6 text-center text-muted">No open times right now. Please check back soon.</p>}
                {days.map((d) => (
                  <div key={d.key} className="mt-2 flex items-center gap-3 border-t border-[#dcdfe4] pt-2">
                    <div className="w-[62px] flex-none">
                      <div className="font-semibold">{d.dow}</div>
                      <div className="label">{d.date}</div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {d.slots.map((s) => {
                        const on = sel?.start === s.start && sel.doctor.id === doctor.id;
                        return (
                          <button
                            key={s.start}
                            type="button"
                            aria-pressed={on}
                            onClick={() => setSel({ start: s.start, doctor })}
                            className={'h-11 rounded-[10px] px-3 text-small font-semibold ' + (on ? 'bg-brand text-white' : 'bg-white shadow-outline')}
                          >
                            {s.time}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </>
            )}
          </div>
          <button
            type="button"
            disabled={!sel || busy}
            onClick={() => act('pick', { start: sel.start, doctorId: sel.doctor.id })}
            className={'mt-auto h-[54px] flex-none rounded-xl text-[16px] font-semibold ' + (sel && !busy ? 'bg-brand text-white' : 'cursor-default bg-[#dcdfe4] text-muted')}
          >
            {busy ? 'Sending...' : sel ? 'Request ' + slotLabel(sel.start, sel.doctor.timezone) : 'Tap a time above'}
          </button>
        </div>
      )}

      {status !== 'sent' && (
        <div className="mt-6 flex flex-1 flex-col items-center text-center">
          <div className="font-semibold text-brand">{status === 'approved' ? "You're booked" : 'Waiting for ' + doctor.name + ' to confirm'}</div>
          <div className="wide text-h2 leading-[1.2] font-demi">{slotText}</div>
          <dl className="mt-4 w-full text-left">
            <Row label="Where">{doctor.location}</Row>
            <Row label="With" last>{doctor.name}</Row>
          </dl>
          {status === 'approved' && (
            <Link
              to={'/patient/feedback?r=' + encodeURIComponent(token)}
              className="mt-6 flex h-[50px] w-full items-center justify-center rounded-xl font-semibold shadow-[0_0_0_1.5px_var(--color-brand)]"
            >
              After the visit: tell us how it went
            </Link>
          )}
          <button type="button" className="link mt-auto h-12" disabled={busy} onClick={() => act('giveback')}>
            Pick a different time
          </button>
        </div>
      )}
    </Phone>
  );
}
