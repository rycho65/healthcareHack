/*
FILE DESCRIPTION
----------------
The JSON API the React front end (frontend/) calls. server.mjs mounts it at
/api.

Signing in: a doctor sets themselves up once (name, specialty, clinic address).
The front end sends that doctor's id in the X-Doctor-Id header. There is no
password: this is for local use only.

ROUTES
------
POST /api/users                     { name, specialty, address } -> the doctor
GET  /api/specialties               every specialty on file (no sign-in)

Signed in:
GET  /api/me
POST /api/chat                      { conversationId, message } -> a stream of
                                    JSON lines (see agent.mjs)
POST /api/chat/send                 { conversationId, proposalId } the Send
                                    button: saves the referral, texts the patient
GET  /api/chat/doctors/:id/times    three open times for the in-chat form
                                    (?conversationId= &include=)
POST /api/chat/referral             { conversationId, formId, optionIds, patient,
                                    urgency } the form's Send button; no model call
GET  /api/options                   choices for the referral forms
GET  /api/doctors                   doctors to refer to (?specialty= &insurance=
                                    &address= &maxMiles= &sort=)
GET  /api/doctors/:id/slots         a doctor's open times
GET  /api/patients
POST /api/referrals                 the manual Refer page's referral

The patient, from their link (the token in the link is the key):
GET  /api/patient-link/:token
POST /api/patient-link/:token/pick     { start, doctorId } asks for the time
POST /api/patient-link/:token/giveback

The specialist's screen (no password: local use only):
GET  /api/specialist/:id                requests and calendar
POST /api/specialist/:id/appointments/:appointmentId/accept
POST /api/specialist/:id/appointments/:appointmentId/decline   also texts the
                                        patient fresh choices

Errors come back as JSON: { error: "message" } with a matching HTTP status.
*/

import express from "express";
import { readFile } from "node:fs/promises";
import mongoose from "mongoose";
import { Doctor, Patient } from "./db.mjs";
import {
  ReferralError,
  createReferral,
  givebackTime,
  openOptions,
  openSlotsFor,
  pickTime,
  referralForPatient,
  referralStatus,
  searchDoctors,
  textPatientLink,
  wasDeclined,
} from "./referrals.mjs";
import { acceptAppointment, declineAppointment, specialistView } from "./specialist.mjs";
import { rankDoctors } from "./rank.mjs";
import { geocode } from "./geo.mjs";
import { chat, conversationFor, doctorTimes, findConversation, sendForm, sendProposal } from "./agent.mjs";

// The standard insurance names every Doctor.insurance entry uses.
const insurances = JSON.parse(await readFile(new URL("./data/insurances.json", import.meta.url), "utf8"));

// Anything that is not a string (missing, or an object) becomes "".
const text = (value) => (typeof value === "string" ? value.trim() : "");

// The most doctors the Refer page offers.
const MAX_RESULTS = 10;

export const api = express.Router();

// Reads JSON request bodies into req.body (for the POST routes to come).
api.use(express.json());

export function publicDoctor(doctor) {
  return {
    id: String(doctor._id),
    name: doctor.name,
    specialty: doctor.specialty,
    clinic: doctor.clinic,
    location: doctor.location,
    portrait: doctor.portrait,
    insurance: doctor.insurance ?? [],
    timezone: doctor.timezone || "America/New_York",
    hasCalendar: true,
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
    timeline: referral.timeline ?? "",
    referringDoctor: publicDoctor(referral.referringDoctor),
    doctor: publicDoctor(referral.doctor),
    patient: { id: String(patient._id), name: patient.name, phone: patient.contactInfo?.phone ?? "", insurance: patient.insurance, location: patient.location },
    slot: referralStatus(referral) === "sent" ? null : slotJson(appointment),
    // Where the patient's link opens, for the demo; the front end adds its origin.
    patientPath: "/patient?r=" + encodeURIComponent(referral.patientToken),
    createdAt: referral.createdAt,
  };
}

