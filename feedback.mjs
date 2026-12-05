/*
FILE DESCRIPTION
----------------
Patient feedback: after a visit the patient rates their experience with the
doctor from 1 to 5 stars, in half stars, and can add a comment.

    patient sends the form
      -> recordFeedback()        saves one Feedback record
      -> refreshDoctorRating()   sets Doctor.rating and Doctor.ratingCount to
                                 the average and number of that doctor's
                                 Feedback records

Doctor.rating feeds the quality score in schedule/predict.mjs, so every piece
of feedback changes how the doctor ranks for the next referral.

FUNCTION DICTIONARY
-------------------
recordFeedback({ appointmentId, patientId, doctorId, rating, comments })
    Purpose: save what a patient said about a visit.
    Parameters: rating (1 to 5 in half-star steps, e.g. 3.5) and comments
                (optional text),
                plus EITHER appointmentId (the visit being rated; the patient
                and doctor are read from it) OR patientId and doctorId (for
                feedback entered by hand).
    Returns: a Promise of { feedback, saved }. saved is false when that
             appointment already had feedback; the first answer is kept and
             nothing is changed.
    Side effects: creates a Feedback record and updates the doctor's rating.
                  Throws FeedbackError when the rating is not one of
                  1, 1.5, ... 5, the appointment is missing or not confirmed, or the
                  patient or doctor does not exist.

refreshDoctorRating(doctorId)
    Purpose: recompute one doctor's average rating from their Feedback records.
    Parameters: doctorId
    Returns: a Promise
    Side effects: writes rating, ratingCount and ratingSynthetic: false on the
                  Doctor. The made-up rating from scrape/seedSynthetic.mjs, if
                  the doctor had one, is replaced by the real one. Does
                  nothing if the doctor has no feedback.

FeedbackError
    An Error subclass for feedback that cannot be saved. Its message is safe
    to show to the person who sent the form.
*/

import mongoose from "mongoose";
import { Appointment, Doctor, Feedback, Patient, MIN_RATING, MAX_RATING, isRating } from "./db.mjs";

export class FeedbackError extends Error {
  constructor(message) {
    super(message);
    this.name = "FeedbackError";
  }
}

export async function recordFeedback({ appointmentId, patientId, doctorId, rating, comments }) {
  // A form sends "3.5"; the API sends 3.5. Number() accepts both.
  const stars = Number(rating);
  if (!isRating(stars)) {
    throw new FeedbackError(`Pick ${MIN_RATING} to ${MAX_RATING} stars.`);
  }
  // Empty text is stored as "no comment", not as an empty string.
  const text = typeof comments === "string" && comments.trim() ? comments.trim() : undefined;

  let about;
  if (appointmentId) {
    const appointment = mongoose.isValidObjectId(appointmentId) ? await Appointment.findById(appointmentId) : null;
    if (!appointment || appointment.status !== "confirmed") {
      throw new FeedbackError("That visit cannot be rated.");
    }
    // One answer per visit: sending the form twice changes nothing.
    const existing = await Feedback.findOne({ appointment: appointment._id });
    if (existing) return { feedback: existing, saved: false };

    about = { patient: appointment.patient, doctor: appointment.doctor, appointment: appointment._id };
  } else {
    const [patient, doctor] = await Promise.all([
      mongoose.isValidObjectId(patientId) ? Patient.findById(patientId) : null,
      mongoose.isValidObjectId(doctorId) ? Doctor.findById(doctorId) : null,
    ]);
    if (!patient || !doctor) throw new FeedbackError("Pick an existing patient and doctor.");

    about = { patient: patient._id, doctor: doctor._id };
  }

  const feedback = await Feedback.create({ ...about, rating: stars, comments: text });
  await refreshDoctorRating(about.doctor);
  return { feedback, saved: true };
}

export async function refreshDoctorRating(doctorId) {
  const ratings = await Feedback.find({ doctor: doctorId }).select("rating").lean();
  if (ratings.length === 0) return;

  const total = ratings.reduce((sum, feedback) => sum + feedback.rating, 0);
  await Doctor.updateOne(
    { _id: doctorId },
    {
      $set: {
        // Two decimal places, like the ratings already stored.
        rating: Math.round((total / ratings.length) * 100) / 100,
        ratingCount: ratings.length,
        // These numbers now come from real patients.
        ratingSynthetic: false,
      },
    },
  );
}
