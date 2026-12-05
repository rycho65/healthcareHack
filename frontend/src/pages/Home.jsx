import { Link } from 'react-router';
import Page from '../components/Page.jsx';
import AppHeader from '../components/Headers.jsx';
import { TODAY } from '../data/mock.js';
import { useSession } from '../state/session.jsx';

const CHOICES = [
  {
    to: '/refer',
    title: 'Refer a patient',
    text: 'Find a specialist who takes their plan, then text them a link to pick a time.',
  },
  {
    to: '/incoming',
    title: 'Incoming patients',
    text: 'See patients referred to you and approve the times they picked.',
  },
];

// The home page: a way into each of the other two pages, which the header
// menu also links to.
export default function Home() {
  const { doctor } = useSession();
  return (
    <Page header={<AppHeader />}>
      <main className="flex flex-1 flex-col items-center px-6 pt-10 pb-12 text-center md:px-12">
        <div className="label">{TODAY.label}</div>
        <h1 className="wide mt-1.5 mb-10 text-h1 leading-[1.1] font-book text-balance md:text-display">
          Good evening, {doctor.name}.
        </h1>

        <div className="grid w-full max-w-[880px] gap-6 sm:grid-cols-2">
          {CHOICES.map((c) => (
            <Link
              key={c.to}
              to={c.to}
              className="sheet group flex flex-col items-center px-8 py-10 text-ink hover:text-ink hover:shadow-[0_0_0_2px_var(--color-brand)]"
            >
              <span className="wide text-h2 leading-[1.15] font-demi group-hover:text-brand">{c.title}</span>
              <span className="mt-3 mb-6 text-muted text-balance">{c.text}</span>
              <span className="btn-primary mt-auto">{c.title}</span>
            </Link>
          ))}
        </div>
      </main>
    </Page>
  );
}
