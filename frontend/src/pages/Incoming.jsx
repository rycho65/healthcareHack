import { useState } from 'react';
import Page from '../components/Page.jsx';
import Header from '../components/Headers.jsx';
import { Initials } from '../components/Avatar.jsx';
import Modal from '../components/Modal.jsx';
import { REFERRAL_NO, REFERRER, TIMELINES } from '../data/mock.js';
import { useReferral } from '../state/flow.jsx';

// Booking requests from referred patients. A request appears once the patient
// has picked a time.
export default function Incoming() {
  const { flow, patient, who, doctor, slot, slotText, stage, update } = useReferral();
  const [open, setOpen] = useState(false);
  const approved = stage === 'approved';
  // Checked first, so the demo fallback patient never shows up as a request.
  const hasRequest = stage === 'picked' || approved;

  const anotherTime = () => {
    update({ stage: 'sent', slot: null });
    setOpen(false);
  };

  return (
    <Page header={<Header />}>
      <main className="flex w-full flex-col items-center px-6 pt-3 pb-6 text-center md:px-12">
        <h1 className="wide mb-4 text-h1 leading-[1.1] font-book">Incoming patients</h1>
        <ul className="sheet w-full max-w-[860px]">
          {hasRequest ? (
            <li>
              <button type="button" onClick={() => setOpen(true)} className="flex w-full items-center gap-4 px-6 py-3 text-left text-ink hover:bg-[#f5f7fa]">
                <Initials text={who.initials} size={44} />
                <span className="min-w-0 flex-1">
                  <span className="block text-lead font-semibold">{who.name}</span>
                  <span className="label block">To {doctor.name}, from {REFERRER.name}</span>
                </span>
                <span className="text-right">
                  <span className="block font-semibold">{slotText}</span>
                  <span className={'block text-small font-semibold ' + (approved ? 'text-brand' : 'text-accent-ink')}>
                    {approved ? 'Booked' : 'Needs approval'}
                  </span>
                </span>
              </button>
            </li>
          ) : (
            <li className="px-6 py-8 text-muted">No requests yet.</li>
          )}
        </ul>
      </main>

      {open && hasRequest && (
        <Modal title={who.name} onClose={() => setOpen(false)}>
          <div className="label mt-4">Referral {REFERRAL_NO}, to {doctor.name}</div>
          <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-3">
            {[
              ['Requested time', slotText],
              ['Insurance', patient.plan || 'Not entered'],
              ['Phone', patient.phone || 'Not entered'],
              ['Recommended timeline', TIMELINES[flow.timeline] || TIMELINES[1]],
              ['Reason', flow.note || flow.need.reason || 'Not given'],
            ].map(([label, value]) => (
              <div key={label} className={label === 'Reason' ? 'col-span-2' : ''}>
                <dt className="label">{label}</dt>
                <dd className="font-semibold">{value}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-6">
            {approved ? (
              <span className="font-semibold text-brand">Booked</span>
            ) : (
              <>
                <button type="button" className="btn-primary" onClick={() => update({ stage: 'approved', slot })}>Approve</button>
                <button type="button" className="link" onClick={anotherTime}>Offer another time</button>
              </>
            )}
          </div>
        </Modal>
      )}
    </Page>
  );
}
