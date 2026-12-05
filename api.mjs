/*
FILE DESCRIPTION
----------------
The JSON API the React front end (frontend/) calls. server.mjs mounts it at
/api, so a route written here as "/me" is reached at /api/me.

Signing in: each browser tab of the front end is one doctor. The front end
sends that doctor's id in the X-Doctor-Id header on every request (see
frontend/src/lib/api.js), and requireDoctor() turns it into req.doctor. Only
the demo doctors (those with a demoLabel, created by npm run seed:demo) can be
signed in as. This is a demo stand-in for real logins: there is no password.

ROUTES
------
GET /api/demo-doctors   the doctors a tab can sign in as. No sign-in needed.
GET /api/me             the signed-in doctor.

Errors come back as JSON: { error: "message" } with a matching HTTP status.

FUNCTION DICTIONARY
-------------------
requireDoctor(req, res, next)
    Purpose: Express middleware that finds the signed-in doctor.
    Side effects: sets req.doctor, or replies 401 if the header is missing or
                  is not a demo doctor's id.

publicDoctor(doctor)
    Purpose: the fields of a Doctor record the front end needs.
    Returns: { id, label, name, specialty, clinic, location, portrait }
*/

import express from "express";
import mongoose from "mongoose";
import { Doctor } from "./db.mjs";

export const api = express.Router();

// Reads JSON request bodies into req.body (for the POST routes to come).
api.use(express.json());

export function publicDoctor(doctor) {
  return {
    id: String(doctor._id),
    label: doctor.demoLabel,
    name: doctor.name,
    specialty: doctor.specialty,
    clinic: doctor.clinic,
    location: doctor.location,
    portrait: doctor.portrait,
  };
}

export async function requireDoctor(req, res, next) {
  const id = req.get("X-Doctor-Id");
  // isValidObjectId stops a malformed id from reaching the database query.
  const doctor = id && mongoose.isValidObjectId(id)
    ? await Doctor.findOne({ _id: id, demoLabel: { $exists: true } }).lean()
    : null;
  if (!doctor) {
    return res.status(401).json({ error: "Choose which doctor you are first." });
  }
  req.doctor = doctor;
  next();
}

api.get("/demo-doctors", async (req, res) => {
  const doctors = await Doctor.find({ demoLabel: { $exists: true } }).sort({ demoLabel: 1 }).lean();
  res.json(doctors.map(publicDoctor));
});

api.get("/me", requireDoctor, (req, res) => {
  res.json(publicDoctor(req.doctor));
});

// Unknown /api routes get JSON, not the HTML 404 page.
api.use((req, res) => res.status(404).json({ error: `No API route ${req.method} ${req.originalUrl}` }));

// Any error thrown in a route above ends up here. Express 5 forwards errors
// from async handlers automatically. Four parameters mark an error handler.
// eslint-disable-next-line no-unused-vars
api.use((error, req, res, next) => {
  console.error(error);
  res.status(500).json({ error: "Something went wrong on the server." });
});
