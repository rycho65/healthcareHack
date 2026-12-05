/*
FILE DESCRIPTION
----------------
The appointment request flow: a patient picks a time, the doctor confirms or
declines it, and the database and the doctor's Google Calendar stay in step.
(A doctor on made-up office hours has no Google Calendar; for them the
Appointment record alone holds the time. See calendar.mjs.)

    patient picks a slot
      -> requestAppointmentFor()   Appointment "requested" + PENDING hold on calendar
    doctor opens a link from the calendar event and answers
      -> respondToAppointment()    "confirmed" (hold becomes a real appointment)
                                   or "declined" (hold is deleted)

Each Appointment has a random responseToken. The doctor's links carry it, and
an answer without the right token is refused, so nobody can confirm or decline
by guessing an appointment id.

Needs in .env:
    GOOGLE_SERVICE_ACCOUNT_KEY  (used by calendar.mjs)
    PUBLIC_BASE_URL             optional; where the server can be reached, used
                                to build the links. Default http://localhost:3000

FUNCTION DICTIONARY
-------------------
requestAppointmentFor({ patientId, doctorId, slot })
    Purpose: record a patient's chosen slot and hold it on the doctor's calendar.
    Parameters: patientId, doctorId (ids), slot ({ start: Date, end: Date })
    Returns: a Promise of the saved Appointment
    Side effects: creates an Appointment and a calendar event. Throws
                  SlotTakenError (from calendar.mjs) if the slot was taken;
                  in that case nothing is saved.

respondToAppointment(appointmentId, token, decision)
    Purpose: apply the doctor's answer.
    Parameters: appointmentId, token (from the link), decision
                ("confirm" or "decline")
    Returns: a Promise of { appointment, changed }. changed is false when the
             appointment had already been answered (nothing is done twice).
    Side effects: edits or deletes the calendar event and updates the
                  Appointment. Throws AppointmentLinkError if the id or token
                  is wrong.

responseLinks(appointment)
    Purpose: build the doctor's Confirm and Decline links for an appointment.
    Returns: { confirmUrl, declineUrl }

AppointmentLinkError
    An Error subclass for a link whose appointment id or token is wrong.
*/

import { randomBytes, timingSafeEqual } from "node:crypto";
import mongoose from "mongoose";
import { Appointment, Doctor, Patient } from "./db.mjs";
import { requestAppointment, confirmAppointment, cancelAppointment } from "./calendar.mjs";

export class AppointmentLinkError extends Error {
  constructor() {
    super("This link is not valid. It may have been copied incorrectly.");
    this.name = "AppointmentLinkError";
  }
}

export function responseLinks(appointment) {
  const base = (process.env.PUBLIC_BASE_URL || "http://localhost:3000").replace(/\/$/, "");
  const path = `${base}/appointments/${appointment._id}`;
  const token = encodeURIComponent(appointment.responseToken);
  return {
    confirmUrl: `${path}/confirm?token=${token}`,
    declineUrl: `${path}/decline?token=${token}`,
  };
}

export async function requestAppointmentFor({ patientId, doctorId, slot }) {
  const [patient, doctor] = await Promise.all([Patient.findById(patientId), Doctor.findById(doctorId)]);
  if (!patient) throw new Error("Patient not found.");
  if (!doctor) throw new Error("Doctor not found.");
  // A doctor without a linked Google Calendar is fine: calendar.mjs then
  // uses their made-up office hours (officeHours.mjs) and skips Google.

  // The record is built first because the links need its id, but it is only
  // saved once the calendar hold exists, so a failure leaves nothing behind.
  const appointment = new Appointment({
    patient: patient._id,
    doctor: doctor._id,
    start: slot.start,
    end: slot.end,
    // 24 random bytes as URL-safe text: impossible to guess.
    responseToken: randomBytes(24).toString("base64url"),
  });

  const event = await requestAppointment(doctor, slot, responseLinks(appointment));
  // Empty for a doctor on made-up office hours, who has no Google event.
  appointment.googleEventId = event.id ?? undefined;

  try {
    await appointment.save();
  } catch (error) {
    // Do not leave a hold on the calendar that no record points to.
    await cancelAppointment(doctor, event.id);
    throw error;
  }
  return appointment;
}

export async function respondToAppointment(appointmentId, token, decision) {
  if (decision !== "confirm" && decision !== "decline") {
    throw new Error(`Unknown decision: ${decision}`);
  }
  if (!mongoose.isValidObjectId(appointmentId)) throw new AppointmentLinkError();

  const appointment = await Appointment.findById(appointmentId).populate("doctor");
  if (!appointment || !tokensMatch(appointment.responseToken, token)) {
    throw new AppointmentLinkError();
  }

  // Answering twice (for example clicking the link again) changes nothing.
  if (appointment.status !== "requested") {
    return { appointment, changed: false };
  }

  if (decision === "confirm") {
    await confirmAppointment(appointment.doctor, appointment.googleEventId);
    appointment.status = "confirmed";
  } else {
    await cancelAppointment(appointment.doctor, appointment.googleEventId);
    appointment.status = "declined";
  }
  appointment.respondedAt = new Date();
  await appointment.save();

  // TODO: text the patient the outcome (see send-imessage.mjs) once it can
  // send to the patient's own number.
  return { appointment, changed: true };
}

// Compares in constant time, so response timing cannot reveal how much of a
// guessed token was right.
function tokensMatch(expected, given) {
  if (typeof given !== "string") return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(given);
  return a.length === b.length && timingSafeEqual(a, b);
}
