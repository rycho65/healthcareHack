import { NavLink } from 'react-router';
import Logo from './Logo.jsx';
import Avatar from './Avatar.jsx';
import { REFERRER } from '../data/mock.js';

// The three pages of the app. The home page links to the other two as well.
const PAGES = [
  { to: '/', label: 'Home', end: true },
  { to: '/refer', label: 'Refer a patient' },
  { to: '/incoming', label: 'Incoming patients' },
];

const navClass = ({ isActive }) =>
  isActive ? 'border-b-2 border-brand pb-1 font-semibold text-ink hover:text-ink' : 'text-muted hover:text-ink';

// One header for every desktop page. `user` is who is signed in: the
// referring doctor by default, the specialist on the Incoming patients page.
// The side blocks share the free space equally so the menu sits in the center.
export default function AppHeader({ user = { name: REFERRER.name, role: REFERRER.specialty, portrait: REFERRER.portrait } }) {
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
          <div className="font-semibold">{user.name}</div>
          <div className="label">{user.role}</div>
        </div>
        <Avatar src={user.portrait} alt={user.name} />
      </div>
    </header>
  );
}
