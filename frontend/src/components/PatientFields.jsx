// The patient inputs shared by the in-chat referral form and the Browse page.
// choices is { patients, insurances } from GET /api/options. acceptedPlans, when
// the referral is with one doctor, flags a plan that doctor does not list.
export const BLANK_PATIENT = { name: '', phone: '', insurance: '', location: '' };

export const isComplete = (patient) => Object.values(patient).every((v) => v.trim());

function Field({ label, value, onChange, type = 'text' }) {
  return (
    <label className="mt-3 block">
      <span className="label">{label}</span>
      <input className="field" type={type} value={value} onChange={(e) => onChange(e.target.value)} autoComplete="off" />
    </label>
  );
}

export default function PatientFields({ patient, onChange, choices, acceptedPlans }) {
  const set = (key) => (value) => onChange({ ...patient, [key]: value });

  const choose = (p) => onChange({
    name: p.name,
    phone: p.phone || '',
    insurance: choices.insurances.includes(p.insurance) ? p.insurance : '',
    location: p.location || '',
  });

  return (
    <>
      {choices.patients.length > 0 && (
        <label className="block">
          <span className="label">Existing patient</span>
          <select className="field" value="" onChange={(e) => choose(choices.patients.find((p) => p.id === e.target.value))}>
            <option value="" disabled>Choose to fill in the form</option>
            {choices.patients.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
      )}
      <Field label="Patient name" value={patient.name} onChange={set('name')} />
      <Field label="Phone number" type="tel" value={patient.phone} onChange={set('phone')} />
      <label className="mt-3 block">
        <span className="label">Insurance</span>
        <select className="field" value={patient.insurance} onChange={(e) => set('insurance')(e.target.value)}>
          <option value="" disabled>Choose a plan</option>
          {choices.insurances.map((name) => <option key={name} value={name}>{name}</option>)}
        </select>
      </label>
      {acceptedPlans && patient.insurance && (
        <div className={'mt-1 text-small font-semibold ' + (acceptedPlans.includes(patient.insurance) ? 'text-brand' : 'text-accent-ink')}>
          {acceptedPlans.includes(patient.insurance) ? 'Plan accepted here' : 'Plan not listed for this doctor'}
        </div>
      )}
      <Field label="Home address" value={patient.location} onChange={set('location')} />
    </>
  );
}
