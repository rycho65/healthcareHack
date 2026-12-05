import Page from '../components/Page.jsx';
import Header from '../components/Headers.jsx';
import { REFERRER, TODAY } from '../data/mock.js';

export default function Home() {
  return (
    <Page header={<Header />}>
      <main className="flex w-full flex-1 flex-col items-center justify-center px-6 py-8 text-center md:px-12">
        <div className="label">{TODAY.label}</div>
        <h1 className="wide mt-1.5 text-h1 leading-[1.1] font-book text-balance md:text-display">
          Good evening, {REFERRER.name}.
        </h1>
      </main>
    </Page>
  );
}
