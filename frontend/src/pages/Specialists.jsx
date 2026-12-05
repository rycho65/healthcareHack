import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import Page from '../components/Page.jsx';
import { ReferralHeader } from '../components/Headers.jsx';
import Avatar from '../components/Avatar.jsx';
import Choice from '../components/Choice.jsx';
import { getSpecialty, needSummary, possessive, searchSpecialists, sortSpecialists } from '../lib/referral.js';
import { useReferral } from '../state/flow.jsx';

const SORTS = [
  { value: 'fit', label: 'Best fit', suffix: 'best fit first' },
  { value: 'closest', label: 'Closest', suffix: 'closest first' },
  { value: 'soonest', label: 'Soonest', suffix: 'soonest first' },
];

const COLS =
  'grid grid-cols-[40px_56px_minmax(240px,2.3fr)_84px_minmax(80px,.8fr)_minmax(96px,.9fr)_minmax(120px,1fr)_minmax(88px,.8fr)_104px] items-center gap-x-4 px-7 py-[11px] text-center';

// Step 3: the ranked list. Best fit first, with the closest and the soonest marked.
export default function Specialists() {
  const { flow, patient, who, update } = useReferral();
  const navigate = useNavigate();
  const [sort, setSort] = useState('fit');

  const spec = getSpecialty(flow.need.specialty);
  const list = sortSpecialists(searchSpecialists(flow.need, patient, flow.schedules), sort);
  const from = flow.need.origin === 'clinic' ? 'From your clinic' : 'From home';
  const noun = list.length === 1 ? spec.plural.replace(/s$/, '') : spec.plural;

  const open = (doctor) => {
    update({ doctorId: doctor.id, stage: 'draft', slot: null });
    navigate('/referral/specialists/' + doctor.id);
  };

  return (
    <Page header={<ReferralHeader step={2} />}>
      <main className="flex w-full flex-col items-center px-6 pt-1 pb-5 text-center md:px-12">
        <div className="label">
          {needSummary(flow.need, patient)}
          <Link to="/referral/patient" className="ml-2 font-medium">Change</Link>
        </div>
        <h1 className="wide mt-1 mb-2.5 text-h2 leading-[1.15] font-book text-balance md:text-h1">
          {list.length} {noun} for {who.first}, {SORTS.find((s) => s.value === sort).suffix}
        </h1>
        <div className="mb-4 flex flex-wrap items-center justify-center gap-x-[22px]">
          <span className="label">Rank by</span>
          <Choice label="Rank by" options={SORTS} value={sort} onChange={setSort} className="gap-x-[22px]" />
        </div>

        <div className="sheet w-full max-w-[1200px] overflow-x-auto">
          <div className="min-w-[1040px]">
            <div className={COLS + ' label'}>
              <span />
              <span />
              <span className="text-left">Specialist</span>
              <span>Fit</span>
              <span>{from}</span>
              <span>Soonest opening</span>
              <span>{possessive(who.first)} plan</span>
              <span>Feedback</span>
              <span />
            </div>
            {list.map((d, i) => (
              <button
                key={d.id}
                type="button"
                onClick={() => open(d)}
                className={COLS + ' group min-h-[62px] w-full border-t border-line-soft text-ink hover:bg-[#f5f7fa]'}
              >
                <span className="wide text-h2 font-light text-faint">{i + 1}</span>
                <Avatar src={d.portrait} size={56} />
                <span className="min-w-0 text-left">
                  {d.tag && (
                    <span className={'block text-small font-semibold ' + (d.isBestFit ? 'text-brand' : 'text-accent-ink')}>{d.tag}</span>
                  )}
                  <span className="block text-lead font-semibold group-hover:text-brand">{d.name}</span>
                  <span className="label block truncate">{d.clinic}, {d.address}</span>
                </span>
                <span>
                  <span className={'block text-lead ' + (d.isBestFit ? 'font-semibold text-brand' : 'font-medium')}>{d.fit}</span>
                  <span className="mx-auto mt-1.5 block h-1 w-16 bg-line-soft">
                    <span className="block h-1 bg-brand" style={{ width: d.fit + '%' }} />
                  </span>
                </span>
                <span>
                  <span className={'block text-lead ' + (d.isClosest ? 'font-semibold text-accent-ink' : 'font-medium')}>{d.miles} mi</span>
                  <span className="label block">{d.travelMin} min</span>
                </span>
                <span>
                  <span className={'block text-lead ' + (d.isSoonest ? 'font-semibold text-accent-ink' : 'font-medium')}>{d.first.label}</span>
                  <span className="label block">in {d.first.daysOut} days</span>
                </span>
                <span>
                  <span className={'block font-semibold ' + (d.cover.status === 'in' ? 'text-brand' : 'text-accent-ink')}>{d.cover.label}</span>
                  <span className="label block">{d.cover.detail}</span>
                </span>
                <span>
                  <span className="block text-lead font-medium">{d.rating.toFixed(1)}</span>
                  <span className="label block">{d.reviews} patients</span>
                </span>
                <span className="inline-flex items-center justify-end text-small font-semibold whitespace-nowrap text-brand">
                  Open times
                  <svg width="8" height="12" viewBox="0 0 8 12" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true" className="ml-2">
                    <path d="M1.5 1l5 5-5 5" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </span>
              </button>
            ))}
            {list.length === 0 && (
              <div className="border-t border-line-soft px-7 py-10 text-muted">
                No one matches yet. <Link to="/referral/patient" className="font-medium">Widen the search</Link>
              </div>
            )}
          </div>
        </div>
      </main>
    </Page>
  );
}
