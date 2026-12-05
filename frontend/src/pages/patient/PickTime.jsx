import { useState } from 'react';
import { Link } from 'react-router';
import { Phone } from '../../components/Page.jsx';
import { Glyph } from '../../components/Logo.jsx';
import Avatar from '../../components/Avatar.jsx';
import { DAYS, REFERRER } from '../../data/mock.js';
import { getSpecialty, slotLabel } from '../../lib/referral.js';
import { useReferral } from '../../state/flow.jsx';

function Row({ label, children, first = false, last = false }) {
  return (
    <div className={'flex justify-between gap-4 py-[9px] ' + (first ? '' : 'border-t border-[#dcdfe4] ') + (last ? 'border-b border-[#dcdfe4]' : '')}>
      <dt className="label">{label}</dt>
      <dd className="text-right font-medium">{children}</dd>
    </div>
  );
}

// Step 6, on the patient's phone: the link from the text opens this.
// The patient picks the time; the specialist then approves it.
export default function PickTime() {
  const { who, doctor, cover, slot, slotText, stage, update } = useReferral();
  const [sel, setSel] = useState(null);
  const plain = getSpecialty(doctor.specialty).plain;

  return (
    <Phone>
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2"><Glyph /><span className="wide font-bold">Relay</span></div>
        <span className="label">For {who.name}</span>
      </div>

      <div className="mt-[18px] flex flex-col items-center text-center">
        <div className="flex items-center">
          <Avatar src={REFERRER.portrait} size={44} className="shadow-[0_0_0_2px_#fff]" />
          <div className="h-0.5 w-14 bg-brand" />
          <Avatar src={doctor.portrait} size={72} className="shadow-[0_0_0_2px_#fff]" />
        </div>
        <div className="label mt-3">{REFERRER.name} {stage === 'approved' ? 'referred you to' : 'is referring you to'}</div>
        <h1 className="wide text-h2 leading-[1.15] font-demi">{doctor.name}</h1>
        <div className="label first-letter:uppercase">{plain} at {doctor.clinic}</div>
      </div>

      <dl className="mt-3.5 rounded-[14px] bg-white px-4 shadow-card">
        <Row label="Where" first>{doctor.address}</Row>
        <Row label="From home">{doctor.distance.home} miles, about {doctor.travelMin} min</Row>
        <Row label="Your plan">{cover.status === 'in' ? 'Covered, $' + doctor.copay + ' copay' : cover.status === 'prior' ? 'Covered once approved' : cover.status === 'out' ? 'Not in your network' : 'Check with your plan'}</Row>
      </dl>

      {(stage === 'draft' || stage === 'sent') && (
        <div className="mt-[18px] flex min-h-0 flex-1 flex-col">
          <h2 className="mb-1 text-center text-lead font-semibold">Pick a time that works for you</h2>
          {DAYS.map((d, i) => doctor.schedule[i].length > 0 && (
            <div key={d.date} className="flex items-center gap-3 border-t border-[#dcdfe4] py-2">
              <div className="w-[62px] flex-none">
                <div className="font-semibold">{d.dow}</div>
                <div className="label">{d.date}</div>
              </div>
              <div className="flex flex-wrap gap-2">
                {doctor.schedule[i].map((t) => {
                  const on = sel && sel.day === i && sel.time === t;
                  return (
                    <button
                      key={t}
                      type="button"
                      aria-pressed={!!on}
                      onClick={() => setSel({ day: i, time: t })}
                      className={'h-11 rounded-[10px] px-3 text-small font-semibold ' + (on ? 'bg-brand text-white' : 'bg-white shadow-outline')}
                    >
                      {t}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
          <button
            type="button"
            disabled={!sel}
            onClick={() => update({ stage: 'picked', slot: sel })}
            className={'mt-auto h-[54px] rounded-xl text-[16px] font-semibold ' + (sel ? 'bg-brand text-white' : 'cursor-default bg-[#dcdfe4] text-muted')}
          >
            {sel ? 'Ask for ' + slotLabel(sel) : 'Tap a time above'}
          </button>
        </div>
      )}

      {stage === 'picked' && (
        <div className="mt-7 flex flex-1 flex-col items-center text-center">
          <div className="label">You asked for</div>
          <div className="wide text-h2 leading-[1.2] font-demi">{slotText}</div>
          <div className="mt-3.5 flex items-center gap-2 font-medium text-accent-ink">
            <span className="size-2 animate-blink rounded-full bg-accent" />
            Waiting on {doctor.name} to approve
          </div>
          <button type="button" className="link mt-auto h-12" onClick={() => { setSel(null); update({ stage: 'sent', slot: null }); }}>
            Pick a different time
          </button>
          <Link to="/specialist/referrals" className="label flex h-9 items-center underline">
            Demo: open {doctor.name}'s screen to approve
          </Link>
        </div>
      )}

      {stage === 'approved' && (
        <div className="mt-6 flex flex-1 flex-col items-center text-center">
          <div className="font-semibold text-brand">You're booked</div>
          <div className="wide text-h2 leading-[1.2] font-demi">{slotText}</div>
          <dl className="mt-4 w-full text-left">
            <Row label="Calendar">Added for you</Row>
            <Row label="Reminder text">{DAYS[slot.day].dayBefore}, 9:00 AM</Row>
            <Row label="Confirmation" last>Sent to your phone</Row>
          </dl>
          <Link
            to="/patient/feedback"
            className="mt-auto flex h-[50px] w-full items-center justify-center rounded-xl font-semibold shadow-[0_0_0_1.5px_var(--color-brand)]"
          >
            After the visit: tell us how it went
          </Link>
        </div>
      )}
    </Phone>
  );
}
