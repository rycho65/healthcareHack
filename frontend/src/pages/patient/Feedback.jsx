import { useState } from 'react';
import { Phone } from '../../components/Page.jsx';
import { Glyph } from '../../components/Logo.jsx';
import Avatar from '../../components/Avatar.jsx';
import Stars from '../../components/Stars.jsx';
import { DAYS, REFERRER } from '../../data/mock.js';
import { useReferral } from '../../state/flow.jsx';

// After the visit, on the patient's phone. One question, answered in stars
// (1 to 5; tapping a star twice makes it a half), and room for a comment. Sending it earns the patient first pick
// of times on their next referral, and the answers feed the ranking.
//
// The answer is kept as flow.feedback = { rating, comments }, the same two
// fields the Feedback record has in db.mjs on the backend.
export default function Feedback() {
  const { flow, who, doctor, slot, update } = useReferral();
  const [rating, setRating] = useState(null); // 1 to 5 in half stars, e.g. 3.5
  const [comments, setComments] = useState('');

  const sent = Boolean(flow.feedback);
  const ready = rating !== null;

  const send = (e) => {
    e.preventDefault();
    if (!ready) return;
    // With a backend: api('/feedback', { body: { appointmentId, rating, comments } }).
    update({ feedback: { rating, comments: comments.trim() } });
  };
  const reset = () => {
    setRating(null); setComments('');
    update({ feedback: null });
  };

  return (
    <Phone>
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2"><Glyph /><span className="wide font-bold">Relay</span></div>
        <span className="label">Visit with {doctor.name}, {DAYS[slot.day].date}</span>
      </div>

      {!sent && (
        <form onSubmit={send} className="flex flex-1 flex-col">
          <h1 className="wide mt-[22px] text-h2 leading-[1.15] font-demi">How did it go, {who.first}?</h1>
          <p className="label mt-2">Send this and you get first pick of appointment times on your next referral.</p>

          <div className="mt-7">
            <p className="mb-2 font-semibold">How was your experience with {doctor.name}?</p>
            <Stars value={rating} onChange={setRating} min={1} label={'Your experience with ' + doctor.name} />
            <div className="label mt-1">Tap a star again for a half.</div>
          </div>

          <div className="mt-7">
            <label className="mb-2 block font-semibold" htmlFor="comments">
              Additional comments <span className="font-normal text-muted">Optional</span>
            </label>
            <textarea
              id="comments"
              rows={5}
              maxLength={2000}
              value={comments}
              onChange={(e) => setComments(e.target.value)}
              placeholder="The front desk, the wait, the plan you left with"
              className="block w-full resize-none rounded-[10px] border-0 bg-white px-3 py-2.5 shadow-card placeholder:text-faint"
            />
          </div>

          <div className="mt-auto pt-4">
            <button
              type="submit"
              disabled={!ready}
              className={'h-[54px] w-full rounded-xl text-[16px] font-semibold ' + (ready ? 'bg-brand text-white' : 'cursor-default bg-[#dcdfe4] text-muted')}
            >
              {ready ? 'Send feedback' : 'Tap a star to rate'}
            </button>
            <div className="label mt-2 text-center">Goes to {REFERRER.name} only. Never posted publicly.</div>
          </div>
        </form>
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
