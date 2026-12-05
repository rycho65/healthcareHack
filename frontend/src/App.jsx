import { Navigate, Route, Routes } from 'react-router';
import Home from './pages/Home.jsx';
import Chat from './pages/Chat.jsx';
import Browse from './pages/Browse.jsx';
import Incoming from './pages/Incoming.jsx';
import SignIn from './pages/SignIn.jsx';
import PickTime from './pages/patient/PickTime.jsx';
import Feedback from './pages/patient/Feedback.jsx';
import Landing from './pages/landing/Landing.jsx';
import { useSession } from './state/session.jsx';

// Doctor pages need a signed-in doctor; until then this shows the sign-in screen.
function SignedIn({ children }) {
  const { status } = useSession();
  if (status === 'loading') return null;
  return status === 'signedIn' ? children : <SignIn />;
}

// "/" is Home for a signed-in doctor. Anyone else first sees the landing
// slide ("Referrals with a pulse."), whose Sign in button opens /sign-in. If
// a saved sign-in could not be checked (server down), show the sign-in
// screen instead, since it explains the error.
function FirstPage() {
  const { status } = useSession();
  if (status === 'loading') return null;
  if (status === 'signedIn') return <Home />;
  return status === 'error' ? <SignIn /> : <Landing />;
}

// The sign-in page the landing slide links to. Already signed in: go Home.
function SignInPage() {
  const { status } = useSession();
  if (status === 'loading') return null;
  return status === 'signedIn' ? <Navigate to="/" replace /> : <SignIn />;
}

// The doctor pages, linked from the top bar:
//   /                home, with a button to referring and to Incoming
//                    (signed out: the landing slide)
//   /sign-in         the sign-in screen
//   /refer           the chat assistant: describe the need, it recommends
//                    three (doctor, time) options, Send texts the patient
//   /refer/browse    browse doctors and refer by hand
//   /incoming        patients who picked a time, approve in a pop-up
// /incoming?as=<doctor id> signs this tab in as that doctor first ("View as"
// on a sent referral).
//
// The /patient pages are phone sized, are not linked from the top bar, and
// will be sent to the patient as a link. They need no doctor sign-in.
export default function App() {
  return (
    <Routes>
      <Route path="/" element={<FirstPage />} />
      <Route path="/sign-in" element={<SignInPage />} />
      <Route path="/refer" element={<SignedIn><Chat /></SignedIn>} />
      <Route path="/refer/browse" element={<SignedIn><Browse /></SignedIn>} />
      <Route path="/incoming" element={<SignedIn><Incoming /></SignedIn>} />

      {/* The landing slide on its own, signed in or not, for presenting. */}
      <Route path="/welcome" element={<Landing />} />

      <Route path="/patient" element={<PickTime />} />
      <Route path="/patient/feedback" element={<Feedback />} />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
