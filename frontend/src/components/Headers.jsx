import { NavLink } from 'react-router';
import Logo from './Logo.jsx';
import { Initials } from './Avatar.jsx';
import { nameParts } from '../lib/format.js';
import { useSession } from '../state/session.jsx';

const PAGES = [
  { to: '/', label: 'Assistant', end: true },
  { to: '/refer', label: 'Browse doctors' },
];

const navClass = ({ isActive }) =>
  isActive ? 'border-b-2 border-brand pb-1 font-semibold text-ink hover:text-ink' : 'text-muted hover:text-ink';

// One header for every desktop page. The side blocks share the free space
// equally so the menu sits in the center.
export default function AppHeader() {
  const { doctor, signOut } = useSession();
  return (
    <header className="flex flex-wrap items-center justify-between gap-4 px-6 py-4 md:px-12">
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
            {doctor.specialty}
            <button type="button" className="link ml-2" onClick={signOut}>Switch</button>
          </div>
        </div>
        <Initials text={nameParts(doctor.name.replace(/^Dr\.?\s+/i, '')).initials} size={40} />
      </div>
    </header>
  );
}
