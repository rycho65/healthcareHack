import { useState } from 'react';
import { useNavigate } from 'react-router';
import Page from '../components/Page.jsx';
import { ReferralHeader } from '../components/Headers.jsx';
import Choice from '../components/Choice.jsx';
import { PATIENTS, SPECIALTIES } from '../data/mock.js';
import { funnel, getSpecialty, person, possessive, searchSpecialists } from '../lib/referral.js';
import { BLANK_PATIENT, useFlow } from '../state/flow.jsx';

const DISTANCES = [
  { value: 2, label: '2 miles' },
  { value: 5, label: '5 miles' },
  { value: 10, label: '10 miles' },
  { value: null, label: 'Any distance' },
];
const WITHIN = [
  { value: 7, label: '1 week' },
  { value: 14, label: '2 weeks' },
  { value: 30, label: 'A month' },
];

function Field({ label, value, onChange, placeholder, type = 'text', autoComplete = 'off' }) {
  return (
    <label className="mt-4 block">
      <span className="label">{label}</span>
      <input
        className="field"
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        autoComplete={autoComplete}
      />
    </label>
  );
}

// Step 2: who the referral is for and what they need.
export default function PatientForm() {
  const { flow, updatePatient, updateNeed, update } = useFlow();
  const navigate = useNavigate();
  const [listOpen, setListOpen] = useState(false);

  const { patient, need } = flow;
  const first = person(patient).first;
  const spec = getSpecialty(need.specialty);
  const matches = searchSpecialists(need, patient, flow.schedules);
  const f = funnel(need, patient, matches.length);
  const filled = !!(patient.name || patient.phone || patient.plan || patient.home);
  const ready = patient.name.trim() && patient.phone.trim();

  const choosePatient = (p) => {
    updatePatient({ id: p.id, name: p.name, phone: p.phone, plan: p.plan, home: p.home });
    updateNeed({ reason: p.reason || need.reason });
    update({ note: p.note || '' });
    setListOpen(false);
  };
  const clear = () => {
    updatePatient(BLANK_PATIENT);
    update({ note: '' });
  };

  const submit = (e) => {
    e.preventDefault();
    if (!ready) return;
    update({ doctorId: null, stage: 'draft', slot: null });
    navigate('/referral/specialists');
  };

  // One thin bar per specialist on file, coloured by how far it gets.
  const ticks = Array.from({ length: f.all }, (_, i) =>
    i < f.all - f.takesPlan ? 'h-3 bg-[#c3c7ce]'
      : i < f.all - f.near ? 'h-5 bg-faint'
        : i < f.all - f.open ? 'h-[30px] bg-[#9db3f5]'
          : 'h-11 bg-brand',
  );

  const whose = possessive(first);
  const nearLabel = need.maxMiles == null
    ? 'at any distance'
    : 'within ' + need.maxMiles + ' miles of ' + (need.origin === 'clinic' ? 'your clinic' : 'home');
  const openLabel = 'open within ' + WITHIN.find((w) => w.value === need.withinDays).label.toLowerCase();

  return (
    <Page header={<ReferralHeader step={1} />}>
      <form onSubmit={submit} className="flex w-full flex-col items-center px-6 pt-1 pb-5 md:px-12">
        <div className="label">New referral</div>
        <h1 className="wide mt-1 mb-[22px] text-center text-h2 leading-[1.15] font-book text-balance md:text-h1">
          Who is it for, and what do they need?
        </h1>

        <div className="sheet flex w-full max-w-[1080px] flex-wrap">
          <section className="flex-[1_1_400px] px-6 pt-[26px] pb-5 text-center md:px-11">
            <h2 className="text-lead font-semibold">Patient</h2>
            <Field label="Name" value={patient.name} onChange={(v) => updatePatient({ name: v })} placeholder="Full name" />
            <Field label="Phone number" type="tel" value={patient.phone} onChange={(v) => updatePatient({ phone: v })} placeholder="(000) 000-0000" />
            <Field label="Insurance" value={patient.plan} onChange={(v) => updatePatient({ plan: v })} placeholder="Plan name" />
            <Field label="Home address" value={patient.home} onChange={(v) => updatePatient({ home: v })} placeholder="Street, city, ZIP" />

            {filled ? (
              <button type="button" className="link mt-3 h-10" onClick={clear}>Clear the list</button>
            ) : (
              <button type="button" className="link mt-3 h-10" aria-expanded={listOpen} onClick={() => setListOpen(!listOpen)}>
                Or choose from your patient list
              </button>
            )}
            {listOpen && !filled && (
              <ul className="flex flex-wrap justify-center gap-x-5">
                {PATIENTS.map((p) => (
                  <li key={p.id}>
                    <button type="button" className="h-9 font-medium text-ink hover:text-brand" onClick={() => choosePatient(p)}>
                      {p.name}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="flex-[1_1_400px] border-line px-6 pt-[26px] pb-6 text-center md:border-l md:px-11">
            <h2 className="text-lead font-semibold">Looking for</h2>

            <div className="mt-4">
              <div className="label">Specialty</div>
              <Choice
                label="Specialty"
                options={SPECIALTIES.map((s) => ({ value: s.name, label: s.name }))}
                value={need.specialty}
                onChange={(v) => updateNeed({ specialty: v })}
              />
            </div>
            <label className="mt-3 block">
              <span className="label">Reason</span>
              <input
                className="field"
                value={need.reason}
                onChange={(e) => updateNeed({ reason: e.target.value })}
                placeholder="What should the specialist look at?"
              />
            </label>
            <div className="mt-4">
              <div className="label">No farther than</div>
              <Choice label="No farther than" options={DISTANCES} value={need.maxMiles} onChange={(v) => updateNeed({ maxMiles: v })} />
            </div>
            <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3">
              <div>
                <div className="label">Measured from</div>
                <Choice
                  label="Measured from"
                  className="gap-x-4"
                  options={[
                    { value: 'home', label: first ? first + "'s home" : "Patient's home" },
                    { value: 'clinic', label: 'My clinic' },
                  ]}
                  value={need.origin}
                  onChange={(v) => updateNeed({ origin: v })}
                />
              </div>
              <div>
                <div className="label">Seen within</div>
                <Choice label="Seen within" className="gap-x-4" options={WITHIN} value={need.withinDays} onChange={(v) => updateNeed({ withinDays: v })} />
              </div>
            </div>
            <label className="mt-3 inline-flex min-h-9 cursor-pointer items-center gap-2.5">
              <input
                type="checkbox"
                checked={need.inNetworkOnly}
                onChange={(e) => updateNeed({ inNetworkOnly: e.target.checked })}
                className="size-[18px] accent-brand"
              />
              Only specialists who take {patient.plan.trim() || "the patient's plan"}
            </label>
          </section>
        </div>

        <div className="mt-[22px] flex h-[52px] items-end justify-center gap-[3px]" aria-hidden="true">
          {ticks.map((c, i) => <span key={i} className={'w-1 flex-none ' + c} />)}
        </div>
        <dl className="mt-2.5 grid w-full max-w-[860px] grid-cols-2 gap-3 text-center sm:grid-cols-4">
          {[
            [f.all, spec.plural + ' on file'],
            [f.takesPlan, need.inNetworkOnly ? 'take ' + whose + ' plan' : 'any plan'],
            [f.near, nearLabel],
            [f.open, openLabel],
          ].map(([n, label], i) => (
            <div key={label} className="flex flex-col-reverse">
              <dt className="label">{label}</dt>
              <dd className={'wide text-h2 leading-[1.1] ' + (i === 3 ? 'font-demi text-brand' : 'font-light')}>{n}</dd>
            </div>
          ))}
        </dl>

        <button type="submit" className="btn-primary mt-[18px]" disabled={!ready || f.open === 0}>
          {!ready
            ? "Enter the patient's name and phone"
            : f.open === 0
              ? 'No ' + spec.plural + ' match'
              : 'Show the ' + f.open + ' ' + (f.open === 1 ? spec.plural.replace(/s$/, '') : spec.plural)}
        </button>
      </form>
    </Page>
  );
}
