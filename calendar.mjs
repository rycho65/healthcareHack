/*
FILE DESCRIPTION
----------------
Reads and writes doctors' Google Calendars, so the agent can offer a patient
open appointment times and then book the one they pick.

The app signs in to Google as a "service account" (a robot Google account).
A doctor's calendar is visible to it only after the doctor shares the calendar
with the service account's email and allows "Make changes to events".

Needs in .env:
    GOOGLE_SERVICE_ACCOUNT_KEY  path to the service account's JSON key file

FUNCTION DICTIONARY
-------------------
getBusyTimes(calendarId, from, to)
    Purpose: ask Google which times on a calendar are taken.
    Parameters: calendarId (string), from and to (Date)
    Returns: a Promise of [{ start: Date, end: Date }, ...]
    Side effects: one request to Google; throws if the calendar cannot be read.

getOpenSlots(doctor, options)
    Purpose: list free appointment times during the doctor's office hours.
    Parameters: doctor (a Doctor record with calendarId and timezone);
                options (all optional): from (Date, default now), days (7),
                slotMinutes (30), dayStartHour (9), dayEndHour (17),
                weekdaysOnly (true), minNoticeMinutes (60), limit (none)
    Returns: a Promise of [{ start: Date, end: Date }, ...], earliest first
    Side effects: one request to Google.

bookAppointment(doctor, slot, details)
    Purpose: put an appointment on the doctor's calendar.
    Parameters: doctor, slot ({ start, end }), details (optional:
                summary, description)
    Returns: a Promise of the created Google event (event.id is worth saving)
    Side effects: creates a calendar event. Does not check that the slot is
                  still free: call getOpenSlots first.

requestAppointment(doctor, slot, links)
    Purpose: put a PENDING hold on the doctor's calendar that they can
             confirm or decline, instead of booking outright.
    Parameters: doctor, slot ({ start, end }), links ({ confirmUrl,
                declineUrl }: the pages the doctor opens to answer)
    Returns: a Promise of the created Google event (save event.id)
    Side effects: creates a tentative calendar event. Throws SlotTakenError
                  if the slot is no longer free.

confirmAppointment(doctor, eventId)
    Purpose: turn a PENDING hold into a confirmed appointment.
    Returns: a Promise of the updated Google event
    Side effects: edits the event's title, status, color and description.

cancelAppointment(doctor, eventId)
    Purpose: remove an appointment or hold from the doctor's calendar.
    Returns: a Promise that finishes when the event is gone
    Side effects: deletes the event. An event that is already gone is fine.

SlotTakenError
    An Error subclass thrown by requestAppointment when someone else took the
    slot after it was offered. Callers can offer the patient other times.

formatSlot(slot, timezone)
    Purpose: turn a slot into short text for a message, e.g. "Wed, Dec 9, 10:00 AM".
    Returns: a string
*/

import { readFile } from "node:fs/promises";
import { google } from "googleapis";

const MINUTE = 60 * 1000;

// Built on first use, then reused, so the key file is read only once.
let calendarClient;

async function getCalendar() {
  if (calendarClient) return calendarClient;

  const keyFile = process.env.GOOGLE_SERVICE_ACCOUNT_KEY;
  if (!keyFile) {
    throw new Error("GOOGLE_SERVICE_ACCOUNT_KEY is not set. Add it to your .env file.");
  }

  // JWT signs each request with the service account's private key.
  const credentials = JSON.parse(await readFile(keyFile, "utf8"));
  const auth = new google.auth.JWT({
    email: credentials.client_email,
    key: credentials.private_key,
    scopes: ["https://www.googleapis.com/auth/calendar"],
  });
  calendarClient = google.calendar({ version: "v3", auth });
  return calendarClient;
}

