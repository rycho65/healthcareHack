/*
  FILE DESCRIPTION
  The opening slide for the live demo, at /welcome. It speaks to doctors and
  practices, the people who would use Relay.

  It opens on Ray sitting on a heartbeat line with the headline. A few
  seconds later the same page unfolds into what we say before the demo: two
  numbers on the problem with their reference, and Relay's three promises.
  The button, "Sign in" (or Enter), then opens the sign-in page.

  It is the first page a signed-out visitor sees at "/" (see App.jsx), and
  it is always at /welcome, even when signed in, for presenting.

  Keys for the presenter:
    Space or Down   unfold now, without waiting
    Enter           open the sign-in page
    R               play the slide again from the start
  /welcome?hold keeps the opening view until Space is pressed.

  All the wording is in the constants at the top of this file, so it can be
  changed without touching the layout. Every size on the slide is in em, and
  one em is 1% of a 16:9 frame, so the slide looks the same on a laptop and
  on a projector.

  FUNCTION DICTIONARY
  Landing   remounts the slide when R is pressed.
  Slide     the slide itself. `more` is false for the opening view and true
            once it has unfolded.

  REFERENCE for the two numbers
    Erfani P, et al. Gaps in the Outpatient Referral Cascade for Patients
    With Medicaid. JAMA Netw Open. 2025;8(10):e2537047. Published October 9,
    2025. Of 247,187 referrals to 39 specialty clinics, 69.2% were scheduled
    and 54.1% were completed, so 30.8% were never scheduled and 45.9% never
    ended in a completed visit.
*/
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import RayMark from '../../components/RayMark.jsx';
import { EnterButton, Mark, PulseLine } from './shared.jsx';
import './Landing.css';

// How long the opening view holds before the slide unfolds by itself.
const OPENING_MS = 3600;

const HEADLINE = 'Referrals with a pulse.';

// The problem today: a number and what it counts. Both numbers come from the
// one study named in SOURCE (full reference in the header above).
const TODAY = [
  ['31%', ['of specialist referrals', 'are never scheduled']],
  ['46%', ['never end in', 'a completed visit']],
];
const SOURCE = 'Erfani et al., JAMA Network Open, October 2025. 247,187 referrals.';

// Each line finishes the sentence "With Relay, your patients ...", with a few
// words on how.
const PROMISES = [
  ['get the care they need', 'matched on urgency, distance and wait'],
  ['never run out of options', 'new times sent automatically'],
  ['show up for the visit', 'they pick the time, by text'],
];

function Slide({ hold, onReplay }) {
  const [more, setMore] = useState(false);

  useEffect(() => {
    if (hold) return undefined;
    const t = setTimeout(() => setMore(true), OPENING_MS);
    return () => clearTimeout(t);
  }, [hold]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === ' ' || e.key === 'ArrowDown') { e.preventDefault(); setMore(true); }
      if (e.key === 'r' || e.key === 'R') onReplay();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onReplay]);

  return (
    <div className={'lp-stage ' + (more ? 'more' : '')} onClick={() => setMore(true)}>
      <header className="lp-top">
        <Mark />
      </header>

      <main className="lp-main">
        <div className="lp-line">
          <PulseLine>
            <span className="lp-pop lp-ray"><RayMark size={210} /></span>
          </PulseLine>
        </div>

        <h1 className="lp-h1 lp-rise lp-d2">{HEADLINE}</h1>
        <p className="lp-lead lp-rise lp-d3">Meet <b>Ray</b>, the AI referral assistant for your practice.</p>

        <div className="lp-more">
          <div className="lp-more-in">
            <div className="lp-today">
              {TODAY.map(([number, counts]) => (
                <p className="lp-stat" key={number}>
                  <b>{number}</b>
                  <span>{counts[0]}<br />{counts[1]}</span>
                </p>
              ))}
            </div>
            <p className="lp-cite">{SOURCE}</p>

            <h2 className="lp-with">With <b>Relay</b>, your patients</h2>
            <div className="lp-rail" aria-hidden="true"><span className="lp-rail-line"><i /></span><b /><b /><b /></div>
            <ol className="lp-promises">
              {PROMISES.map(([promise, how], i) => (
                <li key={promise} style={{ '--i': i }}><b>{promise}</b><span>{how}</span></li>
              ))}
            </ol>

            <EnterButton />
          </div>
        </div>
      </main>
    </div>
  );
}

export default function Landing() {
  const [params] = useSearchParams();
  const [run, setRun] = useState(0);
  return <Slide key={run} hold={params.has('hold')} onReplay={() => setRun((k) => k + 1)} />;
}
