/*
FILE DESCRIPTION
----------------
The web server: shows four forms and saves what is typed into MongoDB.

1. Set up Express (the web server) and Handlebars (fills data into HTML pages).
2. For each of doctors, patients, visits and messages, define two routes:
     GET  reads the saved records and shows the page (form + list).
     POST takes the submitted form, saves it, and redirects back to the GET.
3. Connect to MongoDB, then start listening for requests.

FUNCTION DICTIONARY
-------------------
toList(formValue)
    Purpose: make a multi-select form value always be a list.
    Parameters: formValue (undefined, a string, or a list of strings)
    Returns: a list of strings (possibly empty)

splitCommaText(text)
    Purpose: turn "Aetna, Cigna" into ["Aetna", "Cigna"].
    Parameters: text (string or undefined)
    Returns: a list of trimmed, non-empty strings

startServer()
    Purpose: connect to the database, then open the web port.
    Parameters: none
    Returns: a Promise
    Side effects: network connections; prints the address to open.

(The functions written inline inside app.get / app.post are "route handlers":
Express calls them with req, the incoming request, and res, the reply.)

SCHEMA DICTIONARY
-----------------
None here. All record types are in db.mjs.
*/

// express is a third-party web server framework.
import express from "express";
// Used here only to check that an id from a form has the right shape.
import mongoose from "mongoose";
// express-handlebars is a third-party package that lets Express render
// .handlebars files (HTML with {{placeholders}}).
import { engine } from "express-handlebars";
import { Doctor, Patient, VisitStats, Message, Appointment, connectToDatabase } from "./db.mjs";
import { getOpenSlots, formatSlot, usesGoogleCalendar, SlotTakenError } from "./calendar.mjs";
import { describeOfficeHours } from "./officeHours.mjs";
import { api } from "./api.mjs";
import {
  requestAppointmentFor,
  respondToAppointment,
  responseLinks,
  AppointmentLinkError,
} from "./appointments.mjs";

// Set PORT in .env to run on another port, e.g. when 3000 is taken.
const PORT = Number(process.env.PORT) || 3000;
const app = express();

// Tell Express to use Handlebars for files in the views/ folder.
// views/layouts/main.handlebars wraps around every page.
app.engine("handlebars", engine());
app.set("view engine", "handlebars");
// import.meta.dirname is Node's "folder that contains this file".
app.set("views", `${import.meta.dirname}/views`);

// express.urlencoded() reads the body of a submitted HTML form and puts the
// fields on req.body, keyed by each input's name="..." attribute.
app.use(express.urlencoded({ extended: false }));

// The JSON API for the React front end (frontend/). See api.mjs.
app.use("/api", api);

// A multi-select sends nothing, one string, or a list, depending on how many
// options were picked. Wrapping in [ ] and flattening covers all three.
const toList = (formValue) => [formValue ?? []].flat();

// True when text has the shape of a MongoDB id, so findById will not throw.
const mongooseIdOk = (text) => /^[0-9a-f]{24}$/i.test(text);

const splitCommaText = (text = "") =>
  text.split(",").map((part) => part.trim()).filter((part) => part !== "");

// Notes that apply to every route below:
// - "await" pauses this handler until the database answers, while Node keeps
//   serving other requests.
// - .lean() makes Mongoose return plain objects, which Handlebars can read.
// - .populate("x") replaces the ids stored in field x with the full records.
// - If a handler throws (for example a required field is missing), Express 5
//   catches it and replies with an error page.

app.get("/", (req, res) => res.redirect("/doctors"));

// ---------- Doctors ----------

app.get("/doctors", async (req, res) => {
  const doctors = await Doctor.find().populate("network").populate("patients").lean();
  // render() fills views/doctor.handlebars with this data and sends the HTML.
  res.render("doctor", { doctors });
});

app.post("/doctors", async (req, res) => {
  // create() validates against the schema, then inserts one record.
  await Doctor.create({
    name: req.body.name,
    specialty: req.body.specialty,
    location: req.body.location,
    insurance: splitCommaText(req.body.insurance),
    schedule: req.body.schedule,
    calendarId: req.body.calendarId?.trim() || undefined,
    network: toList(req.body.network),
  });
  // Redirecting after a POST means refreshing the page won't submit twice.
  res.redirect("/doctors");
});

// ---------- Patients ----------