function patientReferral(referral, { openSlots = [], options = [] } = {}) {
  const { referringDoctor, doctor, patient, appointment } = referral;
  const status = referralStatus(referral);
  return {
    status,
    patient: { name: patient.name, insurance: patient.insurance },
    referringDoctor: { name: referringDoctor.name, clinic: referringDoctor.clinic, portrait: referringDoctor.portrait },
    doctor: publicDoctor(doctor),
    slot: status === "sent" ? null : slotJson(appointment),
    options: options.map((o) => ({ ...slotJson(o.slot), doctor: publicDoctor(o.doctor) })),
    openSlots: openSlots.map(slotJson),
    declined: referral.declined?.length
      ? { start: referral.declined.at(-1).start, doctorName: referral.declined.at(-1).doctor?.name ?? "The specialist" }
      : null,
  };
}

// The patient's view with the times they can still choose from.
async function patientView(referral) {
  if (referralStatus(referral) !== "sent") return patientReferral(referral);
  const [options, openSlots] = await Promise.all([openOptions(referral), openSlotsFor(referral.doctor)]);
  return patientReferral(referral, { options, openSlots: openSlots.filter((s) => !wasDeclined(referral, referral.doctor._id, s.start)) });
}

export async function requireDoctor(req, res, next) {
  const id = req.get("X-Doctor-Id");
  // isValidObjectId stops a malformed id from reaching the database query.
  const doctor = id && mongoose.isValidObjectId(id) ? await Doctor.findOne({ _id: id, appUser: true }).lean() : null;
  if (!doctor) return res.status(401).json({ error: "Set up your profile first." });
  req.doctor = doctor;
  next();
}

api.get("/specialties", async (req, res) => {
  res.json((await Doctor.distinct("specialty")).sort());
});

api.post("/users", async (req, res) => {
  const name = text(req.body?.name);
  const specialty = text(req.body?.specialty);
  const location = text(req.body?.address);
  if (!name || !specialty || !location) return res.status(400).json({ error: "Enter your name, specialty and clinic address." });
  const point = await geocode(location).catch(() => null);
  if (!point) return res.status(400).json({ error: "Could not find that address. Include street, city and ZIP." });
  // The same name and address means the same doctor coming back.
  const doctor = await Doctor.findOneAndUpdate(
    { appUser: true, name, location },
    { $set: { specialty } },
    { upsert: true, returnDocument: "after", runValidators: true },
  ).lean();
  res.status(201).json(publicDoctor(doctor));
});

api.get("/me", requireDoctor, (req, res) => {
  res.json(publicDoctor(req.doctor));
});

// ---- The chat ---------------------------------------------------------------

api.post("/chat", requireDoctor, async (req, res) => {
  const message = text(req.body?.message);
  if (!message || message.length > 4000) return res.status(400).json({ error: "Type a message (up to 4000 characters)." });
  const conversation = conversationFor(text(req.body?.conversationId), req.doctor);

  res.set({ "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-cache" });
  const emit = (event) => res.write(JSON.stringify(event) + "\n");
  emit({ type: "conversation", id: conversation.id });
  try {
    await chat(conversation, req.doctor, message, emit);
    emit({ type: "done" });
  } catch (error) {
    console.error("Chat failed:", error.message);
    emit({ type: "error", error: error instanceof ReferralError ? error.message : "The assistant could not answer. Please try again." });
  }
  res.end();
});

api.post("/chat/send", requireDoctor, async (req, res) => {
  const conversation = findConversation(text(req.body?.conversationId), req.doctor);
  if (!conversation) return res.status(404).json({ error: "This chat has expired (the server restarted). Start a new chat." });
  res.status(201).json(await sendProposal(conversation, req.doctor, text(req.body?.proposalId)));
});

api.get("/chat/doctors/:id/times", requireDoctor, async (req, res) => {
  const conversation = findConversation(text(req.query.conversationId), req.doctor);
  res.json(await doctorTimes(conversation, req.params.id, text(req.query.include)));
});

