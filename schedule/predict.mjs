/*
FILE DESCRIPTION
----------------
Models A to E from docs/scheduling-math.md: the predictions the score is built
from. Every function here is "pure": it only computes from its inputs and never
touches the database or the network, so it is easy to test.

A "visit" is a VisitStats record: { success, time, scheduledTime,
waitTimeMinutes, ... }. Visits with a missing field are skipped by the
functions that need that field.

FUNCTION DICTIONARY
-------------------
shrunkAverage(typical, priorCount, sum, count)
    Purpose: an average pulled toward a typical value when there is little data.
    Returns: (priorCount * typical + sum) / (priorCount + count)

noShowProbability(visits, { leadDays, distanceMiles })
    Purpose: Model A. Chance the patient misses one particular appointment.
    Parameters: visits, the patient's past visits; leadDays, days between
                booking and the appointment; distanceMiles, home to office.
                The last two are optional.
    Returns: a number between 0 and 1

expectedLateness(visits)
    Purpose: Model B. How late the patient usually arrives, and how
             unpredictable that is.
    Returns: { minutes, spread } (negative minutes = early; spread is the
             standard deviation in minutes, 0 with fewer than two visits)

doctorQuality(rating, ratingCount)
    Purpose: Model C. A rating that few reviews cannot inflate.
    Parameters: rating, the doctor's average (1 to 5); ratingCount, how many
                ratings it is the average of. Both optional.
    Returns: a number between 1 and 5

expectedWaitMinutes(visits)
    Purpose: Model D. Minutes a patient typically waits at a doctor's office.
    Parameters: visits, the past visits to that one doctor
    Returns: minutes

acuityLevel(acuity)
    Purpose: Model E. Look up what an acuity level means.
    Parameters: acuity, one of "EMERGENT", "URGENT", "SEMI-URGENT", "ROUTINE",
                "ELECTIVE" (any letter case). Left out, it counts as "ROUTINE".
    Returns: { withinDays, weight }: the target number of days and how much
             delay matters (0 to 1). Throws on an unknown level.

delayCost(daysOut, acuity)
    Purpose: Model E. How bad it is to be seen daysOut days from now for a
             referral of this acuity.
    Returns: 0 for today, 1 exactly at the level's target, then rising steeply
*/

import { ACUITY, LATENESS, NO_SHOW, RATING, URGENCY, WAIT } from "./constants.mjs";

const MINUTE = 60_000;
const sum = (numbers) => numbers.reduce((total, number) => total + number, 0);

export function shrunkAverage(typical, priorCount, total, count) {
  return (priorCount * typical + total) / (priorCount + count);
}

// logit turns a probability into a scale where effects simply add;
// inverseLogit turns the result back into a probability.
const logit = (probability) => Math.log(probability / (1 - probability));
const inverseLogit = (value) => 1 / (1 + Math.exp(-value));

export function noShowProbability(visits = [], { leadDays, distanceMiles } = {}) {
  // Only visits with a known outcome count.
  const known = visits.filter((visit) => typeof visit.success === "boolean");
  const misses = known.filter((visit) => !visit.success).length;
  const fromHistory = shrunkAverage(NO_SHOW.populationRate, NO_SHOW.priorVisits, misses, known.length);

  // Adjust for this appointment, relative to a typical one. A missing value
  // counts as typical, which adds nothing.
  const lead = leadDays ?? NO_SHOW.typicalLeadDays;
  const distance = distanceMiles ?? NO_SHOW.typicalDistanceMiles;
  const adjustment =
    NO_SHOW.leadWeight * (Math.log(1 + lead) - Math.log(1 + NO_SHOW.typicalLeadDays)) +
    NO_SHOW.distanceWeight * (distance - NO_SHOW.typicalDistanceMiles);

  return inverseLogit(logit(fromHistory) + adjustment);
}

export function expectedLateness(visits = []) {
  // Lateness is only known for visits the patient attended.
  const lateness = visits
    .filter((visit) => visit.success !== false && visit.time && visit.scheduledTime)
    .map((visit) => (new Date(visit.time) - new Date(visit.scheduledTime)) / MINUTE);

  const minutes = shrunkAverage(LATENESS.typicalMinutes, LATENESS.priorVisits, sum(lateness), lateness.length);
  if (lateness.length < 2) return { minutes, spread: 0 };

  const mean = sum(lateness) / lateness.length;
  const variance = sum(lateness.map((value) => (value - mean) ** 2)) / (lateness.length - 1);
  return { minutes, spread: Math.sqrt(variance) };
}

export function doctorQuality(rating, ratingCount = 0) {
  const count = rating == null ? 0 : ratingCount;
  return shrunkAverage(RATING.typical, RATING.priorReviews, (rating ?? 0) * count, count);
}

export function expectedWaitMinutes(visits = []) {
  const waits = visits.map((visit) => visit.waitTimeMinutes).filter((wait) => typeof wait === "number");
  return shrunkAverage(WAIT.typicalMinutes, WAIT.priorVisits, sum(waits), waits.length);
}

export function acuityLevel(acuity = URGENCY.defaultAcuity) {
  const level = ACUITY[String(acuity).trim().toUpperCase()];
  if (!level) throw new Error(`Unknown acuity "${acuity}". Use one of: ${Object.keys(ACUITY).join(", ")}.`);
  return level;
}

export function delayCost(daysOut, acuity) {
  const ratio = Math.max(0, daysOut) / acuityLevel(acuity).withinDays;
  return ratio <= 1 ? ratio : 1 + URGENCY.overdueSteepness * (ratio - 1);
}
