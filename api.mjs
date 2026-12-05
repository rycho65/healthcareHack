/*
FILE DESCRIPTION
----------------
The JSON API the React front end (frontend/) calls. server.mjs mounts it at
/api, so a route written here as "/me" is reached at /api/me.

Signing in: each browser tab of the front end is one doctor. The front end
sends that doctor's id in the X-Doctor-Id header on every request (see
frontend/src/lib/api.js), and requireDoctor() turns it into req.doctor. Only
the demo doctors (those with a demoLabel, created by npm run seed:demo) can be
signed in as. This is a demo stand-in for real logins: there is no password.

ROUTES
------
Signing in (no sign-in needed for demo-doctors):
GET  /api/demo-doctors                 the doctors a tab can sign in as
GET  /api/me                           the signed-in doctor

Doctor A, referring (signed in):
GET  /api/options                      choices for the Refer page: specialties,
                                       insurance names, acuity levels, my patients
GET  /api/specialties                  every specialty on file
GET  /api/doctors                      doctors to refer to: bookable first, then
       ?specialty= &insurance=         nearest to `address` (default: my clinic),
       &address= &maxMiles=            each with its nextOpening -> { total, doctors }
GET  /api/doctors/:id/slots            a doctor's open times ([] if no calendar)
GET  /api/patients                     the signed-in doctor's patients
POST /api/referrals                    { doctorId, name, phone, insurance,
                                         location, reason, acuity }
                                       acuity is required: one of the
                                       acuityLevels from /api/options.
                                       -> the referral. The same name and phone
                                       means the same patient. Also texts the
                                       patient their link; `text` says whether
                                       it went: { sent, to } or { sent, reason }.

Doctor B, receiving (signed in):
GET  /api/incoming                     referrals to me where a time is picked
POST /api/incoming/:id/approve         confirm the picked time
POST /api/incoming/:id/another-time    decline it; the patient picks again

The patient, from their link (no sign-in; the token in the link is the key):
GET  /api/patient-link/:token          the referral and the open times
POST /api/patient-link/:token/pick     { start } ask for an open time
POST /api/patient-link/:token/giveback give the asked-for time back
POST /api/patient-link/:token/feedback { rating, comments } after the visit:
                                       1 to 5 stars (half stars allowed, e.g.
                                       3.5) on the experience with the doctor,
                                       plus optional comments

Errors come back as JSON: { error: "message" } with a matching HTTP status.

FUNCTION DICTIONARY
-------------------
requireDoctor(req, res, next)
    Purpose: Express middleware that finds the signed-in doctor.
    Side effects: sets req.doctor, or replies 401 if the header is missing or
                  is not a demo doctor's id.

publicDoctor(doctor)
    Purpose: the fields of a Doctor record the front end needs.
    Returns: { id, label, name, specialty, clinic, location, portrait,
               insurance, timezone, hasCalendar }

doctorReferral(referral) / patientReferral(referral, openSlots)
    Purpose: what each side of a referral may see. The patient's view leaves
             out the other doctors' contact details and the tokens.
*/

import express from "express";
import { readFile } from "node:fs/promises";
import mongoose from "mongoose";
import { Doctor, Patient, Feedback, ACUITY_LEVELS } from "./db.mjs";
import { recordFeedback, FeedbackError } from "./feedback.mjs";
import {
  ReferralError,
  approve,
  createReferral,
  givebackTime,
  incomingFor,
  offerAnotherTime,
  openSlotsFor,
  pickTime,
  referralForPatient,
  referralStatus,
  searchDoctors,
  textPatientLink,
} from "./referrals.mjs";

// The standard insurance names every Doctor.insurance entry uses.
const insurances = JSON.parse(await readFile(new URL("./data/insurances.json", import.meta.url), "utf8"));

// Anything that is not a string (missing, or an object) becomes "".
const text = (value) => (typeof value === "string" ? value.trim() : "");

// The most doctors one search returns.
const MAX_RESULTS = 25;

export const api = express.Router();

// Reads JSON request bodies into req.body (for the POST routes to come).
api.use(express.json());

export function publicDoctor(doctor) {
  return {
    id: String(doctor._id),
    label: doctor.demoLabel,
    name: doctor.name,
    specialty: doctor.specialty,
    clinic: doctor.clinic,
    location: doctor.location,
    portrait: doctor.portrait,
    insurance: doctor.insurance ?? [],
    timezone: doctor.timezone || "America/New_York",
    hasCalendar: !!doctor.calendarId,
  };
}

