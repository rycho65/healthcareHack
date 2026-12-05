import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import Page from '../components/Page.jsx';
import { HomeHeader } from '../components/Headers.jsx';
import Avatar, { Initials } from '../components/Avatar.jsx';
import { IN_MOTION, LATEST_FEEDBACK, PATIENTS, REFERRER, TODAY } from '../data/mock.js';
import { getDoctor, person } from '../lib/referral.js';
import { useFlow } from '../state/flow.jsx';

const TONE = { waiting: 'text-accent-ink', booked: 'text-brand', done: 'text-ink' };
// Where each in-motion referral sits in the diagram (top of its row, in px).
const ROWS = [26, 138, 250];

export default function Home() {
  const { start } = useFlow();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');

  const begin = (patient) => {
    start(patient);
    navigate('/referral/patient');
  };

  // Typing a known name and pressing Enter picks that patient.
  const onSearch = (e) => {
    e.preventDefault();
    const q = query.trim().toLowerCase();
    begin(q ? PATIENTS.find((p) => p.name.toLowerCase().includes(q)) : undefined);
  };

  return (
    <Page header={<HomeHeader />}>
      <section className="flex flex-col items-center px-6 py-8 text-center md:px-12">
        <div className="label">{TODAY.label}</div>
        <h1 className="wide mt-1.5 mb-7 text-h1 leading-[1.1] font-book text-balance md:text-display">
          Good evening, {REFERRER.name}.
        </h1>

        <form onSubmit={onSearch} className="flex w-full max-w-[720px] items-center gap-3 rounded-xl bg-white py-2 pr-2 pl-5 shadow-search">
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="#565E6B" strokeWidth="1.6" aria-hidden="true">
            <circle cx="8.5" cy="8.5" r="5.5" />
            <path d="M13 13l4.5 4.5" strokeLinecap="round" />
          </svg>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Who are you referring?"
            placeholder="Who are you referring?"
            className="h-12 min-w-0 flex-1 border-0 bg-transparent text-lead text-ink outline-none placeholder:text-faint"
          />
          <button type="button" onClick={() => begin()} className="btn-primary">New referral</button>
        </form>

        <div className="mt-[18px] flex flex-wrap items-center justify-center gap-x-6 gap-y-2">
          <span className="label">Seen today</span>
          {PATIENTS.map((p) => (
            <button key={p.id} type="button" onClick={() => begin(p)} className="flex items-center gap-2 font-medium text-ink hover:text-brand">
              <Initials text={person(p).initials} />
              {p.name}
            </button>
          ))}
        </div>
        <div className="label mt-4">
          Are you the specialist?
          <Link to="/specialist/schedule" className="ml-1 font-semibold">Link your schedule</Link>
        </div>
      </section>

      <section className="mx-auto flex w-full max-w-[1344px] flex-wrap items-start justify-center gap-x-16 gap-y-6 px-6 pb-4 md:px-12">
        <div className="min-w-0 flex-[0_1_760px]">
          <div className="flex items-baseline justify-between gap-4 border-b border-line pb-3">
            <h2 className="text-lead font-semibold">In motion</h2>
            <span className="label">12 referrals</span>
          </div>
          <div className="overflow-x-auto">
            <div className="relative h-[340px] w-[760px] overflow-hidden">
              <svg width="760" height="340" viewBox="0 0 760 340" fill="none" className="absolute top-0 left-0" aria-hidden="true">
                <circle cx="56" cy="170" r="92" stroke="#DCDFE4" />
                <circle cx="56" cy="170" r="152" stroke="#DCDFE4" />
                <circle cx="56" cy="170" r="212" stroke="#DFE1E6" />
                <circle cx="56" cy="170" r="272" stroke="#E2E4E8" />
                <path d="M104 170 C220 170 236 58 352 58" stroke="#1B4DE4" strokeWidth="1.75" strokeDasharray="4 6" className="animate-dash" />
                <path d="M104 170 L352 170" stroke="#1B4DE4" strokeWidth="1.75" />
                <path d="M104 170 C220 170 236 282 352 282" stroke="#8A919C" strokeWidth="1.75" />
              </svg>
              {/* The orange dot riding the line that is still waiting. */}
              <span
                className="absolute top-0 left-0 -mt-1.5 -ml-1.5 size-3 animate-ride rounded-full bg-accent shadow-[0_0_0_5px_rgb(232_89_12/0.16)]"
                style={{ offsetPath: "path('M104 170 C220 170 236 58 352 58')", offsetRotate: '0deg' }}
              />
              <Avatar src={REFERRER.portrait} alt={REFERRER.name} size={96} className="absolute top-[122px] left-2 shadow-[0_0_0_3px_#fff]" />
              {IN_MOTION.map((r, i) => (
                <span
                  key={r.patient}
                  className="absolute left-[228px] -translate-x-1/2 -translate-y-1/2 bg-ground px-2.5 py-0.5 text-small whitespace-nowrap"
                  style={{ top: 114 + i * 56 }}
                >
                  {r.patient}
                </span>
              ))}
              {IN_MOTION.map((r, i) => (
                <div key={r.doctorId}>
                  <Avatar
                    src={getDoctor(r.doctorId).portrait}
                    alt={r.doctorName}
                    size={56}
                    className="absolute left-[356px] shadow-[0_0_0_2px_#fff]"
                    style={{ top: ROWS[i] + 4 }}
                  />
                  <div className="absolute left-[432px] w-80 text-left" style={{ top: ROWS[i] }}>
                    <div className="font-semibold">{r.doctorName}</div>
                    <div className="label">{r.line}</div>
                    <div className={'text-small font-medium ' + TONE[r.tone]}>{r.status}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="max-w-[400px] flex-[1_1_300px] text-right">
          <div className="border-b border-line pb-3">
            <h2 className="text-lead font-semibold">Back from patients</h2>
          </div>
          <p className="mt-6 mb-1.5 text-lead leading-[1.35] text-balance">“{LATEST_FEEDBACK.quote}”</p>
          <div className="flex items-center justify-end gap-3">
            <span className="label">{LATEST_FEEDBACK.from}</span>
            <span className="flex gap-[3px]" role="img" aria-label={'Rated ' + LATEST_FEEDBACK.rating + ' of 5'}>
              {[1, 2, 3, 4, 5].map((k) => (
                <span key={k} className={'h-1 w-3.5 ' + (k <= LATEST_FEEDBACK.rating ? 'bg-brand' : 'bg-line')} />
              ))}
            </span>
          </div>
        </div>
      </section>
    </Page>
  );
}
