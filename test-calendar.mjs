/*
FILE DESCRIPTION
----------------
Checks that the Google service account can read a doctor's calendar, using
the functions in calendar.mjs. Prints the busy times for the next 7 days and
the first open appointment slots. Changes nothing on the calendar.

Run: node --env-file=.env test-calendar.mjs

Needs in .env:
    GOOGLE_SERVICE_ACCOUNT_KEY  path to the service account's JSON key
    GOOGLE_TEST_CALENDAR_ID     a calendar shared with the service account
*/

import { getBusyTimes, getOpenSlots, formatSlot } from "./calendar.mjs";

const calendarId = process.env.GOOGLE_TEST_CALENDAR_ID;
if (!calendarId) {
  throw new Error("Set GOOGLE_TEST_CALENDAR_ID in .env.");
}

// A stand-in for a Doctor record from the database.
const doctor = { name: "Test Doctor", calendarId, timezone: "America/New_York" };

const now = new Date();
const busy = await getBusyTimes(calendarId, now, new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000));

console.log(`Connected. Busy times in the next 7 days (${busy.length}):`);
for (const b of busy) {
  console.log(`  ${formatSlot(b, doctor.timezone)}  ->  ${formatSlot({ start: b.end }, doctor.timezone)}`);
}

const slots = await getOpenSlots(doctor, { limit: 10 });
console.log(`\nFirst ${slots.length} open 30-minute slots (weekdays, 9am-5pm ${doctor.timezone}):`);
for (const slot of slots) {
  console.log(`  ${formatSlot(slot, doctor.timezone)}`);
}
