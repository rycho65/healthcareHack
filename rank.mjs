/*
FILE DESCRIPTION
----------------
Connects the scoring math in schedule/ to the database, to order the doctors on
the Refer page.

FUNCTION DICTIONARY
-------------------
rankDoctors(doctors, { sort })
    Purpose: score each doctor and put the list in order.
    Parameters:
        doctors  plain Doctor objects with distanceMiles, as returned by
                 searchDoctors() in referrals.mjs (nearest first)
        sort     "match" (default): highest score first
                 "distance": keep the nearest-first order
    Returns: a Promise of the doctors, each with waitMinutes and score added.
    Side effects: one database query for the doctors' past visits.

The score uses rating, distance and typical wait. How soon the doctor can see
the patient (urgency) and whether they have met before are not included yet.
*/

import { VisitStats } from "./db.mjs";
import { doctorQuality, expectedWaitMinutes } from "./schedule/predict.mjs";
import { scoreOptions } from "./schedule/score.mjs";

// Stands in for an unknown distance, so those doctors get no points for it.
const FAR_AWAY_MILES = 999;

export async function rankDoctors(doctors, { sort = "match" } = {}) {
  const visits = await VisitStats.find(
    { doctor: { $in: doctors.map((d) => d._id) } },
    { doctor: 1, waitTimeMinutes: 1 },
  ).lean();
  const visitsByDoctor = Map.groupBy(visits, (visit) => String(visit.doctor));

  const options = doctors.map((doctor, position) => {
    const waitMinutes = expectedWaitMinutes(visitsByDoctor.get(String(doctor._id)));
    return {
      doctor,
      position, // place in the nearest-first order
      quality: doctorQuality(doctor.rating, doctor.ratingCount),
      distanceMiles: doctor.distanceMiles ?? FAR_AWAY_MILES,
      waitMinutes,
      seenBefore: false,
      daysOut: 0, // no delay penalty
    };
  });

  const scored = scoreOptions(options);
  if (sort === "distance") scored.sort((a, b) => a.position - b.position);

  return scored.map(({ doctor, waitMinutes, score }) => ({ ...doctor, waitMinutes: Math.round(waitMinutes), score }));
}
