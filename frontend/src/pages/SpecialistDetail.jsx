import { Link, useParams } from 'react-router';
import Page from '../components/Page.jsx';
import { ReferralHeader } from '../components/Headers.jsx';
import Avatar from '../components/Avatar.jsx';
import { DAYS, REFERRER } from '../data/mock.js';
import { coverage, firstOpening, getDoctor, possessive, searchSpecialists } from '../lib/referral.js';
import { useReferral } from '../state/flow.jsx';

function Stat({ value, unit, caption }) {
  return (
    <div>
      <div className="wide text-display leading-[1.1] font-light">
        {value}
        <span className="text-lead text-muted" style={{ fontStretch: '100%' }}> {unit}</span>
      </div>
      <div className="label">{caption}</div>
    </div>
  );
}

// Step 4: one specialist. The open times are read-only here: the patient
// picks the time after the text, and the specialist approves it.
export default function SpecialistDetail() {
  const { id } = useParams();
  const ref = useReferral();
  const { flow, patient, who } = ref;
  const doctor = getDoctor(id, flow.schedules) || ref.doctor;
  const cover = coverage(doctor, patient.plan);
  const first = firstOpening(doctor);
  const ranked = searchSpecialists(flow.need, patient, flow.schedules).find((d) => d.id === doctor.id);
  const miles = doctor.distance[flow.need.origin];
  const from = flow.need.origin === 'clinic' ? 'your clinic' : possessive(who.first) + ' home';

  return (
    <Page header={<ReferralHeader step={2} />}>
      <main className="flex w-full flex-1 flex-col items-center px-6 pb-3 text-center md:px-12">
        {/* referring doctor, patient, specialist */}
        <div className="grid w-full max-w-[720px] grid-cols-[110px_1fr_110px_1fr_124px] items-center justify-items-center">
          <Avatar src={REFERRER.portrait} size={64} className="shadow-[0_0_0_2px_#fff]" />
          <div className="-mr-[27px] -ml-[17px] h-0.5 justify-self-stretch bg-brand" />
          <span className="token size-11 text-base">{who.initials}</span>
          <div className="line-marching mr-0.5 -ml-[27px] h-0.5 justify-self-stretch" />
          <Avatar src={doctor.portrait} size={112} className="animate-halo" />

          <div className="mt-1.5 text-small">
            <div className="font-semibold">{REFERRER.name}</div>
            <div className="text-muted">referring</div>
          </div>
          <div />
          <div className="mt-1.5 text-small">
            <div className="font-semibold">{who.name}</div>
            <div className="text-muted">patient</div>
          </div>
          <div />
          <div className={'mt-1.5 text-small font-semibold ' + (ranked?.isBestFit ? 'text-brand' : ranked?.tag ? 'text-accent-ink' : 'text-muted')}>
            {ranked?.tag || 'Fit ' + doctor.fit}
          </div>
        </div>

        <h1 className="wide mt-2 mb-0.5 text-h1 leading-[1.1] font-book md:text-display">{doctor.name}</h1>
        <div className="text-lead text-muted">{doctor.specialty} at {doctor.clinic}, {doctor.address}</div>

        <div className="mt-3.5 grid w-full max-w-[960px] grid-cols-1 gap-x-9 gap-y-3 border-y border-line py-3 sm:grid-cols-3">
          <Stat value={miles} unit="mi" caption={'from ' + from + ', ' + doctor.travelMin + ' min'} />
          <Stat value={first.daysOut} unit="days" caption={'to the first opening, ' + first.label} />
          <Stat value={doctor.rating.toFixed(1)} unit="of 5" caption={'from ' + doctor.reviews + ' patients'} />
        </div>

        {/* insurance cross-check */}
        <div className="flex w-full max-w-[960px] flex-wrap items-center justify-center gap-x-[18px] gap-y-2 border-b border-line py-3">
          <span className="label">{possessive(who.first)} plan</span>
          <strong className="font-semibold">{patient.plan || 'Not entered'}</strong>
          <svg width="34" height="14" viewBox="0 0 34 14" aria-hidden="true">
            <line x1="8" y1="7" x2="26" y2="7" stroke="#1B4DE4" strokeWidth="1.5" />
            <circle cx="5" cy="7" r="3.75" fill="none" stroke="#1B4DE4" strokeWidth="1.5" />
            <circle cx="29" cy="7" r="3.75" fill="none" stroke="#1B4DE4" strokeWidth="1.5" />
          </svg>
          <span className="label">taken here</span>
          {doctor.insurance.map((c) => (
            <span key={c} className={c === cover.carrier ? 'font-semibold text-brand' : 'text-muted'}>
              {c}{c === cover.carrier ? ' ✓' : ''}
            </span>
          ))}
          <span className={'font-semibold ' + (cover.status === 'in' ? 'text-brand' : 'text-accent-ink')}>
            {cover.label}{cover.detail ? ', ' + cover.detail : ''}
          </span>
        </div>

        <h2 className="mt-3.5 text-lead font-semibold">Open times this week</h2>
        <div className="mt-2.5 grid w-full max-w-[720px] grid-cols-5 gap-3">
          {DAYS.map((d, i) => (
            <div key={d.date}>
              <div className="border-b border-line pb-1.5">
                <span className="font-semibold">{d.dow}</span>
                <span className="label ml-1.5">{d.date}</span>
              </div>
              {doctor.schedule[i].map((t) => <div key={t} className="mt-1.5 font-medium">{t}</div>)}
              {doctor.schedule[i].length === 0 && <div className="mt-1.5 text-small text-faint">Full</div>}
            </div>
          ))}
        </div>

        <div className="mt-auto flex w-full flex-wrap items-center justify-between gap-6 pt-4">
          <Link to="/referral/specialists" className="font-medium">Back to the list</Link>
          <Link to="/referral/review" className="btn-primary" onClick={() => ref.update({ doctorId: doctor.id })}>
            Refer {who.name} to {doctor.name}
          </Link>
        </div>
      </main>
    </Page>
  );
}
