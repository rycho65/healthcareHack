import { NavLink } from 'react-router';
import Logo from './Logo.jsx';
import Avatar from './Avatar.jsx';
import { REFERRER } from '../data/mock.js';

const TABS = [
  { to: '/refer', label: 'Refer patients' },
  { to: '/incoming', label: 'Incoming patients' },
  { to: '/feedback', label: 'Feedback' },
];

const navClass = ({ isActive }) =>
  isActive ? 'border-b-2 border-brand pb-1 font-semibold text-ink hover:text-ink' : 'text-muted hover:text-ink';

// The top bar on every doctor page. The side blocks share the free space
// equally so the tabs sit in the true center.
export default function Header() {
  return (
    <header className="flex flex-wrap items-center justify-between gap-4 px-6 py-5 md:px-12">
      <Logo className="flex-1 basis-0" />
      <nav className="order-last flex w-full flex-wrap justify-center gap-x-9 gap-y-2 md:order-none md:w-auto">
        {TABS.map((t) => <NavLink key={t.to} to={t.to} className={navClass}>{t.label}</NavLink>)}
      </nav>
      <div className="flex flex-1 basis-0 items-center justify-end gap-3 text-right">
        <div>
          <div className="font-semibold">{REFERRER.name}</div>
          <div className="label">{REFERRER.specialty}</div>
        </div>
        <Avatar src={REFERRER.portrait} alt={REFERRER.name} />
      </div>
    </header>
  );
}