app.get("/patients", async (req, res) => {
  // The page needs patients for the list and doctors for the dropdown.
  const patients = await Patient.find().populate("doctors").lean();
  const doctors = await Doctor.find().lean();
  res.render("patient", { patients, doctors });
});

app.post("/patients", async (req, res) => {
  const chosenDoctorIds = toList(req.body.doctors);

  const newPatient = await Patient.create({
    name: req.body.name,
    insurance: req.body.insurance,
    location: req.body.location,
    contactInfo: { phone: req.body.phone, email: req.body.email },
    doctors: chosenDoctorIds,
  });

  // The link goes both ways, so also add this patient to each chosen doctor.
  // $in matches every doctor whose id is in the list.
  // $push appends a value to a list field.
  await Doctor.updateMany(
    { _id: { $in: chosenDoctorIds } },
    { $push: { patients: newPatient._id } },
  );

  res.redirect("/patients");
});

// ---------- Visit stats ----------

app.get("/visits", async (req, res) => {
  // Visits are reached through the patient that points to them.
  // The nested populate also swaps each visit's doctor id for the doctor's name.
  const [patients, doctors] = await Promise.all([
    Patient.find().populate({ path: "visitStats", populate: { path: "doctor", select: "name" } }).lean(),
    Doctor.find().sort({ name: 1 }).select("name specialty").lean(),
  ]);
  res.render("visit", { patients, doctors });
});

app.post("/visits", async (req, res) => {
  // Look the patient up first, so we never save a visit nobody points to.
  const patient = await Patient.findById(req.body.patientId);
  if (!patient) {
    return res.status(400).send("Pick an existing patient.");
  }
  // Every visit belongs to a doctor, so wait times can be averaged per doctor.
  // isValidObjectId guards against a made-up id, which findById would throw on.
  const doctor = mongoose.isValidObjectId(req.body.doctorId) && (await Doctor.findById(req.body.doctorId));
  if (!doctor) {
    return res.status(400).send("Pick an existing doctor.");
  }

  // Empty inputs arrive as "". "|| undefined" turns that into "not provided",
  // so the field is left out of the record.
  const newVisit = await VisitStats.create({
    time: req.body.time || undefined,
    // Mongoose converts "yes" to true and "no" to false.
    success: req.body.success || undefined,
    waitTimeMinutes: req.body.waitTimeMinutes || undefined,
    distanceMiles: req.body.distanceMiles || undefined,
    scheduledTime: req.body.scheduledTime || undefined,
    doctor: doctor._id,
    bookedAt: req.body.bookedAt || undefined,
  });

  // Add the pointer to the patient and write the change to the database.
  patient.visitStats.push(newVisit._id);
  await patient.save();

  res.redirect("/visits");
});

// ---------- Messages ----------

app.get("/messages", async (req, res) => {
  // sort({ createdAt: -1 }) puts the newest first.
  const messages = await Message.find().sort({ createdAt: -1 }).lean();
  res.render("message", { messages });
});

app.post("/messages", async (req, res) => {
  await Message.create({ text: req.body.text });
  res.redirect("/messages");
});

// ---------- Appointments ----------
// The flow is described in appointments.mjs. In short: pick a doctor, pick
// one of their open times, send the request; the doctor answers through the
// links in the PENDING event on their calendar.
// A doctor with no Google Calendar linked can be booked too: their open times
// come from the made-up office hours in officeHours.mjs, and the doctor's
// links are shown in the list of requests on the page.

// Link an existing doctor (for example one loaded by npm run seed) to their
// Google Calendar, so their open times can be looked up.
app.post("/doctors/calendar", async (req, res) => {
  await Doctor.updateOne({ _id: req.body.doctorId }, { calendarId: req.body.calendarId.trim() });
  res.redirect(`/appointments?doctorId=${encodeURIComponent(req.body.doctorId)}`);
});