const patientJson = (p) => ({
  id: String(p._id),
  name: p.name,
  phone: p.contactInfo?.phone ?? "",
  insurance: p.insurance,
  location: p.location,
});

const slotJson = (slot) => ({ start: slot.start.toISOString(), end: slot.end.toISOString() });

function doctorReferral(referral) {
  const { patient, appointment } = referral;
  return {
    id: String(referral._id),
    status: referralStatus(referral),
    reason: referral.reason ?? "",
    // "" for a referral saved before acuity existed.
    acuity: referral.acuity ?? "",
    referringDoctor: publicDoctor(referral.referringDoctor),
    doctor: publicDoctor(referral.doctor),
    patient: { id: String(patient._id), name: patient.name, phone: patient.contactInfo?.phone ?? "", insurance: patient.insurance, location: patient.location },
    slot: referralStatus(referral) === "sent" ? null : slotJson(appointment),
    // Where the patient's link opens, for the demo; the front end adds its origin.
    patientPath: "/patient?r=" + encodeURIComponent(referral.patientToken),
    createdAt: referral.createdAt,
  };
}

// feedback is the Feedback record the patient sent for this visit, if any.
function patientReferral(referral, openSlots = [], feedback = null) {
  const { referringDoctor, doctor, patient, appointment } = referral;
  const status = referralStatus(referral);
  return {
    status,
    patient: { name: patient.name, insurance: patient.insurance },
    referringDoctor: { name: referringDoctor.name, clinic: referringDoctor.clinic, portrait: referringDoctor.portrait },
    doctor: publicDoctor(doctor),
    slot: status === "sent" ? null : slotJson(appointment),
    openSlots: openSlots.map(slotJson),
    // What the patient said after the visit, or null if they have not yet.
    feedback: feedback ? { rating: feedback.rating, comments: feedback.comments ?? "" } : null,
  };
}


export async function requireDoctor(req, res, next) {
  const id = req.get("X-Doctor-Id");
  // isValidObjectId stops a malformed id from reaching the database query.
  const doctor = id && mongoose.isValidObjectId(id)
    ? await Doctor.findOne({ _id: id, demoLabel: { $exists: true } }).lean()
    : null;
  if (!doctor) {
    return res.status(401).json({ error: "Choose which doctor you are first." });
  }
  req.doctor = doctor;
  next();
}

api.get("/demo-doctors", async (req, res) => {
  const doctors = await Doctor.find({ demoLabel: { $exists: true } }).sort({ demoLabel: 1 }).lean();
  res.json(doctors.map(publicDoctor));
});

api.get("/me", requireDoctor, (req, res) => {
  res.json(publicDoctor(req.doctor));
});

// ---- Doctor A: referring ----------------------------------------------------

api.get("/options", requireDoctor, async (req, res) => {
  const [specialties, patients] = await Promise.all([
    Doctor.distinct("specialty"),
    Patient.find({ doctors: req.doctor._id }).sort({ name: 1 }).lean(),
  ]);
  res.json({ specialties: specialties.sort(), insurances, acuityLevels: ACUITY_LEVELS, patients: patients.map(patientJson) });
});

api.get("/specialties", requireDoctor, async (req, res) => {
  res.json((await Doctor.distinct("specialty")).sort());
});

api.get("/doctors", requireDoctor, async (req, res) => {
  const maxMiles = Number(text(req.query.maxMiles)) || null;
  const from = text(req.query.address) || req.doctor.location;
  const doctors = await searchDoctors({
    from,
    specialty: text(req.query.specialty),
    insurance: text(req.query.insurance),
    maxMiles,
    exclude: [req.doctor._id],
  });
  // Only doctors with a linked calendar have openings to show; look up just
  // the first one for each.
  const list = await Promise.all(
    doctors.slice(0, MAX_RESULTS).map(async (d) => {
      const [next] = d.calendarId ? await openSlotsFor(d, { limit: 1 }) : [];
      return {
        ...publicDoctor(d),
        institution: d.institution,
        clinic: d.clinic || d.institution,
        distanceMiles: d.distanceMiles,
        nextOpening: next ? slotJson(next) : null,
      };
    }),
  );
  res.json({ total: doctors.length, from, doctors: list });
});

