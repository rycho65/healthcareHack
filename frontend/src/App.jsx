import { Navigate, Route, Routes } from 'react-router';
import Home from './pages/Home.jsx';
import Refer from './pages/Refer.jsx';
import Incoming from './pages/Incoming.jsx';
import PickTime from './pages/patient/PickTime.jsx';
import Feedback from './pages/patient/Feedback.jsx';

// Three pages, reachable from the header menu:
//   /           home, with a button to each of the other two
//   /refer      the referring doctor: referrals sent, New referral pop-up
//   /incoming   the specialist: patients referred to them, approve pop-up
//
// Two phone-sized pages sit outside the menu. Patients open them from the
// links in their texts.
//   /patient/pick       pick an appointment time
//   /patient/feedback   say how the visit went
export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/refer" element={<Refer />} />
      <Route path="/incoming" element={<Incoming />} />

      <Route path="/patient/pick" element={<PickTime />} />
      <Route path="/patient/feedback" element={<Feedback />} />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
