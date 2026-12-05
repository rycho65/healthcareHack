/*
FILE DESCRIPTION
----------------
The data model and database connection for the referral agent.

1. Defines the shape of each record as a Mongoose "schema".
2. Turns each schema into a "model", the object used to read and write one
   MongoDB collection (for example Doctor.create(...) or Patient.find(...)).
3. Exports the models and a function that connects to the database.

Records point at each other by id instead of copying each other's data:

    Doctor  --patients-->      Patient
    Doctor  --network-->       Doctor
    Patient --doctors-->       Doctor
    Patient --visitStats-->    VisitStats
    Appointment --patient-->   Patient
    Appointment --doctor-->    Doctor
    Referral --referringDoctor, doctor--> Doctor
    Referral --patient-->      Patient
    Referral --appointment-->  Appointment (once the patient picks a time)
    Feedback --patient, doctor--> Patient, Doctor
    Feedback --appointment-->  Appointment (optional)
    Message (stands alone for now)

MongoDB gives every record a unique id automatically, in the field "_id"
(also readable as ".id"), so no schema declares one.

FUNCTION DICTIONARY
-------------------
connectToDatabase()
    Purpose: open the connection to MongoDB. Call once when the server starts.
    Parameters: none (reads the MONGODB_URI environment variable)
    Returns: a Promise that finishes when the connection is ready
    Side effects: opens network connections; throws if it cannot connect.

SCHEMA DICTIONARY
-----------------
Doctor
    Represents: one doctor who can send or receive referrals.
    Fields: name, specialty, location, institution, insurance (accepted plans),
            patients (Patient ids), schedule, network (Doctor ids),
            calendarId, timezone, rating, ratingCount, ratingSynthetic,
            clinic, portrait, demoLabel
    Why: everything the agent needs to decide whether to refer to this doctor.
         rating and ratingCount come from patients after their visits and
         feed the quality score in schedule/predict.mjs.
         calendarId links the doctor's Google Calendar, which calendar.mjs
         reads to find open appointment slots.

ContactInfo (nested inside Patient)
    Represents: how to reach a patient.
    Fields: phone, email
    Why: the two are always read together, so they are stored inside Patient.

Patient
    Represents: one patient being referred.
    Fields: name, insurance, location, contactInfo, doctors (Doctor ids),
            visitStats (VisitStats ids), synthetic
    Why: everything the agent needs to match a patient with a doctor.

VisitStats
    Represents: how one visit went.
    Fields: time, success, waitTimeMinutes, distanceMiles, scheduledTime,
            doctor (Doctor id), bookedAt, synthetic
    Why: a patient collects many of these, so each is its own record and the
         patient only holds pointers to them. doctor says whose office the
         visit was at, so wait times can be averaged per doctor. bookedAt is
         when the appointment was made; scheduledTime minus bookedAt is how
         far ahead it was booked.

Message
    Represents: one message passed between doctors.
    Fields: text
    Why: its own collection so sender and receiver can be added later.

Appointment
    Represents: one appointment a patient asked for, from request to answer.
    Fields: patient, doctor, start, end, status, googleEventId,
            responseToken, respondedAt
    Why: an appointment starts as a request ("requested") that the doctor
         confirms or declines, so its status has to be stored somewhere.
         See appointments.mjs for how it moves between statuses.

Referral
    Represents: one doctor referring a patient to another doctor.
    Fields: referringDoctor, doctor (the specialist), patient, reason,
            acuity, patientToken, appointment
    Why: a referral exists before any time is picked. The patient opens a
         link carrying patientToken and picks a time, which creates the
         Appointment. The referral's status (sent / picked / approved) is
         read from that appointment; see referrals.mjs.
         The referring doctor rates the acuity (how soon the patient needs
         to be seen) when writing the referral. schedule/score.mjs uses it
         to weigh how much a delay costs.

Feedback
    Represents: what a patient said about one visit, once it is over.
    Fields: patient, doctor, appointment (optional), rating (1 to 5 stars,
            in half-star steps), comments
    Why: one record per answered feedback form, so the patient's own words
         are kept. feedback.mjs saves these and keeps Doctor.rating and
         Doctor.ratingCount equal to the average and number of them.

CONSTANT DICTIONARY
-------------------
ACUITY_LEVELS
    The acuity categories a referral can have, most urgent first:
    "EMERGENT", "URGENT", "SEMI-URGENT", "ROUTINE", "ELECTIVE".
    Read from ACUITY in schedule/constants.mjs, which also holds what each
    level means for scheduling, so the names exist in one place only.

MIN_RATING, MAX_RATING, RATING_STEP
    The lowest and highest star rating a patient can give (1 and 5), and the
    smallest step between two ratings (0.5, half a star).

isRating(value)
    Purpose: say whether a number is a rating a patient can give:
             1, 1.5, 2, ... up to 5.
    Parameters: value (anything)
    Returns: true or false
*/