api.post("/chat/referral", requireDoctor, async (req, res) => {
  const body = req.body ?? {};
  const conversation = conversationFor(text(body.conversationId), req.doctor);
  const result = await sendForm(conversation, req.doctor, text(body.formId), {
    option_ids: Array.isArray(body.optionIds) ? body.optionIds.map(text) : [],
    new_patient: {
      name: text(body.patient?.name),
      phone: text(body.patient?.phone),
      insurance: text(body.patient?.insurance),
      home_address: text(body.patient?.location),
    },
    urgency: text(body.urgency) || undefined,
    reason: text(body.reason).slice(0, 500),
  });
  res.status(201).json({ conversationId: conversation.id, ...result });
});

// ---- Referring ----------------------------------------------------

api.get("/options", requireDoctor, async (req, res) => {
  const [specialties, patients] = await Promise.all([
    Doctor.distinct("specialty"),
    // Synthetic patients only exist to give the ranking some visit history.
    Patient.find({ doctors: req.doctor._id, synthetic: { $ne: true } }).sort({ name: 1 }).lean(),
  ]);
  res.json({ specialties: specialties.sort(), insurances, patients: patients.map(patientJson) });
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
  // Rank every match, then keep only the top few.
  const ranked = (await rankDoctors(doctors, { sort: text(req.query.sort) })).slice(0, MAX_RESULTS);
  // Look up the first opening of each.
  const list = await Promise.all(
    ranked.map(async (d) => {
      const [next] = await openSlotsFor(d, { limit: 1 });
      return {
        ...publicDoctor(d),
        institution: d.institution,
        clinic: d.clinic || d.institution,
        distanceMiles: d.distanceMiles,
        rating: d.rating ?? null,
        ratingSynthetic: !!d.ratingSynthetic,
        waitMinutes: d.waitMinutes,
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
    timeline: text(body.timeline),
  });
  // Text the patient their link; the referral is saved whether or not it sends.
  const texted = await textPatientLink(referral);
  res.status(201).json({ ...doctorReferral(referral), text: texted });
});

// ---- The patient, from their link -----------------------------------------

api.get("/patient-link/:token", async (req, res) => {
  const referral = await referralForPatient(req.params.token);
  if (!referral) return res.status(404).json({ error: "This link is not valid." });
  res.json(await patientView(referral));
});

api.post("/patient-link/:token/pick", async (req, res) => {
  res.json(await patientView(await pickTime(req.params.token, req.body?.start, text(req.body?.doctorId) || undefined)));
});

api.post("/patient-link/:token/giveback", async (req, res) => {
  res.json(await patientView(await givebackTime(req.params.token)));
});

// ---- The specialist ---------------------------------------------------------

api.get("/specialist/:id", async (req, res) => {
  res.json(await specialistView(req.params.id));
});

api.post("/specialist/:id/appointments/:appointmentId/accept", async (req, res) => {
  res.json(await acceptAppointment(req.params.id, req.params.appointmentId));
});

api.post("/specialist/:id/appointments/:appointmentId/decline", async (req, res) => {
  res.json(await declineAppointment(req.params.id, req.params.appointmentId));
});

// Unknown /api routes get JSON, not the HTML 404 page.
api.use((req, res) => res.status(404).json({ error: `No API route ${req.method} ${req.originalUrl}` }));

// Any error thrown in a route above ends up here. Express 5 forwards errors
// from async handlers automatically. Four parameters mark an error handler.
// eslint-disable-next-line no-unused-vars
api.use((error, req, res, next) => {
  // Problems the person can fix (wrong link, slot taken) carry their own status.
  if (error instanceof ReferralError) return res.status(error.status).json({ error: error.message });
  if (error.name === "CalendarError") {
    console.error(error.message);
    return res.status(502).json({ error: error.message });
  }
  if (error.name === "SlotTakenError") return res.status(409).json({ error: "That time was just taken. Please pick another." });
  console.error(error);
  res.status(500).json({ error: "Something went wrong on the server." });
});
