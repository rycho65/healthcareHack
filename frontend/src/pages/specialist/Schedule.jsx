import { useState } from 'react';
import Page from '../../components/Page.jsx';
import { SpecialistHeader } from '../../components/Headers.jsx';
import Choice from '../../components/Choice.jsx';
import { DAYS } from '../../data/mock.js';
import { openCount, parseTime } from '../../lib/referral.js';
import { useReferral } from '../../state/flow.jsx';

const SOURCES = [
  { value: 'google', label: 'Google Calendar' },
  { value: 'outlook', label: 'Outlook' },
  { value: 'manual', label: 'Enter manually' },
];
const HOURS = ['8 AM', '9 AM', '10 AM', '11 AM', '12 PM', '1 PM', '2 PM', '3 PM', '4 PM'];
const PX_PER_HOUR = 30;
const VISIT_HOURS = 40 / 60; // a new patient visit is 40 minutes
const STANDARD_TIMES = ['8:00 AM', '8:40 AM', '9:20 AM', '10:00 AM', '10:40 AM', '11:20 AM', '1:20 PM', '2:00 PM', '2:40 PM', '3:20 PM', '4:00 PM'];

// Turn one day's open times into calendar blocks: open visits, the busy
// stretches around them (shown without detail), and lunch.
function dayBlocks(times) {
  const open = times.map((t) => ({ start: parseTime(t), end: parseTime(t) + VISIT_HOURS, label: t.replace(/ (AM|PM)$/, '') }));
  const blocks = [{ kind: 'off', start: 12, end: 13 }];
  [[8, 12], [13, 17]].forEach(([from, to]) => {
    let cursor = from;
    open.filter((o) => o.start >= from && o.start < to).sort((a, b) => a.start - b.start).forEach((o) => {
      if (o.start > cursor) blocks.push({ kind: 'busy', start: cursor, end: o.start });
      blocks.push({ kind: 'open', start: o.start, end: Math.min(o.end, to), label: o.label });
      cursor = Math.min(o.end, to);
    });
    if (cursor < to) blocks.push({ kind: 'busy', start: cursor, end: to });
  });
  return blocks;
}

const BLOCK = {
  busy: 'bg-[#e7e9ed]',
  off: 'bg-[repeating-linear-gradient(135deg,#f1f2f4_0_6px,#fff_6px_12px)]',
  open: 'bg-brand text-white text-[11px] font-semibold',
};

