/*
FILE DESCRIPTION
----------------
Picks the doctors and the three appointment times to offer a patient, using the
existing search (referrals.mjs), ranking (rank.mjs) and scoring (schedule/).

FUNCTION DICTIONARY
-------------------
boroughOf(location)
    The NYC borough of an address, from its ZIP code, or null.

findCandidates({ from, specialty, insurance, borough, maxMiles, exclude, limit })
    Doctors that match, best first (rating, distance, wait).
    Returns: a Promise of { total, doctors }

pickThree(candidates, { acuity, now, count })
    Pure. candidates is [{ doctor, slots }], doctor as returned by
    findCandidates. Scores every (doctor, time) with scoreOptions and returns
    the best `count`, never the same time twice (doctors may share a calendar):
    different doctors and different days where possible. Times inside the
    urgency target come first.
    Returns: [{ doctor, slot, daysOut, score, withinTarget }], earliest first

recommendThree({ doctors, acuity })
    Reads each doctor's calendar and calls pickThree.
*/

import { searchDoctors, openSlotsFor } from "./referrals.mjs";
import { rankDoctors } from "./rank.mjs";
import { acuityLevel, doctorQuality } from "./schedule/predict.mjs";
import { scoreOptions } from "./schedule/score.mjs";

const DAY = 24 * 60 * 60 * 1000;
const FAR_AWAY_MILES = 999;

export const BOROUGHS = ["Manhattan", "Brooklyn", "Queens", "Bronx", "Staten Island"];

export function boroughOf(location = "") {
  const zip = /\b(\d{5})(?:-\d{4})?\s*$/.exec(location.trim())?.[1];
  if (!zip) return null;
  const prefix = zip.slice(0, 3);
  if (["100", "101", "102"].includes(prefix)) return "Manhattan";
  if (prefix === "103") return "Staten Island";
  if (prefix === "104") return "Bronx";
  if (prefix === "112") return "Brooklyn";
  if (["110", "111", "113", "114", "116"].includes(prefix)) return "Queens";
  return null;
}

export async function findCandidates({ from, specialty, insurance, borough, maxMiles = null, exclude = [], limit = 5 }) {
  let doctors = await searchDoctors({ from, specialty, insurance, maxMiles, exclude });
  if (borough) doctors = doctors.filter((d) => boroughOf(d.location) === borough);
  return { total: doctors.length, doctors: (await rankDoctors(doctors)).slice(0, limit) };
}

export function pickThree(candidates, { acuity, now = new Date(), count = 3 } = {}) {
  const { withinDays } = acuityLevel(acuity);
  const options = candidates.flatMap(({ doctor, slots }) =>
    slots.map((slot) => {
      const daysOut = Math.max(0, (slot.start - now) / DAY);
      return {
        doctor,
        slot,
        daysOut,
        withinTarget: daysOut <= withinDays,
        quality: doctorQuality(doctor.rating, doctor.ratingCount),
        distanceMiles: doctor.distanceMiles ?? FAR_AWAY_MILES,
        waitMinutes: doctor.waitMinutes,
        seenBefore: false,
      };
    }),
  );
  if (options.length === 0) return [];

  // Times inside the target window always come before times past it.
  const ranked = scoreOptions(options, { acuity }).sort((a, b) => Number(b.withinTarget) - Number(a.withinTarget));

  const chosen = [];
  const dayOf = (o) => o.slot.start.toISOString().slice(0, 10);
  const newTime = (o) => !chosen.some((c) => c.slot.start.getTime() === o.slot.start.getTime());
  const newDay = (o) => !chosen.some((c) => dayOf(c) === dayOf(o));
  const newDoctor = (o) => !chosen.some((c) => c.doctor === o.doctor);
  const newDayForDoctor = (o) => !chosen.some((c) => c.doctor === o.doctor && dayOf(c) === dayOf(o));
  const preferences = [(o) => newDoctor(o) && newDay(o), newDoctor, newDayForDoctor, () => true];
  for (const inTarget of [true, false]) {
    for (const allowed of preferences) {
      for (const option of ranked) {
        if (chosen.length >= count) break;
        if (option.withinTarget === inTarget && !chosen.includes(option) && newTime(option) && allowed(option)) chosen.push(option);
      }
    }
  }

  return chosen
    .map(({ doctor, slot, daysOut, score, withinTarget }) => ({ doctor, slot, daysOut, score, withinTarget }))
    .sort((a, b) => a.slot.start - b.slot.start);
}

export async function recommendThree({ doctors, acuity, now = new Date() }) {
  const candidates = await Promise.all(
    doctors.map(async (doctor) => ({ doctor, slots: await openSlotsFor(doctor, { limit: 60, days: 21 }) })),
  );
  return pickThree(candidates, { acuity, now });
}
