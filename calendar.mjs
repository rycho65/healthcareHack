/*
FILE DESCRIPTION
----------------
Appointment times. When GOOGLE_TEST_CALENDAR_ID is set, EVERY doctor uses that
one real Google Calendar: what is busy on it is busy for all of them, and
holds and bookings are written to it. Doctor records do not need a calendarId.

Without that setting (the unit tests) each doctor gets a made-up but stable
SAMPLE calendar instead. A Google failure is reported (CalendarError); it never
falls back to the sample.

Needs in .env:
    GOOGLE_SERVICE_ACCOUNT_KEY  path to the service account's JSON key file
    GOOGLE_TEST_CALENDAR_ID     the shared calendar, shared with that account
                                with "Make changes to events"

FUNCTION DICTIONARY
-------------------
usesGoogle()
    Whether the shared Google Calendar is configured.

getOpenSlots(doctor, options)
    Purpose: list free appointment times during office hours.
    Parameters: doctor (a Doctor record); options (all optional): from (now),
                days (7), slotMinutes (30), dayStartHour (9), dayEndHour (17),
                weekdaysOnly (true), minNoticeMinutes (60), limit (none),
                all (false: only free ones)
    Returns: a Promise of [{ start: Date, end: Date }, ...], earliest first

requestAppointment(doctor, slot) -> { id }
    Puts a PENDING hold on the calendar; the specialist answers it in the
    app's Incoming patients page. Throws SlotTakenError if the time is
    no longer free. The event names the specialist, never the patient.

confirmAppointment(doctor, eventId) / cancelAppointment(doctor, eventId)
    Turn the hold into an appointment, or delete it.

listAppEvents() / deleteAppEvent(eventId)
    The events this app created (they carry a hidden tag), for the reset
    command, scripts/resetCalendar.mjs.

SlotTakenError, CalendarError, formatSlot(slot, timezone)
*/

import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { google } from "googleapis";
import mongoose from "mongoose";
import { Appointment } from "./db.mjs";

const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;

// ---- The shared Google Calendar ---------------------------------------------

const calendarId = () => process.env.GOOGLE_TEST_CALENDAR_ID?.trim() || null;
export const usesGoogle = () => calendarId() !== null;

export class CalendarError extends Error {
  constructor(cause) {
    super(`Google Calendar did not answer: ${cause.message}`, { cause });
    this.name = "CalendarError";
  }
}

// Hidden on every event the app creates, so a reset removes only those.
const TAG = { relayApp: "referral" };
const PENDING_COLOR = "5"; // yellow
const CONFIRMED_COLOR = "10"; // green

let client;
async function googleCalendar() {
  client ??= (async () => {
    const keyFile = process.env.GOOGLE_SERVICE_ACCOUNT_KEY;
    if (!keyFile) throw new Error("GOOGLE_SERVICE_ACCOUNT_KEY is not set.");
    const key = JSON.parse(await readFile(keyFile, "utf8"));
    const auth = new google.auth.JWT({ email: key.client_email, key: key.private_key, scopes: ["https://www.googleapis.com/auth/calendar"] });
    return google.calendar({ version: "v3", auth });
  })().catch((error) => {
    client = undefined;
    throw error;
  });
  return client;
}

// Runs one Google request, reporting any failure as a CalendarError.
async function ask(work) {
  try {
    return await work(await googleCalendar());
  } catch (error) {
    throw new CalendarError(error);
  }
}

async function freeBusy(from, to) {
  const id = calendarId();
  return ask(async (calendar) => {
    const { data } = await calendar.freebusy.query({ requestBody: { timeMin: from.toISOString(), timeMax: to.toISOString(), items: [{ id }] } });
    const result = data.calendars[id];
    if (result.errors?.length) throw new Error(`cannot read the calendar (${result.errors.map((e) => e.reason).join(", ")})`);
    return result.busy.map(({ start, end }) => ({ start: new Date(start), end: new Date(end) }));
  });
}

// One recent answer, shared by every doctor, so ranking many doctors costs one
// request. Writing to the calendar throws it away.
const CACHE_MS = 5000;
let cache;
function recentBusy(from, to) {
  if (!cache || Date.now() - cache.at > CACHE_MS || from < cache.from || to > cache.to) {
    const wide = { from: new Date(from.getTime() - DAY), to: new Date(Math.max(to.getTime(), from.getTime() + 36 * DAY)) };
    const entry = { ...wide, at: Date.now() };
    entry.busy = freeBusy(wide.from, wide.to).catch((error) => {
      if (cache === entry) cache = undefined;
      throw error;
    });
    cache = entry;
  }
  return cache.busy;
}

