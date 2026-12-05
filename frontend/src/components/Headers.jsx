import { NavLink } from 'react-router';
import Logo from './Logo.jsx';
import Avatar from './Avatar.jsx';
import { useSession } from '../state/session.jsx';

// The pages of the app. The home page links to referring and Incoming as well.
const PAGES = [
  { to: '/', label: 'Home', end: true },
  { to: '/refer', label: 'Refer a patient', end: true },
  { to: '/refer/browse', label: 'Browse doctors' },
  { to: '/incoming', label: 'Incoming patients' },
];

const navClass = ({ isActive }) =>
  isActive ? 'border-b-2 border-brand pb-1 font-semibold text-ink hover:text-ink' : 'text-muted hover:text-ink';

// One header for every desktop page, showing the doctor this tab is signed in
// as, with a way to switch. The side blocks share the free space equally so
// the menu sits in the center.
export default function AppHeader() {
  const { doctor, signOut } = useSession();
  return (
    <header className="flex flex-wrap items-center justify-between gap-4 px-6 py-5 md:px-12">
      <Logo className="flex-1 basis-0" />
      <nav className="order-last flex w-full flex-wrap justify-center gap-x-9 gap-y-2 md:order-none md:w-auto">
        {PAGES.map((p) => (
          <NavLink key={p.to} to={p.to} end={p.end} className={navClass}>{p.label}</NavLink>
        ))}
      </nav>
      <div className="flex flex-1 basis-0 items-center justify-end gap-3 text-right">
        <div>
          <div className="font-semibold">{doctor.name}</div>
          <div className="label">
            {[doctor.label, doctor.specialty].filter(Boolean).join(', ')}
            <button type="button" className="link ml-2" onClick={signOut}>Switch</button>
          </div>
        </div>
        <Avatar src={doctor.portrait} alt={doctor.name} />
      </div>
    </header>
  );
}
