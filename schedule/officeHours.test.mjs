/*
FILE DESCRIPTION
----------------
Checks the made-up office hours in officeHours.mjs, and that calendar.mjs
offers open times from them for a doctor with no Google Calendar.
Needs no database and no Google account.

Run: npm test
*/

import assert from "node:assert/strict";
import { test } from "node:test";
import { OFFICE_HOURS, busyOn, describeOfficeHours, hoursOn, officeHoursFor } from "../officeHours.mjs";
import { getOpenSlots, usesGoogleCalendar } from "../calendar.mjs";

// Made-up doctors. Without an _id, the name decides their schedule and
// calendar.mjs has no appointments to look up, so no database is needed.
const doctors = Array.from({ length: 300 }, (_, i) => ({ name: `Test Doctor ${i}` }));
// Monday, December 7, 2026.
const monday = { year: 2026, month: 12, day: 7, weekday: 1 };

test("there are 15 schedules and every one is used", () => {
  assert.equal(OFFICE_HOURS.length, 15);
  const used = new Set(doctors.map(officeHoursFor));
  assert.equal(used.size, OFFICE_HOURS.length);
});

test("a doctor always gets the same schedule and the same busy times", () => {
  const doctor = { name: "Test Doctor" };
  assert.equal(officeHoursFor(doctor), officeHoursFor({ name: "Test Doctor" }));
  assert.equal(describeOfficeHours(doctor), officeHoursFor(doctor).label);
  assert.deepEqual(busyOn(doctor, monday, 2), busyOn(doctor, monday, 2));
});

test("busy times stay inside the office hours, and a closed day has none", () => {
  for (const doctor of doctors) {
    for (let weekday = 0; weekday < 7; weekday++) {
      const date = { ...monday, day: monday.day + weekday - 1, weekday };
      const hours = hoursOn(doctor, weekday);
      const busy = busyOn(doctor, date, 3);
      if (!hours) {
        assert.deepEqual(busy, []);
        continue;
      }
      assert.ok(hours.openMinute < hours.closeMinute);
      for (const block of busy) {
        assert.ok(block.startMinute < block.endMinute);
        assert.ok(block.startMinute >= hours.openMinute && block.endMinute <= hours.closeMinute, block.what);
      }
    }
  }
});

test("a day only fills up as it comes closer", () => {
  const visits = (doctor, daysOut) =>
    busyOn(doctor, monday, daysOut)
      .filter((block) => block.what === "Patient visit")
      .map((block) => block.startMinute);

  for (const doctor of doctors.slice(0, 60)) {
    const farOff = visits(doctor, 10);
    const tomorrow = visits(doctor, 1);
    // Every visit that was taken ten days ahead is still taken the day before.
    assert.ok(farOff.every((minute) => tomorrow.includes(minute)));
  }
});

test("the schedules differ in how many times are open", async () => {
  // Counted over two full weeks starting on a Monday, so every schedule's
  // open days are included equally.
  const from = new Date("2026-12-14T05:00:00Z"); // midnight in New York
  const openCount = new Map();
  for (const doctor of doctors) {
    assert.equal(usesGoogleCalendar(doctor), false);
    const slots = await getOpenSlots(doctor, { from, days: 14 });
    const schedule = officeHoursFor(doctor);
    openCount.set(schedule, [...(openCount.get(schedule) ?? []), slots.length]);
  }
  const average = (schedule) => {
    const counts = openCount.get(schedule);
    return counts.reduce((total, count) => total + count, 0) / counts.length;
  };
  const nearlyFull = OFFICE_HOURS.find((schedule) => schedule.bookedSoon === 0.95);
  const wideOpen = OFFICE_HOURS.find((schedule) => schedule.bookedSoon === 0.25);
  assert.ok(average(wideOpen) > 3 * average(nearlyFull));
});

test("open times fall inside the doctor's office hours", async () => {
  for (const doctor of doctors.slice(0, 60)) {
    const slots = await getOpenSlots(doctor, { days: 14 });
    for (const slot of slots) {
      // Read the slot's weekday and clock time as New York sees them.
      const parts = new Intl.DateTimeFormat("en-US", {
        timeZone: "America/New_York",
        hourCycle: "h23",
        weekday: "short",
        hour: "numeric",
        minute: "numeric",
      }).formatToParts(slot.start);
      const part = (type) => parts.find((p) => p.type === type).value;
      const weekday = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(part("weekday"));
      const startMinute = Number(part("hour")) * 60 + Number(part("minute"));

      const hours = hoursOn(doctor, weekday);
      assert.ok(hours, `${describeOfficeHours(doctor)} is closed on day ${weekday}`);
      assert.ok(startMinute >= hours.openMinute && startMinute + 30 <= hours.closeMinute);
    }
  }
});
