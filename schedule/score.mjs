/*
FILE DESCRIPTION
----------------
Model F from docs/scheduling-math.md: one score per (doctor, time slot) option,
so the options for a referral can be ranked. Pure: no database, no network.

The patient's no-show risk is deliberately not part of the score, so that an
unreliable patient is never steered to a worse doctor or a later slot.

FUNCTION DICTIONARY
-------------------
scoreOptions(options, { acuity })
    Purpose: score and rank the options for one referral.
    Parameters:
        options     the shortlist, an array of
                    { quality, distanceMiles, waitMinutes, seenBefore, daysOut }
                      quality        from doctorQuality() (1 to 5)
                      distanceMiles  patient to the doctor's office; null or
                                     missing (unknown) earns no proximity points
                      waitMinutes    from expectedWaitMinutes(); missing counts
                                     as the typical wait
                      seenBefore     true if the patient already sees this doctor
                      daysOut        days from today until the slot
                    Any other fields on an option (the doctor, the slot) are
                    kept and returned untouched.
        acuity      the level the referring doctor picked: "EMERGENT", "URGENT",
                    "SEMI-URGENT", "ROUTINE" or "ELECTIVE" (default "ROUTINE")
    Returns: a new array, best first. Each option gains
        score      higher is better; at most 0.8, and negative when the slot
                   is far past the target
        breakdown  { quality, proximity, shortWait, continuity, delay }: the
                   points each factor added (delay is zero or negative); they
                   sum to score

    Scores are only comparable within one call, because quality is rescaled
    across the shortlist: the best-rated doctor gets 1 and the worst gets 0.
*/

import { SCORE, WAIT } from "./constants.mjs";
import { acuityLevel, delayCost } from "./predict.mjs";

export function scoreOptions(options, { acuity } = {}) {
  const qualities = options.map((option) => option.quality);
  const lowest = Math.min(...qualities);
  const highest = Math.max(...qualities);
  const { weights } = SCORE;
  const urgency = acuityLevel(acuity).weight;

  return options
    .map((option) => {
      // Each factor is turned into a 0-to-1 value where 1 is best.
      const quality = highest === lowest ? 0.5 : (option.quality - lowest) / (highest - lowest);
      // An unknown distance must not look like "next door" (null / 3 is 0, and e^0 is 1).
      const proximity = Number.isFinite(option.distanceMiles)
        ? Math.exp(-Math.max(0, option.distanceMiles) / SCORE.farMiles)
        : 0;
      const waitMinutes = Number.isFinite(option.waitMinutes) ? option.waitMinutes : WAIT.typicalMinutes;
      const shortWait = Math.exp(-waitMinutes / SCORE.longWaitMinutes);

      const breakdown = {
        quality: weights.quality * quality,
        proximity: weights.proximity * proximity,
        shortWait: weights.shortWait * shortWait,
        continuity: weights.continuity * (option.seenBefore ? 1 : 0),
        delay: -weights.delay * urgency * delayCost(option.daysOut, acuity),
      };
      const score = Object.values(breakdown).reduce((total, points) => total + points, 0);
      return { ...option, score, breakdown };
    })
    .sort((a, b) => b.score - a.score);
}