// mongoose is a third-party library on top of the official MongoDB driver.
// It checks that data matches a schema before saving it.
import mongoose from "mongoose";
// The acuity levels and what each means for scheduling.
import { ACUITY } from "./schedule/constants.mjs";

const { Schema, model } = mongoose;

// A "pointer" to another record: it stores only that record's id.
// "ref" names the model the id belongs to, so that Mongoose's .populate() can
// later swap the id for the full record.
const pointerTo = (modelName) => ({ type: Schema.Types.ObjectId, ref: modelName });

// Wrapping a type in [ ] means "a list of these". Lists start out empty.
const doctorSchema = new Schema({
  name: { type: String, required: true },
  specialty: { type: String, required: true },
  location: { type: String, required: true },
  // Hospital system, e.g. "NYU Langone Health". Empty for doctors added by hand.
  institution: String,
  insurance: [String],
  patients: [pointerTo("Patient")],
  // Free-form text for now, e.g. "Mon-Fri 9am-5pm".
  schedule: String,
  network: [pointerTo("Doctor")],
  // The doctor's Google Calendar ID, e.g. "...@group.calendar.google.com".
  // The calendar must be shared with the service account. Empty means the
  // doctor's availability cannot be looked up yet.
  calendarId: String,
  // IANA time zone name. Office hours in calendar.mjs are read in this zone.
  timezone: { type: String, default: "America/New_York" },
  // Average of the ratings patients gave after their visits, 1 to 5.
  // Empty until the first rating arrives.
  rating: { type: Number, min: 1, max: 5 },
  // How many ratings that average is made of.
  ratingCount: { type: Number, min: 0, default: 0 },
  // True when rating and ratingCount were made up by scrape/seedSynthetic.mjs
  // for the demo. Set it to false when the first real rating is saved.
  ratingSynthetic: Boolean,
  // Practice name, e.g. "Chelsea Primary Care". Shown in the front end.
  clinic: String,
  // Picture shown in the front end, as a path it serves, e.g.
  // "/portraits/feefee_sq.svg".
  portrait: String,
  // Set only on the demo doctors ("Doctor A", "Doctor B") that a front-end
  // session can sign in as. See scrape/seedDemo.mjs.
  demoLabel: String,
});

// _id: false because this is part of a patient, not a record of its own.
const contactInfoSchema = new Schema({ phone: String, email: String }, { _id: false });

const patientSchema = new Schema({
  name: { type: String, required: true },
  insurance: { type: String, required: true },
  location: { type: String, required: true },
  contactInfo: contactInfoSchema,
  doctors: [pointerTo("Doctor")],
  visitStats: [pointerTo("VisitStats")],
  // True for made-up demo patients created by scrape/seedSynthetic.mjs.
  synthetic: Boolean,
});

const visitStatsSchema = new Schema({
  // When the visit happened.
  time: Date,
  // Left empty until the outcome is known.
  success: Boolean,
  waitTimeMinutes: { type: Number, min: 0 },
  distanceMiles: { type: Number, min: 0 },
  // When the appointment was booked for.
  scheduledTime: Date,
  // The doctor the visit was with. Older records may not have one.
  doctor: pointerTo("Doctor"),
  // When the appointment was made (not when it takes place).
  bookedAt: Date,
  // True for made-up demo visits created by scrape/seedSynthetic.mjs.
  synthetic: Boolean,
});

const messageSchema = new Schema(
  { text: { type: String, required: true } },
  // Mongoose adds and maintains createdAt / updatedAt, so messages can be ordered.
  { timestamps: true },
);

