// Turning what the backend sends (ISO times, insurance lists) into text for
// the screens. Times are always shown in the doctor's time zone, so a patient
// and both doctors see the same clock time for an appointment.

const DEFAULT_ZONE = 'America/New_York';

const parts = (iso, timeZone, options) => new Date(iso).toLocaleString('en-US', { timeZone, ...options });

// "Wed, Dec 9, 10:00 AM"
export function slotLabel(iso, timeZone = DEFAULT_ZONE) {
  return parts(iso, timeZone, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

// "10:00 AM"
export function timeLabel(iso, timeZone = DEFAULT_ZONE) {
  return parts(iso, timeZone, { hour: 'numeric', minute: '2-digit' });
}

// "Wednesday at 10:00 AM"
export function longSlotLabel(iso, timeZone = DEFAULT_ZONE) {
  return parts(iso, timeZone, { weekday: 'long' }) + ' at ' + timeLabel(iso, timeZone);
}

// A referral's acuity as the backend stores it ("SEMI-URGENT") -> "Semi-urgent".
// A referral saved before acuity existed has none.
export function acuityLabel(acuity) {
  return acuity ? acuity.charAt(0) + acuity.slice(1).toLowerCase() : 'Not rated';
}

// The two most pressing acuity levels, which the screens show in orange.
export const isPressing = (acuity) => acuity === 'EMERGENT' || acuity === 'URGENT';

// Groups slots ({ start, end }) by calendar day, in order:
//   [{ key, dow: 'Wed', date: 'Dec 9', slots: [{ start, end, time: '10:00 AM' }] }]
export function groupByDay(slots, timeZone = DEFAULT_ZONE) {
  const days = [];
  for (const slot of slots) {
    const key = parts(slot.start, timeZone, { year: 'numeric', month: '2-digit', day: '2-digit' });
    let day = days.at(-1);
    if (!day || day.key !== key) {
      day = {
        key,
        dow: parts(slot.start, timeZone, { weekday: 'short' }),
        date: parts(slot.start, timeZone, { month: 'short', day: 'numeric' }),
        slots: [],
      };
      days.push(day);
    }
    day.slots.push({ ...slot, time: timeLabel(slot.start, timeZone) });
  }
  return days;
}

// Whether a doctor takes the patient's plan: a carrier the doctor lists that
// appears in the plan's name ("Aetna" in "Aetna Choice POS II").
//   { status: 'in' | 'out' | 'unknown', carrier, label }
export function planCoverage(insurance = [], plan = '') {
  const text = plan.trim().toLowerCase();
  if (!text) return { status: 'unknown', carrier: null, label: 'No plan entered' };
  const carrier = insurance.find((c) => text.includes(c.toLowerCase())) || null;
  return carrier
    ? { status: 'in', carrier, label: 'In network (' + carrier + ')' }
    : { status: 'out', carrier: null, label: 'Plan not listed here' };
}

// "Prisha LLM" -> { first: 'Prisha', initials: 'PL' }
export function nameParts(name = '') {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return { first: words[0] || '', initials: words.slice(0, 2).map((w) => w[0].toUpperCase()).join('') };
}
