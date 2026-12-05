/*
FILE DESCRIPTION
----------------
Every tunable number in the scheduling math, in one place.
The models are explained in docs/scheduling-math.md. These values are starting
guesses, not fitted to data; change them here and nowhere else.
*/

// Model A: no-show probability
export const NO_SHOW = {
  populationRate: 0.2, // p0: share of appointments missed by a typical patient
  priorVisits: 5, // k: how many visits the population rate counts as
  leadWeight: 0.25, // b_lead: effect of booking further ahead
  distanceWeight: 0.05, // b_dist: effect of each extra mile
  typicalLeadDays: 7, // an appointment this far ahead gets no adjustment
  typicalDistanceMiles: 2, // an appointment this far away gets no adjustment
};

// Model B: lateness
export const LATENESS = {
  typicalMinutes: 0, // l0: a typical patient arrives on time
  priorVisits: 3, // k
};

// Model C: doctor quality
export const RATING = {
  typical: 4.2, // C: average rating across doctors
  priorReviews: 10, // m: how many reviews the average counts as
};

// Model D: in-office wait
export const WAIT = {
  typicalMinutes: 20, // W0: average wait across doctors
  priorVisits: 5, // k
};

// Model E: urgency. The referring doctor picks one acuity level on the form.
//   withinDays  T_a: the patient should be seen within this many days
//   weight      how much delay matters in the score, from 0 to 1
export const ACUITY = {
  EMERGENT: { withinDays: 1, weight: 1 },
  URGENT: { withinDays: 2, weight: 1 },
  "SEMI-URGENT": { withinDays: 7, weight: 0.5 },
  ROUTINE: { withinDays: 30, weight: 0.25 },
  ELECTIVE: { withinDays: 90, weight: 0.125 },
};
export const URGENCY = {
  defaultAcuity: "ROUTINE", // used when the referral does not say
  overdueSteepness: 5, // lambda: how fast the cost grows past the target
};

// Model F: score
export const SCORE = {
  weights: { quality: 0.3, proximity: 0.25, shortWait: 0.15, continuity: 0.1, delay: 0.2 },
  farMiles: 3, // distance at which proximity has dropped to about 0.37
  longWaitMinutes: 30, // wait at which shortWait has dropped to about 0.37
};
