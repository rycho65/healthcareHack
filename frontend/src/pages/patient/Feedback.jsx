import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { Phone } from '../../components/Page.jsx';
import { Glyph } from '../../components/Logo.jsx';
import Avatar from '../../components/Avatar.jsx';
import Stars from '../../components/Stars.jsx';
import { apiGet, apiPost } from '../../lib/api.js';
import { nameParts, slotLabel } from '../../lib/format.js';

// After the visit, on the patient's phone. The follow-up text links here as
// /patient/feedback?r=<token>, the same token as the patient's booking link.
// One question, answered in stars (1 to 5; tapping a star twice makes it a
// half), and room for a comment: the two fields of the Feedback record in
// db.mjs. Sending it earns the patient first pick of times on their next
// referral, and the answers feed the ranking.
//
// Saved through POST /api/patient-link/<token>/feedback, which also updates
// the doctor's average rating. One answer per visit: the first one is kept.
//
// Feedback can only be saved once the specialist has approved the time, so
// until then the page waits and checks back every few seconds.
export default function Feedback() {
  const [params] = useSearchParams();
  const token = params.get('r');
  const [referral, setReferral] = useState(null);
  const [error, setError] = useState(token ? '' : 'Open this page from the link in your text message.');
  const [rating, setRating] = useState(null); // 1 to 5 in half stars, e.g. 3.5
  const [comments, setComments] = useState('');
  const [busy, setBusy] = useState(false);

  const path = '/patient-link/' + encodeURIComponent(token ?? '');
  const load = useCallback(() => apiGet(path).then(setReferral, (e) => setError(e.message)), [path]);

  useEffect(() => { if (token) load(); }, [token, load]);

  // Waiting on the specialist to approve: check back so the form appears.
  useEffect(() => {
    if (referral?.status !== 'picked') return;
    const timer = setInterval(load, 5000);
    return () => clearInterval(timer);
  }, [referral?.status, load]);

  if (!referral) {
    return (
      <Phone>
        <div className="flex items-center gap-2"><Glyph /><span className="wide font-bold">Relay</span></div>
        <p className="mt-10 text-center text-muted">{error || 'Loading…'}</p>
      </Phone>
    );
  }

  const { doctor, referringDoctor, patient, status, feedback } = referral;
  const who = nameParts(patient.name);
  const ready = rating !== null;

  const send = async (e) => {
    e.preventDefault();
    if (!ready || busy) return;
    setBusy(true);
    setError('');
    try {
      // The answer comes back with `feedback` filled in, which shows the thank-you.
      setReferral(await apiPost(path + '/feedback', { rating, comments: comments.trim() }));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Phone>
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2"><Glyph /><span className="wide font-bold">Relay</span></div>
        <span className="label">
          Visit with {doctor.name}{referral.slot ? ', ' + slotLabel(referral.slot.start, doctor.timezone) : ''}
        </span>
      </div>

      {status === 'sent' && (
        <p className="my-auto text-center text-muted">There is no visit to rate yet. Pick a time from the link in your first text.</p>
      )}

      {status === 'picked' && (
        <div className="my-auto text-center">
          <h1 className="wide text-h2 leading-[1.15] font-demi">Almost there, {who.first}.</h1>
          <div className="mt-3.5 flex items-center justify-center gap-2 font-medium text-accent-ink">
            <span className="size-2 animate-blink rounded-full bg-accent" />
            Waiting on {doctor.name} to confirm your visit
          </div>
          <p className="label mt-2">The feedback form opens here once it is confirmed.</p>
        </div>
      )}

      {status === 'approved' && !feedback && (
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

          {error && <p role="alert" className="mt-3 text-center text-small font-semibold text-accent-ink">{error}</p>}

          <div className="mt-auto pt-4">
            <button
              type="submit"
              disabled={!ready || busy}
              className={'h-[54px] w-full rounded-xl text-[16px] font-semibold ' + (ready ? 'bg-brand text-white' : 'cursor-default bg-[#dcdfe4] text-muted')}
            >
              {busy ? 'Sending…' : ready ? 'Send feedback' : 'Tap a star to rate'}
            </button>
            <div className="label mt-2 text-center">Goes to {referringDoctor.name} only. Never posted publicly.</div>
          </div>
        </form>
      )}

      {status === 'approved' && feedback && (
        <div className="my-auto text-center">
          <div className="mx-auto flex size-[88px] animate-pop items-center justify-center rounded-full bg-brand">
            <svg width="40" height="40" viewBox="0 0 40 40" fill="none" stroke="#fff" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M10 21l7 7 13-15" />
            </svg>
          </div>
          <h1 className="wide mt-[22px] mb-2 text-h2 leading-[1.15] font-demi">Thanks, {who.first}.</h1>
          <p className="mx-auto max-w-[300px] text-muted">
            You gave {doctor.name} {feedback.rating} {feedback.rating === 1 ? 'star' : 'stars'}. Priority booking is on for your
            next referral: you'll see open times a day before everyone else.
          </p>
          <div className="mx-auto mt-7 flex max-w-[310px] items-center gap-3 border-t border-[#dcdfe4] pt-[18px] text-left">
            <Avatar src={referringDoctor.portrait} size={44} />
            <div className="label">
              {referringDoctor.name} sees what you said. It also helps Relay pick the right specialist for the next patient like you.
            </div>
          </div>
        </div>
      )}
    </Phone>
  );
}