const appointmentSchema = new Schema(
  {
    patient: { ...pointerTo("Patient"), required: true },
    doctor: { ...pointerTo("Doctor"), required: true },
    start: { type: Date, required: true },
    end: { type: Date, required: true },
    // requested: waiting for the doctor (a PENDING hold is on their calendar)
    // confirmed: the doctor accepted
    // declined:  the doctor said no, and the hold was removed
    // cancelled: called off after being requested or confirmed
    status: {
      type: String,
      enum: ["requested", "confirmed", "declined", "cancelled"],
      default: "requested",
    },
    // The id of the event on the doctor's Google Calendar.
    googleEventId: String,
    // A random secret inside the doctor's Confirm / Decline links, so that
    // only someone holding the link can answer the request.
    responseToken: { type: String, required: true },
    // When the doctor confirmed or declined.
    respondedAt: Date,
  },
  { timestamps: true },
);

// How soon a referred patient needs to be seen, most urgent first.
export const ACUITY_LEVELS = Object.keys(ACUITY);

const referralSchema = new Schema(
  {
    referringDoctor: { ...pointerTo("Doctor"), required: true },
    // The specialist the patient is referred to.
    doctor: { ...pointerTo("Doctor"), required: true },
    patient: { ...pointerTo("Patient"), required: true },
    reason: String,
    // How soon the patient needs to be seen, rated by the referring doctor.
    // One of ACUITY_LEVELS. referrals.mjs refuses a new referral without
    // one. It is not "required" here because referrals saved before this
    // field existed have none (they have a "timeline" text instead), and
    // they must still be able to be saved when their patient picks a time.
    acuity: { type: String, enum: ACUITY_LEVELS },
    // A random secret in the patient's link. Whoever holds the link can see
    // this referral and pick a time, so it is long and unguessable.
    patientToken: { type: String, required: true, unique: true },
    // Set when the patient picks a time; cleared if the time is given up.
    appointment: pointerTo("Appointment"),
  },
  { timestamps: true },
);

// The star scale on the patient's feedback form.
export const MIN_RATING = 1;
export const MAX_RATING = 5;
// Patients can give half stars: 1, 1.5, 2, ... 5.
export const RATING_STEP = 0.5;

// Dividing by the step turns a valid rating into a whole number (3.5 -> 7).
export const isRating = (value) =>
  typeof value === "number" &&
  value >= MIN_RATING &&
  value <= MAX_RATING &&
  Number.isInteger(value / RATING_STEP);

const feedbackSchema = new Schema(
  {
    patient: { ...pointerTo("Patient"), required: true },
    // The doctor the patient saw and is rating.
    doctor: { ...pointerTo("Doctor"), required: true },
    // The visit the feedback is about. Empty when feedback is entered by
    // hand without an appointment.
    appointment: pointerTo("Appointment"),
    // "How was your experience with Dr X?" from 1 star (poor) to 5, in half
    // stars: 3.5 is three and a half.
    rating: {
      type: Number,
      required: true,
      min: MIN_RATING,
      max: MAX_RATING,
      validate: { validator: isRating, message: "rating must be 1 to 5 stars in half-star steps" },
    },
    // Anything else the patient wants to say. Optional.
    comments: { type: String, trim: true, maxlength: 2000 },
  },
  // createdAt is when the patient sent the form.
  { timestamps: true },
);

// model(name, schema) creates the object that talks to one collection.
// MongoDB names the collection after it: "Doctor" is stored in "doctors".
export const Doctor = model("Doctor", doctorSchema);
export const Patient = model("Patient", patientSchema);
export const VisitStats = model("VisitStats", visitStatsSchema);
export const Message = model("Message", messageSchema);
export const Appointment = model("Appointment", appointmentSchema);
export const Referral = model("Referral", referralSchema);
export const Feedback = model("Feedback", feedbackSchema);

// Purpose: connect this program to MongoDB.
// Input: the MONGODB_URI environment variable (the secret connection string).
// Output: a Promise; "await" it before running any queries.
// Important concept: process.env holds environment variables in Node. Keeping
//   the secret there means it never appears in the code or in git.
export async function connectToDatabase() {
  if (!process.env.MONGODB_URI) {
    throw new Error("MONGODB_URI is not set. Add it to your .env file.");
  }

  // mongoose.connect() keeps a shared pool of connections that all models use.
  // dbName picks which database inside the cluster to store the collections in.
  await mongoose.connect(process.env.MONGODB_URI, { dbName: "healthcare_referrals" });
}
