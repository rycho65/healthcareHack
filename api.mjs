/*
FILE DESCRIPTION
----------------
The JSON API the React front end (frontend/) calls. server.mjs mounts it at
/api, so a route written here as "/me" is reached at /api/me.

Signing in: each browser tab of the front end is one doctor. The front end
sends that doctor's id in the X-Doctor-Id header on every request (see
frontend/src/lib/api.js), and requireDoctor() turns it into req.doctor. Any
doctor on file can sign in: the sign-in page finds them by name (GET
/api/sign-in/search), and "View as" on a sent referral opens Incoming as the
specialist. This is a demo stand-in for real logins: there is no password.

ROUTES
------
Signing in (no sign-in needed for these two):
GET  /api/sign-in/search?q=            up to 8 doctors whose name contains q
                                       (2+ letters), names starting with it first
GET  /api/demo-doctors                 the demo doctors (npm run seed:demo)
GET  /api/me                           the signed-in doctor

Referring, with the chat assistant (signed in; see agent.mjs):
POST /api/chat                         { conversationId, message } -> a stream
                                       of JSON lines
POST /api/chat/send                    { conversationId, proposalId } the Send
                                       button: saves the referral, texts the patient
GET  /api/chat/doctors/:id/times       three open times for the in-chat form
                                       (?conversationId= &include=)
POST /api/chat/referral                { conversationId, formId, optionIds,
                                       patient, urgency, reason } the form's
                                       Send button; no model call

Referring by browsing doctors (signed in):
GET  /api/options                      choices for the referral forms: specialties,
                                       insurance names, my patients
GET  /api/specialties                  every specialty on file
GET  /api/doctors                      doctors to refer to, best match first
       ?specialty= &insurance=         (or nearest with sort=distance), from
       &address= &maxMiles= &sort=     `address` (default: my clinic) -> { total, doctors }
GET  /api/doctors/:id/slots            a doctor's open times
GET  /api/patients                     the signed-in doctor's patients
POST /api/referrals                    { doctorId, name, phone, insurance,
                                         location, reason, timeline }
                                       -> the referral. Also texts the patient
                                       their link: `text` is { sent, to } or
                                       { sent, reason }.

The specialist, receiving (signed in):
GET  /api/incoming                     referrals to me where a time is picked
POST /api/incoming/:id/approve         accept the picked time
POST /api/incoming/:id/another-time    decline it: the time is swapped for a
                                       fresh one and the patient is texted
                                       their choices again (specialist.mjs)

The patient, from their link (no sign-in; the token in the link is the key):
GET  /api/patient-link/:token          the referral, the recommended options
                                       still open, and other open times
POST /api/patient-link/:token/pick     { start, doctorId } ask for that time
POST /api/patient-link/:token/giveback give the asked-for time back
POST /api/patient-link/:token/feedback { rating, comments } after the visit:
                                       1 to 5 stars (half stars allowed, e.g.
                                       3.5) on the experience with the doctor,
                                       plus optional comments. Needs the time
                                       accepted. -> the referral as in the GET,
                                       with feedback: { rating, comments }

Errors come back as JSON: { error: "message" } with a matching HTTP status.

FUNCTION DICTIONARY
-------------------
requireDoctor(req, res, next)
    Purpose: Express middleware that finds the signed-in doctor.
    Side effects: sets req.doctor, or replies 401 if the header is missing or
                  is not a doctor on file.

publicDoctor(doctor)
    Purpose: the fields of a Doctor record the front end needs.
    Returns: { id, label, name, specialty, clinic, location, portrait,
               insurance, timezone, hasCalendar }

doctorReferral(referral) / patientReferral(referral, { openSlots, options }, feedback)
    Purpose: what each side of a referral may see. The patient's view leaves
             out the other doctors' contact details and the tokens.
*/

import express from "express";
import { readFile } from "node:fs/promises";
import mongoose from "mongoose";
import { Doctor, Patient, Referral } from "./db.mjs";
import {
  ReferralError,
  createReferral,
  feedbackForPatient,
  givebackTime,
  incomingFor,
  openOptions,
  openSlotsFor,
  pickTime,
  referralForPatient,
  referralStatus,
  searchDoctors,
  sendFeedback,
  textPatientLink,
  wasDeclined,
} from "./referrals.mjs";
import { acceptAppointment, declineAppointment } from "./specialist.mjs";
import { rankDoctors } from "./rank.mjs";
import { chat, conversationFor, doctorTimes, findConversation, sendForm, sendProposal } from "./agent.mjs";

// The standard insurance names every Doctor.insurance entry uses.
const insurances = JSON.parse(await readFile(new URL("./data/insurances.json", import.meta.url), "utf8"));

// Anything that is not a string (missing, or an object) becomes "".
const text = (value) => (typeof value === "string" ? value.trim() : "");

// The most doctors the Browse doctors page offers.
const MAX_RESULTS = 10;

export const api = express.Router();

// Reads JSON request bodies into req.body (for the POST routes to come).
api.use(express.json());