// Holds are made one at a time, so two requests cannot both take a time.
let queue = Promise.resolve();
const oneAtATime = (work) => {
  const result = queue.then(work);
  queue = result.catch(() => {});
  return result;
};

// ---- The sample calendar (no Google configured) ------------------------------

// eventId -> { doctorId, start, end }. Only needed between holding a slot and
// saving its Appointment record.
const holds = new Map();

const doctorKey = (doctor) => String(doctor._id ?? doctor.id ?? doctor.name);
const hash = (text) => createHash("sha256").update(text).digest().readUInt32BE(0);
const overlaps = (a, b) => a.start < b.end && b.start < a.end;

// The made-up part: a doctor takes referrals on about one weekday in four, and
// on such a day about one half hour in four is free. It depends only on the
// doctor and the slot's time, so a time that was offered stays offered.
export function sampleBusy(doctor, slot) {
  const key = doctorKey(doctor);
  const at = slot.start.toISOString();
  // Closed on Christmas and New Year's Day.
  if (["12-25", "01-01"].includes(at.slice(5, 10))) return true;
  return hash(key + "|day|" + at.slice(0, 10)) % 4 !== 0 || hash(key + "|slot|" + at) % 4 !== 0;
}

async function bookedTimes(doctor, from, to) {
  const key = doctorKey(doctor);
  const held = [...holds.values()].filter((h) => h.doctorId === key);
  // Without a database connection (unit tests) there are no saved appointments.
  if (mongoose.connection.readyState !== 1 || !mongoose.isValidObjectId(key)) return held;
  const saved = await Appointment.find(
    { doctor: key, status: { $in: ["requested", "confirmed"] }, start: { $lt: to }, end: { $gt: from } },
    { start: 1, end: 1 },
  ).lean();
  return [...held, ...saved];
}

export async function getOpenSlots(doctor, options = {}) {
  const {
    from = new Date(),
    days = 7,
    slotMinutes = 30,
    dayStartHour = 9,
    dayEndHour = 17,
    weekdaysOnly = true,
    minNoticeMinutes = 60,
    limit = Infinity,
    all = false, // every office-hours slot, taken or not
  } = options;

  const timezone = doctor.timezone || "America/New_York";
  const real = usesGoogle();
  const until = new Date(from.getTime() + days * DAY);
  const booked = real ? await recentBusy(from, until) : await bookedTimes(doctor, from, until);
  const earliestStart = new Date(from.getTime() + minNoticeMinutes * MINUTE);

  // Walk the calendar days as the doctor sees them, in their own time zone.
  const today = datePartsInZone(from, timezone);
  const slots = [];

  for (let dayOffset = 0; dayOffset < days; dayOffset++) {
    // Date.UTC rolls over months and years, e.g. Dec 32 becomes Jan 1.
    const day = new Date(Date.UTC(today.year, today.month - 1, today.day + dayOffset));
    const weekday = day.getUTCDay(); // 0 = Sunday, 6 = Saturday
    if (weekdaysOnly && (weekday === 0 || weekday === 6)) continue;

    const ymd = [day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate()];
    const dayStart = wallTimeToDate(...ymd, dayStartHour, 0, timezone);
    const dayEnd = wallTimeToDate(...ymd, dayEndHour, 0, timezone);

    for (let start = dayStart; start.getTime() + slotMinutes * MINUTE <= dayEnd.getTime(); ) {
      const slot = { start, end: new Date(start.getTime() + slotMinutes * MINUTE) };
      if (all || (start >= earliestStart && (real || !sampleBusy(doctor, slot)) && !booked.some((b) => overlaps(slot, b)))) {
        slots.push(slot);
        if (slots.length >= limit) return slots;
      }
      start = slot.end;
    }
  }
  return slots;
}

export class SlotTakenError extends Error {
  constructor(slot) {
    super(`The slot starting ${slot.start.toISOString()} is no longer free.`);
    this.name = "SlotTakenError";
  }
}

