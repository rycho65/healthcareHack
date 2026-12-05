import { Link } from 'react-router';
import { Phone } from '../../components/Page.jsx';
import { Glyph } from '../../components/Logo.jsx';
import { DAYS, REFERRER, TODAY } from '../../data/mock.js';
import { referralText } from '../../lib/referral.js';
import { useReferral } from '../../state/flow.jsx';

const IN = 'max-w-[290px] self-start rounded-[18px_18px_18px_5px] bg-[#e4e6ea] px-3.5 py-2.5 [&_a]:underline';
const STAMP = 'mt-3.5 mb-1.5 self-center text-small text-muted';

// Steps 5 and 8: the four texts the patient gets, start to finish.
// The backend would send these through an SMS provider.
export default function Texts() {
  const { patient, doctor, cover, slot } = useReferral();
  const day = DAYS[slot.day];
  const when = day.dow + ' ' + day.date + ' at ' + slot.time;

  return (
    <Phone className="!px-4 !pt-4 !pb-4">
      <div className="flex flex-col items-center border-b border-[#dcdfe4] pb-2.5">
        <span className="flex size-11 items-center justify-center rounded-full bg-white shadow-card"><Glyph /></span>
        <div className="mt-1 font-semibold">Relay</div>
        <div className="label">for {REFERRER.clinic}</div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col">
        <div className={STAMP + ' !mt-2.5'}>{TODAY.short}, 9:02 PM</div>
        <div className={IN}>
          {referralText(patient, doctor, cover)} <Link to="/patient/pick">relay.example/r/7Q2K</Link>
        </div>

        <div className={STAMP}>{TODAY.short}, 9:31 PM</div>
        <div className={IN}>You're confirmed with {doctor.name} on {when}, {doctor.address}. It's on your calendar.</div>
        <div className="mt-1 flex items-center gap-3 self-start rounded-[14px] bg-white py-2 pr-3.5 pl-2 shadow-card">
          <span className="flex size-11 flex-col items-center justify-center rounded-lg bg-tint leading-[1.1]">
            <span className="text-[11px] font-semibold text-brand">DEC</span>
            <span className="text-lead font-semibold">{day.date.split(' ')[1]}</span>
          </span>
          <span>
            <span className="block font-semibold">{doctor.name}, {doctor.specialty.toLowerCase()}</span>
            <span className="label block">{day.dow} {slot.time}, 40 min</span>
          </span>
        </div>

        <div className={STAMP}>{day.dayBefore}, 9:00 AM</div>
        <div className={IN}>Reminder: you see {doctor.name} tomorrow at {slot.time}. Reply C to confirm or R to reschedule.</div>
        <div className="mt-1.5 self-end rounded-[18px_18px_5px_18px] bg-brand px-4 py-2 text-white">C</div>

        <div className={STAMP}>{day.dow} {day.date}, after the visit</div>
        <div className={IN}>
          How did it go with {doctor.name}? Three taps, and you get first pick of times on your next referral:{' '}
          <Link to="/patient/feedback">relay.example/f/7Q2K</Link>
        </div>
      </div>

      <div className="mt-2.5 flex h-10 items-center rounded-full px-4 text-faint shadow-outline">Text message</div>
    </Phone>
  );
}
