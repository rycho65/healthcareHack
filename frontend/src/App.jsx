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

// The doctor pages, linked from the top bar:
//   /                home, with a button to referring and to Incoming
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
      <Route path="/" element={<SignedIn><Home /></SignedIn>} />
      <Route path="/refer" element={<SignedIn><Chat /></SignedIn>} />
      <Route path="/refer/browse" element={<SignedIn><Browse /></SignedIn>} />
      <Route path="/incoming" element={<SignedIn><Incoming /></SignedIn>} />

      {/* Opening slide for the live demo. Its button opens "/". */}
      <Route path="/welcome" element={<Landing />} />

      <Route path="/patient" element={<PickTime />} />
      <Route path="/patient/feedback" element={<Feedback />} />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
