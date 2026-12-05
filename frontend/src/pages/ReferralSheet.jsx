import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import Page from '../components/Page.jsx';
import { ReferralHeader } from '../components/Headers.jsx';
import Avatar from '../components/Avatar.jsx';
import Choice from '../components/Choice.jsx';
import { REFERRAL_NO, REFERRER, TIMELINES, TODAY } from '../data/mock.js';
import { referralText } from '../lib/referral.js';
import { useReferral } from '../state/flow.jsx';

// A value the app filled in; tinted blue while "Mark what was filled in" is on.
function Mark({ on, children }) {
  return <span className={on ? 'autofill' : 'whitespace-nowrap'}>{children}</span>;
}

// Step 4b: the referral, already filled in. The doctor checks it, sets a
// recommended timeline if one is needed, and texts the link to the patient.
export default function ReferralSheet() {
  const { flow, patient, who, doctor, cover, update } = useReferral();
  const navigate = useNavigate();
  const [marks, setMarks] = useState(true);

  const note = flow.note || flow.need.reason;

  const send = () => {
    update({ doctorId: doctor.id, note, stage: 'sent', slot: null });
    navigate('/referral/status');
  };

  return (
    <Page header={<ReferralHeader step={3} />}>
      <main className="mx-auto flex w-full max-w-[1344px] flex-wrap items-start justify-center gap-x-12 gap-y-7 px-6 py-4 md:px-12">
        <aside className="max-w-[250px] flex-[1_1_200px] pt-7 text-right">
          <h2 className="text-lead font-semibold">Filled in for you</h2>
          <ul className="mt-3.5 leading-loose font-medium">
            <li>Patient details</li>
            <li>Reason</li>
            <li>Specialist</li>
            <li>Coverage</li>
          </ul>
          <label className="mt-3 inline-flex min-h-11 cursor-pointer items-center gap-2">
            <span>Mark what was filled in</span>
            <input type="checkbox" checked={marks} onChange={(e) => setMarks(e.target.checked)} className="size-[18px] accent-brand" />
          </label>
        </aside>

        <article className="sheet max-w-[660px] flex-[999_1_520px] px-6 pt-8 pb-7 md:px-11">
          <div className="flex items-end justify-between gap-4">
            <h1 className="wide text-h2 leading-[1.1] font-demi">Referral</h1>
            <div className="label text-right">No. {REFERRAL_NO}<br />{TODAY.long}</div>
          </div>

          <div className="mt-[22px] flex items-center gap-3.5">
            <Avatar src={REFERRER.portrait} size={48} />
            <div>
              <div className="font-semibold">{REFERRER.name}</div>
              <div className="label whitespace-nowrap">{REFERRER.clinic}</div>
            </div>
            <div className="relative h-0.5 min-w-10 flex-1 bg-brand">
              <span className="absolute -top-1 -ml-[5px] size-2.5 animate-pulse-along rounded-full bg-accent" />
            </div>
            <div className="text-right">
              <div className="font-semibold"><Mark on={marks}>{doctor.name}</Mark></div>
              <div className="label">{doctor.specialty}, {doctor.clinic}</div>
            </div>
            <Avatar src={doctor.portrait} size={48} />
          </div>

          <div className="mt-[22px] border-t border-line pt-4">
            <div className="label">Patient</div>
            <dl className="mt-2 flex flex-wrap justify-between gap-x-7 gap-y-3">
              {[
                [who.name, 'name'],
                [patient.id || 'New patient', 'patient ID'],
                [patient.phone || 'Not entered', 'mobile'],
                [patient.plan || 'Not entered', cover.status === 'in' ? 'plan, in network here' : cover.status === 'prior' ? 'plan, needs prior approval' : cover.status === 'out' ? 'plan, out of network here' : 'plan'],
              ].map(([value, label]) => (
                <div key={label} className="flex flex-col-reverse">
                  <dt className="label">{label}</dt>
                  <dd className="font-semibold"><Mark on={marks}>{value}</Mark></dd>
                </div>
              ))}
            </dl>
          </div>

          <div className="mt-[18px] border-t border-line pt-4">
            <label className="label" htmlFor="why">Reason for referral</label>
            <textarea
              id="why"
              rows={3}
              value={note}
              onChange={(e) => update({ note: e.target.value })}
              placeholder="What should the specialist look at?"
              className={'mt-2 block w-full resize-none rounded border-0 px-3 py-2.5 leading-normal text-ink ' + (marks && note ? 'bg-tint' : 'bg-phone') + ' placeholder:text-faint'}
            />
          </div>

          <div className="mt-[18px] border-t border-line pt-4">
            <div className="label">Recommended timeline</div>
            <Choice
              label="Recommended timeline"
              size="lead"
              className="mt-0.5 justify-start gap-x-6"
              options={TIMELINES.map((label, value) => ({ value, label }))}
              value={flow.timeline}
              onChange={(v) => update({ timeline: v })}
            />
          </div>
        </article>

        <aside className="max-w-[320px] flex-[1_1_260px] pt-7">
          <h2 className="text-lead font-semibold">Text {who.first} the link</h2>
          <div className="label mt-0.5">to {patient.phone}</div>
          <div className="mt-3.5 rounded-[16px_16px_16px_4px] bg-white px-4 py-3.5 shadow-card">
            {referralText(patient, doctor, cover)}{' '}
            <span className="text-brand underline">relay.example/r/7Q2K</span>
          </div>
          <button type="button" onClick={send} className="btn-primary mt-[18px] flex w-full">Text the link to {who.first}</button>
          <div className="mt-3.5 text-center">
            <Link to={'/referral/specialists/' + doctor.id}>Back to {doctor.name}</Link>
          </div>
        </aside>
      </main>
    </Page>
  );
}
