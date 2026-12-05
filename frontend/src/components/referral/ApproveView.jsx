import ReferralLine from '../ReferralLine.jsx';
import { ACUITY, DAYS, REFERRAL_NO, REFERRER } from '../../data/mock.js';
import { useReferral } from '../../state/flow.jsx';

// Step 7, on the specialist's own screen: the specialist (not the referring
// doctor) confirms that the time the patient picked still works.
// The pop-up on the Incoming patients page: the specialist confirms that the
// time the patient picked still works.
export default function ApproveView({ onClose }) {
  const { flow, patient, who, doctor, slot, slotText, stage, update } = useReferral();
  const done = stage === 'approved';
  const asked = stage === 'picked';
  const day = DAYS[slot.day];
  const acuity = ACUITY.find((a) => a.value === flow.acuity);
  // The two most pressing categories stand out in orange.
  const pressing = flow.acuity === 'EMERGENT' || flow.acuity === 'URGENT';

  const headline = done
    ? 'Booked for ' + day.long + ' at ' + slot.time + '.'
    : asked
      ? 'Does ' + day.long + ' at ' + slot.time + ' still work?'
      : who.first + ' has not picked a time yet.';

  return (
    <>
      <main className="flex w-full flex-col items-center px-6 pt-9 pb-6 text-center md:px-12">
        <div className="label">{done ? 'Referral ' + REFERRAL_NO : 'Incoming referral from ' + REFERRER.name}</div>
        <h1 className="wide mt-1.5 mb-2.5 text-h1 leading-[1.1] font-book text-balance md:text-display">{headline}</h1>

        <ReferralLine
          height={196}
          left={{ src: REFERRER.portrait, name: REFERRER.name, note: REFERRER.clinic }}
          right={{ src: doctor.portrait, name: 'You' }}
          patient={{
            initials: who.initials,
            name: who.name,
            status: done ? 'booked' : asked ? 'waiting on you' : 'picking a time',
            tone: done ? 'done' : 'waiting',
          }}
          progress={done ? 0.9 : asked ? 0.7 : 0.3}
          complete={done}
        />

        <dl className="mt-5 grid w-full max-w-[1040px] grid-cols-2 gap-x-6 gap-y-3 border-y border-line py-4 md:grid-cols-5">
          {[
            // The reason is the longest text, so it gets two columns.
            ['Reason', flow.need.reason || 'Not given', 'col-span-2'],
            ['Acuity', acuity ? acuity.label : 'Not rated', pressing ? 'text-accent-ink' : ''],
            ['Insurance', patient.plan || 'Not entered'],
            ['Requested time', asked || done ? slotText : 'Not yet'],
          ].map(([label, value, tone = '']) => (
            <div key={label} className={tone.startsWith('col-') ? tone : ''}>
              <dt className="label">{label}</dt>
              <dd className={'mt-0.5 text-lead font-semibold ' + tone}>{value}</dd>
            </div>
          ))}
        </dl>

        <div className="mt-8 flex min-h-12 flex-wrap items-center justify-center gap-7">
          {asked && (
            <>
              <button type="button" className="btn-primary" onClick={() => update({ stage: 'approved', slot })}>
                Approve {slotText}
              </button>
              <button type="button" className="link" onClick={() => update({ stage: 'sent', slot: null })}>
                Offer another time
              </button>
            </>
          )}
          {done && <button type="button" className="btn-ghost" onClick={onClose}>Close</button>}
        </div>
      </main>
    </>
  );
}
