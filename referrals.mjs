/*
FILE DESCRIPTION
----------------
The referral flow behind the front-end demo:

    Doctor A refers a patient to Doctor B       createReferral()
      -> the patient opens their link            referralForPatient()
      -> and picks one of Doctor B's open times  pickTime()  (PENDING hold on B's calendar)
      -> about 30 seconds later, a text with the feedback form   sendFeedbackText()
    Doctor B sees the patient in Incoming        incomingFor()
      -> approves the time                       approve()          (event confirmed)
      -> or asks the patient for another one     offerAnotherTime() (hold removed)

A referral's status is worked out from its appointment, never stored, so it
cannot drift from the calendar (for example when Doctor B answers through the
links in the calendar event instead of the app):

    sent      no appointment, or the last one was declined or cancelled
    picked    the patient asked for a time; waiting on the specialist
    approved  the specialist confirmed the time

FUNCTION DICTIONARY
-------------------
searchDoctors({ from, specialty, insurance, maxMiles, exclude })
    Purpose: doctors of a specialty (and taking `insurance`, if given),
             nearest to `from` (an address) first; doctors whose calendar is
             linked come before the rest.
    Returns: a Promise of Doctor objects plus distanceMiles (null if unknown)
    Throws ReferralError if `from` cannot be found on the map.

openSlotsFor(doctor, options)
    Purpose: the doctor's open appointment times, or [] without a calendar.

createReferral({ referringDoctor, doctorId, patient, reason, timeline })
    Purpose: save a referral. patient is { name, phone, insurance, location };
             the same name and phone means the same patient, whose details are
             updated. The patient is added to the referring doctor's list.
    Returns: a Promise of the saved Referral (populated)

textPatientLink(referral)
    Purpose: text the patient their link (Sendblue). For the demo it only texts
             the team's test phone, SENDBLUE_TO_NUMBER; other numbers are skipped.
             The link starts with PATIENT_APP_URL, the front end's address as the
             patient's phone can reach it.
    Returns: a Promise of { sent: true, to } or { sent: false, reason }. Never
             throws: a failed text does not undo the referral.

sendFeedbackText(referralId)
    Purpose: text the patient a link to the feedback form for their visit.
             pickTime() calls it FEEDBACK_TEXT_DELAY_MS after the patient picks
             (30 seconds for the demo; set the variable to change it). Sent at
             most once per referral, and only if a time is still picked or
             approved by then. Same demo-phone rule as textPatientLink().
             The timer lives in the server: restarting the server drops it.
    Returns: a Promise of { sent, to } or { sent: false, reason }. Never throws.

feedbackForPatient(token) / sendFeedback(token, { rating, comments })
    Purpose: the feedback already given for the patient's visit (or null), and
             saving it. Saving needs the specialist to have approved the time
             (see feedback.mjs, which keeps one answer per visit and updates
             the doctor's rating). Throws ReferralError otherwise.

referralForPatient(token)
    Purpose: the referral a patient's link points to, or null.

pickTime(token, start)
    Purpose: the patient asks for the open slot starting at `start`.
    Side effects: creates an Appointment and a PENDING calendar hold.
    Throws ReferralError if the slot is not open or a time is already picked.

givebackTime(token)
    Purpose: the patient gives up the time they asked for, to pick another.
    Side effects: removes the hold; the appointment becomes "cancelled".

incomingFor(doctor)
    Purpose: referrals to this doctor where the patient has picked a time.

approve(referralId, doctor) / offerAnotherTime(referralId, doctor)
    Purpose: the specialist's answer. Throws ReferralError if the referral is
             not theirs or is not waiting on them.

referralStatus(referral)
    Purpose: "sent", "picked" or "approved" (see above).

ReferralError
    An Error with an HTTP status, for problems the person can fix.
*/

