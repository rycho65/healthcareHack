import { useEffect, useState } from 'react';
import Page from '../components/Page.jsx';
import Header from '../components/Headers.jsx';
import Avatar, { Initials } from '../components/Avatar.jsx';
import Choice from '../components/Choice.jsx';
import Modal from '../components/Modal.jsx';
import { api } from '../lib/api.js';
import { groupByDay, slotLabel } from '../lib/format.js';
import { person } from '../lib/referral.js';

const DISTANCES = [
  { value: 2, label: '2 miles' },
  { value: 5, label: '5 miles' },
  { value: 10, label: '10 miles' },
  { value: null, label: 'Any distance' },
];
const BLANK = { name: '', phone: '', insurance: '', location: '' };

// { value: "SEMI-URGENT", withinDays: 7 } -> "Semi-urgent, 7 days"
const acuityName = (value) => value[0] + value.slice(1).toLowerCase();
const dayCount = (n) => n + (n === 1 ? ' day' : ' days');
const acuityChoices = (acuities) => acuities.map((a) => ({ value: a.value, label: acuityName(a.value) + ', ' + dayCount(a.withinDays) }));

// "Marwah Abdalla, MD" -> "MA"
const initials = (name) => person({ name: name.split(',')[0] }).initials;

// The doctor's portrait when there is one (the demo doctors), else initials.
function Face({ doctor, size }) {
  return doctor.portrait ? <Avatar src={doctor.portrait} size={size} /> : <Initials text={initials(doctor.name)} size={size} />;
}

// The doctor's real open times from their Google Calendar, a few days' worth.
function OpenTimes({ doctor }) {
  const [slots, setSlots] = useState(null); // null while loading

  useEffect(() => {
    const controller = new AbortController();
    api('/doctors/' + doctor.id + '/slots', { signal: controller.signal })
      .then(setSlots)
      .catch(() => { if (!controller.signal.aborted) setSlots([]); });
    return () => controller.abort();
  }, [doctor.id]);

  if (!doctor.hasCalendar) {
    return <p className="mt-2 text-small text-accent-ink">{doctor.name}'s calendar is not linked, so the patient cannot pick a time online yet.</p>;
  }
  if (slots === null) return <p className="mt-2 text-small text-muted">Checking {doctor.name}'s calendar...</p>;
  const days = groupByDay(slots, doctor.timezone).slice(0, 5);
  if (days.length === 0) return <p className="mt-2 text-small text-muted">No open times in the next two weeks.</p>;
  return (
    <div className="mt-2 grid grid-cols-5 gap-2 text-center">
      {days.map((d) => (
        <div key={d.key}>
          <div className="border-b border-line pb-1 text-small font-semibold">{d.dow} {d.date}</div>
          {d.slots.slice(0, 6).map((t) => <div key={t.start} className="mt-1 text-small">{t.time}</div>)}
          {d.slots.length > 6 && <div className="mt-1 text-small text-faint">+{d.slots.length - 6} more</div>}
        </div>
      ))}
    </div>
  );
}

function Field({ label, value, onChange, type = 'text' }) {
  return (
    <label className="mt-3 block">
      <span className="label">{label}</span>
      <input className="field" type={type} value={value} onChange={(e) => onChange(e.target.value)} autoComplete="off" />
    </label>
  );
}

