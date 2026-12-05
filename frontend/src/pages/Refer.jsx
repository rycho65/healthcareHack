import { useEffect, useState } from 'react';
import Page from '../components/Page.jsx';
import Header from '../components/Headers.jsx';
import Avatar from '../components/Avatar.jsx';
import Choice from '../components/Choice.jsx';
import Modal from '../components/Modal.jsx';
import { TIMELINES } from '../data/mock.js';
import { apiGet, apiPost } from '../lib/api.js';
import { groupByDay, planCoverage, slotLabel } from '../lib/format.js';
import { useFlow } from '../state/flow.jsx';

const DISTANCES = [
  { value: 2, label: '2 miles' },
  { value: 5, label: '5 miles' },
  { value: 10, label: '10 miles' },
  { value: null, label: 'Any distance' },
];

const BLANK_PATIENT = { id: '', name: '', phone: '', plan: '', home: '' };

function Field({ label, value, onChange, type = 'text' }) {
  return (
    <label className="mt-3 block">
      <span className="label">{label}</span>
      <input className="field" type={type} value={value} onChange={(e) => onChange(e.target.value)} autoComplete="off" />
    </label>
  );
}

// Pop-up: the chosen doctor and their real open times, then the referral form.
// Sending saves the referral on the server (POST /api/referrals).
function ReferForm({ doctor, onClose }) {
  const [patients, setPatients] = useState([]);
  const [slots, setSlots] = useState(null); // null while loading
  const [patient, setPatient] = useState(BLANK_PATIENT);
  const [reason, setReason] = useState('');
  const [timeline, setTimeline] = useState(1);
  const [sent, setSent] = useState(null); // the saved referral
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    apiGet('/patients').then(setPatients, (e) => setError(e.message));
    apiGet('/doctors/' + doctor.id + '/slots').then(setSlots, () => setSlots([]));
  }, [doctor.id]);

  // Typing in a field makes this a new patient, not the one picked from the list.
  const set = (key) => (value) => setPatient((p) => ({ ...p, id: '', [key]: value }));
  const cover = planCoverage(doctor.insurance, patient.plan);
  const ready = patient.id || [patient.name, patient.phone, patient.plan, patient.home].every((v) => v.trim());
  const days = groupByDay(slots ?? [], doctor.timezone).slice(0, 5);

  const choose = (p) => setPatient({ id: p.id, name: p.name, phone: p.phone, plan: p.insurance, home: p.location });

  const send = async (e) => {
    e.preventDefault();
    if (!ready || sending) return;
    setSending(true);
    setError('');
    try {
      const body = { doctorId: doctor.id, reason, timeline: TIMELINES[timeline] };
      if (patient.id) body.patientId = patient.id;
      else body.newPatient = { name: patient.name, phone: patient.phone, insurance: patient.plan, location: patient.home };
      setSent(await apiPost('/referrals', body));
    } catch (err) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  };

  if (sent) {
    return (
      <Modal title="Referral sent" onClose={onClose}>
        <p className="mt-5 text-center text-lead">{sent.patient.name} was referred to {doctor.name}.</p>
        <p className="mt-2 text-center text-muted">
          {sent.patient.name.split(' ')[0]} gets a link to pick a time. Once they do, {doctor.name} sees them in Incoming patients.
        </p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-6">
          {/* Demo: opens the page the patient's text links to, in a new tab. */}
          <a className="btn-ghost" href={sent.patientPath} target="_blank" rel="noreferrer">Open the patient's link</a>
          <button type="button" className="btn-primary" onClick={onClose}>Done</button>
        </div>
      </Modal>
    );
  }

  return (
    <Modal title={'Refer to ' + doctor.name} onClose={onClose}>
      <div className="mt-4 flex items-center gap-4">
        <Avatar src={doctor.portrait} size={64} />
        <div>
          <div className="font-semibold">{doctor.specialty}{doctor.clinic ? ' at ' + doctor.clinic : ''}</div>
          <div className="label">
            {doctor.location}{doctor.distanceMiles != null ? ', ' + doctor.distanceMiles + ' mi from your clinic' : ''}
          </div>
          <div className="label">Takes {doctor.insurance.join(', ') || 'no plans on file'}</div>
        </div>
      </div>

      <h3 className="mt-4 font-semibold">Open times</h3>
      {slots === null && <p className="mt-2 text-small text-muted">Checking {doctor.name}'s calendar…</p>}
      {slots !== null && !doctor.hasCalendar && (
        <p className="mt-2 text-small text-accent-ink">{doctor.name}'s calendar is not linked, so the patient cannot pick a time online yet.</p>
      )}
      {slots !== null && doctor.hasCalendar && days.length === 0 && (
        <p className="mt-2 text-small text-muted">No open times in the next two weeks.</p>
      )}
      {days.length > 0 && (
        <div className="mt-2 grid grid-cols-5 gap-2 text-center">
          {days.map((d) => (
            <div key={d.key}>
              <div className="border-b border-line pb-1 text-small font-semibold">{d.dow} {d.date}</div>
              {d.slots.slice(0, 6).map((s) => <div key={s.start} className="mt-1 text-small">{s.time}</div>)}
              {d.slots.length > 6 && <div className="mt-1 text-small text-faint">+{d.slots.length - 6} more</div>}
            </div>
          ))}
        </div>
      )}

      <form onSubmit={send} className="mt-5 border-t border-line pt-3 text-center">
        <div className="flex flex-wrap items-center justify-center gap-x-4">
          <span className="label">Your patients</span>
          {patients.map((p) => (
            <button
              key={p.id}
              type="button"
              aria-pressed={patient.id === p.id}
              className={'h-9 font-medium hover:text-brand ' + (patient.id === p.id ? 'text-brand' : 'text-ink')}
              onClick={() => choose(p)}
            >
              {p.name}
            </button>
          ))}
        </div>
        <Field label="Patient name" value={patient.name} onChange={set('name')} />
        <Field label="Phone number" type="tel" value={patient.phone} onChange={set('phone')} />
        <Field label="Insurance" value={patient.plan} onChange={set('plan')} />
        {patient.plan.trim() && (
          <div className={'mt-1 text-small font-semibold ' + (cover.status === 'in' ? 'text-brand' : 'text-accent-ink')}>
            {cover.label}
          </div>
        )}
        <Field label="Home address" value={patient.home} onChange={set('home')} />
        <label className="mt-3 block">
          <span className="label">Reason for referral</span>
          <textarea
            rows={3}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className="mt-1 block w-full resize-none rounded border-0 bg-phone px-3 py-2"
          />
        </label>
        <div className="label mt-3">Recommended timeline</div>
        <Choice
          label="Recommended timeline"
          options={TIMELINES.map((label, value) => ({ value, label }))}
          value={timeline}
          onChange={setTimeline}
        />
        {error && <p className="mt-3 text-small font-semibold text-accent-ink">{error}</p>}
        <button type="submit" className="btn-primary mt-4" disabled={!ready || sending}>
          {sending ? 'Sending…' : ready ? 'Send referral' : "Enter the patient's name, phone, insurance and address"}
        </button>
      </form>
    </Modal>
  );
}