api.get("/doctors/:id/slots", requireDoctor, async (req, res) => {
  const doctor = mongoose.isValidObjectId(req.params.id) ? await Doctor.findById(req.params.id).lean() : null;
  if (!doctor) return res.status(404).json({ error: "Doctor not found." });
  res.json((await openSlotsFor(doctor)).map(slotJson));
});

api.get("/patients", requireDoctor, async (req, res) => {
  const patients = await Patient.find({ doctors: req.doctor._id }).sort({ name: 1 }).lean();
  res.json(patients.map(patientJson));
});

api.post("/referrals", requireDoctor, async (req, res) => {
  const body = req.body ?? {};
  const referral = await createReferral({
    referringDoctor: req.doctor,
    doctorId: text(body.doctorId),
    patient: { name: text(body.name), phone: text(body.phone), insurance: text(body.insurance), location: text(body.location) },
    reason: text(body.reason),
    acuity: text(body.acuity),
  });
  // Text the patient their link; the referral is saved whether or not it sends.
  const texted = await textPatientLink(referral);
  res.status(201).json({ ...doctorReferral(referral), text: texted });
});

// ---- Doctor B: receiving ----------------------------------------------------

api.get("/incoming", requireDoctor, async (req, res) => {
  res.json((await incomingFor(req.doctor)).map(doctorReferral));
});

api.post("/incoming/:id/approve", requireDoctor, async (req, res) => {
  res.json(doctorReferral(await approve(req.params.id, req.doctor)));
});

api.post("/incoming/:id/another-time", requireDoctor, async (req, res) => {
  res.json(doctorReferral(await offerAnotherTime(req.params.id, req.doctor)));
});

// ---- The patient, from their link -----------------------------------------

api.get("/patient-link/:token", async (req, res) => {
  const referral = await referralForPatient(req.params.token);
  if (!referral) return res.status(404).json({ error: "This link is not valid." });
  const status = referralStatus(referral);
  const openSlots = status === "sent" ? await openSlotsFor(referral.doctor) : [];
  // Once the visit is booked, say whether the patient has rated it already.
  const feedback = status === "approved" ? await Feedback.findOne({ appointment: referral.appointment._id }).lean() : null;
  res.json(patientReferral(referral, openSlots, feedback));
});

api.post("/patient-link/:token/pick", async (req, res) => {
  res.json(patientReferral(await pickTime(req.params.token, req.body?.start)));
});

api.post("/patient-link/:token/giveback", async (req, res) => {
  const referral = await givebackTime(req.params.token);
  res.json(patientReferral(referral, await openSlotsFor(referral.doctor)));
});

// After the visit: the patient rates their experience with the doctor.
// feedback.mjs saves it and updates the doctor's average rating. Sending it
// twice changes nothing: the first answer is kept.
api.post("/patient-link/:token/feedback", async (req, res) => {
  const referral = await referralForPatient(req.params.token);
  if (!referral) return res.status(404).json({ error: "This link is not valid." });
  if (referralStatus(referral) !== "approved") {
    return res.status(409).json({ error: "You can rate the visit once the appointment is booked." });
  }
  const { feedback } = await recordFeedback({
    appointmentId: referral.appointment._id,
    rating: req.body?.rating,
    comments: req.body?.comments,
  });
  res.json(patientReferral(referral, [], feedback));
});

// Unknown /api routes get JSON, not the HTML 404 page.
api.use((req, res) => res.status(404).json({ error: `No API route ${req.method} ${req.originalUrl}` }));

// Any error thrown in a route above ends up here. Express 5 forwards errors
// from async handlers automatically. Four parameters mark an error handler.
// eslint-disable-next-line no-unused-vars
api.use((error, req, res, next) => {
  // Problems the person can fix (wrong link, slot taken) carry their own status.
  if (error instanceof ReferralError) return res.status(error.status).json({ error: error.message });
  // e.g. a rating that is not 1 to 5 stars.
  if (error instanceof FeedbackError) return res.status(400).json({ error: error.message });
  if (error.name === "SlotTakenError") return res.status(409).json({ error: "That time was just taken. Please pick another." });
  console.error(error);
  res.status(500).json({ error: "Something went wrong on the server." });
});