export async function getBusyTimes(calendarId, from, to) {
  const calendar = await getCalendar();

  // freebusy.query returns only start/end times, never event titles or
  // details, which is all that is needed to find open slots.
  const { data } = await calendar.freebusy.query({
    requestBody: {
      timeMin: from.toISOString(),
      timeMax: to.toISOString(),
      items: [{ id: calendarId }],
    },
  });

  const result = data.calendars[calendarId];
  // Google reports an unreadable calendar here instead of throwing.
  // "notFound" almost always means it is not shared with the service account.
  if (result.errors?.length) {
    const reasons = result.errors.map((e) => e.reason).join(", ");
    throw new Error(`Cannot read calendar ${calendarId} (${reasons}). Is it shared with the service account?`);
  }

  return result.busy.map(({ start, end }) => ({ start: new Date(start), end: new Date(end) }));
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
  } = options;

  if (!doctor.calendarId) {
    throw new Error(`Doctor ${doctor.name} has no calendarId, so their availability is unknown.`);
  }
  const timezone = doctor.timezone || "America/New_York";

  const to = new Date(from.getTime() + days * 24 * 60 * MINUTE);
  const busy = await getBusyTimes(doctor.calendarId, from, to);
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
      const end = new Date(start.getTime() + slotMinutes * MINUTE);
      // Two time ranges overlap when each starts before the other ends.
      const overlapsBusy = busy.some((b) => start < b.end && b.start < end);

      if (start >= earliestStart && !overlapsBusy) {
        slots.push({ start, end });
        if (slots.length >= limit) return slots;
      }
      start = end;
    }
  }
  return slots;
}

export async function bookAppointment(doctor, slot, details = {}) {
  const calendar = await getCalendar();
  const timezone = doctor.timezone || "America/New_York";

  // Keep patient health details out of the event: calendar entries are seen
  // by anyone the calendar is shared with.
  const { data } = await calendar.events.insert({
    calendarId: doctor.calendarId,
    requestBody: {
      summary: details.summary || "Referral appointment",
      description: details.description,
      start: { dateTime: slot.start.toISOString(), timeZone: timezone },
      end: { dateTime: slot.end.toISOString(), timeZone: timezone },
    },
  });
  return data;
}

export class SlotTakenError extends Error {
  constructor(slot) {
    super(`The slot starting ${slot.start.toISOString()} is no longer free.`);
    this.name = "SlotTakenError";
  }
}

// Google Calendar's built-in event colors, by id.
const PENDING_COLOR = "5"; // yellow
const CONFIRMED_COLOR = "10"; // green
const APPOINTMENT_TITLE = "Referral appointment";

export async function requestAppointment(doctor, slot, { confirmUrl, declineUrl }) {
  // The patient picked from slots fetched a little while ago. Check again so
  // two patients cannot request the same time.
  const busy = await getBusyTimes(doctor.calendarId, slot.start, slot.end);
  if (busy.length > 0) throw new SlotTakenError(slot);

  const calendar = await getCalendar();
  const timezone = doctor.timezone || "America/New_York";

  // The hold blocks the time (it shows as busy), so getOpenSlots stops
  // offering it while the doctor decides.
  const { data } = await calendar.events.insert({
    calendarId: doctor.calendarId,
    requestBody: {
      summary: `PENDING: ${APPOINTMENT_TITLE}`,
      status: "tentative",
      colorId: PENDING_COLOR,
      description: [
        "A patient asked for this time. It is held until you answer.",
        "",
        `Confirm: ${confirmUrl}`,
        `Decline: ${declineUrl}`,
      ].join("\n"),
      start: { dateTime: slot.start.toISOString(), timeZone: timezone },
      end: { dateTime: slot.end.toISOString(), timeZone: timezone },
    },
  });
  return data;
}

export async function confirmAppointment(doctor, eventId) {
  const calendar = await getCalendar();
  // patch changes only the fields given and leaves the rest of the event alone.
  const { data } = await calendar.events.patch({
    calendarId: doctor.calendarId,
    eventId,
    requestBody: {
      summary: APPOINTMENT_TITLE,
      status: "confirmed",
      colorId: CONFIRMED_COLOR,
      description: `Confirmed through the referral app on ${new Date().toLocaleString("en-US", {
        timeZone: doctor.timezone || "America/New_York",
      })}.`,
    },
  });
  return data;
}

export async function cancelAppointment(doctor, eventId) {
  const calendar = await getCalendar();
  try {
    await calendar.events.delete({ calendarId: doctor.calendarId, eventId });
  } catch (error) {
    // 404 / 410 mean the event is already gone, which is the goal anyway.
    if (error.code !== 404 && error.code !== 410) throw error;
  }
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
