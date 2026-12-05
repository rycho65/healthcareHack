import Page from '../components/Page.jsx';
import AppHeader from '../components/Headers.jsx';
import HomePage from './HomePage.jsx';
import { REFERRER } from '../data/mock.js';
import { useReferral } from '../state/flow.jsx';

// The home page: a greeting and a way into each of the other two pages, which
// the header menu also links to. The page itself is HomePage.jsx + HomePage.css.
export default function Home() {
  const { stage } = useReferral();
  // The same patient the Incoming patients page lists as "Waiting on you".
  const waiting = stage === 'picked' ? 1 : 0;

  return (
    <Page header={<AppHeader />}>
      <HomePage doctor={REFERRER} waiting={waiting} referTo="/refer" incomingTo="/incoming" />
    </Page>
  );
}
