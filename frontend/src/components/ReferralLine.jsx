import { useEffect, useState } from 'react';

// The signature element: the referring doctor on the left, the specialist on
// the right, and the patient's initials travelling along the line between
// them. `progress` is how far the patient has got (0 to 1).
//
//   left / right: { src, name, note }
//   patient:      { initials, name, status, tone: 'waiting' | 'done' }
export default function ReferralLine({ left, right, patient, progress, complete = false, height = 208 }) {
  // Start at the left edge, then glide to the real position after mount.
  const [arrived, setArrived] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setArrived(true), 400);
    return () => clearTimeout(t);
  }, []);

  const p = arrived ? progress : 0.03;
  const lineP = arrived ? (complete ? 1 : progress) : 0.03;
  const glide = 'transition-[left,width] duration-[1500ms] ease-[cubic-bezier(.6,0,.2,1)]';
  const done = patient.tone === 'done';

  return (
    <div className="relative mt-10 w-full max-w-[920px]" style={{ height }}>
      <div className="line-dashed absolute top-[63px] right-[144px] left-[144px] h-0.5" />
      <div
        className={'absolute top-[63px] left-[144px] h-0.5 bg-brand ' + glide}
        style={{ width: `calc((100% - 288px) * ${lineP})` }}
      />

      <img src={left.src} alt="" className="absolute top-0 left-0 size-32 rounded-full shadow-[0_0_0_4px_#fff]" />
      <div className="absolute top-[142px] -left-[26px] w-[180px]">
        <div className="font-semibold">{left.name}</div>
        {left.note && <div className="label">{left.note}</div>}
      </div>

      <img
        src={right.src}
        alt=""
        className={
          'absolute top-0 right-0 size-32 rounded-full ' +
          (complete ? 'shadow-[0_0_0_4px_#fff,0_0_0_6px_var(--color-brand)]' : 'shadow-[0_0_0_4px_#fff]')
        }
      />
      <div className="absolute top-[142px] -right-9 w-[200px]">
        <div className="font-semibold">{right.name}</div>
        {right.note && <div className="label">{right.note}</div>}
      </div>

      <div
        className={'absolute top-8 -ml-[90px] flex w-[180px] flex-col items-center gap-3.5 ' + glide}
        style={{ left: `calc(144px + (100% - 288px) * ${p})` }}
      >
        <span className={'token size-16 text-lead ' + (done ? '' : 'animate-wait')}>{patient.initials}</span>
        <div>
          <div className="font-semibold">{patient.name}</div>
          <div className={'text-small font-medium ' + (done ? 'text-brand' : 'text-accent-ink')}>{patient.status}</div>
        </div>
      </div>
    </div>
  );
}