import { randomBytes } from "node:crypto";
import mongoose from "mongoose";
import { Appointment, Doctor, Feedback, Patient, Referral } from "./db.mjs";
import { FeedbackError, recordFeedback } from "./feedback.mjs";
import { rankByDistance } from "./findDoctors.mjs";
import { geocode, milesBetween } from "./geo.mjs";
import { cancelAppointment, getOpenSlots } from "./calendar.mjs";
import { requestAppointmentFor, respondToAppointment } from "./appointments.mjs";
import { phoneForTexting, sendImessage } from "./send-imessage.mjs";

export class ReferralError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.name = "ReferralError";
    this.status = status;
  }
}

// Appointment length offered to patients, in minutes.
const SLOT_MINUTES = 30;
const SLOT_OPTIONS = { slotMinutes: SLOT_MINUTES, days: 14, limit: 40 };

// ---- Finding doctors --------------------------------------------------------

// Addresses already looked up, so each one costs one geocoder request at most.
const coordinateCache = new Map();

async function coordinatesFor(address) {
  if (!coordinateCache.has(address)) {
    // Store the promise, so requests arriving together share one lookup.
    coordinateCache.set(address, geocode(address).catch(() => null));
  }
  return coordinateCache.get(address);
}

export async function searchDoctors({ from, specialty, insurance, maxMiles = null, exclude = [] }) {
  const filter = { specialty, _id: { $nin: exclude } };
  // Matches when the doctor's insurance list contains this name.
  if (insurance) filter.insurance = insurance;
  const doctors = await Doctor.find(filter).lean();
  const origin = from ? await coordinatesFor(from) : null;
  if (from && !origin) throw new ReferralError(`Could not find the address "${from}". Include the city and ZIP.`);

  // rankByDistance knows the coordinates of the scraped doctors' buildings
  // (data/locations.json). The demo doctors are not in that file, so their
  // addresses are looked up here.
  const ranked = await Promise.all(
    rankByDistance(doctors, origin).map(async (doctor) => {
      if (doctor.distanceMiles != null || !origin) return doctor;
      const point = await coordinatesFor(doctor.location);
      return { ...doctor, distanceMiles: point ? Math.round(milesBetween(origin, point) * 10) / 10 : null };
    }),
  );

  return ranked
    .filter((d) => maxMiles == null || (d.distanceMiles != null && d.distanceMiles <= maxMiles))
    // Bookable doctors (calendar linked) first, then nearest first.
    .sort((a, b) => Number(!!b.calendarId) - Number(!!a.calendarId) || (a.distanceMiles ?? Infinity) - (b.distanceMiles ?? Infinity));
}

export async function openSlotsFor(doctor, options = {}) {
  return doctor.calendarId ? getOpenSlots(doctor, { ...SLOT_OPTIONS, ...options }) : [];
}

// ---- Status ---------------------------------------------------------------

export function referralStatus(referral) {
  const status = referral.appointment?.status;
  if (status === "confirmed") return "approved";
  if (status === "requested") return "picked";
  return "sent";
}

const POPULATE = ["referringDoctor", "doctor", "patient", "appointment"];

// ---- Doctor A: referring ----------------------------------------------------

export async function createReferral({ referringDoctor, doctorId, patient: details, reason, timeline }) {
  if (!mongoose.isValidObjectId(doctorId) || !(await Doctor.exists({ _id: doctorId }))) {
    throw new ReferralError("Choose a doctor to refer to.");
  }
  if (String(doctorId) === String(referringDoctor._id)) {
    throw new ReferralError("You cannot refer a patient to yourself.");
  }

  const { name, phone, insurance, location } = details ?? {};
  if (![name, phone, insurance, location].every((v) => typeof v === "string" && v.trim())) {
    throw new ReferralError("Enter the patient's name, phone, insurance and home address.");
  }
  // The same name and phone number means the same patient.
  const patient = await Patient.findOneAndUpdate(
    { name: name.trim(), "contactInfo.phone": phone.trim() },
    { $set: { insurance: insurance.trim(), location: location.trim() }, $addToSet: { doctors: referringDoctor._id } },
    { upsert: true, returnDocument: "after", runValidators: true },
  );
  await Doctor.updateOne({ _id: referringDoctor._id }, { $addToSet: { patients: patient._id } });

  const referral = await Referral.create({
    referringDoctor: referringDoctor._id,
    doctor: doctorId,
    patient: patient._id,
    reason: typeof reason === "string" ? reason.trim() : undefined,
    timeline: typeof timeline === "string" ? timeline : undefined,
    patientToken: randomBytes(18).toString("base64url"),
  });
  return referral.populate(POPULATE);
}

