import ReferralLine from '../ReferralLine.jsx';
import { acuityLabel, isPressing, longSlotLabel, nameParts, slotLabel } from '../../lib/format.js';

// The pop-up on the Incoming patients page: the specialist confirms that the
// time the patient picked still works, or asks the patient for another one.
//
//   referral   one item from GET /api/incoming
//   onApprove / onAnotherTime   the specialist's answer (return a Promise)
//   busy, error                 while the answer is being saved, and if it failed
export default function ApproveView({ referral, onApprove, onAnotherTime, onClose, busy = false, error = '' }) {
  const { patient, referringDoctor, doctor, status } = referral;
  const done = status === 'approved';
  const who = nameParts(patient.name);
  const zone = doctor.timezone;
  const slotText = slotLabel(referral.slot.start, zone);

  return (
    <main className="flex w-full flex-col items-center px-6 pt-9 pb-6 text-center md:px-12">
      <div className="label">Referred by {referringDoctor.name}{referringDoctor.clinic ? ', ' + referringDoctor.clinic : ''}</div>
      <h1 className="wide mt-1.5 mb-2.5 text-h1 leading-[1.1] font-book text-balance md:text-display">
        {done ? 'Booked for ' + longSlotLabel(referral.slot.start, zone) + '.' : 'Does ' + longSlotLabel(referral.slot.start, zone) + ' still work?'}
      </h1>

      <ReferralLine
        height={196}
        left={{ src: referringDoctor.portrait, name: referringDoctor.name, note: referringDoctor.clinic }}
        right={{ src: doctor.portrait, name: 'You' }}
        patient={{ initials: who.initials, name: patient.name, status: done ? 'booked' : 'waiting on you', tone: done ? 'done' : 'waiting' }}
        progress={done ? 0.9 : 0.7}
        complete={done}
      />

      <dl className="mt-5 grid w-full max-w-[1040px] grid-cols-2 gap-x-6 gap-y-3 border-y border-line py-4 md:grid-cols-4">
        {[
          ['Requested time', slotText],
          ['Insurance', patient.insurance || 'Not entered'],
          // How soon the referring doctor says the patient needs to be seen.
          // The two most pressing levels stand out in orange.
          ['Acuity', acuityLabel(referral.acuity), isPressing(referral.acuity) ? 'text-accent-ink' : ''],
          ['Phone', patient.phone || 'Not entered'],
        ].map(([label, value, tone = '']) => (
          <div key={label}>
            <dt className="label">{label}</dt>
            <dd className={'mt-0.5 text-lead font-semibold ' + tone}>{value}</dd>
          </div>
        ))}
        <div className="col-span-2 md:col-span-4">
          <dt className="label">Reason for referral</dt>
          <dd className="mx-auto mt-0.5 max-w-[720px] text-lead">{referral.reason || 'Not given'}</dd>
        </div>
      </dl>

      {error && <p className="mt-4 font-semibold text-accent-ink">{error}</p>}

      <div className="mt-8 flex min-h-12 flex-wrap items-center justify-center gap-7">
        {!done && (
          <>
            <button type="button" className="btn-primary" disabled={busy} onClick={onApprove}>
              {busy ? 'Saving…' : 'Approve ' + slotText}
            </button>
            <button type="button" className="link" disabled={busy} onClick={onAnotherTime}>
              Ask {who.first} for another time
            </button>
          </>
        )}
        {done && <button type="button" className="btn-ghost" onClick={onClose}>Close</button>}
      </div>
    </main>
  );
}
