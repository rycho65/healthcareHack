/*
FILE DESCRIPTION
----------------
The referral flow:

    the referring doctor sends a referral      createReferral()
      with up to three recommended options     textPatientLink()
    the patient opens their link               referralForPatient()
      and picks one; it is held as pending     pickTime()
      or gives it back to pick again           givebackTime()
    the specialist accepts or declines         specialist.mjs

A referral's status is worked out from its appointment, never stored:

    sent      no appointment (also after a decline or a give-back)
    picked    waiting for the specialist
    approved  accepted

FUNCTION DICTIONARY
-------------------
searchDoctors({ from, specialty, insurance, maxMiles, exclude })
    Doctors of a specialty (all if none) taking `insurance` (any if none),
    nearest to `from` (an address) first, plus distanceMiles. App users and the
    old demo doctors are never listed. Throws ReferralError if `from` cannot be
    found on the map.

openSlotsFor(doctor, options)
    The doctor's open appointment times.

createReferral({ referringDoctor, doctorId, patient, reason, timeline, options })
    Saves a referral. patient is { name, phone, insurance, location }; the same
    name and phone means the same patient. options (optional) is up to three
    { doctorId, start } to offer; every one must still be open. Without
    options, doctorId says who the patient picks a time with.

textPatientLink(referral)
    Texts the patient their options and link (Sendblue), only to the team's
    test phone, SENDBLUE_TO_NUMBER. Returns { sent, to } or { sent: false,
    reason }. Never throws.

openOptions(referral)
    The referral's recommended options that are still open.

referralForPatient(token), pickTime(token, start, doctorId), givebackTime(token)
    The patient's side. pickTime holds the time until the specialist answers.

wasDeclined(referral, doctorId, start)

referralStatus(referral), ReferralError
*/

import { randomBytes } from "node:crypto";
import mongoose from "mongoose";
import { Appointment, Doctor, Patient, Referral } from "./db.mjs";
import { rankByDistance } from "./findDoctors.mjs";
import { geocode, milesBetween } from "./geo.mjs";
import { cancelAppointment, formatSlot, getOpenSlots } from "./calendar.mjs";
import { requestAppointmentFor } from "./appointments.mjs";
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
  const filter = { _id: { $nin: exclude }, appUser: { $ne: true }, demoLabel: { $exists: false } };
  // No specialty means all of them.
  if (specialty) filter.specialty = specialty;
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

  return ranked.filter((d) => maxMiles == null || (d.distanceMiles != null && d.distanceMiles <= maxMiles));
}

export async function openSlotsFor(doctor, options = {}) {
  return getOpenSlots(doctor, { ...SLOT_OPTIONS, ...options });
}

// ---- Status ---------------------------------------------------------------

export function referralStatus(referral) {
  const status = referral.appointment?.status;
  if (status === "confirmed") return "approved";
  if (status === "requested") return "picked";
  return "sent";
}

const POPULATE = ["referringDoctor", "doctor", "patient", "appointment", "options.doctor", "declined.doctor"];

export function wasDeclined(referral, doctorId, start) {
  const at = new Date(start).getTime();
  return (referral.declined ?? []).some((d) => String(d.doctor?._id ?? d.doctor) === String(doctorId) && d.start.getTime() === at);
}

// How far ahead a recommended time may be.
const OPTION_WINDOW = { days: 30, limit: Infinity };

// Whether the doctor is still free at `start`.
async function openSlotAt(doctor, start) {
  const wanted = new Date(start).getTime();
  return (await openSlotsFor(doctor, OPTION_WINDOW)).find((s) => s.start.getTime() === wanted);
}

async function checkOptions(requested, referringDoctor) {
  if (!Array.isArray(requested) || requested.length > 3) throw new ReferralError("Offer at most three times.");
  const checked = [];
  for (const { doctorId, start } of requested) {
    const doctor = mongoose.isValidObjectId(doctorId) ? await Doctor.findById(doctorId).lean() : null;
    if (!doctor || String(doctorId) === String(referringDoctor._id)) throw new ReferralError("Choose a doctor to refer to.");
    const slot = await openSlotAt(doctor, start);
    if (!slot) throw new ReferralError(`${doctor.name} is no longer free at that time.`, 409);
    checked.push({ doctor: doctor._id, start: slot.start });
  }
  return checked;
}

// ---- Doctor A: referring ----------------------------------------------------