app.get("/appointments", async (req, res) => {
  const [allDoctors, patients, appointments] = await Promise.all([
    Doctor.find().sort({ name: 1 }).lean(),
    Patient.find().sort({ name: 1 }).lean(),
    Appointment.find().sort({ createdAt: -1 }).populate("patient").populate("doctor").lean(),
  ]);

  // Every doctor can be booked. timesFrom says where their open times come
  // from, so that made-up office hours are never mistaken for real ones.
  const bookableDoctors = allDoctors.map((doctor) => ({
    ...doctor,
    selected: String(doctor._id) === req.query.doctorId,
    timesFrom: usesGoogleCalendar(doctor)
      ? "their Google Calendar"
      : `made-up office hours for the demo: ${describeOfficeHours(doctor)}`,
  }));
  const chosenDoctor = bookableDoctors.find((doctor) => doctor.selected);

  // Each slot travels through the form as "start|end" in ISO format.
  let slots = [];
  if (chosenDoctor) {
    const open = await getOpenSlots(chosenDoctor, { limit: 15 });
    slots = open.map((slot) => ({
      value: `${slot.start.toISOString()}|${slot.end.toISOString()}`,
      label: formatSlot(slot, chosenDoctor.timezone),
    }));
  }

  res.render("appointment", {
    allDoctors,
    bookableDoctors,
    chosenDoctor,
    patients,
    slots,
    appointments: appointments.map((appointment) => ({
      when: formatSlot(appointment, appointment.doctor?.timezone),
      patientName: appointment.patient?.name ?? "(deleted patient)",
      doctorName: appointment.doctor?.name ?? "(deleted doctor)",
      status: appointment.status,
      // Shown here so the doctor's side can be tried without opening the calendar.
      links: appointment.status === "requested" ? responseLinks(appointment) : null,
    })),
  });
});

app.post("/appointments", async (req, res) => {
  const [start, end] = (req.body.slot ?? "").split("|").map((text) => new Date(text));
  if (!start || !end || isNaN(start) || isNaN(end)) {
    return res.status(400).send("Pick one of the open times.");
  }

  try {
    await requestAppointmentFor({ patientId: req.body.patientId, doctorId: req.body.doctorId, slot: { start, end } });
  } catch (error) {
    if (error instanceof SlotTakenError) {
      return res.status(409).send("That time was just taken. Go back and pick another.");
    }
    throw error;
  }
  res.redirect("/appointments");
});

// Builds the data for the doctor's answer page.
function responsePage(appointment, decision, token, message) {
  return {
    id: appointment._id,
    decision,
    token,
    message,
    when: formatSlot(appointment, appointment.doctor?.timezone),
    patientName: appointment.patient?.name ?? "A patient",
    doctorName: appointment.doctor?.name ?? "the doctor",
    status: appointment.status,
    canAnswer: appointment.status === "requested",
    buttonLabel: decision === "confirm" ? "Confirm this appointment" : "Decline this appointment",
  };
}

// The doctor opens this from the link in the calendar event. It only shows
// a button; the change happens in the POST below.
app.get("/appointments/:id/:decision", async (req, res) => {
  const { id, decision } = req.params;
  if (decision !== "confirm" && decision !== "decline") return res.sendStatus(404);

  const appointment = mongooseIdOk(id)
    ? await Appointment.findById(id).populate("patient").populate("doctor").lean()
    : null;
  if (!appointment || appointment.responseToken !== req.query.token) {
    return res.status(404).render("appointment-response", { error: new AppointmentLinkError().message });
  }
  res.render("appointment-response", responsePage(appointment, decision, req.query.token));
});

app.post("/appointments/:id/:decision", async (req, res) => {
  const { id, decision } = req.params;
  if (decision !== "confirm" && decision !== "decline") return res.sendStatus(404);

  try {
    const { changed } = await respondToAppointment(id, req.body.token, decision);
    const appointment = await Appointment.findById(id).populate("patient").populate("doctor").lean();
    const message = !changed
      ? "This request was already answered."
      : decision === "confirm"
        ? "Confirmed. It is now on your calendar."
        : "Declined. The hold was removed from your calendar.";
    res.render("appointment-response", responsePage(appointment, decision, req.body.token, message));
  } catch (error) {
    if (error instanceof AppointmentLinkError) {
      return res.status(404).render("appointment-response", { error: error.message });
    }
    throw error;
  }
});

// Purpose: start everything in the right order.
// Input: none. Output: a running server.
// How it works: connect to the database first, so no request can arrive before
//   the database is ready.
async function startServer() {
  await connectToDatabase();

  // "127.0.0.1" accepts connections from this computer only. There is no login,
  // so other machines on the network should not be able to reach it.
  app.listen(PORT, "127.0.0.1", (error) => {
    // Express 5 passes an error here if the port could not be opened.
    if (error) throw error;
    console.log(`Open http://localhost:${PORT}`);
  });
}

await startServer();
