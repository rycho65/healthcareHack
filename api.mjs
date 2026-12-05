/*
FILE DESCRIPTION
----------------
The JSON API used by the React front end. server.mjs mounts it at /api.

    GET  /api/options     choices for the Refer page: specialties, insurance
                          names, acuity levels and existing patients
    GET  /api/doctors     matching doctors, nearest first when an address is given
                          ?specialty= &insurance= &address= &maxMiles=
    POST /api/referrals   save a referral (creating or updating the patient).
                          The body must carry the acuity the doctor rated.
    POST /api/feedback    save a patient's rating (1 to 5, half stars allowed,
                          e.g. 3.5) and comments for a visit:
                          { appointmentId, rating, comments }, or
                          { patientId, doctorId, rating, comments }
*/

import express from "express";
import { readFile } from "node:fs/promises";
import { Doctor, Patient, Referral, ACUITY_LEVELS } from "./db.mjs";
import { recordFeedback, FeedbackError } from "./feedback.mjs";
import { findDoctors } from "./findDoctors.mjs";

const insurances = JSON.parse(await readFile(new URL("./data/insurances.json", import.meta.url), "utf8"));
const MAX_RESULTS = 25;

// Anything that is not a string (missing, or an object) becomes "".
const text = (value) => (typeof value === "string" ? value.trim() : "");

export const api = express.Router();
api.use(express.json());

api.get("/options", async (req, res) => {
  const [specialties, patients] = await Promise.all([
    Doctor.distinct("specialty"),
    Patient.find().sort({ name: 1 }).lean(),
  ]);
  res.json({ specialties: specialties.sort(), insurances, acuityLevels: ACUITY_LEVELS, patients });
});

api.get("/doctors", async (req, res) => {
  const address = text(req.query.address);
  const maxMiles = Number(text(req.query.maxMiles)) || null;

  let found;
  try {
    found = await findDoctors({
      address,
      specialty: text(req.query.specialty),
      insurance: text(req.query.insurance),
      limit: Infinity,
    });
  } catch (error) {
    if (error.message.startsWith("Could not find the address")) {
      return res.status(400).json({ error: error.message });
    }
    throw error;
  }

  if (address && maxMiles) {
    found = found.filter((doctor) => doctor.distanceMiles !== null && doctor.distanceMiles <= maxMiles);
  }
  res.json({ total: found.length, doctors: found.slice(0, MAX_RESULTS) });
});

api.post("/referrals", async (req, res) => {
  const body = req.body ?? {};
  const name = text(body.name);
  const phone = text(body.phone);
  const insurance = text(body.insurance);
  const location = text(body.location);
  const doctorId = text(body.doctorId);
  // Any letter case is accepted; it is stored the way ACUITY_LEVELS spells it.
  const acuity = text(body.acuity).toUpperCase();

  if (!name || !phone || !insurance || !location) {
    return res.status(400).json({ error: "Name, phone, insurance and home address are required." });
  }
  // The doctor has to rate the acuity; there is no default.
  if (!ACUITY_LEVELS.includes(acuity)) {
    return res.status(400).json({ error: "Rate the acuity." });
  }
  const doctor = /^[0-9a-f]{24}$/i.test(doctorId) ? await Doctor.findById(doctorId) : null;
  if (!doctor) return res.status(400).json({ error: "Pick a doctor from the list." });

  // The same name and phone number means the same patient.
  const patient = await Patient.findOneAndUpdate(
    { name, "contactInfo.phone": phone },
    { $set: { insurance, location }, $addToSet: { doctors: doctor._id } },
    { upsert: true, returnDocument: "after", runValidators: true },
  );
  await Doctor.updateOne({ _id: doctor._id }, { $addToSet: { patients: patient._id } });

  const referral = await Referral.create({
    patient: patient._id,
    doctor: doctor._id,
    reason: text(body.reason),
    acuity,
  });
  res.status(201).json({ referral });
});

api.post("/feedback", async (req, res) => {
  const body = req.body ?? {};
  try {
    const { feedback, saved } = await recordFeedback({
      appointmentId: text(body.appointmentId),
      patientId: text(body.patientId),
      doctorId: text(body.doctorId),
      rating: body.rating,
      comments: text(body.comments),
    });
    // 201 Created the first time; 200 when this visit already had feedback.
    res.status(saved ? 201 : 200).json({ feedback, saved });
  } catch (error) {
    if (error instanceof FeedbackError) return res.status(400).json({ error: error.message });
    throw error;
  }
});

// Express finds error handlers by their four parameters.
api.use((error, req, res, next) => {
  console.error(error);
  res.status(error.status ?? 500).json({ error: "Something went wrong on the server." });
});
