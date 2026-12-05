/*
FILE DESCRIPTION
----------------
Fills the database with MADE-UP ratings and visit history, so the scoring in
schedule/ has something to work with in the demo. Nothing here is real data.
The method and every number used are written up in docs/synthetic-data.md.

What it writes, all marked so it can be found and removed:
    Doctor.rating / ratingCount   with ratingSynthetic: true
    Patient records               with synthetic: true, named "Synthetic Patient 001"...
    VisitStats records            with synthetic: true

It never changes a real patient, a real visit, or a doctor's real rating.
Running it again first removes what the previous run made, then makes it anew.
The random numbers come from a fixed seed, so every run produces the same data.

Run: npm run seed:synthetic            make the synthetic data
     npm run seed:synthetic -- --clear only remove it
*/

import mongoose from "mongoose";
import { readFile } from "node:fs/promises";
import { Doctor, Patient, VisitStats, connectToDatabase } from "../db.mjs";
import { geocode, milesBetween } from "../geo.mjs";
import { NO_SHOW } from "../schedule/constants.mjs";

const SEED = 2026;
const PATIENT_COUNT = 120;
const VISITS_PER_DOCTOR = [3, 8]; // each doctor gets between 3 and 8 visits
const HISTORY_DAYS = 365; // visits fall in the year before today
const DAY = 86_400_000;
const MINUTE = 60_000;

// Real Manhattan street addresses, used only as homes for synthetic patients
// so that distances to doctors are real distances.
const HOME_ADDRESSES = [
  "200 W 72nd St, New York, NY 10023",
  "350 E 86th St, New York, NY 10028",
  "100 W 125th St, New York, NY 10027",
  "250 W 23rd St, New York, NY 10011",
  "500 W 181st St, New York, NY 10033",
  "300 E 34th St, New York, NY 10016",
  "400 W 50th St, New York, NY 10019",
  "150 Columbus Ave, New York, NY 10023",
  "600 W 111th St, New York, NY 10025",
  "45 Wall St, New York, NY 10005",
  "120 E 14th St, New York, NY 10003",
  "1500 Lexington Ave, New York, NY 10029",
];

// The kinds of patient we generate. "share" is the fraction of patients of
// that kind; noShowRate is their chance of missing a typical appointment;
// lateMinutes and lateSpread describe when they arrive (average and standard
// deviation, in minutes after the scheduled time).
const PROFILES = [
  { kind: "reliable", share: 0.6, noShowRate: 0.05, lateMinutes: 0, lateSpread: 5 },
  { kind: "average", share: 0.25, noShowRate: 0.15, lateMinutes: 5, lateSpread: 10 },
  { kind: "often misses", share: 0.1, noShowRate: 0.45, lateMinutes: 8, lateSpread: 12 },
  { kind: "often late", share: 0.05, noShowRate: 0.1, lateMinutes: 20, lateSpread: 10 },
];

// ---------- Random numbers ----------

// A small seeded generator (mulberry32). Unlike Math.random(), it gives the
// same sequence every time for the same seed.
function makeRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const random = makeRandom(SEED);
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const between = (low, high) => low + Math.floor(random() * (high - low + 1));
const pick = (list) => list[Math.floor(random() * list.length)];
// A bell-curve number (Box-Muller method).
const normal = (mean, spread) =>
  mean + spread * Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
// A number that is usually near "typical" but occasionally much larger.
const skewed = (typical, spread) => Math.exp(normal(Math.log(typical), spread));

const logit = (probability) => Math.log(probability / (1 - probability));
const inverseLogit = (value) => 1 / (1 + Math.exp(-value));

// ---------- Removing earlier synthetic data ----------

async function clearSynthetic() {
  const [visits, patients, doctors] = await Promise.all([
    VisitStats.deleteMany({ synthetic: true }),
    Patient.deleteMany({ synthetic: true }),
    Doctor.updateMany({ ratingSynthetic: true }, { $unset: { rating: "", ratingSynthetic: "" }, $set: { ratingCount: 0 } }),
  ]);
  console.log(
    `Removed ${visits.deletedCount} synthetic visits, ${patients.deletedCount} synthetic patients, ` +
      `and the synthetic ratings of ${doctors.modifiedCount} doctors.`,
  );
}

// ---------- Making the data ----------

// Each doctor gets a hidden "true" quality and typical wait, and the ratings
// and visits are drawn around those, so the scoring models have a real
// pattern to find.
function makeDoctorTraits(doctor) {
  const trueQuality = clamp(normal(4.3, 0.35), 3, 5);
  const typicalWait = clamp(skewed(18, 0.5), 5, 75);
  // About 1 doctor in 12 has no ratings yet.
  const ratingCount = random() < 0.08 ? 0 : clamp(Math.round(skewed(25, 1)), 1, 400);
  // The average of many ratings sits close to the true quality; of few, less so.
  const rating = ratingCount ? Math.round(clamp(normal(trueQuality, 0.6 / Math.sqrt(ratingCount)), 1, 5) * 100) / 100 : undefined;
  return { doctor, typicalWait, ratingCount, rating };
}

