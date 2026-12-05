// The short referral form that opens inside the chat. It never calls the
// assistant: it reads three open times, takes the patient's details, and its
// Send button saves and texts the referral.
//
// card is { formId, doctorId, include } (times are loaded for that doctor) or
// { formId, options, urgency } (the recommended options as they are).
import { useEffect, useState } from 'react';
import PatientFields, { BLANK_PATIENT, isComplete } from './PatientFields.jsx';
import { DoctorLine, Shell, Warnings } from './ChatCards.jsx';
import { api, apiGet } from '../lib/api.js';

// The patient link's path, so it opens on whatever address this app runs at.
function localPath(link) {
  const url = new URL(link);
  return url.pathname + url.search;
}

export function SendResult({ result }) {
  return (
    <div role="status">
      <p className={'font-semibold ' + (result.text.sent ? 'text-brand' : 'text-accent-ink')}>
        {result.text.sent ? 'Referral saved and texted to ' + result.text.to + '.' : 'Referral saved, but no text went out: ' + result.text.reason}
      </p>
      <a className="link text-small" href={localPath(result.patientLink)} target="_blank" rel="noreferrer">Open the patient's link</a>
      {result.specialists?.map((s) => (
        <a key={s.id} className="link block text-small" href={'/incoming?as=' + s.id} target="_blank" rel="noreferrer">View as {s.name}</a>
      ))}
      <details className="mt-1">
        <summary className="link cursor-pointer text-small">The text</summary>
        <p className="mt-2 rounded-lg bg-phone p-3 text-small break-words whitespace-pre-wrap">{result.message}</p>
      </details>
    </div>
  );
}

export default function ReferralForm({ card, conversationId, onPatch, onClose, onSendForm }) {
  const { formId, doctorId, include, options, result, sending } = card;
  const [patient, setPatient] = useState(BLANK_PATIENT);
  const [choices, setChoices] = useState({ patients: [], insurances: [] });
  const [loadError, setLoadError] = useState('');
  const [reason, setReason] = useState('');
  const [attempt, setAttempt] = useState(0); // bumps to load again

  useEffect(() => {
    const controller = new AbortController();
    api('/options', { signal: controller.signal })
      .then(setChoices)
      .catch((error) => { if (!controller.signal.aborted) setLoadError(error.message); });
    return () => controller.abort();
  }, [attempt]);

  const needsTimes = !options;
  useEffect(() => {
    if (!needsTimes) return;
    let current = true;
    const query = new URLSearchParams({ conversationId, include: include ?? '' });
    apiGet('/chat/doctors/' + doctorId + '/times?' + query)
      .then((data) => { if (current) onPatch(formId, { options: data.options }); })
      .catch((error) => { if (current) setLoadError(error.message); });
    return () => { current = false; };
    // Only a missing list of times (or a retry) should load them.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needsTimes, attempt]);

  const reload = () => {
    setLoadError('');
    setAttempt((n) => n + 1);
    if (doctorId) onPatch(formId, { options: null, error: '' });
  };

  // With one doctor, they are shown once above the times.
  const only = options?.length && new Set(options.map((o) => o.doctor.id)).size === 1 ? options[0].doctor : null;
  // Each doctor once, in the order of their first option.
  const doctors = (options ?? []).filter((o, i, all) => all.findIndex((x) => x.doctor.id === o.doctor.id) === i);
  const ready = !!options?.length && isComplete(patient);

  const submit = (e) => {
    e.preventDefault();
    if (!ready || sending || result) return;
    onSendForm(formId, { patient, reason, optionIds: options.map((o) => o.option_id), urgency: card.urgency });
  };

  return (
    <Shell title={result ? 'Referral sent' : 'New referral'} note={result ? null : 'Nothing is saved or sent until you press the button.'}>
      {only && <DoctorLine doctor={only} />}
      {!options && !loadError && <p className="label">Loading open times...</p>}
      {options?.length === 0 && <p className="label">No open times in the next three weeks.</p>}
      {/* The times themselves are not shown here: the patient sees them in the
          text. With several doctors, each is named once. */}
      {!only && doctors.length > 0 && (
        <ul className="my-3">
          {doctors.map((o) => (
            <li key={o.doctor.id} className="border-t border-line-soft py-1.5 first:border-t-0">
              <span className="font-semibold">{o.doctor.name}</span>
              <span className="label block">{[o.doctor.specialty, o.doctor.location].filter(Boolean).join(', ')}</span>
              <Warnings option={{ ...o, takesPlan: patient.insurance && o.doctor.insurance ? o.doctor.insurance.includes(patient.insurance) : undefined }} />
            </li>
          ))}
        </ul>
      )}
      {only && <div className="mb-3"><Warnings option={{ withinTarget: options.some((o) => o.withinTarget === false) ? false : undefined }} /></div>}

      {result ? (
        <SendResult result={result} />
      ) : (
        <form onSubmit={submit} className="border-t border-line pt-3">
          <PatientFields patient={patient} onChange={setPatient} choices={choices} acceptedPlans={only?.insurance} />
          <label className="mt-3 block">
            <span className="label">Reason for referral (optional)</span>
            <input className="field" value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} autoComplete="off" />
          </label>
          {(loadError || card.error) && (
            <p role="alert" className="mt-2 text-small font-semibold text-accent-ink">
              {loadError || card.error}{' '}
              <button type="button" className="link" onClick={reload}>{doctorId ? 'Refresh times' : 'Try again'}</button>
            </p>
          )}
          <div className="mt-4 flex items-center gap-4">
            <button type="submit" className="btn-primary flex-1" disabled={!ready || sending}>
              {sending ? 'Sending...' : ready ? 'Send to patient' : 'Fill in the patient details'}
            </button>
            <button type="button" className="link text-small" disabled={sending} onClick={() => onClose(formId)}>Close</button>
          </div>
        </form>
      )}
    </Shell>
  );
}
