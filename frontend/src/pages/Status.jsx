import { Link } from 'react-router';
import Page from '../components/Page.jsx';
import { ReferralHeader } from '../components/Headers.jsx';
import ReferralLine from '../components/ReferralLine.jsx';
import { DAYS, REFERRAL_NO, REFERRER } from '../data/mock.js';
import { useReferral } from '../state/flow.jsx';

// Steps 5 to 8, as the referring doctor sees them: text sent, the patient
// picks a time, the specialist approves it, confirmation and reminder go out.
export default function Status() {
  const { who, doctor, slot, slotText, stage, update } = useReferral();

  const n = stage === 'approved' ? 2 : stage === 'picked' ? 1 : 0;
  const day = DAYS[slot.day];
  const now = [1, 2, 4][n]; // index of the step in progress
  const steps = [
    ['Text sent', '9:02 PM'],
    [who.first + ' picks a time', n ? slotText : ''],
    [doctor.name + ' approves', ''],
    ['Confirmation text', ''],
    ['Reminder text', n ? day.dayBefore : ''],
    ['Visit and feedback', ''],
  ];
  const headline = [
    'Text sent. ' + who.first + ' is picking a time.',
    who.first + ' picked ' + day.long + ' at ' + slot.time + '.',
    'Booked. ' + who.first + ' sees ' + doctor.name + ' on ' + day.long + '.',
  ][n];
  const again = () => update({ stage: 'sent', slot: null });

  return (
    <Page header={<ReferralHeader step={4} exitLabel="Done" />}>
      <main className="flex w-full flex-col items-center px-6 pt-9 pb-6 text-center md:px-12">
        <div className="label">Referral {REFERRAL_NO}</div>
        <h1 className="wide mt-1.5 mb-2.5 text-h1 leading-[1.1] font-book text-balance md:text-display">{headline}</h1>

        <ReferralLine
          left={{ src: REFERRER.portrait, name: REFERRER.name }}
          right={{ src: doctor.portrait, name: doctor.name, note: ['', 'approving ' + slotText, slotText][n] }}
          patient={{
            initials: who.initials,
            name: who.name,
            status: ['picking a time', 'waiting on ' + doctor.name, 'booked'][n],
            tone: n === 2 ? 'done' : 'waiting',
          }}
          progress={[0.3, 0.7, 0.9][n]}
          complete={n === 2}
        />

        <ol className="mt-6 grid w-full max-w-[1120px] grid-cols-[repeat(auto-fit,minmax(min(140px,100%),1fr))] border-t border-[#c9cdd3]">
          {steps.map(([title, note], k) => (
            <li key={title} className="px-2.5">
              <span
                className={
                  '-mt-1.5 mx-auto mb-3.5 block size-[11px] rounded-full ' +
                  (k < now
                    ? 'bg-brand'
                    : k === now
                      ? 'bg-accent shadow-[0_0_0_4px_rgb(232_89_12/0.2)]'
                      : 'border-[1.5px] border-faint bg-ground')
                }
              />
              <div className={'font-semibold ' + (k > now ? 'text-muted' : 'text-ink')}>{title}</div>
              <div className="label">{note}</div>
            </li>
          ))}
        </ol>

        {/* Demo shortcuts to the other two people's screens. */}
        <div className="mt-9 flex min-h-12 flex-wrap items-center justify-center gap-7">
          {n === 0 && <Link className="btn-ghost" to="/patient/pick">Demo: open {who.first}'s phone to pick a time</Link>}
          {n === 1 && (
            <>
              <Link className="btn-ghost" to="/specialist/referrals">Demo: open {doctor.name}'s screen to approve</Link>
              <button type="button" className="link" onClick={again}>Ask {who.first} for another time</button>
            </>
          )}
          {n === 2 && (
            <>
              <Link className="btn-ghost" to="/patient/texts">See the texts {who.first} gets</Link>
              <Link to="/" className="font-medium">Back to today</Link>
              <button type="button" className="link" onClick={again}>Run it again</button>
            </>
          )}
        </div>
      </main>
    </Page>
  );
}