// Step 2, the specialist's half: link a calendar, or enter open times by hand.
// Referring doctors only ever see the open times, never what the busy time is.
export default function Schedule() {
  const { flow, doctor, update } = useReferral();
  const [source, setSource] = useState('google');
  const [linked, setLinked] = useState(true);
  const manual = source === 'manual';
  const sourceLabel = SOURCES.find((s) => s.value === source).label;
  const count = openCount(doctor);

  // Every time already on the schedule stays in the grid, plus the standard ones.
  const times = [...new Set([...STANDARD_TIMES, ...doctor.schedule.flat()])].sort((a, b) => parseTime(a) - parseTime(b));

  const toggle = (dayIndex, time) => {
    const day = doctor.schedule[dayIndex];
    const next = day.includes(time) ? day.filter((t) => t !== time) : [...day, time].sort((a, b) => parseTime(a) - parseTime(b));
    if (count === 1 && next.length < day.length) return; // keep at least one open time
    const schedule = doctor.schedule.map((d, i) => (i === dayIndex ? next : d));
    // With a backend this is the call that saves the specialist's availability.
    update({ schedules: { ...flow.schedules, [doctor.id]: schedule } });
  };

  return (
    <Page header={<SpecialistHeader doctor={doctor} />}>
      <main className="flex w-full flex-col items-center px-6 pt-3 pb-5 text-center md:px-12">
        <div className="label">For specialists</div>
        <h1 className="wide mt-1 mb-2 text-h1 leading-[1.1] font-book md:text-display">Link your schedule.</h1>

        <Choice
          label="Where your schedule comes from"
          size="lead"
          className="mt-2 gap-x-7"
          options={SOURCES}
          value={source}
          onChange={(v) => { setSource(v); setLinked(true); }}
        />
        <div className={'mt-2 min-h-[22px] font-medium ' + (linked ? 'text-brand' : 'text-accent-ink')}>
          {!manual && (
            <>
              {linked ? 'Linked to ' + sourceLabel : 'Not linked'}
              <button type="button" className="link ml-3" onClick={() => setLinked(!linked)}>
                {linked ? 'Disconnect' : 'Link ' + sourceLabel}
              </button>
            </>
          )}
        </div>

        {!manual && (
          <div className={'sheet mt-4 w-full max-w-[900px] px-8 pt-5 pb-[22px] ' + (linked ? '' : 'opacity-35')}>
            <div className="mb-3.5 flex flex-wrap items-center justify-between gap-4">
              <h2 className="text-lead font-semibold">What referring doctors see this week</h2>
              <div className="label flex items-center gap-[18px]">
                <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-3.5 rounded-sm bg-brand" />open for a referral</span>
                <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-3.5 rounded-sm bg-[#e7e9ed]" />busy, kept private</span>
              </div>
            </div>
            <div className="grid grid-cols-[44px_repeat(5,minmax(0,1fr))] gap-x-2 text-center">
              <div className="pt-7">
                {HOURS.map((h) => (
                  <div key={h} className="label -mt-[9px] mb-[9px] text-right whitespace-nowrap" style={{ height: PX_PER_HOUR }}>{h}</div>
                ))}
              </div>
              {DAYS.map((d, i) => (
                <div key={d.date}>
                  <div className="pb-1.5">
                    <span className="font-semibold">{d.dow}</span>
                    <span className="label ml-1.5">{d.date}</span>
                  </div>
                  <div
                    className="relative border-l border-line-soft"
                    style={{
                      height: 9 * PX_PER_HOUR,
                      background: `repeating-linear-gradient(180deg, transparent 0 ${PX_PER_HOUR - 1}px, #eef0f3 ${PX_PER_HOUR - 1}px ${PX_PER_HOUR}px)`,
                    }}
                  >
                    {dayBlocks(doctor.schedule[i]).map((b) => {
                      const h = Math.round((b.end - b.start) * PX_PER_HOUR) - 2;
                      return (
                        <div
                          key={b.kind + b.start}
                          className={'absolute right-1 left-1 rounded ' + BLOCK[b.kind]}
                          style={{ top: Math.round((b.start - 8) * PX_PER_HOUR), height: h, lineHeight: h + 'px' }}
                        >
                          {b.label}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {manual && (
          <div className="sheet mt-4 w-full max-w-[900px] px-8 pt-5 pb-[22px]">
            <h2 className="mb-3.5 text-lead font-semibold">Tap the times you can take a referral</h2>
            <div className="grid grid-cols-5 gap-x-3 text-center">
              {DAYS.map((d, i) => (
                <div key={d.date}>
                  <div className="pb-1.5">
                    <span className="font-semibold">{d.dow}</span>
                    <span className="label ml-1.5">{d.date}</span>
                  </div>
                  {times.map((t) => {
                    const on = doctor.schedule[i].includes(t);
                    return (
                      <button
                        key={t}
                        type="button"
                        aria-pressed={on}
                        onClick={() => toggle(i, t)}
                        className={
                          'mt-1 block h-7 w-full rounded text-small font-semibold ' +
                          (on ? 'bg-brand text-white' : 'bg-white text-muted shadow-[inset_0_0_0_1px_var(--color-line)] hover:text-ink')
                        }
                      >
                        {t}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        )}

        <dl className="mt-[18px] grid w-full max-w-[980px] grid-cols-2 gap-x-6 gap-y-3 md:grid-cols-[1fr_1fr_1.7fr_1fr]">
          {[
            [count + (count === 1 ? ' open time' : ' open times'), 'this week'],
            ['40 min', 'new patient visit'],
            [doctor.insurance.join(', '), 'plans you take'],
            [doctor.address, 'location'],
          ].map(([value, label]) => (
            <div key={label} className="flex flex-col-reverse">
              <dt className="label">{label}</dt>
              <dd className="text-lead font-semibold">{value}</dd>
            </div>
          ))}
        </dl>
      </main>
    </Page>
  );
}
