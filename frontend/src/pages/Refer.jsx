import { useEffect, useState } from 'react';
import Page from '../components/Page.jsx';
import Header from '../components/Headers.jsx';
import { Initials } from '../components/Avatar.jsx';
import Choice from '../components/Choice.jsx';
import Modal from '../components/Modal.jsx';
import { api } from '../lib/api.js';
import { person } from '../lib/referral.js';

const DISTANCES = [
  { value: 2, label: '2 miles' },
  { value: 5, label: '5 miles' },
  { value: 10, label: '10 miles' },
  { value: null, label: 'Any distance' },
];
const BLANK = { name: '', phone: '', insurance: '', location: '' };

// "SEMI-URGENT" -> "Semi-urgent"
const acuityLabel = (level) => level.charAt(0) + level.slice(1).toLowerCase();

// "Marwah Abdalla, MD" -> "MA"
const initials = (name) => person({ name: name.split(',')[0] }).initials;

function Field({ label, value, onChange, type = 'text' }) {
  return (
    <label className="mt-3 block">
      <span className="label">{label}</span>
      <input className="field" type={type} value={value} onChange={(e) => onChange(e.target.value)} autoComplete="off" />
    </label>
  );
}

// Pop-up: the chosen doctor, then the referral form.
function ReferForm({ doctor, options, onClose, onSaved }) {
  const [patient, setPatient] = useState(BLANK);
  const [reason, setReason] = useState('');
  // Nothing is picked for the doctor: the acuity is theirs to rate.
  const [acuity, setAcuity] = useState(null);
  const [status, setStatus] = useState('editing'); // editing | sending | sent
  const [error, setError] = useState('');

  const set = (key) => (value) => setPatient((p) => ({ ...p, [key]: value }));
  const hasPatient = Object.values(patient).every((v) => v.trim());
  const ready = hasPatient && acuity;
  const takesPlan = doctor.insurance.includes(patient.insurance);

  const choose = (p) => setPatient({
    name: p.name,
    phone: p.contactInfo?.phone || '',
    insurance: options.insurances.includes(p.insurance) ? p.insurance : '',
    location: p.location || '',
  });

  const send = async (e) => {
    e.preventDefault();
    if (!ready || status !== 'editing') return;
    setStatus('sending');
    setError('');
    try {
      await api('/referrals', { body: { ...patient, reason, acuity, doctorId: doctor._id } });
      setStatus('sent');
      onSaved();
    } catch (err) {
      setError(err.message);
      setStatus('editing');
    }
  };

  if (status === 'sent') {
    return (
      <Modal title="Referral saved" onClose={onClose}>
        <p className="mt-5 text-center text-lead">{patient.name} was referred to {doctor.name}.</p>
        <button type="button" className="btn-primary mx-auto mt-5 flex" onClick={onClose}>Done</button>
      </Modal>
    );
  }

  return (
    <Modal title={'Refer to ' + doctor.name} onClose={onClose}>
      <div className="mt-4 flex items-center gap-4">
        <Initials text={initials(doctor.name)} size={56} />
        <div>
          <div className="font-semibold">{doctor.specialty}{doctor.institution ? ', ' + doctor.institution : ''}</div>
          <div className="label">{doctor.location}{doctor.distanceMiles != null ? ', ' + doctor.distanceMiles + ' mi' : ''}</div>
          <div className="label">Takes {doctor.insurance.join(', ') || 'no plans listed'}</div>
        </div>
      </div>

      <form onSubmit={send} className="mt-4 border-t border-line pt-3 text-center">
        {options.patients.length > 0 && (
          <label className="block">
            <span className="label">Existing patient</span>
            <select className="field" value="" onChange={(e) => choose(options.patients.find((p) => p._id === e.target.value))}>
              <option value="" disabled>Choose to fill in the form</option>
              {options.patients.map((p) => <option key={p._id} value={p._id}>{p.name}</option>)}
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
        <div className="label mt-3">Acuity</div>
        <Choice
          label="Acuity"
          options={(options.acuityLevels ?? []).map((level) => ({ value: level, label: acuityLabel(level) }))}
          value={acuity}
          onChange={setAcuity}
        />
        {error && <p role="alert" className="mt-2 font-medium text-accent-ink">{error}</p>}
        <button type="submit" className="btn-primary mt-4" disabled={!ready || status === 'sending'}>
          {status === 'sending' ? 'Saving...' : ready ? 'Send referral' : hasPatient ? 'Rate the acuity' : 'Fill in the patient details'}
        </button>
      </form>
    </Modal>
  );
}

// Filter doctors from the database, then click one to refer.
export default function Refer() {
  const [options, setOptions] = useState({ specialties: [], insurances: [], acuityLevels: [], patients: [] });
  const [specialty, setSpecialty] = useState('Cardiology');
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
    const query = new URLSearchParams({ specialty, address, maxMiles: maxMiles ?? '' });
    setResult(null);
    setError('');
    api('/doctors?' + query, { signal: controller.signal })
      .then(setResult)
      .catch((err) => { if (!controller.signal.aborted) setError(err.message); });
    return () => controller.abort();
  }, [specialty, address, maxMiles]);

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
        {address && (
          <div className="mt-2 flex flex-wrap items-center justify-center gap-x-5">
            <span className="label">No farther than</span>
            <Choice label="No farther than" options={DISTANCES} value={maxMiles} onChange={setMaxMiles} />
          </div>
        )}

        {error && <p role="alert" className="mt-5 font-medium text-accent-ink">{error}</p>}
        {!error && !result && <p className="mt-5 text-muted">Loading doctors...</p>}
        {!error && result && (
          <>
            <div className="label mt-4">Showing {result.doctors.length} of {result.total}</div>
            <ul className="sheet mt-2 w-full max-w-[860px]">
              {result.doctors.map((d) => (
                <li key={d._id} className="border-t border-line-soft first:border-t-0">
                  <button type="button" onClick={() => setSelected(d)} className="flex w-full items-center gap-4 px-6 py-3 text-left text-ink hover:bg-[#f5f7fa]">
                    <Initials text={initials(d.name)} size={44} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-lead font-semibold">{d.name}</span>
                      <span className="label block truncate">{d.institution ? d.institution + ', ' : ''}{d.location}</span>
                    </span>
                    {d.distanceMiles != null && <span className="font-semibold whitespace-nowrap">{d.distanceMiles} mi</span>}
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
