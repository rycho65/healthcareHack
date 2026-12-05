import { useState } from 'react';
import Page from '../components/Page.jsx';
import AppHeader from '../components/Headers.jsx';
import { Initials } from '../components/Avatar.jsx';
import Modal from '../components/Modal.jsx';
import ApproveView from '../components/referral/ApproveView.jsx';
import { ACUITY, REFERRER } from '../data/mock.js';
import { useReferral } from '../state/flow.jsx';

// "Incoming patients", the specialist's side. A patient only shows up here
// once they have picked an appointment time; referrals still waiting on the
// patient stay off the list. Opening one shows a pop-up to approve the time.
export default function Incoming() {
  const { flow, patient, who, doctor, slotText, stage } = useReferral();
  const [open, setOpen] = useState(false);

  const approved = stage === 'approved';
  const acuity = ACUITY.find((a) => a.value === flow.acuity);
  // Checked on the stage, so the demo's stand-in patient never shows up here.
  const scheduled = stage === 'picked' || approved;
  const status = approved
    ? { text: 'Booked for ' + slotText, className: 'text-brand' }
    : { text: 'Asked for ' + slotText + '. Waiting on you.', className: 'font-semibold text-accent-ink' };

  return (
    <Page header={<AppHeader user={{ name: doctor.name, role: doctor.specialty, portrait: doctor.portrait }} />}>
      <main className="flex w-full flex-col items-center px-6 pt-8 pb-10 md:px-12">
        <div className="w-full max-w-[1100px]">
          <div className="label">Referred to {doctor.name}</div>
          <h1 className="wide mt-1 text-h1 leading-[1.1] font-book">Incoming patients</h1>
        </div>

        <div className="sheet mt-6 w-full max-w-[1100px] overflow-hidden">
          <div className="label px-6 py-3">{scheduled ? '1 patient with a time picked' : 'No patients yet'}</div>
          {scheduled ? (
            <button
              type="button"
              onClick={() => setOpen(true)}
              className="grid w-full grid-cols-[auto_1fr_auto] items-center gap-x-4 border-t border-line-soft px-6 py-3.5 text-left text-ink hover:bg-ground sm:grid-cols-[auto_minmax(160px,1fr)_minmax(160px,1.2fr)_minmax(200px,1.2fr)]"
            >
              <Initials text={who.initials} />
              <span className="min-w-0">
                <span className="block font-semibold">{who.name}</span>
                <span className="label block">from {REFERRER.name}, {REFERRER.clinic}</span>
              </span>
              <span className="label hidden sm:block">{acuity && <strong className="font-semibold text-ink">{acuity.label}, </strong>}{flow.note || flow.need.reason || 'No reason given'}{patient.plan ? ', ' + patient.plan : ''}</span>
              <span className={'text-right text-small ' + status.className}>{status.text}</span>
            </button>
          ) : (
            <p className="border-t border-line-soft px-6 py-10 text-center text-muted">
              Patients referred to you show up here once they pick an appointment time.
            </p>
          )}
        </div>
      </main>

      {open && scheduled && (
        <Modal title={'Incoming referral: ' + who.name} onClose={() => setOpen(false)} width="max-w-[1000px]">
          <ApproveView onClose={() => setOpen(false)} />
        </Modal>
      )}
    </Page>
  );
}
