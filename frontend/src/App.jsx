import { Navigate, Route, Routes } from 'react-router';
import Chat from './pages/Chat.jsx';
import Refer from './pages/Refer.jsx';
import Setup from './pages/Setup.jsx';
import PickTime from './pages/patient/PickTime.jsx';
import Specialist from './pages/Specialist.jsx';
import { useSession } from './state/session.jsx';

// Doctor pages need a profile; until then this shows the setup screen.
function SignedIn({ children }) {
  const { status } = useSession();
  if (status === 'loading') return null;
  return status === 'signedIn' ? children : <Setup />;
}

//   /          the chat assistant
//   /refer     browse doctors and refer by hand
//   /patient   what the patient opens from their text (no sign-in)
//   /specialist  the referred doctor's requests and calendar (no sign-in)
export default function App() {
  return (
    <Routes>
      <Route path="/" element={<SignedIn><Chat /></SignedIn>} />
      <Route path="/refer" element={<SignedIn><Refer /></SignedIn>} />
      <Route path="/patient" element={<PickTime />} />
      <Route path="/specialist" element={<Specialist />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
