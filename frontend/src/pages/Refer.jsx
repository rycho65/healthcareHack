import { useState } from 'react';
import Page from '../components/Page.jsx';
import Header from '../components/Headers.jsx';
import Avatar from '../components/Avatar.jsx';
import Choice from '../components/Choice.jsx';
import Modal from '../components/Modal.jsx';
import { DAYS, PATIENTS, SPECIALTIES, TIMELINES } from '../data/mock.js';
import { coverage, searchSpecialists } from '../lib/referral.js';
import { BLANK_PATIENT, useFlow } from '../state/flow.jsx';

const DISTANCES = [
  { value: 2, label: '2 miles' },
  { value: 5, label: '5 miles' },
  { value: 10, label: '10 miles' },
  { value: null, label: 'Any distance' },
];

function Field({ label, value, onChange, type = 'text' }) {
  return (
    <label className="mt-3 block">
      <span className="label">{label}</span>
      <input className="field" type={type} value={value} onChange={(e) => onChange(e.target.value)} autoComplete="off" />
    </label>
  );
}

// Pop-up: the chosen doctor, then the referral form.
function ReferForm({ doctor, onClose }) {
  const { flow, update } = useFlow();
  const [patient, setPatient] = useState(BLANK_PATIENT);
  const [reason, setReason] = useState('');
  const [timeline, setTimeline] = useState(1);
  const [sent, setSent] = useState(false);

  const set = (key) => (value) => setPatient((p) => ({ ...p, [key]: value }));
  const cover = coverage(doctor, patient.plan);
  const ready = patient.name.trim() && patient.phone.trim();

  const choose = (p) => {
    setPatient({ id: p.id, name: p.name, phone: p.phone, plan: p.plan, home: p.home });
    setReason(p.note || p.reason || '');
  };

  const send = (e) => {
    e.preventDefault();
    if (!ready) return;
    // With a backend this is the call that creates the referral.
    update({ patient, need: { ...flow.need, reason }, note: reason, doctorId: doctor.id, timeline, stage: 'sent', slot: null });
    setSent(true);
  };

  if (sent) {
    return (
      <Modal title="Referral sent" onClose={onClose}>
        <p className="mt-5 text-center text-lead">{patient.name} was referred to {doctor.name}.</p>
        <button type="button" className="btn-primary mx-auto mt-5 flex" onClick={onClose}>Done</button>
      </Modal>
    );
  }

  return (
    <Modal title={'Refer to ' + doctor.name} onClose={onClose}>
      <div className="mt-4 flex items-center gap-4">
        <Avatar src={doctor.portrait} size={64} />
        <div>
          <div className="font-semibold">{doctor.specialty} at {doctor.clinic}</div>
          <div className="label">{doctor.address}, {doctor.miles} mi from your clinic</div>
          <div className="label">Takes {doctor.insurance.join(', ')}</div>
        </div>
      </div>

      <h3 className="mt-4 font-semibold">Open times this week</h3>
      <div className="mt-2 grid grid-cols-5 gap-2 text-center">
        {DAYS.map((d, i) => (
          <div key={d.date}>
            <div className="border-b border-line pb-1 text-small font-semibold">{d.dow} {d.date}</div>
            {doctor.schedule[i].map((t) => <div key={t} className="mt-1 text-small">{t}</div>)}
            {doctor.schedule[i].length === 0 && <div className="mt-1 text-small text-faint">Full</div>}
          </div>
        ))}
      </div>

      <form onSubmit={send} className="mt-5 border-t border-line pt-3 text-center">
        <div className="flex flex-wrap items-center justify-center gap-x-4">
          <span className="label">Your patients</span>
          {PATIENTS.map((p) => (
            <button key={p.id} type="button" className="h-9 font-medium text-ink hover:text-brand" onClick={() => choose(p)}>
              {p.name}
            </button>
          ))}
        </div>
        <Field label="Patient name" value={patient.name} onChange={set('name')} />
        <Field label="Phone number" type="tel" value={patient.phone} onChange={set('phone')} />
        <Field label="Insurance" value={patient.plan} onChange={set('plan')} />
        {patient.plan.trim() && (
          <div className={'mt-1 text-small font-semibold ' + (cover.status === 'in' ? 'text-brand' : 'text-accent-ink')}>
            {cover.label}{cover.detail ? ', ' + cover.detail : ''}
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
        <button type="submit" className="btn-primary mt-4" disabled={!ready}>
          {ready ? 'Send referral' : "Enter the patient's name and phone"}
        </button>
      </form>
    </Modal>
  );
}

// Filter nearby doctors by specialty and distance, then click one to refer.
export default function Refer() {
  const { flow, updateNeed } = useFlow();
  const [selected, setSelected] = useState(null);

  // Patient details are entered in the pop-up, so the list is not filtered by plan.
  const search = { ...flow.need, origin: 'clinic', withinDays: 30, inNetworkOnly: false };
  const list = searchSpecialists(search, BLANK_PATIENT, flow.schedules);

  return (
    <Page header={<Header />}>
      <main className="flex w-full flex-col items-center px-6 pt-3 pb-6 text-center md:px-12">
        <h1 className="wide mb-3 text-h1 leading-[1.1] font-book">Refer a patient</h1>
        <Choice
          label="Specialty"
          size="lead"
          options={SPECIALTIES.map((s) => ({ value: s.name, label: s.name }))}
          value={flow.need.specialty}
          onChange={(v) => updateNeed({ specialty: v })}
        />
        <div className="mt-2 flex flex-wrap items-center justify-center gap-x-5">
          <span className="label">No farther than</span>
          <Choice label="No farther than" options={DISTANCES} value={flow.need.maxMiles} onChange={(v) => updateNeed({ maxMiles: v })} />
        </div>

        <ul className="sheet mt-5 w-full max-w-[860px]">
          {list.map((d) => (
            <li key={d.id} className="border-t border-line-soft first:border-t-0">
              <button
                type="button"
                onClick={() => setSelected(d)}
                className="flex w-full items-center gap-4 px-6 py-3 text-left text-ink hover:bg-[#f5f7fa]"
              >
                <Avatar src={d.portrait} size={48} />
                <span className="min-w-0 flex-1">
                  <span className="block text-lead font-semibold">{d.name}</span>
                  <span className="label block truncate">{d.clinic}, {d.address}</span>
                </span>
                <span className="text-right">
                  <span className="block font-semibold">{d.miles} mi</span>
                  <span className="label block">Next opening {d.first.label}</span>
                </span>
              </button>
            </li>
          ))}
          {list.length === 0 && <li className="px-6 py-8 text-muted">No doctors match. Try a longer distance.</li>}
        </ul>
      </main>
      {selected && <ReferForm doctor={selected} onClose={() => setSelected(null)} />}
    </Page>
  );
}
