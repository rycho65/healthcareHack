/*
FILE DESCRIPTION
----------------
The specialist's side of a referral: what they see, and their answer.

    the patient picks a time          the appointment is "requested" (pending)
      -> acceptAppointment()          booked
      -> declineAppointment()         the time is swapped for a fresh one and
                                      the patient is texted their choices again

FUNCTION DICTIONARY
-------------------
specialistView(doctorId)
    The doctor, their referral appointments (newest first) and a two-week
    calendar: [{ start, state: "open" | "busy" | "pending" | "booked", patient }]

acceptAppointment(doctorId, appointmentId)
declineAppointment(doctorId, appointmentId)
    Apply the answer to a pending appointment. Declining returns { text, message }.

pickReplacement(slots, remaining, declinedStart)
    Pure. The earliest of `slots` that is not already offered, on a day no other
    choice uses if there is one. Returns a slot or undefined.
*/

import mongoose from "mongoose";
import { Appointment, Doctor, Referral } from "./db.mjs";
import { respondToAppointment } from "./appointments.mjs";
import { getOpenSlots, usesGoogle } from "./calendar.mjs";
import { openOptions, openSlotsFor, referralMessage, textPatientLink, wasDeclined, ReferralError } from "./referrals.mjs";
import { findCandidates, recommendThree } from "./recommend.mjs";

const CALENDAR_DAYS = 14;

async function findDoctor(doctorId) {
  const doctor = mongoose.isValidObjectId(doctorId) ? await Doctor.findById(doctorId).lean() : null;
  if (!doctor) throw new ReferralError("Doctor not found.", 404);
  return doctor;
}

export async function specialistView(doctorId) {
  const doctor = await findDoctor(doctorId);
  const appointments = await Appointment.find({ doctor: doctor._id }).sort({ updatedAt: -1 }).limit(30).populate("patient").lean();
  const referrals = await Referral.find({ appointment: { $in: appointments.map((a) => a._id) } }).populate("referringDoctor").lean();
  const referralOf = new Map(referrals.map((r) => [String(r.appointment), r]));

  // Every office-hours slot, then what is in each one.
  const [all, open] = await Promise.all([
    getOpenSlots(doctor, { days: CALENDAR_DAYS, all: true }),
    getOpenSlots(doctor, { days: CALENDAR_DAYS }),
  ]);
  const free = new Set(open.map((s) => s.start.getTime()));
  const held = new Map(
    appointments
      .filter((a) => a.status === "requested" || a.status === "confirmed")
      // Older sample-calendar bookings are not on the Google Calendar.
      .filter((a) => !(usesGoogle() && a.googleEventId?.startsWith("sample-")))
      .map((a) => [a.start.getTime(), a]),
  );
  const calendar = all.map(({ start }) => {
    const appointment = held.get(start.getTime());
    if (appointment) {
      return { start, state: appointment.status === "confirmed" ? "booked" : "pending", patient: appointment.patient?.name ?? "" };
    }
    // Busy includes other doctors' bookings when the calendar is shared.
    return { start, state: free.has(start.getTime()) ? "open" : "busy", patient: "" };
  });

  return {
    doctor: { id: String(doctor._id), name: doctor.name, specialty: doctor.specialty, location: doctor.location, timezone: doctor.timezone || "America/New_York" },
    appointments: appointments.map((a) => {
      const referral = referralOf.get(String(a._id));
      return {
        id: String(a._id),
        status: a.status,
        start: a.start,
        patient: a.patient?.name ?? "Unknown patient",
        insurance: a.patient?.insurance ?? "",
        referredBy: referral?.referringDoctor ? `${referral.referringDoctor.name} (${referral.referringDoctor.specialty})` : "",
        reason: referral?.reason ?? "",
      };
    }),
    calendar,
  };
}

// The pending appointment with its referral, if it belongs to this doctor.
async function pending(doctorId, appointmentId) {
  const appointment = mongoose.isValidObjectId(appointmentId) ? await Appointment.findById(appointmentId) : null;
  if (!appointment || String(appointment.doctor) !== String(doctorId)) throw new ReferralError("Appointment not found.", 404);
  if (appointment.status !== "requested") throw new ReferralError("This request was already answered or withdrawn.", 409);
  return appointment;
}