// ---- Texting the patient their link ----------------------------------------

export function patientLink(referral) {
  const base = (process.env.PATIENT_APP_URL || "http://localhost:5173").replace(/\/+$/, "");
  return `${base}/patient?r=${encodeURIComponent(referral.patientToken)}`;
}

export function feedbackLink(referral) {
  return patientLink(referral).replace("/patient?", "/patient/feedback?");
}

// Texts `message` to the patient, but only if their number is the demo phone.
async function textPatient(patient, message) {
  const to = phoneForTexting(patient.contactInfo?.phone);
  if (!to) return { sent: false, reason: "The patient's phone number is not a US number." };
  // Demo safety: never text anyone but the team's test phone.
  if (to !== phoneForTexting(process.env.SENDBLUE_TO_NUMBER)) {
    return { sent: false, reason: "Texts only go to the demo phone (SENDBLUE_TO_NUMBER)." };
  }
  try {
    await sendImessage(message, to);
    return { sent: true, to };
  } catch (err) {
    console.error("Could not text the patient:", err.message);
    return { sent: false, reason: err.message };
  }
}

const firstName = (patient) => patient.name.split(" ")[0];

export async function textPatientLink(referral) {
  return textPatient(
    referral.patient,
    `Hi ${firstName(referral.patient)}, ${referral.referringDoctor.name} is referring you to ${referral.doctor.name} ` +
      `(${referral.doctor.specialty}). Pick an appointment time here: ${patientLink(referral)}`,
  );
}

// How long after the patient picks a time the feedback text goes out.
const FEEDBACK_TEXT_DELAY_MS = Number(process.env.FEEDBACK_TEXT_DELAY_MS) || 30_000;

export async function sendFeedbackText(referralId) {
  try {
    // Claim the referral first, so two timers can never both text.
    const claimed = await Referral.findOneAndUpdate(
      { _id: referralId, feedbackTextedAt: { $exists: false }, appointment: { $exists: true } },
      { $set: { feedbackTextedAt: new Date() } },
      { returnDocument: "after" },
    ).populate(POPULATE);
    if (!claimed) return { sent: false, reason: "Already texted, or no time is picked." };
    if (referralStatus(claimed) === "sent") {
      // The picked time was given back or declined: no visit to ask about.
      await Referral.updateOne({ _id: referralId }, { $unset: { feedbackTextedAt: "" } });
      return { sent: false, reason: "No time is picked any more." };
    }
    const result = await textPatient(
      claimed.patient,
      `Hi ${firstName(claimed.patient)}, how was your visit with ${claimed.doctor.name}? ` +
        `Tell us in one tap: ${feedbackLink(claimed)}`,
    );
    console.log(`Feedback text for referral ${referralId}:`, result.sent ? "sent" : result.reason);
    return result;
  } catch (err) {
    console.error("Could not send the feedback text:", err.message);
    return { sent: false, reason: err.message };
  }
}

function scheduleFeedbackText(referralId) {
  setTimeout(() => sendFeedbackText(referralId), FEEDBACK_TEXT_DELAY_MS);
}

// ---- The patient ------------------------------------------------------------

