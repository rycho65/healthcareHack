import { useEffect, useState } from 'react';
import Page from '../components/Page.jsx';
import AppHeader from '../components/Headers.jsx';
import HomePage from './HomePage.jsx';
import { apiGet } from '../lib/api.js';
import { useSession } from '../state/session.jsx';

// How often the count of waiting patients is checked, the same as the
// Incoming patients page.
const REFRESH_MS = 5000;

// The home page: a greeting and a way into each of the other two pages, which
// the header menu also links to. The page itself is HomePage.jsx + HomePage.css.
export default function Home() {
  const { doctor } = useSession();
  // Patients referred to this doctor who picked a time and wait on an answer:
  // the ones the Incoming patients page lists as "Waiting on you".
  const [waiting, setWaiting] = useState(0);

  useEffect(() => {
    let stopped = false;
    const load = () =>
      apiGet('/incoming').then(
        (list) => { if (!stopped) setWaiting(list.filter((r) => r.status === 'picked').length); },
        () => {}, // the home page still works when the count cannot be read
      );
    load();
    const timer = setInterval(load, REFRESH_MS);
    return () => { stopped = true; clearInterval(timer); };
  }, [doctor.id]);

  return (
    <Page header={<AppHeader />}>
      <HomePage doctor={doctor} waiting={waiting} referTo="/refer" incomingTo="/incoming" />
    </Page>
  );
}
