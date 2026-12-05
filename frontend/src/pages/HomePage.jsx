import { Link } from 'react-router';
import './HomePage.css';

// THE HOME PAGE. A greeting with the date, and two boxes: refer a patient,
// or see the incoming patients. Each box is one link; click anywhere on it.
//
// This file and HomePage.css are self-contained, so they drop into any React
// app that uses react-router. Render it right under the app's header:
//
//   <HomePage
//     doctor={{ name: 'Dr FeeFee', portrait: '/feefee.svg' }}   portrait is optional
//     waiting={2}                  patients who picked a time and wait on this doctor
//     referTo="/refer"             where the first box goes
//     incomingTo="/incoming"       where the second box goes
//   />

const DESCRIPTION = {
  refer: 'Find the right specialist and text your patient a link to book.',
  incoming: 'Patients referred to you who have picked a time.',
};

function today() {
  const now = new Date();
  const hour = now.getHours();
  return {
    date: now.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' }), // "Saturday, December 5"
    hello: hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening',
  };
}

// "Dr Anika Rao" -> "AR"
function initials(name = '') {
  const words = name.replace(/^Dr\.?\s+/i, '').trim().split(/\s+/).filter(Boolean);
  return words.length ? (words[0][0] + (words.length > 1 ? words[words.length - 1][0] : '')).toUpperCase() : '';
}

function Box({ kind, to, title, children }) {
  return (
    <Link to={to} className={'rh-box rh-box--' + kind}>
      <span className="rh-shape" aria-hidden="true" />
      <span className="rh-ripple" aria-hidden="true" />
      <h2 className="rh-title">{title}</h2>
      <p className="rh-desc">{DESCRIPTION[kind]}</p>
      {children}
      <span className="rh-go" aria-hidden="true">
        <span className="rh-line">
          <span className="rh-line-fill" />
          <span className="rh-token" />
        </span>
        <span className="rh-arrow">
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4 12h16M13.5 5.5L20 12l-6.5 6.5" />
          </svg>
        </span>
      </span>
    </Link>
  );
}

export default function HomePage({ doctor, waiting = 0, referTo = '/refer', incomingTo = '/incoming' }) {
  const { date, hello } = today();
  return (
    <main className="rh">
      <div className="rh-relay" aria-hidden="true">
        <span className="rh-relay-fill" />
        <span className="rh-relay-token" />
      </div>

      <div className="rh-band">
        <div className="rh-wrap">
          <div>
            <div className="rh-date">{date}</div>
            <h1 className="rh-hello">{hello}, {doctor.name}.</h1>
          </div>
          {doctor.portrait ? (
            <img className="rh-portrait" src={doctor.portrait} alt="" />
          ) : (
            <span className="rh-portrait" aria-hidden="true">{initials(doctor.name)}</span>
          )}
        </div>
      </div>

      <div className="rh-wrap rh-boxes">
        <Box kind="refer" to={referTo} title="Refer a patient" />
        <Box kind="incoming" to={incomingTo} title={<>Incoming<br />patients</>}>
          {waiting > 0 && (
            <span className="rh-count">
              <b>{waiting}</b>
              waiting on you
            </span>
          )}
        </Box>
      </div>
    </main>
  );
}