export async function createReferral({ referringDoctor, doctorId: requestedDoctor, patient: details, reason, timeline, options = [] }) {
  const offered = await checkOptions(options, referringDoctor);
  const doctorId = offered[0]?.doctor ?? requestedDoctor;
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
    options: offered,
  });
  return referral.populate(POPULATE);
}

// ---- Texting the patient their link ----------------------------------------

export function patientLink(referral) {
  const base = (process.env.PATIENT_APP_URL || "http://localhost:5173").replace(/\/+$/, "");
  return `${base}/patient?r=${encodeURIComponent(referral.patientToken)}`;
}

export function referralMessage(referral, link = patientLink(referral), declined = null) {
  const first = referral.patient.name.split(" ")[0];
  // After a decline, the text first says which time fell through.
  const sorry = declined ? `${formatSlot({ start: declined.start }, declined.doctor.timezone)} with ${declined.doctor.name} didn't work out. ` : "";
  if (!referral.options?.length) {
    if (declined) return `Hi ${first}, ${sorry}Pick another time here: ${link}`;
    const from = referral.referringDoctor.name;
    return `Hi ${first}, ${from} is referring you to ${referral.doctor.name} (${referral.doctor.specialty}). Pick an appointment time here: ${link}`;
  }
  // The recommended times do not name the referring doctor. When they are all
  // with one specialist, that specialist is named once.
  const { options } = referral;
  const oneDoctor = new Set(options.map(({ doctor }) => String(doctor._id ?? doctor.id))).size === 1;
  const who = ({ doctor }) => `${doctor.name} (${doctor.specialty}), ${doctor.location}`;
  const count = ["one time", "two times", "three times"][options.length - 1];
  const here = `${options.length === 1 ? "is" : "are"} ${count}`;
  const intro = declined ? `Hi ${first}, ${sorry}Here ${here}` : `Hi ${first}, here ${here}`;
  const lines = options.map((o, i) => `${i + 1}) ${formatSlot({ start: o.start }, o.doctor.timezone)}${oneDoctor ? "" : ": " + who(o)}`);
  return [oneDoctor ? `${intro} with ${who(options[0])}:` : `${intro} to see a specialist:`, ...lines, `Tap to book one: ${link}`].join("\n");
}

export async function textPatientLink(referral, message = referralMessage(referral)) {
  const to = phoneForTexting(referral.patient.contactInfo?.phone);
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

// ---- The patient ------------------------------------------------------------

export async function referralForPatient(token) {
  if (typeof token !== "string" || token.length < 10) return null;
  return Referral.findOne({ patientToken: token }).populate(POPULATE);
}

export async function openOptions(referral) {
  const checked = await Promise.all(
    (referral.options ?? []).map(async ({ doctor, start }) => {
      const slot = doctor && !wasDeclined(referral, doctor._id, start) && (await openSlotAt(doctor, start));
      return slot ? { doctor, slot } : null;
    }),
  );
  return checked.filter(Boolean);
}

export async function pickTime(token, start, doctorId) {
  const referral = await referralForPatient(token);
  if (!referral) throw new ReferralError("This link is not valid.", 404);
  if (referralStatus(referral) !== "sent") throw new ReferralError("You already picked a time.", 409);

  // The patient may only book with the referred doctor or a recommended option.
  let doctor = referral.doctor;
  if (doctorId && String(doctorId) !== String(doctor._id)) {
    const option = referral.options.find(
      (o) => String(o.doctor?._id) === String(doctorId) && o.start.getTime() === new Date(start).getTime(),
    );
    if (!option) throw new ReferralError("That time was not offered to you.", 400);
    doctor = option.doctor;
  }
  const slot = !wasDeclined(referral, doctor._id, start) && (await openSlotAt(doctor, start));
  if (!slot) throw new ReferralError("That time is no longer open. Please pick another.", 409);

  // The appointment stays "requested" until the specialist answers.
  const appointment = await requestAppointmentFor({ patientId: referral.patient._id, doctorId: doctor._id, slot });
  referral.doctor = doctor._id;
  referral.appointment = appointment._id;
  await referral.save();
  return Referral.findById(referral._id).populate(POPULATE);
}

export async function givebackTime(token) {
  const referral = await referralForPatient(token);
  if (!referral) throw new ReferralError("This link is not valid.", 404);
  if (referralStatus(referral) === "sent") throw new ReferralError("There is no booked time to give back.", 409);

  await cancelAppointment(referral.doctor, referral.appointment.googleEventId);
  await Appointment.updateOne({ _id: referral.appointment._id }, { status: "cancelled" });
  referral.appointment = undefined;
  await referral.save();
  return referral.populate(POPULATE);
}
