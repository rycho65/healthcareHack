// Read-side logic for the referral flow. Every function here works on the mock
// data today; each one is a natural seam for a backend call later.

import { DAYS, DOCTORS, PATIENTS, SPECIALTIES } from '../data/mock.js';

export const DEMO_PATIENT = PATIENTS[0];

// `schedules` holds open times a specialist entered by hand, keyed by doctor
// id. They replace the schedule that came with the doctor record.
export function getDoctor(id, schedules = {}) {
  const d = DOCTORS.find((x) => x.id === id);
  return d ? { ...d, schedule: schedules[d.id] || d.schedule } : null;
}

// "1:20 PM" -> 13.33 (hours since midnight)
export function parseTime(text) {
  const m = /^(\d+):(\d+) (AM|PM)$/.exec(text);
  if (!m) return 0;
  const h = (Number(m[1]) % 12) + (m[3] === 'PM' ? 12 : 0);
  return h + Number(m[2]) / 60;
}

export function getSpecialty(name) {
  return SPECIALTIES.find((s) => s.name === name) || SPECIALTIES[0];
}

// "Prisha LLM" -> { name, first: "Prisha", initials: "PL" }
export function person(patient) {
  const name = (patient?.name || '').trim();
  const words = name.split(/\s+/).filter(Boolean);
  const first = words[0] || '';
  const initials = words.length
    ? (words[0][0] + (words.length > 1 ? words[words.length - 1][0] : '')).toUpperCase()
    : '';
  return { name, first, initials };
}

export function possessive(word) {
  return word ? word + "'s" : "the patient's";
}

// Index of the first day with an open time, or -1.
export function firstOpenDay(doctor) {
  return doctor.schedule.findIndex((times) => times.length > 0);
}

export function firstOpening(doctor) {
  const i = firstOpenDay(doctor);
  if (i < 0) return null;
  return { day: i, label: DAYS[i].dow + ' ' + DAYS[i].date, daysOut: DAYS[i].daysOut };
}

export function openCount(doctor) {
  return doctor.schedule.reduce((n, times) => n + times.length, 0);
}

export function slotLabel(slot) {
  if (!slot || !DAYS[slot.day]) return '';
  return DAYS[slot.day].dow + ' ' + DAYS[slot.day].date + ', ' + slot.time;
}

// Cross-reference the patient's plan against the plans a specialist takes.
// Returns { status: 'in' | 'prior' | 'out' | 'unknown', carrier, label, detail, sentence }.
export function coverage(doctor, plan) {
  const text = (plan || '').trim().toLowerCase();
  if (!text) {
    return { status: 'unknown', carrier: null, label: 'No plan entered', detail: '', sentence: 'Check with your plan before the visit.' };
  }
  const carrier = doctor.insurance.find((c) => text.includes(c.toLowerCase())) || null;
  if (!carrier) {
    return { status: 'out', carrier: null, label: 'Out of network', detail: 'plan not taken here', sentence: 'This office is outside your plan.' };
  }
  if (doctor.priorApproval.includes(carrier)) {
    return { status: 'prior', carrier, label: 'Prior approval', detail: 'then in network', sentence: 'Your plan covers the visit once it is approved.' };
  }
  return { status: 'in', carrier, label: 'In network', detail: '$' + doctor.copay + ' copay', sentence: 'Your plan covers the visit.' };
}

// The ranked list for step 3. `need` comes from the patient form:
//   { specialty, maxMiles (null = any distance), origin: 'home' | 'clinic', withinDays, inNetworkOnly }
// Each result is the doctor plus the fields the list shows, best fit first.
export function searchSpecialists(need, patient, schedules = {}) {
  const results = DOCTORS
    .filter((d) => d.specialty === need.specialty)
    .map((d) => ({ ...d, schedule: schedules[d.id] || d.schedule }))
    .map((d) => {
      const first = firstOpening(d);
      return { ...d, miles: d.distance[need.origin] ?? d.distance.home, first, cover: coverage(d, patient?.plan) };
    })
    .filter((d) => d.first && d.first.daysOut <= need.withinDays)
    .filter((d) => need.maxMiles == null || d.miles <= need.maxMiles)
    .filter((d) => !need.inNetworkOnly || !patient?.plan?.trim() || d.cover.status === 'in' || d.cover.status === 'prior')
    .sort((a, b) => b.fit - a.fit);

  if (results.length) {
    const bestFit = results[0];
    const closest = [...results].sort((a, b) => a.miles - b.miles)[0];
    const soonest = [...results].sort((a, b) => a.first.daysOut - b.first.daysOut)[0];
    results.forEach((d) => {
      d.tag = d === bestFit ? 'Best overall fit' : d === closest ? 'Closest' : d === soonest ? 'Soonest' : '';
      d.isClosest = d === closest;
      d.isSoonest = d === soonest;
      d.isBestFit = d === bestFit;
    });
  }
  return results;
}

export function sortSpecialists(list, by) {
  const copy = [...list];
  if (by === 'closest') return copy.sort((a, b) => a.miles - b.miles);
  if (by === 'soonest') return copy.sort((a, b) => a.first.daysOut - b.first.daysOut || b.fit - a.fit);
  return copy.sort((a, b) => b.fit - a.fit);
}

// The narrowing strip under the form. The first three counts stand in for a
// directory query (MOCK: simple ratios); the last is the real length of the list.
export function funnel(need, patient, matchCount) {
  const all = getSpecialty(need.specialty).onFile;
  const takesPlan = need.inNetworkOnly ? Math.round(all * 0.6) : all;
  const ratio = need.maxMiles == null ? 1 : need.maxMiles <= 2 ? 0.22 : need.maxMiles <= 5 ? 0.45 : 0.8;
  const near = Math.max(matchCount, need.maxMiles == null ? takesPlan : Math.round(takesPlan * ratio * (need.origin === 'clinic' ? 0.9 : 1)));
  return { all, takesPlan, near, open: matchCount };
}

// One line that sums up the search, shown above the ranked list.
export function needSummary(need, patient) {
  const within = need.withinDays <= 7 ? 'within 1 week' : need.withinDays <= 14 ? 'within 2 weeks' : 'within a month';
  const from = need.origin === 'clinic' ? 'your clinic' : 'home';
  const far = need.maxMiles == null ? 'any distance' : need.maxMiles + ' miles from ' + from;
  const parts = [need.specialty, within, far];
  if (need.inNetworkOnly && patient?.plan?.trim()) parts.push(patient.plan.trim());
  return parts.join(', ');
}

// The text message that carries the link to the patient.
export function referralText(patient, doctor, cover) {
  const who = person(patient).first || 'there';
  const plain = getSpecialty(doctor.specialty).plain;
  const article = /^[aeiou]/i.test(plain) ? 'an' : 'a';
  return (
    'Hi ' + who + ", this is Dr FeeFee's office. Dr FeeFee is referring you to " + doctor.name + ', ' + article + ' ' + plain + ' ' +
    doctor.distance.home + ' miles from home. ' + cover.sentence + ' Pick a time that works for you:'
  );
}
