import { Navigate, Route, Routes } from 'react-router';
import Home from './pages/Home.jsx';
import Refer from './pages/Refer.jsx';
import Incoming from './pages/Incoming.jsx';
import SignIn from './pages/SignIn.jsx';
import PickTime from './pages/patient/PickTime.jsx';
import Feedback from './pages/patient/Feedback.jsx';
import { useSession } from './state/session.jsx';

// Doctor pages need a signed-in doctor; until then this shows the sign-in screen.
function SignedIn({ children }) {
  const { status } = useSession();
  if (status === 'loading') return null;
  return status === 'signedIn' ? children : <SignIn />;
}

// Three doctor pages, linked from the top bar:
//   /           home, with a button to each of the other two
//   /refer      filter nearby doctors, refer a patient in a pop-up
//   /incoming   patients who picked a time, approve in a pop-up
//
// The /patient pages are phone sized, are not linked from the top bar, and
// will be sent to the patient as a link. They need no doctor sign-in.
export default function App() {
  return (
    <Routes>
      <Route path="/" element={<SignedIn><Home /></SignedIn>} />
      <Route path="/refer" element={<SignedIn><Refer /></SignedIn>} />
      <Route path="/incoming" element={<SignedIn><Incoming /></SignedIn>} />

      <Route path="/patient" element={<PickTime />} />
      <Route path="/patient/feedback" element={<Feedback />} />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
