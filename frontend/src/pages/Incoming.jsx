import { useCallback, useEffect, useState } from 'react';
import Page from '../components/Page.jsx';
import AppHeader from '../components/Headers.jsx';
import { Initials } from '../components/Avatar.jsx';
import Modal from '../components/Modal.jsx';
import ApproveView from '../components/referral/ApproveView.jsx';
import { apiGet, apiPost } from '../lib/api.js';
import { acuityLabel, isPressing, nameParts, slotLabel } from '../lib/format.js';
import { useSession } from '../state/session.jsx';

// How often the list checks for patients who just picked a time.
const REFRESH_MS = 5000;

// "Incoming patients": referrals to the signed-in doctor. A patient only shows
// up here once they have picked an appointment time (GET /api/incoming), and
// the list refreshes by itself so they pop up without reloading. Opening one
// shows a pop-up to approve the time or ask the patient for another.
export default function Incoming() {
  const { doctor } = useSession();
  const [referrals, setReferrals] = useState(null); // null while loading
  const [error, setError] = useState('');
  const [openId, setOpenId] = useState(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');

  const load = useCallback(
    () => apiGet('/incoming').then((list) => { setReferrals(list); setError(''); }, (e) => setError(e.message)),
    [],
  );

  useEffect(() => {
    load();
    const timer = setInterval(load, REFRESH_MS);
    return () => clearInterval(timer);
  }, [load]);

  const open = referrals?.find((r) => r.id === openId);
  const close = () => { setOpenId(null); setActionError(''); };

  const answer = async (action) => {
    setBusy(true);
    setActionError('');
    try {
      await apiPost('/incoming/' + openId + '/' + action);
      await load();
      // Asking for another time sends the patient back to picking, so they
      // leave this list; close the pop-up with them.
      if (action === 'another-time') close();
    } catch (e) {
      setActionError(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Page header={<AppHeader />}>
      <main className="flex w-full flex-col items-center px-6 pt-8 pb-10 md:px-12">
        <div className="w-full max-w-[1100px]">
          <div className="label">Referred to {doctor.name}</div>
          <h1 className="wide mt-1 text-h1 leading-[1.1] font-book">Incoming patients</h1>
        </div>

        <div className="sheet mt-6 w-full max-w-[1100px] overflow-hidden">
          <div className="label px-6 py-3">
            {referrals === null ? 'Loading…' : referrals.length === 0 ? 'No patients yet' : referrals.length + (referrals.length === 1 ? ' patient' : ' patients') + ' with a time picked'}
          </div>
          {error && <p className="border-t border-line-soft px-6 py-4 font-semibold text-accent-ink">{error}</p>}
          {referrals?.map((r) => {
            const approved = r.status === 'approved';
            return (
              <button
                key={r.id}
                type="button"
                onClick={() => setOpenId(r.id)}
                className="grid w-full grid-cols-[auto_1fr_auto] items-center gap-x-4 border-t border-line-soft px-6 py-3.5 text-left text-ink hover:bg-ground sm:grid-cols-[auto_minmax(160px,1fr)_minmax(160px,1.2fr)_minmax(200px,1.2fr)]"
              >
                <Initials text={nameParts(r.patient.name).initials} />
                <span className="min-w-0">
                  <span className="block font-semibold">{r.patient.name}</span>
                  <span className="label block">from {r.referringDoctor.name}{r.referringDoctor.clinic ? ', ' + r.referringDoctor.clinic : ''}</span>
                </span>
                <span className="label hidden truncate sm:block">
                  {/* The acuity the referring doctor rated comes first. */}
                  {r.acuity && <strong className={'font-semibold ' + (isPressing(r.acuity) ? 'text-accent-ink' : 'text-ink')}>{acuityLabel(r.acuity)}, </strong>}
                  {[r.reason, r.patient.insurance].filter(Boolean).join(', ')}
                </span>
                <span className={'text-right text-small ' + (approved ? 'text-brand' : 'font-semibold text-accent-ink')}>
                  {approved ? 'Booked for ' + slotLabel(r.slot.start, r.doctor.timezone) : 'Asked for ' + slotLabel(r.slot.start, r.doctor.timezone) + '. Waiting on you.'}
                </span>
              </button>
            );
          })}
          {referrals?.length === 0 && (
            <p className="border-t border-line-soft px-6 py-10 text-center text-muted">
              Patients referred to you show up here once they pick an appointment time.
            </p>
          )}
        </div>
      </main>

      {open && (
        <Modal title={'Incoming referral: ' + open.patient.name} onClose={close} width="max-w-[1000px]">
          <ApproveView
            referral={open}
            busy={busy}
            error={actionError}
            onApprove={() => answer('approve')}
            onAnotherTime={() => answer('another-time')}
            onClose={close}
          />
        </Modal>
      )}
    </Page>
  );
}
