import { useState } from 'react';
import { Phone } from '../../components/Page.jsx';
import { Glyph } from '../../components/Logo.jsx';
import Avatar from '../../components/Avatar.jsx';
import Stars from '../../components/Stars.jsx';
import { DAYS, REFERRER } from '../../data/mock.js';
import { useReferral } from '../../state/flow.jsx';

function Options({ options, value, onChange, cols }) {
  return (
    <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          aria-label={o.aria}
          onClick={() => onChange(o.value)}
          className={'h-12 rounded-[10px] text-small font-semibold ' + (value === o.value ? 'bg-brand text-white' : 'bg-white shadow-outline')}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

// After the visit. Three quick answers; finishing earns the patient first
// pick of times on their next referral, and the answers feed the ranking.
export default function Feedback() {
  const { who, doctor, slot } = useReferral();
  const [onTime, setOnTime] = useState(null);
  const [experience, setExperience] = useState(null); // 1 to 5
  const [goBack, setGoBack] = useState(null); // 0.5 to 5 in half steps
  const [note, setNote] = useState('');
  const [sent, setSent] = useState(false);

  const answered = [onTime, experience, goBack].filter((v) => v !== null).length;
  const ready = answered === 3;

  const send = () => {
    if (!ready) return;
    // With a backend: POST { doctorId: doctor.id, onTime, experience, goBack, note } here.
    setSent(true);
  };
  const reset = () => {
    setOnTime(null); setExperience(null); setGoBack(null); setNote(''); setSent(false);
  };

  return (
    <Phone>
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2"><Glyph /><span className="wide font-bold">Relay</span></div>
        <span className="label">Visit with {doctor.name}, {DAYS[slot.day].date}</span>
      </div>

      {!sent && (
        <>
          <h1 className="wide mt-[22px] text-h2 leading-[1.15] font-demi">How did it go, {who.first}?</h1>

          <div className="mt-3.5 rounded-[14px] bg-white px-4 py-3.5 shadow-card">
            <div className="flex gap-1.5" role="img" aria-label={answered + ' of 3 answered'}>
              {[0, 1, 2].map((k) => <span key={k} className={'h-1.5 flex-1 rounded-full ' + (k < answered ? 'bg-accent' : 'bg-[#dcdfe4]')} />)}
            </div>
            <div className="label mt-2.5">
              <strong className="font-semibold text-ink">{ready ? 'All set.' : 3 - answered + (answered === 2 ? ' tap to go.' : ' taps to go.')}</strong>{' '}
              {ready ? 'Send it to switch on priority booking.' : 'Finish and you get first pick of appointment times on your next referral.'}
            </div>
          </div>

          <div className="mt-5">
            <p className="mb-2 font-semibold">Were you seen on time?</p>
            <Options
              cols={3}
              value={onTime}
              onChange={setOnTime}
              options={[{ value: 'on-time', label: 'On time' }, { value: 'short-wait', label: 'Short wait' }, { value: 'long-wait', label: 'Long wait' }]}
            />
          </div>

          <div className="mt-[18px]">
            <p className="mb-2 font-semibold">How was your experience with {doctor.name}?</p>
            <Options
              cols={5}
              value={experience}
              onChange={setExperience}
              options={[1, 2, 3, 4, 5].map((n) => ({ value: n, label: String(n), aria: n + ' of 5' }))}
            />
            <div className="label mt-1 flex justify-between"><span>Poor</span><span>Excellent</span></div>
          </div>

          <div className="mt-[18px]">
            <p className="mb-2 font-semibold">Would you go back?</p>
            <Stars value={goBack} onChange={setGoBack} label="Would you go back" />
            <div className="label mt-1">Tap a star again for a half.</div>
          </div>

          <div className="mt-[18px]">
            <label className="mb-2 block font-semibold" htmlFor="note">
              Anything {REFERRER.name} should know? <span className="font-normal text-muted">Optional</span>
            </label>
            <textarea
              id="note"
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="The front desk, the wait, the plan you left with"
              className="block w-full resize-none rounded-[10px] border-0 bg-white px-3 py-2.5 shadow-card placeholder:text-faint"
            />
          </div>

          <div className="mt-auto pt-4">
            <button
              type="button"
              onClick={send}
              disabled={!ready}
              className={'h-[54px] w-full rounded-xl text-[16px] font-semibold ' + (ready ? 'bg-brand text-white' : 'cursor-default bg-[#dcdfe4] text-muted')}
            >
              Send feedback
            </button>
            <div className="label mt-2 text-center">Goes to {REFERRER.name} only. Never posted publicly.</div>
          </div>
        </>
      )}

      {sent && (
        <div className="my-auto text-center">
          <div className="mx-auto flex size-[88px] animate-pop items-center justify-center rounded-full bg-brand">
            <svg width="40" height="40" viewBox="0 0 40 40" fill="none" stroke="#fff" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M10 21l7 7 13-15" />
            </svg>
          </div>
          <h1 className="wide mt-[22px] mb-2 text-h2 leading-[1.15] font-demi">Thanks, {who.first}.</h1>
          <p className="mx-auto max-w-[300px] text-muted">
            Priority booking is on for your next referral. You'll see open times a day before everyone else.
          </p>
          <div className="mx-auto mt-7 flex max-w-[310px] items-center gap-3 border-t border-[#dcdfe4] pt-[18px] text-left">
            <Avatar src={REFERRER.portrait} size={44} />
            <div className="label">
              {REFERRER.name} sees what you said. It also helps Relay pick the right specialist for the next patient like you.
            </div>
          </div>
          <button type="button" onClick={reset} className="link mt-7 h-11 px-4 !font-semibold">Start over</button>
        </div>
      )}
    </Phone>
  );
}
