/*
FILE DESCRIPTION
----------------
Finds doctors a patient can be referred to.

Static for now: it only reads doctors already saved in MongoDB and the
coordinates saved in data/locations.json. It never re-scrapes anything.

FUNCTION DICTIONARY
-------------------
findDoctors({ address, specialty, insurance, limit })
    Purpose: list the doctors that match, nearest first.
    Parameters (all optional):
        address    where the patient is, e.g. "350 5th Ave, New York, NY 10118"
        specialty  exact Doctor.specialty, e.g. "Cardiology"
        insurance  one name from data/insurances.json, e.g. "Aetna"
        limit      the most doctors to return (default 10)
    Returns: a Promise of an array of plain objects, one per doctor:
        { _id, name, specialty, location, insurance, patients, schedule,
          network, distanceMiles }
        These are the Doctor records from the database plus distanceMiles.
        distanceMiles is null when no address was given or the doctor's
        location has no saved coordinates. The array is empty if nothing matches.
    Side effects: one database query; one geocoder request if address is given.
        Call connectToDatabase() first. Throws if the address cannot be found.

rankByDistance(doctors, origin)
    Purpose: add distanceMiles to each doctor and sort nearest first.
    Parameters: doctors, an array of doctor objects; origin, { lat, lng } or null
    Returns: a new array; the input is not changed
*/

import { readFile } from "node:fs/promises";
import { Doctor } from "./db.mjs";
import { geocode, milesBetween } from "./geo.mjs";

// { "<Doctor.location>": { lat, lng } }, written by scrape/build.mjs.
const coordinatesByLocation = JSON.parse(await readFile(new URL("./data/locations.json", import.meta.url), "utf8"));

export function rankByDistance(doctors, origin) {
  return doctors
    .map((doctor) => {
      const coordinates = coordinatesByLocation[doctor.location];
      const distanceMiles = origin && coordinates ? Math.round(milesBetween(origin, coordinates) * 10) / 10 : null;
      return { ...doctor, distanceMiles };
    })
    // Doctors without a distance go last.
    .sort((a, b) => (a.distanceMiles ?? Infinity) - (b.distanceMiles ?? Infinity));
}

export async function findDoctors({ address, specialty, insurance, limit = 10 } = {}) {
  const filter = {};
  if (specialty) filter.specialty = specialty;
  // Matches when the doctor's insurance list contains this name.
  if (insurance) filter.insurance = insurance;

  let origin = null;
  if (address) {
    origin = await geocode(address);
    if (!origin) throw new Error(`Could not find the address "${address}".`);
  }

  // .lean() returns plain objects instead of Mongoose documents.
  const doctors = await Doctor.find(filter).lean();
  return rankByDistance(doctors, origin).slice(0, limit);
}
