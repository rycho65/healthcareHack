/*
FILE DESCRIPTION
----------------
Loads data/doctors.json into MongoDB using the Doctor model from db.mjs.

Safe to run more than once: a doctor is matched on name + location and updated
in place, so re-running never creates duplicates. Fields that are not in the
Doctor schema (npi, institution) are dropped by Mongoose.

Run: npm run seed   (needs MONGODB_URI in .env)
*/

import mongoose from "mongoose";
import { readFile } from "node:fs/promises";
import { Doctor, connectToDatabase } from "../db.mjs";

const doctors = JSON.parse(await readFile(new URL("../data/doctors.json", import.meta.url), "utf8"));

await connectToDatabase();
const result = await Doctor.bulkWrite(
  doctors.map(({ name, specialty, location, insurance }) => ({
    updateOne: {
      filter: { name, location },
      update: { $set: { specialty, insurance } },
      upsert: true,
    },
  })),
);
console.log(`Doctors added: ${result.upsertedCount}, already present: ${result.matchedCount}`);
await mongoose.disconnect();
