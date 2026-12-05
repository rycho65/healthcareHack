import { useState } from 'react';
import Page from '../components/Page.jsx';
import AppHeader from '../components/Headers.jsx';
import Avatar, { Initials } from '../components/Avatar.jsx';
import Modal from '../components/Modal.jsx';
import PatientStep from '../components/referral/PatientStep.jsx';
import SpecialistsStep from '../components/referral/SpecialistsStep.jsx';
import SpecialistDetailStep from '../components/referral/SpecialistDetailStep.jsx';
import ReviewStep from '../components/referral/ReviewStep.jsx';
import StatusView from '../components/referral/StatusView.jsx';
import { IN_MOTION } from '../data/mock.js';
import { getDoctor, person } from '../lib/referral.js';
import { useReferral } from '../state/flow.jsx';

const STEPS = ['Patient', 'Specialist', 'Review and send'];
const TONE = { waiting: 'text-accent-ink', booked: 'text-brand', done: 'text-ink' };

// The step list shown in the New referral pop-up's top bar.
function StepList({ step }) {
  return (
    <ol className="hidden gap-x-7 md:flex">
      {STEPS.map((label, i) => {
        const n = i + 1;
        return (
          <li key={label} aria-current={n === step ? 'step' : undefined} className={n === step ? 'font-semibold' : 'text-muted'}>
            <span className={'mr-1.5 ' + (n === step ? 'text-brand' : '')}>{n}</span>
            {label}
          </li>
        );
      })}
    </ol>
  );
}

// One row of the referrals list. `onOpen` makes the row clickable.
function Row({ initials, patient, doctor, line, status, tone, onOpen }) {
  const body = (
    <>
      <Initials text={initials} />
      <span className="min-w-0 text-left">
        <span className="block font-semibold">{patient}</span>
        <span className="label block">to {doctor.name}</span>
      </span>
      <Avatar src={doctor.portrait} alt="" size={40} className="hidden sm:block" />
      <span className="label hidden text-left sm:block">{line}</span>
      <span className={'text-right text-small font-medium ' + TONE[tone]}>{status}</span>
    </>
  );
  const cols = 'grid w-full grid-cols-[auto_1fr_auto] items-center gap-x-4 border-t border-line-soft px-6 py-3.5 sm:grid-cols-[auto_minmax(160px,1fr)_auto_minmax(160px,1fr)_minmax(180px,1.2fr)]';
  return onOpen ? (
    <button type="button" onClick={onOpen} className={cols + ' text-ink hover:bg-ground'}>{body}</button>
  ) : (
    <div className={cols}>{body}</div>
  );
}

// "Refer a patient": the referrals already sent, a New referral pop-up that
// walks through the steps, and a status pop-up for the live referral.
export default function Refer() {
  const { flow, who, doctor, slotText, stage, start } = useReferral();
  // null when closed; otherwise the step shown, and which specialist is open in step 2.
  const [wizard, setWizard] = useState(null);
  const [statusOpen, setStatusOpen] = useState(false);

  const newReferral = () => {
    start();
    setWizard({ step: 1, detailId: null });
  };
  const go = (step, detailId = null) => setWizard({ step, detailId });

  // The one referral the demo actually runs, once it has been sent.
  const live = stage !== 'draft' && {
    initials: who.initials,
    patient: who.name,
    doctor,
    line: doctor.specialty + ', ' + doctor.distance[flow.need.origin] + ' mi',
    status: stage === 'approved' ? 'Booked for ' + slotText : stage === 'picked' ? 'Picked ' + slotText + '. Waiting on ' + doctor.name + '.' : 'Text sent. ' + who.first + ' is picking a time.',
    tone: stage === 'approved' ? 'booked' : 'waiting',
  };

  return (
    <Page header={<AppHeader />}>
      <main className="flex w-full flex-col items-center px-6 pt-8 pb-10 md:px-12">
        <div className="flex w-full max-w-[1100px] flex-wrap items-end justify-between gap-4">
          <div>
            <div className="label">Your referrals</div>
            <h1 className="wide mt-1 text-h1 leading-[1.1] font-book">Refer a patient</h1>
          </div>
          <button type="button" className="btn-primary" onClick={newReferral}>New referral</button>
        </div>

        <div className="sheet mt-6 w-full max-w-[1100px] overflow-hidden">
          <div className="label px-6 py-3">{(live ? 1 : 0) + IN_MOTION.length} in motion</div>
          {live && <Row {...live} onOpen={() => setStatusOpen(true)} />}
          {IN_MOTION.map((r) => (
            <Row
              key={r.patient}
              initials={person({ name: r.patient }).initials}
              patient={r.patient}
              doctor={getDoctor(r.doctorId)}
              line={r.line}
              status={r.status}
              tone={r.tone}
            />
          ))}
        </div>
      </main>

      <Modal
        open={!!wizard}
        onClose={() => setWizard(null)}
        label="New referral"
        title={wizard?.step === 1 ? 'Who is it for?' : wizard?.step === 2 ? 'Choose a specialist' : 'Check and send'}
        aside={wizard && <StepList step={wizard.step} />}
      >
        {wizard?.step === 1 && <PatientStep onNext={() => go(2)} />}
        {wizard?.step === 2 && !wizard.detailId && <SpecialistsStep onOpen={(id) => go(2, id)} onBack={() => go(1)} />}
        {wizard?.step === 2 && wizard.detailId && (
          <SpecialistDetailStep id={wizard.detailId} onBack={() => go(2)} onNext={() => go(3)} />
        )}
        {wizard?.step === 3 && (
          <ReviewStep
            onBack={() => go(2, flow.doctorId)}
            onSent={() => { setWizard(null); setStatusOpen(true); }}
          />
        )}
      </Modal>

      <Modal open={statusOpen} onClose={() => setStatusOpen(false)} label="Referral status" title={who.name + ' to ' + doctor.name}>
        <StatusView onClose={() => setStatusOpen(false)} />
      </Modal>
    </Page>
  );
}
