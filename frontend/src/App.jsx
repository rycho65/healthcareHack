import { Navigate, Route, Routes } from 'react-router';
import Home from './pages/Home.jsx';
import Refer from './pages/Refer.jsx';
import Incoming from './pages/Incoming.jsx';
import PickTime from './pages/patient/PickTime.jsx';
import Feedback from './pages/patient/Feedback.jsx';

// Three doctor pages, linked from the top bar:
//   /           home, with a button to each of the other two
//   /refer      filter nearby doctors, refer a patient in a pop-up
//   /incoming   patients who picked a time, approve in a pop-up
//
// The /patient pages are phone sized, are not linked from the top bar, and
// will be sent to the patient as a link.
export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/refer" element={<Refer />} />
      <Route path="/incoming" element={<Incoming />} />

      <Route path="/patient" element={<PickTime />} />
      <Route path="/patient/feedback" element={<Feedback />} />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
