import { Link } from 'react-router';

export function Glyph({ className = '' }) {
  return (
    <svg width="34" height="14" viewBox="0 0 34 14" aria-hidden="true" className={className}>
      <line x1="8" y1="7" x2="26" y2="7" stroke="#15181D" strokeWidth="1.5" />
      <circle cx="5" cy="7" r="4.5" fill="#1B4DE4" />
      <circle cx="29" cy="7" r="3.75" fill="none" stroke="#15181D" strokeWidth="1.5" />
    </svg>
  );
}

export default function Logo({ to = '/', className = '' }) {
  return (
    <Link to={to} className={'flex items-center gap-2.5 text-ink hover:text-ink ' + className}>
      <Glyph />
      <span className="wide text-lead font-bold">Relay</span>
    </Link>
  );
}
