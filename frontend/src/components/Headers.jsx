import { Link, NavLink } from 'react-router';
import Logo from './Logo.jsx';
import Avatar from './Avatar.jsx';
import { REFERRER } from '../data/mock.js';

const STEPS = [
  { to: '/referral/patient', label: 'Patient' },
  { to: '/referral/specialists', label: 'Specialists' },
  { to: '/referral/review', label: 'Referral' },
  { to: '/referral/status', label: 'Status' },
];

// Header for the four referral steps. The side blocks share the free space
// equally so the step list sits in the true center.
export function ReferralHeader({ step, exitLabel = 'Cancel' }) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-4 px-6 py-5 md:px-12">
      <Logo className="flex-1 basis-0" />
      <ol className="order-last flex w-full flex-wrap justify-center gap-x-9 gap-y-2 md:order-none md:w-auto">
        {STEPS.map((s, i) => {
          const n = i + 1;
          const active = n === step;
          return (
            <li key={s.to}>
              <Link
                to={s.to}
                aria-current={active ? 'step' : undefined}
                className={
                  active
                    ? 'border-b-2 border-brand pb-1 font-semibold text-ink hover:text-ink'
                    : n < step
                      ? ''
                      : 'text-muted hover:text-ink'
                }
              >
                <span className={'mr-2 ' + (active ? 'text-brand' : '')}>{n}</span>
                {s.label}
              </Link>
            </li>
          );
        })}
      </ol>
      <div className="flex flex-1 basis-0 items-center justify-end gap-4">
        <Link to="/" className="text-muted hover:text-ink">{exitLabel}</Link>
        <Avatar src={REFERRER.portrait} alt={REFERRER.name} />
      </div>
    </header>
  );
}

const navClass = ({ isActive }) =>
  isActive ? 'border-b-2 border-brand pb-1 font-semibold text-ink hover:text-ink' : 'text-muted hover:text-ink';

export function HomeHeader() {
  return (
    <header className="flex flex-wrap items-center justify-between gap-4 px-6 py-5 md:px-12">
      <Logo className="flex-1 basis-0" />
      <nav className="order-last flex w-full flex-wrap justify-center gap-x-9 gap-y-2 md:order-none md:w-auto">
        <NavLink to="/" end className={navClass}>Today</NavLink>
        <span className="text-muted">Referrals</span>
        <span className="text-muted">Patients</span>
        <span className="text-muted">Feedback</span>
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

export function SpecialistHeader({ doctor }) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-4 px-6 py-5 md:px-12">
      <Logo className="flex-1 basis-0" />
      <nav className="order-last flex w-full flex-wrap justify-center gap-x-9 gap-y-2 md:order-none md:w-auto">
        <NavLink to="/specialist/schedule" className={navClass}>Schedule</NavLink>
        <NavLink to="/specialist/referrals" className={navClass}>Incoming referrals</NavLink>
        <span className="text-muted">Feedback</span>
      </nav>
      <div className="flex flex-1 basis-0 items-center justify-end gap-3 text-right">
        <div>
          <div className="font-semibold">{doctor.name}</div>
          <div className="label">{doctor.specialty}</div>
        </div>
        <Avatar src={doctor.portrait} alt={doctor.name} />
      </div>
    </header>
  );
}
