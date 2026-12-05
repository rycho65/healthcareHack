import { Navigate, Route, Routes } from 'react-router';
import Home from './pages/Home.jsx';
import PatientForm from './pages/PatientForm.jsx';
import Specialists from './pages/Specialists.jsx';
import SpecialistDetail from './pages/SpecialistDetail.jsx';
import ReferralSheet from './pages/ReferralSheet.jsx';
import Status from './pages/Status.jsx';
import Schedule from './pages/specialist/Schedule.jsx';
import Approve from './pages/specialist/Approve.jsx';
import Texts from './pages/patient/Texts.jsx';
import PickTime from './pages/patient/PickTime.jsx';
import Feedback from './pages/patient/Feedback.jsx';

// Three audiences share one app for the demo:
//   /                the referring doctor
//   /specialist/...  the specialist
//   /patient/...     what the patient opens from the text message (phone sized)
export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/referral/patient" element={<PatientForm />} />
      <Route path="/referral/specialists" element={<Specialists />} />
      <Route path="/referral/specialists/:id" element={<SpecialistDetail />} />
      <Route path="/referral/review" element={<ReferralSheet />} />
      <Route path="/referral/status" element={<Status />} />

      <Route path="/specialist/schedule" element={<Schedule />} />
      <Route path="/specialist/referrals" element={<Approve />} />

      <Route path="/patient/texts" element={<Texts />} />
      <Route path="/patient/pick" element={<PickTime />} />
      <Route path="/patient/feedback" element={<Feedback />} />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