// Pop-up: the chosen doctor, then the referral form.
// `acuity` is shared with the search, so the list behind is ranked for it.
function ReferForm({ doctor, options, acuity, onAcuity, onClose, onSaved }) {
  const [patient, setPatient] = useState(BLANK);
  const [reason, setReason] = useState('');
  const [status, setStatus] = useState('editing'); // editing | sending | sent
  const [error, setError] = useState('');
  const [referral, setReferral] = useState(null); // the saved referral

  const set = (key) => (value) => setPatient((p) => ({ ...p, [key]: value }));
  const ready = Object.values(patient).every((v) => v.trim());
  const takesPlan = doctor.insurance.includes(patient.insurance);

  const choose = (p) => setPatient({
    name: p.name,
    phone: p.phone || '',
    insurance: options.insurances.includes(p.insurance) ? p.insurance : '',
    location: p.location || '',
  });

  const send = async (e) => {
    e.preventDefault();
    if (!ready || status !== 'editing') return;
    setStatus('sending');
    setError('');
    try {
      setReferral(await api('/referrals', { body: { ...patient, reason, acuity, doctorId: doctor.id } }));
      setStatus('sent');
      onSaved();
    } catch (err) {
      setError(err.message);
      setStatus('editing');
    }
  };

  if (status === 'sent') {
    return (
      <Modal title="Referral sent" onClose={onClose}>
        <p className="mt-5 text-center text-lead">{patient.name} was referred to {doctor.name}.</p>
        <p className="mt-2 text-center text-muted">
          {referral.text?.sent
            ? 'We texted ' + person(patient).first + ' a link to pick a time.'
            : person(patient).first + ' was not texted (' + (referral.text?.reason || 'no text sent') + '). Open their link below instead.'}
          {' '}Once they pick a time, {doctor.name} sees them in Incoming patients.
        </p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-6">
          {/* Demo: opens the page the patient's text links to, in a new tab. */}
          <a className="btn-ghost" href={referral.patientPath} target="_blank" rel="noreferrer">Open the patient's link</a>
          <button type="button" className="btn-primary" onClick={onClose}>Done</button>
        </div>
      </Modal>
    );
  }

  return (
    <Modal title={'Refer to ' + doctor.name} onClose={onClose}>
      <div className="mt-4 flex items-center gap-4">
        <Face doctor={doctor} size={56} />
        <div>
          <div className="font-semibold">{doctor.specialty}{doctor.institution ? ', ' + doctor.institution : ''}</div>
          <div className="label">{doctor.location}{doctor.distanceMiles != null ? ', ' + doctor.distanceMiles + ' mi' : ''}</div>
          <div className="label">Takes {doctor.insurance.join(', ') || 'no plans listed'}</div>
        </div>
      </div>

      <h3 className="mt-4 font-semibold">Open times</h3>
      <OpenTimes doctor={doctor} />

      <form onSubmit={send} className="mt-4 border-t border-line pt-3 text-center">
        {options.patients.length > 0 && (
          <label className="block">
            <span className="label">Existing patient</span>
            <select className="field" value="" onChange={(e) => choose(options.patients.find((p) => p.id === e.target.value))}>
              <option value="" disabled>Choose to fill in the form</option>
              {options.patients.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
        )}
        <Field label="Patient name" value={patient.name} onChange={set('name')} />
        <Field label="Phone number" type="tel" value={patient.phone} onChange={set('phone')} />
        <label className="mt-3 block">
          <span className="label">Insurance</span>
          <select className="field" value={patient.insurance} onChange={(e) => set('insurance')(e.target.value)}>
            <option value="" disabled>Choose a plan</option>
            {options.insurances.map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
        </label>
        {patient.insurance && (
          <div className={'mt-1 text-small font-semibold ' + (takesPlan ? 'text-brand' : 'text-accent-ink')}>
            {takesPlan ? 'Plan accepted here' : 'Plan not listed for this doctor'}
          </div>
        )}
        <Field label="Home address" value={patient.location} onChange={set('location')} />
        <label className="mt-3 block">
          <span className="label">Reason for referral</span>
          <textarea
            rows={3}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className="mt-1 block w-full resize-none rounded border-0 bg-phone px-3 py-2"
          />
        </label>
        <div className="label mt-3">Urgency, and how soon to be seen</div>
        <Choice label="Urgency" options={acuityChoices(options.acuities)} value={acuity} onChange={onAcuity} />
        {error && <p role="alert" className="mt-2 font-medium text-accent-ink">{error}</p>}
        <button type="submit" className="btn-primary mt-4" disabled={!ready || status === 'sending'}>
          {status === 'sending' ? 'Saving...' : ready ? 'Send referral' : 'Fill in the patient details'}
        </button>
      </form>
    </Modal>
  );
}

// Filter doctors from the database, then click one to refer. Distances are
// from the signed-in doctor's clinic unless an address is searched. The list
// is ranked by the server's score for the chosen urgency (schedule/score.mjs).
export default function Refer() {
  const [options, setOptions] = useState({ specialties: [], insurances: [], acuities: [], patients: [] });
  const [specialty, setSpecialty] = useState('Cardiology');
  const [typed, setTyped] = useState('');
  const [address, setAddress] = useState(''); // the address that was searched
  const [maxMiles, setMaxMiles] = useState(null);
  const [acuity, setAcuity] = useState('ROUTINE');
  const [result, setResult] = useState(null); // { total, doctors }
  const [error, setError] = useState('');
  const [selected, setSelected] = useState(null);
  const [saved, setSaved] = useState(0); // bumps to reload the patient list

  useEffect(() => {
    const controller = new AbortController();
    api('/options', { signal: controller.signal })
      .then(setOptions)
      .catch((err) => { if (!controller.signal.aborted) setError(err.message); });
    return () => controller.abort();
  }, [saved]);

  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({ specialty, address, maxMiles: maxMiles ?? '', acuity });
    setResult(null);
    setError('');
    api('/doctors?' + query, { signal: controller.signal })
      .then(setResult)
      .catch((err) => { if (!controller.signal.aborted) setError(err.message); });
    return () => controller.abort();
  }, [specialty, address, maxMiles, acuity]);

  const search = (e) => {
    e.preventDefault();
    setAddress(typed.trim());
  };

  return (
    <Page header={<Header />}>
      <main className="flex w-full flex-col items-center px-6 pt-3 pb-6 text-center md:px-12">
        <h1 className="wide mb-3 text-h1 leading-[1.1] font-book">Refer a patient</h1>
        <Choice
          label="Specialty"
          options={options.specialties.map((s) => ({ value: s, label: s }))}
          value={specialty}
          onChange={setSpecialty}
          className="max-w-[960px]"
        />
        <form onSubmit={search} className="mt-3 flex w-full max-w-[620px] gap-3">
          <input
            className="field min-w-0 flex-1"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            aria-label="Search near an address"
            placeholder="Search near an address, with city and ZIP"
          />
          <button type="submit" className="btn-primary">Search</button>
        </form>
        <div className="mt-2 flex flex-wrap items-center justify-center gap-x-5">
          <span className="label">No farther than</span>
          <Choice label="No farther than" options={DISTANCES} value={maxMiles} onChange={setMaxMiles} />
        </div>
        <div className="flex flex-wrap items-center justify-center gap-x-5">
          <span className="label">Urgency, see within</span>
          <Choice label="Urgency" options={acuityChoices(options.acuities)} value={acuity} onChange={setAcuity} />
        </div>

        {error && <p role="alert" className="mt-5 font-medium text-accent-ink">{error}</p>}
        {!error && !result && <p className="mt-5 text-muted">Loading doctors...</p>}
        {!error && result && (
          <>
            <div className="label mt-4">
              Showing {result.doctors.length} of {result.total}, distances from {address || 'your clinic'}. Best match first for
              a visit within {dayCount(result.withinDays)}: rating, distance, office wait and how soon. Estimated openings are for doctors whose calendar is not linked.
            </div>
            <ul className="sheet mt-2 w-full max-w-[860px]">
              {result.doctors.map((d, i) => (
                <li key={d.id} className="border-t border-line-soft first:border-t-0">
                  <button type="button" onClick={() => setSelected(d)} className="flex w-full items-center gap-4 px-6 py-3 text-left text-ink hover:bg-[#f5f7fa]">
                    <Face doctor={d} size={44} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-lead font-semibold">{d.name}</span>
                      <span className="label block truncate">{d.institution ? d.institution + ', ' : ''}{d.location}</span>
                      {d.score != null && (
                        <span className="label block truncate">
                          {i === 0 && <span className="font-semibold text-brand">Best match. </span>}
                          Rated {d.rating.toFixed(1)}, about {d.waitMinutes} min wait{d.seenBefore ? ', seen before' : ''}
                        </span>
                      )}
                    </span>
                    <span className="text-right whitespace-nowrap">
                      {d.distanceMiles != null && <span className="block font-semibold">{d.distanceMiles} mi</span>}
                      {d.nextOpening
                        ? (
                          <span className={'label block ' + (d.withinTarget === false ? 'text-accent-ink' : 'text-brand')}>
                            {d.openingSimulated ? 'Estimated opening ' : 'Next opening '}{slotLabel(d.nextOpening.start, d.timezone)}{d.withinTarget === false ? ', past the target' : ''}
                          </span>
                        )
                        : <span className="label block">{d.hasCalendar ? 'No openings soon' : 'Calendar not linked'}</span>}
                    </span>
                  </button>
                </li>
              ))}
              {result.total === 0 && <li className="px-6 py-8 text-muted">No doctors match. Try a longer distance.</li>}
            </ul>
          </>
        )}
      </main>
      {selected && (
        <ReferForm doctor={selected} options={options} acuity={acuity} onAcuity={setAcuity} onClose={() => setSelected(null)} onSaved={() => setSaved((n) => n + 1)} />
      )}
    </Page>
  );
}
