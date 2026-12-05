/*
FILE DESCRIPTION
----------------
Creates the two doctors the front-end demo signs in as, plus Doctor A's
patients:

    Doctor A  Dr FeeFee, internal medicine. Refers a patient to Doctor B.
    Doctor B  Dr RyanAlex, cardiology. Sees the patient in Incoming patients
              once the patient has picked a time, then approves it. Linked to
              the Google Calendar in GOOGLE_TEST_CALENDAR_ID.

The names, clinics and portraits match the people already drawn in the front
end (frontend/src/data/mock.js), so the screens look the same with real data.

Safe to run more than once: doctors are matched on demoLabel and patients on
name, and updated in place, so re-running never creates duplicates.

Run: npm run seed:demo   (needs MONGODB_URI, and GOOGLE_TEST_CALENDAR_ID for
                          Doctor B's calendar, in .env)
*/

import mongoose from "mongoose";
import { Doctor, Patient, connectToDatabase } from "../db.mjs";

const DOCTORS = [
  {
    demoLabel: "Doctor A",
    name: "Dr FeeFee",
    specialty: "Internal medicine",
    clinic: "Chelsea Primary Care",
    location: "200 W 20th St, New York, NY 10011",
    portrait: "/portraits/feefee_sq.svg",
    insurance: ["Aetna", "Cigna", "Anthem Blue Cross Blue Shield", "UnitedHealthcare"],
  },
  {
    demoLabel: "Doctor B",
    name: "Dr RyanAlex",
    specialty: "Cardiology",
    clinic: "Eastside Heart Center",
    location: "410 E 61st St, New York, NY 10065",
    portrait: "/portraits/ryanalex_sq.svg",
    insurance: ["Aetna", "Cigna", "Anthem Blue Cross Blue Shield", "Healthfirst"],
    calendarId: process.env.GOOGLE_TEST_CALENDAR_ID,
  },
];

// Doctor A's patients. Made up, except Prisha LLM's phone: the demo texts her
// patient link to it, so it is the team's test phone (SENDBLUE_TO_NUMBER).
// The others are 555 numbers and are never texted.
const PATIENTS = [
  {
    name: "Prisha LLM",
    insurance: "Aetna",
    location: "214 W 23rd St, New York, NY 10011",
    contactInfo: { phone: "(201) 675-1479" },
  },
  {
    name: "Omar Haddad",
    insurance: "Anthem Blue Cross Blue Shield",
    location: "31-18 37th Ave, Queens, NY 11101",
    contactInfo: { phone: "(646) 555-0117" },
  },
  {
    name: "June Castellanos",
    insurance: "Cigna",
    location: "402 Atlantic Ave, Brooklyn, NY 11217",
    contactInfo: { phone: "(718) 555-0163" },
  },
];

if (!process.env.GOOGLE_TEST_CALENDAR_ID) {
  console.warn("GOOGLE_TEST_CALENDAR_ID is not set, so Doctor B uses made-up office hours (officeHours.mjs).");
}

await connectToDatabase();

const saved = {};
for (const { demoLabel, ...fields } of DOCTORS) {
  // upsert: update the doctor with this label, or create it if missing.
  saved[demoLabel] = await Doctor.findOneAndUpdate(
    { demoLabel },
    { $set: { demoLabel, ...fields } },
    { upsert: true, returnDocument: "after" },
  );
}

const doctorA = saved["Doctor A"];
const patientIds = [];
for (const fields of PATIENTS) {
  const patient = await Patient.findOneAndUpdate(
    { name: fields.name },
    // $addToSet adds Doctor A to the patient's doctors only if missing.
    { $set: fields, $addToSet: { doctors: doctorA._id } },
    { upsert: true, returnDocument: "after" },
  );
  patientIds.push(patient._id);
}
await Doctor.updateOne({ _id: doctorA._id }, { $addToSet: { patients: { $each: patientIds } } });

for (const [label, doctor] of Object.entries(saved)) {
  console.log(`${label}: ${doctor.name} (${doctor._id})${doctor.calendarId ? ", calendar linked" : ""}`);
}
console.log(`Doctor A's patients: ${PATIENTS.map((p) => p.name).join(", ")}`);
await mongoose.disconnect();
