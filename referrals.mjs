/*
FILE DESCRIPTION
----------------
The referral flow behind the front-end demo:

    Doctor A refers a patient to Doctor B       createReferral()
      -> the patient opens their link            referralForPatient()
      -> and picks one of Doctor B's open times  pickTime()  (PENDING hold on B's calendar)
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

rankDoctors({ acuity, patientId, referringDoctorId, ...search })
    Purpose: searchDoctors(search), then ranked by the score in
             schedule/score.mjs. Each bookable doctor is scored at their next
             open time: rating, distance, typical wait, whether the patient
             (patientId, optional, one of the referring doctor's) has seen them
             before, and how soon the opening is for this acuity.
             DEMO WORKAROUND: few doctors have a linked calendar, so a doctor
             without one is scored at a made-up next opening
             (simulatedOpening) and marked openingSimulated: true. It is for
             ranking only: the patient still cannot book that doctor online.
             Set SIMULATE_OPENINGS=false in .env to turn it off; those doctors
             then go last, unscored.
    Returns: a Promise of { acuity, withinDays, doctors }. Scored doctors come
             first, best first, with nextOpening, openingSimulated, quality,
             waitMinutes, daysOut, score and breakdown. Doctors with no open
             time follow, nearest first, with nextOpening and score null.
    Throws ReferralError on an unknown acuity level.

openSlotsFor(doctor, options)
    Purpose: the doctor's open appointment times, or [] without a calendar.

slotsForReferral(referral)
    Purpose: the open times offered to the patient: those inside the
             referral's acuity target ("see within N days"). If there are none,
             or the referral has no acuity, the next two weeks instead, so the
             patient can always book.

createReferral({ referringDoctor, doctorId, patient, reason, acuity, timeline })
    Purpose: save a referral. patient is { name, phone, insurance, location };
             the same name and phone means the same patient, whose details are
             updated. The patient is added to the referring doctor's list.
             acuity is an ACUITY level (schedule/constants.mjs); timeline is
             then written from it, e.g. "Within 30 days (routine)".
    Returns: a Promise of the saved Referral (populated)

textPatientLink(referral)
    Purpose: text the patient their link (Sendblue). For the demo it only texts
             the team's test phone, SENDBLUE_TO_NUMBER; other numbers are skipped.
             The link starts with PATIENT_APP_URL, the front end's address as the
             patient's phone can reach it.
    Returns: a Promise of { sent: true, to } or { sent: false, reason }. Never
             throws: a failed text does not undo the referral.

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
import { Appointment, Doctor, Patient, Referral, VisitStats } from "./db.mjs";
import { rankByDistance } from "./findDoctors.mjs";
import { geocode, milesBetween } from "./geo.mjs";
import { cancelAppointment, getOpenSlots } from "./calendar.mjs";
import { requestAppointmentFor, respondToAppointment } from "./appointments.mjs";
import { phoneForTexting, sendImessage } from "./send-imessage.mjs";
import { acuityLevel, doctorQuality, expectedWaitMinutes } from "./schedule/predict.mjs";
import { scoreOptions } from "./schedule/score.mjs";
import { URGENCY } from "./schedule/constants.mjs";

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
// The furthest ahead a calendar is read, however relaxed the acuity target.
const MAX_SLOT_DAYS = 30;
const DAY = 24 * 60 * 60_000;

// ---- Acuity -----------------------------------------------------------------

// "routine " -> { name: "ROUTINE", withinDays: 30, weight: 0.25 }.
// Nothing given counts as the default level.
function acuityFor(acuity) {
  const name = String(acuity || URGENCY.defaultAcuity).trim().toUpperCase();
  try {
    return { name, ...acuityLevel(name) };
  } catch (err) {
    throw new ReferralError(err.message);
  }
}

const timelineText = ({ name, withinDays }) =>
  `Within ${withinDays} ${withinDays === 1 ? "day" : "days"} (${name.toLowerCase()})`;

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

export async function slotsForReferral(referral) {
  if (referral.acuity) {
    const { withinDays } = acuityFor(referral.acuity);
    const days = Math.min(withinDays, MAX_SLOT_DAYS);
    const latest = Date.now() + days * DAY;
    // One more calendar day is read, because "within 1 day" asked in the
    // afternoon reaches into tomorrow morning.
    const slots = await openSlotsFor(referral.doctor, { days: days + 1 });
    const inTarget = slots.filter((slot) => slot.start.getTime() <= latest);
    if (inTarget.length) return inTarget;
  }
  return openSlotsFor(referral.doctor);
}

// DEMO WORKAROUND (see rankDoctors). On unless SIMULATE_OPENINGS=false.
const SIMULATE_OPENINGS = process.env.SIMULATE_OPENINGS !== "false";

// A made-up next opening for a doctor with no linked calendar: a weekday 1 to
// 21 days ahead (sooner is more common), at a half-hour between about 9am and
// 4pm Eastern. It depends only on the doctor's id and today's date, so the
// same doctor shows the same opening all day.
function simulatedOpening(doctor, now = Date.now()) {
  // A small string hash (FNV-1a), turned into two numbers from 0 to 1.
  let hash = 2166136261;
  for (const char of String(doctor._id)) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619) >>> 0;
  const a = (hash % 1000) / 1000;
  const b = ((hash >>> 10) % 1000) / 1000;

  const today = Math.floor(now / DAY) * DAY; // midnight UTC
  const start = new Date(today + (1 + Math.floor(21 * a * a)) * DAY + (14 + Math.floor(b * 14) / 2) * 60 * 60_000);
  // Saturday and Sunday move to Monday.
  const weekday = start.getUTCDay();
  if (weekday === 6) start.setTime(start.getTime() + 2 * DAY);
  if (weekday === 0) start.setTime(start.getTime() + DAY);
  return { start, end: new Date(start.getTime() + SLOT_MINUTES * 60_000) };
}

export async function rankDoctors({ acuity, patientId, referringDoctorId, ...search }) {
  const level = acuityFor(acuity);
  const doctors = await searchDoctors(search);
  const bookable = doctors.filter((d) => d.calendarId);
  const simulated = SIMULATE_OPENINGS ? doctors.filter((d) => !d.calendarId) : [];
  const scoredIds = [...bookable, ...simulated].map((d) => d._id);

  const [openings, visits, patient] = await Promise.all([
    Promise.all(
      bookable.map((d) =>
        openSlotsFor(d, { limit: 1 }).then(
          ([first]) => first ?? null,
          // A calendar that cannot be read (no Google key on this machine, or
          // not shared) must not break the whole search.
          (err) => {
            console.error(`Could not read ${d.name}'s calendar:`, err.message);
            return SIMULATE_OPENINGS ? "simulate" : null;
          },
        ),
      ),
    ),
    // Past visits to these doctors, for each one's typical in-office wait.
    VisitStats.find({ doctor: { $in: scoredIds }, waitTimeMinutes: { $type: "number" } })
      .select("doctor waitTimeMinutes")
      .lean(),
    // Only the referring doctor's own patients can be looked up.
    mongoose.isValidObjectId(patientId)
      ? Patient.findOne({ _id: patientId, doctors: referringDoctorId }).populate("visitStats", "doctor").lean()
      : null,
  ]);

  const visitsByDoctor = Map.groupBy(visits, (visit) => String(visit.doctor));
  // Doctors the patient is on the list of, or has a visit with.
  const seen = new Set(
    patient ? [...(patient.doctors ?? []), ...(patient.visitStats ?? []).map((visit) => visit?.doctor)].filter(Boolean).map(String) : [],
  );

  const now = Date.now();
  const options = [];
  const unscored = [];
  [...bookable, ...simulated].forEach((doctor, i) => {
    const openingSimulated = i >= bookable.length || openings[i] === "simulate";
    const nextOpening = openingSimulated ? simulatedOpening(doctor, now) : openings[i];
    if (!nextOpening) return unscored.push({ ...doctor, nextOpening: null, score: null });
    options.push({
      ...doctor,
      nextOpening,
      openingSimulated,
      quality: doctorQuality(doctor.rating, doctor.ratingCount),
      waitMinutes: expectedWaitMinutes(visitsByDoctor.get(String(doctor._id))),
      seenBefore: seen.has(String(doctor._id)),
      daysOut: Math.max(0, (nextOpening.start.getTime() - now) / DAY),
    });
  });
  // searchDoctors already put these nearest first.
  const notBookable = SIMULATE_OPENINGS ? [] : doctors.filter((d) => !d.calendarId).map((d) => ({ ...d, nextOpening: null, score: null }));

  return {
    acuity: level.name,
    withinDays: level.withinDays,
    doctors: [...scoreOptions(options, { acuity: level.name }), ...unscored, ...notBookable],
  };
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

export async function createReferral({ referringDoctor, doctorId, patient: details, reason, acuity, timeline }) {
  // Checked before anything is saved. No acuity keeps whatever timeline came in.
  const level = acuity ? acuityFor(acuity) : null;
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
    acuity: level?.name,
    timeline: level ? timelineText(level) : typeof timeline === "string" ? timeline : undefined,
    patientToken: randomBytes(18).toString("base64url"),
  });
  return referral.populate(POPULATE);
}

// ---- Texting the patient their link ----------------------------------------

export function patientLink(referral) {
  const base = (process.env.PATIENT_APP_URL || "http://localhost:5173").replace(/\/+$/, "");
  return `${base}/patient?r=${encodeURIComponent(referral.patientToken)}`;
}

export async function textPatientLink(referral) {
  const to = phoneForTexting(referral.patient.contactInfo?.phone);
  if (!to) return { sent: false, reason: "The patient's phone number is not a US number." };
  // Demo safety: never text anyone but the team's test phone.
  if (to !== phoneForTexting(process.env.SENDBLUE_TO_NUMBER)) {
    return { sent: false, reason: "Texts only go to the demo phone (SENDBLUE_TO_NUMBER)." };
  }
  const first = referral.patient.name.split(" ")[0];
  const message =
    `Hi ${first}, ${referral.referringDoctor.name} is referring you to ${referral.doctor.name} ` +
    `(${referral.doctor.specialty}). Pick an appointment time here: ${patientLink(referral)}`;
  try {
    await sendImessage(message, to);
    return { sent: true, to };
  } catch (err) {
    console.error("Could not text the patient:", err.message);
    return { sent: false, reason: err.message };
  }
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
  const slot = (await slotsForReferral(referral)).find((s) => s.start.getTime() === wanted.getTime());
  if (!slot) throw new ReferralError("That time is no longer open. Please pick another.", 409);

  // Creates the Appointment and the PENDING hold on the specialist's calendar.
  const appointment = await requestAppointmentFor({ patientId: referral.patient._id, doctorId: referral.doctor._id, slot });
  referral.appointment = appointment._id;
  await referral.save();
  return referral.populate(POPULATE);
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
