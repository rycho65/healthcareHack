import { useEffect, useState } from 'react';
import Page from '../components/Page.jsx';
import Header from '../components/Headers.jsx';
import Avatar, { Initials } from '../components/Avatar.jsx';
import Choice from '../components/Choice.jsx';
import Modal from '../components/Modal.jsx';
import PatientFields, { BLANK_PATIENT, isComplete } from '../components/PatientFields.jsx';
import { api } from '../lib/api.js';
import { groupByDay, nameParts, slotLabel } from '../lib/format.js';

const DISTANCES = [
  { value: 2, label: '2 miles' },
  { value: 5, label: '5 miles' },
  { value: 10, label: '10 miles' },
  { value: null, label: 'Any distance' },
];
const SORTS = [
  { value: 'match', label: 'Best match' },
  { value: 'distance', label: 'Distance' },
];
const TIMELINES = ['Within 1 week', 'Within 2 weeks', 'Within a month', 'None needed'];

// "Marwah Abdalla, MD" -> "MA"
const initials = (name) => nameParts(name.split(',')[0]).initials;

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

// Pop-up: the chosen doctor, then the referral form.
function ReferForm({ doctor, options, onClose, onSaved }) {
  const [patient, setPatient] = useState(BLANK_PATIENT);
  const [reason, setReason] = useState('');
  const [timeline, setTimeline] = useState(TIMELINES[1]);
  const [status, setStatus] = useState('editing'); // editing | sending | sent
  const [error, setError] = useState('');
  const [referral, setReferral] = useState(null); // the saved referral

  const ready = isComplete(patient);

  const send = async (e) => {
    e.preventDefault();
    if (!ready || status !== 'editing') return;
    setStatus('sending');
    setError('');
    try {
      setReferral(await api('/referrals', { body: { ...patient, reason, timeline, doctorId: doctor.id } }));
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
            ? 'We texted ' + nameParts(patient.name).first + ' a link to pick a time.'
            : nameParts(patient.name).first + ' was not texted (' + (referral.text?.reason || 'no text sent') + '). Open their link below instead.'}
          {' '}The time they pick is booked right away.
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
        <PatientFields patient={patient} onChange={setPatient} choices={options} acceptedPlans={doctor.insurance} />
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
        <Choice label="Recommended timeline" options={TIMELINES.map((t) => ({ value: t, label: t }))} value={timeline} onChange={setTimeline} />
        {error && <p role="alert" className="mt-2 font-medium text-accent-ink">{error}</p>}
        <button type="submit" className="btn-primary mt-4" disabled={!ready || status === 'sending'}>
          {status === 'sending' ? 'Saving...' : ready ? 'Send referral' : 'Fill in the patient details'}
        </button>
      </form>
    </Modal>
  );
}

// Filter doctors from the database, then click one to refer. Distances are
// from the signed-in doctor's clinic unless an address is searched.
export default function Refer() {
  const [options, setOptions] = useState({ specialties: [], insurances: [], patients: [] });
  const [specialty, setSpecialty] = useState(''); // '' means all
  const [sort, setSort] = useState('match');
  const [typed, setTyped] = useState('');
  const [address, setAddress] = useState(''); // the address that was searched
  const [maxMiles, setMaxMiles] = useState(null);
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
    const query = new URLSearchParams({ specialty, address, sort, maxMiles: maxMiles ?? '' });
    setResult(null);
    setError('');
    api('/doctors?' + query, { signal: controller.signal })
      .then(setResult)
      .catch((err) => { if (!controller.signal.aborted) setError(err.message); });
    return () => controller.abort();
  }, [specialty, address, sort, maxMiles]);

  const search = (e) => {
    e.preventDefault();
    setAddress(typed.trim());
  };

  return (
    <Page header={<Header />}>
      <main className="flex w-full flex-col items-center px-6 pt-3 pb-6 text-center md:px-12">
        <h1 className="wide mb-3 text-h1 leading-[1.1] font-book">Refer a patient</h1>
        <label className="block w-full max-w-[360px]">
          <span className="label">Specialty</span>
          <select className="field" value={specialty} onChange={(e) => setSpecialty(e.target.value)}>
            <option value="">All specialties</option>
            {options.specialties.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </label>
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
          <span className="label">Sort by</span>
          <Choice label="Sort by" options={SORTS} value={sort} onChange={setSort} />
        </div>

        {error && <p role="alert" className="mt-5 font-medium text-accent-ink">{error}</p>}
        {!error && !result && <p className="mt-5 text-muted">Loading doctors...</p>}
        {!error && result && (
          <>
            <div className="label mt-4">
              Showing {result.doctors.length} of {result.total}, distances from {address || 'your clinic'}.
              Times come from Google Calendar. Ratings and wait times are sample data.
            </div>
            <ul className="sheet mt-2 w-full max-w-[860px]">
              {result.doctors.map((d) => (
                <li key={d.id} className="border-t border-line-soft first:border-t-0">
                  <button type="button" onClick={() => setSelected(d)} className="flex w-full items-center gap-4 px-6 py-3 text-left text-ink hover:bg-[#f5f7fa]">
                    <Face doctor={d} size={44} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-lead font-semibold">{d.name}</span>
                      <span className="label block truncate">{!specialty && d.specialty + ', '}{d.institution ? d.institution + ', ' : ''}{d.location}</span>
                      <span className="label block">
                        {d.rating ? d.rating.toFixed(1) + ' of 5' : 'Not rated'}, about {d.waitMinutes} min wait
                      </span>
                    </span>
                    <span className="text-right whitespace-nowrap">
                      {d.distanceMiles != null && <span className="block font-semibold">{d.distanceMiles} mi</span>}
                      {d.nextOpening
                        ? <span className="label block text-brand">Next opening {slotLabel(d.nextOpening.start, d.timezone)}</span>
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
        <ReferForm doctor={selected} options={options} onClose={() => setSelected(null)} onSaved={() => setSaved((n) => n + 1)} />
      )}
    </Page>
  );
}
