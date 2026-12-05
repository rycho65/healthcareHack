// The cards in the chat. Everything on them comes from the database and the
// shared calendar. Tapping a doctor or time opens the referral form (onOpen)
// without calling the assistant; the Send buttons save and text the referral.
import { Initials } from './Avatar.jsx';
import ReferralForm, { SendResult } from './ReferralForm.jsx';
import { nameParts, slotLabel } from '../lib/format.js';

const initials = (name) => nameParts(name.split(',')[0]).initials;

export function DoctorLine({ doctor, children }) {
  return (
    <div className="flex items-start gap-3">
      <Initials text={initials(doctor.name)} size={40} />
      <div className="min-w-0 flex-1">
        <div className="font-semibold">{doctor.name}</div>
        <div className="label">{[doctor.specialty, doctor.institution].filter(Boolean).join(', ')}</div>
        <div className="label">{doctor.location}</div>
        <div className="label">
          {[
            doctor.distanceMiles != null && doctor.distanceMiles + ' mi',
            doctor.rating && doctor.rating.toFixed(1) + ' of 5',
            doctor.waitMinutes != null && 'about ' + doctor.waitMinutes + ' min wait',
          ].filter(Boolean).join(' · ')}
        </div>
        {children}
      </div>
    </div>
  );
}

// A doctor as a button that opens the referral form. Without onClick it is
// plain text.
function Tile({ doctor, onClick, busy, children }) {
  const line = <DoctorLine doctor={doctor}>{children}</DoctorLine>;
  if (!onClick) return <div className="p-2">{line}</div>;
  return (
    <button
      type="button"
      disabled={busy}
      onClick={onClick}
      aria-label={'Refer a patient to ' + doctor.name}
      className="block w-full rounded-lg p-2 text-left shadow-outline hover:bg-tint disabled:cursor-default"
    >
      {line}
    </button>
  );
}

export function Shell({ title, note, children }) {
  return (
    <section className="rounded-xl bg-white p-4 shadow-card" aria-label={title}>
      <h3 className="font-semibold">{title}</h3>
      {note && <div className="label">{note}</div>}
      <div className="mt-3">{children}</div>
    </section>
  );
}

const chip = 'rounded-lg bg-white px-3 py-1.5 text-small font-semibold shadow-outline hover:bg-tint disabled:cursor-default disabled:opacity-50';

function Doctors({ card, onOpen, busy }) {
  return (
    <Shell title={'Top ' + card.doctors.length + ' of ' + card.total + ' matching doctors'} note="Tap a doctor to refer. Ratings and wait times are sample data.">
      <ul className="space-y-3">
        {card.doctors.map((d) => (
          <li key={d.id}>
            <Tile doctor={d} busy={busy} onClick={d.nextOpening ? () => onOpen({ doctorId: d.id }) : null}>
              <div className="mt-1 text-small font-semibold text-brand">{d.nextOpening ? 'Next opening ' + d.nextOpening.when : 'No openings soon'}</div>
            </Tile>
          </li>
        ))}
      </ul>
    </Shell>
  );
}

function Availability({ card, onOpen, busy }) {
  return (
    <Shell title="Open times, soonest first" note="From the shared Google Calendar. Tap a doctor or a time to refer.">
      <ul className="space-y-3">
        {card.doctors.map((d) => (
          <li key={d.id}>
            <Tile doctor={d} busy={busy} onClick={d.slots.length ? () => onOpen({ doctorId: d.id }) : null} />
            <div className="mt-2 flex flex-wrap gap-2 pl-[60px]">
              {d.slots.length === 0 && <span className="label">No open times in the next three weeks.</span>}
              {d.slots.map((s) => (
                <button key={s.option_id} type="button" className={chip} disabled={busy} onClick={() => onOpen({ doctorId: d.id, include: s.start })}>
                  {slotLabel(s.start)}
                </button>
              ))}
            </div>
          </li>
        ))}
      </ul>
    </Shell>
  );
}

export function Warnings({ option }) {
  return (
    <>
      {option.takesPlan === false && <div className="text-small font-semibold text-accent-ink">Patient's plan is not listed for this doctor</div>}
      {option.withinTarget === false && <div className="text-small font-semibold text-accent-ink">Later than the requested timeline</div>}
    </>
  );
}

export function Option({ option, number, onClick, busy }) {
  return (
    <li className="flex gap-3 border-t border-line-soft py-3 first:border-t-0 first:pt-0">
      <span className="wide w-5 flex-none text-lead font-bold text-brand">{number}</span>
      <div className="min-w-0 flex-1">
        <div className="mb-1 font-semibold">{slotLabel(option.start)}</div>
        <Tile doctor={option.doctor} onClick={onClick} busy={busy}>
          <Warnings option={option} />
        </Tile>
      </div>
    </li>
  );
}

function Recommendations({ card, onOpen, busy }) {
  return (
    <Shell
      title={'Recommended: ' + card.options.length + (card.options.length === 1 ? ' option' : ' options')}
      note={'Compared by rating, distance, wait and urgency (' + card.urgency.toLowerCase() + ').'}
    >
      <ol>
        {card.options.map((o, i) => <Option key={o.option_id} option={o} number={i + 1} busy={busy} onClick={() => onOpen({ doctorId: o.doctor.id })} />)}
      </ol>
      <button type="button" className="btn-primary !h-10" disabled={busy} onClick={() => onOpen({ options: card.options, urgency: card.urgency })}>
        Use these for a referral
      </button>
    </Shell>
  );
}

function Referral({ card, onSend }) {
  const { patient, result } = card;
  return (
    <Shell title={'Referral for ' + patient.name} note={result ? null : 'Nothing is saved or sent until you press the button.'}>
      <div className="label">{patient.phone} · {patient.insurance}</div>
      <div className="label">{patient.location}</div>
      {card.reason && <div className="label">Reason: {card.reason}</div>}
      <ol className="mt-3">{card.options.map((o, i) => <Option key={o.option_id} option={o} number={i + 1} />)}</ol>
      <details className="mb-3">
        <summary className="link cursor-pointer text-small">Preview the text</summary>
        <p className="mt-2 rounded-lg bg-phone p-3 text-small break-words whitespace-pre-wrap">{result?.message ?? card.preview}</p>
      </details>
      {!result && (
        <button type="button" className="btn-primary w-full" disabled={card.sending} onClick={() => onSend(card.proposalId)}>
          {card.sending ? 'Sending...' : 'Send to patient'}
        </button>
      )}
      {card.error && <p role="alert" className="mt-2 text-small font-semibold text-accent-ink">{card.error}</p>}
      {result && <SendResult result={result} />}
    </Shell>
  );
}

const KINDS = { doctors: Doctors, availability: Availability, recommendations: Recommendations, referral: Referral, form: ReferralForm };

export default function ChatCard(props) {
  const Card = KINDS[props.card.kind];
  return Card ? <Card {...props} /> : null;
}