export async function requestAppointment(doctor, slot) {
  if (!usesGoogle()) return holdSample(doctor, slot);
  return oneAtATime(async () => {
    if ((await freeBusy(slot.start, slot.end)).some((b) => overlaps(slot, b))) throw new SlotTakenError(slot);
    const timeZone = doctor.timezone || "America/New_York";
    const { data } = await ask((calendar) =>
      calendar.events.insert({
        calendarId: calendarId(),
        requestBody: {
          summary: `PENDING referral: ${doctor.name}`,
          // A tentative event still shows as busy, so the time is not offered again.
          status: "tentative",
          colorId: PENDING_COLOR,
          description: "A patient asked for this time. Approve it or ask for another time in the app, under Incoming patients.",
          extendedProperties: { private: TAG },
          start: { dateTime: slot.start.toISOString(), timeZone },
          end: { dateTime: slot.end.toISOString(), timeZone },
        },
      }),
    );
    cache = undefined;
    return data;
  });
}

async function holdSample(doctor, slot) {
  const booked = await bookedTimes(doctor, slot.start, slot.end);
  // No await between this check and the hold, so two requests cannot both pass
  // on the in-memory holds.
  const held = [...holds.values()].filter((h) => h.doctorId === doctorKey(doctor));
  if ([...booked, ...held].some((b) => overlaps(slot, b))) throw new SlotTakenError(slot);
  const id = "sample-" + randomUUID();
  holds.set(id, { doctorId: doctorKey(doctor), start: slot.start, end: slot.end });
  return { id };
}

// Appointments made on the sample calendar have no Google event.
const onGoogle = (eventId) => usesGoogle() && !!eventId && !eventId.startsWith("sample-");

export async function confirmAppointment(doctor, eventId) {
  if (!onGoogle(eventId)) return { id: eventId };
  const { data } = await ask((calendar) =>
    calendar.events.patch({
      calendarId: calendarId(),
      eventId,
      requestBody: { summary: `Referral: ${doctor.name}`, status: "confirmed", colorId: CONFIRMED_COLOR, description: "Accepted in the referral app." },
    }),
  );
  cache = undefined;
  return data;
}

export async function cancelAppointment(doctor, eventId) {
  holds.delete(eventId);
  if (onGoogle(eventId)) await deleteAppEvent(eventId);
}

export async function deleteAppEvent(eventId) {
  await ask(async (calendar) => {
    try {
      await calendar.events.delete({ calendarId: calendarId(), eventId });
    } catch (error) {
      // 404 / 410 mean the event is already gone, which is the goal anyway.
      if (error.code !== 404 && error.code !== 410) throw error;
    }
  });
  cache = undefined;
}

export async function listAppEvents() {
  const [name, value] = Object.entries(TAG)[0];
  const events = [];
  let pageToken;
  do {
    const { data } = await ask((calendar) =>
      calendar.events.list({ calendarId: calendarId(), privateExtendedProperty: [`${name}=${value}`], singleEvents: true, maxResults: 250, pageToken }),
    );
    events.push(...(data.items ?? []));
    pageToken = data.nextPageToken;
  } while (pageToken);
  return events;
}

export function formatSlot(slot, timezone = "America/New_York") {
  return slot.start.toLocaleString("en-US", {
    timeZone: timezone,
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

// ---- Time zone helpers ----------------------------------------------------
// JavaScript Dates are moments in time with no zone. These helpers convert
// between a moment and the clock time a person in `timezone` would see,
// using only the built-in Intl library.

// The year, month (1-12), day, hour and minute shown on a clock in `timezone`.
function datePartsInZone(date, timezone) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
  }).formatToParts(date);
  const get = (type) => Number(parts.find((p) => p.type === type).value);
  return { year: get("year"), month: get("month"), day: get("day"), hour: get("hour"), minute: get("minute") };
}

// How far `timezone`'s clocks are ahead of UTC at `date`, in milliseconds.
function zoneOffset(date, timezone) {
  const p = datePartsInZone(date, timezone);
  const asIfUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
  return asIfUtc - Math.floor(date.getTime() / MINUTE) * MINUTE;
}

// The moment when clocks in `timezone` show the given date and time.
function wallTimeToDate(year, month, day, hour, minute, timezone) {
  const asIfUtc = Date.UTC(year, month - 1, day, hour, minute);
  // First guess with the offset at that moment, then correct once in case the
  // guess landed on the other side of a daylight saving change.
  let result = asIfUtc - zoneOffset(new Date(asIfUtc), timezone);
  result = asIfUtc - zoneOffset(new Date(result), timezone);
  return new Date(result);
}