// Requests being answered right now, so a double press acts once.
const answering = new Set();

async function once(id, work) {
  if (answering.has(id)) throw new ReferralError("Still working on that request.", 409);
  answering.add(id);
  try {
    return await work();
  } finally {
    answering.delete(id);
  }
}

export function acceptAppointment(doctorId, appointmentId) {
  return once(appointmentId, async () => {
    const appointment = await pending(doctorId, appointmentId);
    await respondToAppointment(appointment._id, appointment.responseToken, "confirm");
    return { accepted: true };
  });
}

export function pickReplacement(slots, remaining, declinedStart) {
  const day = (date) => new Date(date).toISOString().slice(0, 10);
  const offered = new Set(remaining.map((o) => new Date(o.start).getTime()));
  const usedDays = new Set([...remaining.map((o) => day(o.start)), day(declinedStart)]);
  const fresh = slots.filter((s) => !offered.has(s.start.getTime()) && s.start.getTime() !== new Date(declinedStart).getTime());
  return fresh.find((s) => !usedDays.has(day(s.start))) ?? fresh[0];
}

// Fills the choices back up to three: first with the declining doctor's times,
// then with the next best doctor of that specialty who takes the patient's plan.
async function refill(referral, doctor, declinedStart) {
  const options = (await openOptions(referral)).map(({ doctor: who, slot }) => ({ doctor: who, start: slot.start }));
  const own = (await openSlotsFor(doctor, { days: 21, limit: Infinity })).filter((s) => !wasDeclined(referral, doctor._id, s.start));
  while (options.length < 3) {
    const slot = pickReplacement(own, options, declinedStart);
    if (!slot) break;
    options.push({ doctor, start: slot.start });
  }
  if (options.length < 3) {
    const { doctors } = await findCandidates({
      from: referral.patient.location,
      specialty: doctor.specialty,
      insurance: referral.patient.insurance,
      exclude: [doctor._id, referral.referringDoctor._id, ...options.map((o) => o.doctor._id)],
      limit: 10,
    });
    for (const pick of await recommendThree({ doctors, acuity: referral.timeline })) {
      const offered = options.some((o) => o.start.getTime() === pick.slot.start.getTime());
      if (options.length < 3 && !offered) options.push({ doctor: pick.doctor, start: pick.slot.start });
    }
  }
  return options.sort((a, b) => a.start - b.start);
}

export function declineAppointment(doctorId, appointmentId) {
  return once(appointmentId, async () => {
    const appointment = await pending(doctorId, appointmentId);
    const doctor = await findDoctor(doctorId);
    const referral = await Referral.findOne({ appointment: appointment._id }).populate(["referringDoctor", "doctor", "patient", "options.doctor"]);
    await respondToAppointment(appointment._id, appointment.responseToken, "decline");
    if (!referral) return { declined: true, text: { sent: false, reason: "No referral is linked to this appointment." }, message: "" };

    referral.declined.push({ doctor: doctor._id, start: appointment.start });
    referral.appointment = undefined;
    // Save the answer first, so it holds even if finding a new time fails.
    await referral.save();
    let options;
    try {
      options = await refill(referral, doctor, appointment.start);
    } catch (error) {
      console.error("Could not find a replacement time:", error.message);
      options = (await openOptions(referral)).map(({ doctor: who, slot }) => ({ doctor: who, start: slot.start }));
    }
    referral.options = options.map((o) => ({ doctor: o.doctor._id, start: o.start }));
    if (options.length && !options.some((o) => String(o.doctor._id) === String(referral.doctor._id))) referral.doctor = options[0].doctor._id;
    await referral.save();
    await referral.populate(["doctor", "options.doctor"]);

    const message = referralMessage(referral, undefined, { start: appointment.start, doctor });
    const text = await textPatientLink(referral, message);
    return { declined: true, text, message };
  });
}