// A round picture with the doctor's initials, for doctors without a portrait.
// "Thara Ali, MD" -> "TA". Returned as a data: URL, so it works as an <img> src.
function initialsPortrait(name = "") {
  const words = name.split(",")[0].replace(/^Dr\.?\s+/i, "").trim().split(/\s+/);
  const letters = (words[0]?.[0] ?? "") + (words.length > 1 ? words.at(-1)[0] : "");
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="32" fill="#d9dce1"/>` +
    `<text x="32" y="33" text-anchor="middle" dominant-baseline="middle" font-family="system-ui, sans-serif" ` +
    `font-size="24" font-weight="600" fill="#1c1f24">${letters.toUpperCase().replace(/[^A-Z]/g, "")}</text></svg>`;
  return "data:image/svg+xml," + encodeURIComponent(svg);
}

export function publicDoctor(doctor) {
  return {
    id: String(doctor._id),
    label: doctor.demoLabel,
    name: doctor.name,
    specialty: doctor.specialty,
    clinic: doctor.clinic,
    location: doctor.location,
    portrait: doctor.portrait || initialsPortrait(doctor.name),
    insurance: doctor.insurance ?? [],
    timezone: doctor.timezone || "America/New_York",
    // Every doctor is booked on the shared calendar (calendar.mjs).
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

function patientReferral(referral, { openSlots = [], options = [] } = {}, feedback = null) {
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
    // What the patient said after the visit, or null if they have not yet.
    feedback: feedback ? { rating: feedback.rating, comments: feedback.comments ?? "" } : null,
  };
}

// The patient's view: the times they can still choose from, or once the visit
// is booked, whether they have rated it.
async function patientView(referral) {
  const status = referralStatus(referral);
  if (status === "approved") return patientReferral(referral, {}, await feedbackForPatient(referral.patientToken));
  if (status !== "sent") return patientReferral(referral);
  const [options, openSlots] = await Promise.all([openOptions(referral), openSlotsFor(referral.doctor)]);
  return patientReferral(referral, { options, openSlots: openSlots.filter((s) => !wasDeclined(referral, referral.doctor._id, s.start)) });
}

export async function requireDoctor(req, res, next) {
  const id = req.get("X-Doctor-Id");
  // isValidObjectId stops a malformed id from reaching the database query.
  const doctor = id && mongoose.isValidObjectId(id) ? await Doctor.findById(id).lean() : null;
  if (!doctor) {
    return res.status(401).json({ error: "Choose which doctor you are first." });
  }
  req.doctor = doctor;
  next();
}

// Escapes characters that mean something in a regular expression, so a typed
// name like "O'Brien (Jr" is matched as plain text.
const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

api.get("/sign-in/search", async (req, res) => {
  const q = text(req.query.q);
  if (q.length < 2) return res.json([]);
  const doctors = await Doctor.find({ name: new RegExp(escapeRegex(q), "i") })
    .sort({ name: 1 })
    .limit(50)
    .lean();
  // Names that start with what was typed come first ("Ry" -> "Ryan" before "Bryant").
  const starts = (d) => d.name.replace(/^Dr\.?\s+/i, "").toLowerCase().startsWith(q.toLowerCase());
  doctors.sort((a, b) => Number(starts(b)) - Number(starts(a)));
  res.json(doctors.slice(0, 8).map((d) => ({ ...publicDoctor(d), institution: d.institution })));
});

api.get("/demo-doctors", async (req, res) => {
  const doctors = await Doctor.find({ demoLabel: { $exists: true } }).sort({ demoLabel: 1 }).lean();
  res.json(doctors.map(publicDoctor));
});

api.get("/me", requireDoctor, (req, res) => {
  res.json(publicDoctor(req.doctor));
});

// ---- Referring with the chat assistant -------------------------------------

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

// ---- Referring by browsing doctors ------------------------------------------

api.get("/options", requireDoctor, async (req, res) => {
  const [specialties, patients] = await Promise.all([
    Doctor.distinct("specialty"),
    // Synthetic patients only exist to give the ranking some visit history.
    Patient.find({ doctors: req.doctor._id, synthetic: { $ne: true } }).sort({ name: 1 }).lean(),
  ]);
  res.json({ specialties: specialties.sort(), insurances, patients: patients.map(patientJson) });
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

// ---- The specialist: Incoming patients --------------------------------------

api.get("/incoming", requireDoctor, async (req, res) => {
  res.json((await incomingFor(req.doctor)).map(doctorReferral));
});

// The referral, if it is this doctor's and a time is waiting on them.
async function waitingOn(referralId, doctor) {
  const referral = mongoose.isValidObjectId(referralId)
    ? await Referral.findOne({ _id: referralId, doctor: doctor._id }).populate("appointment")
    : null;
  if (!referral) throw new ReferralError("Referral not found.", 404);
  if (referralStatus(referral) !== "picked") throw new ReferralError("This referral is not waiting on you.", 409);
  return referral;
}

api.post("/incoming/:id/approve", requireDoctor, async (req, res) => {
  const referral = await waitingOn(req.params.id, req.doctor);
  res.json(await acceptAppointment(req.doctor._id, referral.appointment._id));
});

api.post("/incoming/:id/another-time", requireDoctor, async (req, res) => {
  const referral = await waitingOn(req.params.id, req.doctor);
  // Swaps in a fresh time and texts the patient their choices again.
  res.json(await declineAppointment(req.doctor._id, referral.appointment._id));
});

// ---- The patient, from their link -------------------------------------------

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

// After the visit: the patient rates their experience with the doctor.
// feedback.mjs saves it and updates the doctor's average rating. Sending it
// twice changes nothing: the first answer is kept.
api.post("/patient-link/:token/feedback", async (req, res) => {
  await sendFeedback(req.params.token, { rating: req.body?.rating, comments: text(req.body?.comments) });
  res.json(await patientView(await referralForPatient(req.params.token)));
});

// Unknown /api routes get JSON, not an HTML page.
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