function makePatient(index, homes, insurances) {
  let roll = random();
  const profile = PROFILES.find((candidate) => (roll -= candidate.share) < 0) ?? PROFILES[0];
  const home = pick(homes);
  return {
    profile,
    home,
    record: new Patient({
      name: `Synthetic Patient ${String(index + 1).padStart(3, "0")}`,
      insurance: pick(insurances),
      location: home.address,
      // No phone or email on purpose: nothing should ever be sent to these.
      synthetic: true,
    }),
  };
}

function makeVisit(traits, patient, coordinatesByLocation, now) {
  // A weekday in the past year, on the half hour between 9:00 and 16:30.
  const scheduledTime = new Date(now - between(1, HISTORY_DAYS) * DAY);
  while (scheduledTime.getDay() === 0 || scheduledTime.getDay() === 6) scheduledTime.setDate(scheduledTime.getDate() - 1);
  scheduledTime.setHours(between(9, 16), pick([0, 30]), 0, 0);

  const leadDays = clamp(Math.round(skewed(7, 0.8)), 0, 60);
  const office = coordinatesByLocation[traits.doctor.location];
  const distanceMiles = office ? Math.round(milesBetween(patient.home, office) * 10) / 10 : undefined;

  // The same adjustment Model A uses: booking further ahead or further away
  // makes a miss more likely.
  const missChance = inverseLogit(
    logit(patient.profile.noShowRate) +
      NO_SHOW.leadWeight * (Math.log(1 + leadDays) - Math.log(1 + NO_SHOW.typicalLeadDays)) +
      NO_SHOW.distanceWeight * ((distanceMiles ?? NO_SHOW.typicalDistanceMiles) - NO_SHOW.typicalDistanceMiles),
  );
  const attended = random() >= missChance;

  return new VisitStats({
    doctor: traits.doctor._id,
    bookedAt: new Date(scheduledTime.getTime() - leadDays * DAY),
    scheduledTime,
    success: attended,
    distanceMiles,
    // Arrival time and wait only exist for visits that happened.
    time: attended
      ? new Date(scheduledTime.getTime() + Math.round(normal(patient.profile.lateMinutes, patient.profile.lateSpread)) * MINUTE)
      : undefined,
    waitTimeMinutes: attended ? Math.round(clamp(traits.typicalWait * skewed(1, 0.4), 0, 180)) : undefined,
    synthetic: true,
  });
}

async function geocodeHomes() {
  const homes = [];
  for (const address of HOME_ADDRESSES) {
    // The geocoder sometimes times out, so each address gets three tries.
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const coordinates = await geocode(address).catch(() => null);
      if (coordinates) {
        homes.push({ address, ...coordinates });
        break;
      }
    }
  }
  if (homes.length < 4) throw new Error("Could not geocode enough home addresses; try again.");
  return homes;
}

async function main() {
  await connectToDatabase();
  await clearSynthetic();
  if (process.argv.includes("--clear")) return mongoose.disconnect();

  const readJson = async (name) => JSON.parse(await readFile(new URL(`../data/${name}`, import.meta.url), "utf8"));
  const [coordinatesByLocation, insurances, homes] = await Promise.all([
    readJson("locations.json"),
    readJson("insurances.json"),
    geocodeHomes(),
  ]);

  // Sorted so the same doctor always gets the same random numbers.
  const doctors = await Doctor.find().sort({ name: 1, location: 1 }).lean();
  const allTraits = doctors.map(makeDoctorTraits);

  // Ratings: only for doctors who have no real ratings.
  const rated = allTraits.filter(({ doctor }) => !doctor.ratingCount);
  await Doctor.bulkWrite(
    rated.map(({ doctor, rating, ratingCount }) => ({
      updateOne: {
        filter: { _id: doctor._id },
        update: rating === undefined
          ? { $set: { ratingCount: 0, ratingSynthetic: true }, $unset: { rating: "" } }
          : { $set: { rating, ratingCount, ratingSynthetic: true } },
      },
    })),
  );

  const patients = Array.from({ length: PATIENT_COUNT }, (_, index) => makePatient(index, homes, insurances));
  const now = Date.now();
  const visits = [];
  for (const traits of allTraits) {
    for (let count = between(...VISITS_PER_DOCTOR); count > 0; count -= 1) {
      const patient = pick(patients);
      const visit = makeVisit(traits, patient, coordinatesByLocation, now);
      visits.push(visit);
      patient.record.visitStats.push(visit._id);
      // A patient "has" a doctor once they have attended a visit there.
      if (visit.success) patient.record.doctors.addToSet(traits.doctor._id);
    }
  }
  await VisitStats.insertMany(visits);
  await Patient.insertMany(patients.map((patient) => patient.record));

  const missed = visits.filter((visit) => !visit.success).length;
  console.log(`Seed ${SEED}. Homes geocoded: ${homes.length} of ${HOME_ADDRESSES.length}.`);
  console.log(`Ratings: ${rated.filter((t) => t.ratingCount).length} doctors rated, ${rated.filter((t) => !t.ratingCount).length} left unrated, ${allTraits.length - rated.length} skipped (real ratings).`);
  console.log(`Patients: ${patients.length} (${PROFILES.map((p) => `${patients.filter((x) => x.profile === p).length} ${p.kind}`).join(", ")}).`);
  console.log(`Visits: ${visits.length}, of which ${missed} missed (${Math.round((100 * missed) / visits.length)}%).`);
  await mongoose.disconnect();
}

await main();