// Filter doctors near the signed-in doctor's clinic by specialty and distance,
// then click one to refer. Doctors whose calendar is linked come first.
export default function Refer() {
  // The chosen specialty and distance are kept between visits.
  const { flow, updateNeed } = useFlow();
  const [specialties, setSpecialties] = useState([]);
  const [list, setList] = useState(null); // null while loading
  const [error, setError] = useState('');
  const [selected, setSelected] = useState(null);

  useEffect(() => {
    apiGet('/specialties').then(setSpecialties, (e) => setError(e.message));
  }, []);

  useEffect(() => {
    let current = true; // ignore answers to an older search
    setList(null);
    setError('');
    const query = new URLSearchParams({ specialty: flow.need.specialty });
    if (flow.need.maxMiles != null) query.set('maxMiles', flow.need.maxMiles);
    apiGet('/doctors?' + query).then(
      (doctors) => current && setList(doctors),
      (e) => { if (current) { setError(e.message); setList([]); } },
    );
    return () => { current = false; };
  }, [flow.need.specialty, flow.need.maxMiles]);

  return (
    <Page header={<Header />}>
      <main className="flex w-full flex-col items-center px-6 pt-3 pb-6 text-center md:px-12">
        <h1 className="wide mb-3 text-h1 leading-[1.1] font-book">Refer a patient</h1>
        <Choice
          label="Specialty"
          size="lead"
          options={specialties.map((s) => ({ value: s, label: s }))}
          value={flow.need.specialty}
          onChange={(v) => updateNeed({ specialty: v })}
        />
        <div className="mt-2 flex flex-wrap items-center justify-center gap-x-5">
          <span className="label">No farther than</span>
          <Choice label="No farther than" options={DISTANCES} value={flow.need.maxMiles} onChange={(v) => updateNeed({ maxMiles: v })} />
        </div>

        {error && <p className="mt-4 font-semibold text-accent-ink">{error}</p>}

        <ul className="sheet mt-5 w-full max-w-[860px]">
          {list === null && <li className="px-6 py-8 text-muted">Finding doctors…</li>}
          {list?.map((d) => (
            <li key={d.id} className="border-t border-line-soft first:border-t-0">
              <button
                type="button"
                onClick={() => setSelected(d)}
                className="flex w-full items-center gap-4 px-6 py-3 text-left text-ink hover:bg-[#f5f7fa]"
              >
                {d.portrait ? <Avatar src={d.portrait} size={48} /> : <span className="size-12 flex-none rounded-full bg-line-soft" />}
                <span className="min-w-0 flex-1">
                  <span className="block text-lead font-semibold">{d.name}</span>
                  <span className="label block truncate">{[d.clinic, d.location].filter(Boolean).join(', ')}</span>
                </span>
                <span className="text-right">
                  <span className="block font-semibold">{d.distanceMiles != null ? d.distanceMiles + ' mi' : '—'}</span>
                  <span className={'label block ' + (d.nextOpening ? 'text-brand' : '')}>
                    {d.nextOpening ? 'Next opening ' + slotLabel(d.nextOpening.start, d.timezone) : d.hasCalendar ? 'No openings soon' : 'Calendar not linked'}
                  </span>
                </span>
              </button>
            </li>
          ))}
          {list?.length === 0 && !error && <li className="px-6 py-8 text-muted">No doctors match. Try a longer distance.</li>}
        </ul>
      </main>
      {selected && <ReferForm doctor={selected} onClose={() => setSelected(null)} />}
    </Page>
  );
}