export async function referralForPatient(token) {
  if (typeof token !== "string" || token.length < 10) return null;
  return Referral.findOne({ patientToken: token }).populate(POPULATE);
}

export async function pickTime(token, start) {
  const referral = await referralForPatient(token);
  if (!referral) throw new ReferralError("This link is not valid.", 404);
  if (referralStatus(referral) !== "sent") {
    throw new ReferralError("You already asked for a time.", 409);
  }

  // Only a time that is actually open can be asked for.
  const wanted = new Date(start);
  const slot = (await openSlotsFor(referral.doctor)).find((s) => s.start.getTime() === wanted.getTime());
  if (!slot) throw new ReferralError("That time is no longer open. Please pick another.", 409);

  // Creates the Appointment and the PENDING hold on the specialist's calendar.
  const appointment = await requestAppointmentFor({ patientId: referral.patient._id, doctorId: referral.doctor._id, slot });
  referral.appointment = appointment._id;
  await referral.save();
  scheduleFeedbackText(referral._id);
  return referral.populate(POPULATE);
}

export async function feedbackForPatient(token) {
  const referral = await referralForPatient(token);
  if (!referral?.appointment) return null;
  return Feedback.findOne({ appointment: referral.appointment._id }).lean();
}

export async function sendFeedback(token, { rating, comments } = {}) {
  const referral = await referralForPatient(token);
  if (!referral) throw new ReferralError("This link is not valid.", 404);
  if (referralStatus(referral) !== "approved") {
    throw new ReferralError(`${referral.doctor.name} has not confirmed your visit yet.`, 409);
  }
  try {
    const { feedback } = await recordFeedback({ appointmentId: referral.appointment._id, rating, comments });
    return feedback;
  } catch (err) {
    if (err instanceof FeedbackError) throw new ReferralError(err.message);
    throw err;
  }
}

export async function givebackTime(token) {
  const referral = await referralForPatient(token);
  if (!referral) throw new ReferralError("This link is not valid.", 404);
  if (referralStatus(referral) !== "picked") throw new ReferralError("There is no time waiting to be approved.", 409);

  await cancelAppointment(referral.doctor, referral.appointment.googleEventId);
  await Appointment.updateOne({ _id: referral.appointment._id }, { status: "cancelled" });
  referral.appointment = undefined;
  await referral.save();
  return referral.populate(POPULATE);
}

// ---- Doctor B: the specialist ----------------------------------------------

export async function incomingFor(doctor) {
  const referrals = await Referral.find({ doctor: doctor._id, appointment: { $exists: true } })
    .sort({ updatedAt: -1 })
    .populate(POPULATE);
  // A patient shows up only once they have picked a time.
  return referrals.filter((r) => referralStatus(r) !== "sent");
}

async function referralWaitingOn(referralId, doctor) {
  const referral = mongoose.isValidObjectId(referralId)
    ? await Referral.findOne({ _id: referralId, doctor: doctor._id }).populate(POPULATE)
    : null;
  if (!referral) throw new ReferralError("Referral not found.", 404);
  if (referralStatus(referral) !== "picked") throw new ReferralError("This referral is not waiting on you.", 409);
  return referral;
}

export async function approve(referralId, doctor) {
  const referral = await referralWaitingOn(referralId, doctor);
  const { appointment } = referral;
  await respondToAppointment(appointment._id, appointment.responseToken, "confirm");
  // Load again: the appointment loaded above still says "requested".
  return Referral.findById(referral._id).populate(POPULATE);
}

export async function offerAnotherTime(referralId, doctor) {
  const referral = await referralWaitingOn(referralId, doctor);
  const { appointment } = referral;
  // Declining removes the hold from the calendar; the referral goes back to
  // "sent", so the patient's link offers open times again.
  await respondToAppointment(appointment._id, appointment.responseToken, "decline");
  referral.appointment = undefined;
  await referral.save();
  return referral.populate(POPULATE);
}
