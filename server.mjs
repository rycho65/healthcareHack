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
// express-handlebars is a third-party package that lets Express render
// .handlebars files (HTML with {{placeholders}}).
import { engine } from "express-handlebars";
import { Doctor, Patient, VisitStats, Message, connectToDatabase } from "./db.mjs";

const PORT = 3000;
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

// A multi-select sends nothing, one string, or a list, depending on how many
// options were picked. Wrapping in [ ] and flattening covers all three.
const toList = (formValue) => [formValue ?? []].flat();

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
  const patients = await Patient.find().populate("visitStats").lean();
  res.render("visit", { patients });
});

app.post("/visits", async (req, res) => {
  // Look the patient up first, so we never save a visit nobody points to.
  const patient = await Patient.findById(req.body.patientId);
  if (!patient) {
    return res.status(400).send("Pick an existing patient.");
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
