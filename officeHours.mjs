/*
FILE DESCRIPTION
----------------
Made-up office hours for the demo. Every doctor who has no Google Calendar
linked gets one of the 15 hard-coded weekly schedules below, so their open
appointment times can be shown without Google.

NONE OF THIS IS REAL. No doctor's actual hours or patients are in here.

A doctor's schedule has three layers:
1. Office hours: which days the office is open, and from when to when.
2. Fixed busy blocks that repeat every week (lunch, rounds, procedures).
3. Made-up patient visits: a share of the remaining 30-minute visits is
   marked as taken. Days close to today are fuller than days further out,
   the way a real practice fills up.

Which schedule a doctor gets, and which visits are taken, are worked out from
the doctor's id. Nothing is random and nothing is saved: the same doctor
shows the same schedule on every computer and after every restart.

This file only does arithmetic on clock times ("minute 540" = 9:00 AM). It
never touches the database, the network or time zones. calendar.mjs turns the
clock times into real moments and adds the appointments patients requested.

To change a schedule, edit OFFICE_HOURS. To give every doctor the same hours,
leave only one entry in it.

FUNCTION DICTIONARY
-------------------
officeHoursFor(doctor)
    Purpose: pick the doctor's weekly schedule.
    Parameters: doctor (a Doctor record; _id or name is used to pick)
    Returns: one entry of OFFICE_HOURS (always the same one for that doctor)

describeOfficeHours(doctor)
    Purpose: the doctor's office hours as short text for a page.
    Returns: a string, e.g. "Mon to Fri, 9 AM to 5 PM"

hoursOn(doctor, weekday)
    Purpose: when the office is open on one day of the week.
    Parameters: doctor; weekday (0 = Sunday ... 6 = Saturday)
    Returns: { openMinute, closeMinute } in minutes after midnight, or null
             when the office is closed that day

busyOn(doctor, date, daysOut)
    Purpose: list when the doctor is busy on one calendar day.
    Parameters: doctor; date ({ year, month (1-12), day, weekday });
                daysOut (how many days after today that date is, 0 = today)
    Returns: [{ startMinute, endMinute, what }, ...] in minutes after
             midnight. what is a label such as "Lunch" or "Patient visit".
             Empty when the office is closed.

SCHEMA DICTIONARY
-----------------
None here. A weekly schedule (one entry of OFFICE_HOURS) looks like this:
    label        text shown to people
    hours        { weekday: [opens, closes] } as "H:MM" on a 24-hour clock.
                 A weekday that is left out means the office is closed.
    busy         [{ days, from, to, what }]: blocks that repeat every week
    bookedSoon   share of visits already taken today (0 to 1)
    bookedLater  share of visits already taken a week or more from now
*/

// Day-of-week numbers, as JavaScript's Date uses them.
const SUN = 0, MON = 1, TUE = 2, WED = 3, THU = 4, FRI = 5, SAT = 6;
const WEEKDAYS = [MON, TUE, WED, THU, FRI];

// How long one made-up patient visit lasts. Matches the 30-minute slots that
// calendar.mjs offers.
const VISIT_MINUTES = 30;
// A day this many days from now (or more) is filled only to bookedLater.
const FILL_DAYS = 7;

// The same opening and closing time on each of the given days.
const open = (days, opens, closes) => Object.fromEntries(days.map((day) => [day, [opens, closes]]));

// The 15 schedules. They differ on purpose in which days the office is open,
// how long the days are, and how booked the doctor already is, so that the
// doctors in a search do not all show the same open times.
export const OFFICE_HOURS = [
  {
    // 1. An ordinary full-time practice, fairly busy.
    label: "Mon to Fri, 9 AM to 5 PM",
    hours: open(WEEKDAYS, "9:00", "17:00"),
    busy: [
      { days: WEEKDAYS, from: "12:00", to: "13:00", what: "Lunch" },
      { days: [MON], from: "9:00", to: "10:00", what: "Staff meeting" },
    ],
    bookedSoon: 0.75,
    bookedLater: 0.4,
  },
  {
    // 2. Hospital rounds first thing, and a half day on Friday.
    label: "Mon to Thu, 8 AM to 4 PM. Fri, 8 AM to 12 PM",
    hours: { ...open([MON, TUE, WED, THU], "8:00", "16:00"), [FRI]: ["8:00", "12:00"] },
    busy: [
      { days: WEEKDAYS, from: "8:00", to: "9:00", what: "Hospital rounds" },
      { days: [MON, TUE, WED, THU], from: "12:00", to: "12:30", what: "Lunch" },
    ],
    bookedSoon: 0.6,
    bookedLater: 0.3,
  },
  {
    // 3. Open on Saturday instead of Monday.
    label: "Tue to Sat, 10 AM to 6 PM",
    hours: open([TUE, WED, THU, FRI, SAT], "10:00", "18:00"),
    busy: [
      { days: [TUE, WED, THU, FRI, SAT], from: "13:00", to: "14:00", what: "Lunch" },
      { days: [THU], from: "10:00", to: "13:00", what: "Procedures" },
    ],
    bookedSoon: 0.65,
    bookedLater: 0.35,
  },
  {
    // 4. A surgeon: in the operating room on Tuesdays and Thursdays, and
    //    busy on the three office days.
    label: "Mon, Wed and Fri, 9 AM to 5 PM",
    hours: open([MON, WED, FRI], "9:00", "17:00"),
    busy: [
      { days: [MON, WED, FRI], from: "12:30", to: "13:30", what: "Lunch" },
      { days: [FRI], from: "15:00", to: "17:00", what: "Follow-up calls" },
    ],
    bookedSoon: 0.85,
    bookedLater: 0.5,
  },
  {
    // 5. An early office that teaches on Wednesday afternoons.
    label: "Mon to Fri, 7 AM to 3 PM",
    hours: open(WEEKDAYS, "7:00", "15:00"),
    busy: [
      { days: WEEKDAYS, from: "11:00", to: "11:30", what: "Lunch" },
      { days: [WED], from: "12:00", to: "15:00", what: "Teaching" },
    ],
    bookedSoon: 0.7,
    bookedLater: 0.35,
  },
  {
    // 6. Nearly full: very hard to get in this week.
    label: "Mon to Fri, 9 AM to 5 PM",
    hours: open(WEEKDAYS, "9:00", "17:00"),
    busy: [{ days: WEEKDAYS, from: "12:00", to: "13:00", what: "Lunch" }],
    bookedSoon: 0.95,
    bookedLater: 0.75,
  },
  {
    // 7. A new practice with long days and a lot of room.
    label: "Mon to Fri, 9 AM to 6 PM",
    hours: open(WEEKDAYS, "9:00", "18:00"),
    busy: [{ days: WEEKDAYS, from: "12:30", to: "13:00", what: "Lunch" }],
    bookedSoon: 0.25,
    bookedLater: 0.1,
  },
  {
    // 8. An afternoon and evening clinic.
    label: "Mon to Fri, 1 PM to 8 PM",
    hours: open(WEEKDAYS, "13:00", "20:00"),
    busy: [{ days: WEEKDAYS, from: "17:00", to: "17:30", what: "Dinner break" }],
    bookedSoon: 0.55,
    bookedLater: 0.25,
  },
  {
    // 9. Only two long days a week, so they fill up.
    label: "Tue and Thu, 8 AM to 6 PM",
    hours: open([TUE, THU], "8:00", "18:00"),
    busy: [{ days: [TUE, THU], from: "12:00", to: "13:00", what: "Lunch" }],
    bookedSoon: 0.8,
    bookedLater: 0.45,
  },
  {
    // 10. Mornings only, six days a week.
    label: "Mon to Sat, 8 AM to 12 PM",
    hours: open([MON, TUE, WED, THU, FRI, SAT], "8:00", "12:00"),
    busy: [{ days: [MON], from: "8:00", to: "8:30", what: "Staff meeting" }],
    bookedSoon: 0.6,
    bookedLater: 0.3,
  },
  {
    // 11. Short days, with paperwork on Friday afternoons. Not very busy.
    label: "Mon to Fri, 10 AM to 4 PM",
    hours: open(WEEKDAYS, "10:00", "16:00"),
    busy: [
      { days: WEEKDAYS, from: "12:30", to: "13:00", what: "Lunch" },
      { days: [FRI], from: "14:00", to: "16:00", what: "Paperwork" },
    ],
    bookedSoon: 0.5,
    bookedLater: 0.2,
  },
  {
    // 12. Part-time and in demand: three days, almost always taken.
    label: "Mon to Wed, 9 AM to 5 PM",
    hours: open([MON, TUE, WED], "9:00", "17:00"),
    busy: [{ days: [MON, TUE, WED], from: "12:00", to: "13:00", what: "Lunch" }],
    bookedSoon: 0.9,
    bookedLater: 0.6,
  },
  {
    // 13. Covers the weekend, closed Monday and Tuesday. Plenty of room.
    label: "Wed to Sun, 11 AM to 7 PM",
    hours: open([WED, THU, FRI, SAT, SUN], "11:00", "19:00"),
    busy: [{ days: [WED, THU, FRI, SAT, SUN], from: "15:00", to: "15:30", what: "Break" }],
    bookedSoon: 0.4,
    bookedLater: 0.15,
  },
  {
    // 14. Long days, with procedures on Tuesday and Thursday mornings.
    label: "Mon to Fri, 8 AM to 6 PM",
    hours: open(WEEKDAYS, "8:00", "18:00"),
    busy: [
      { days: WEEKDAYS, from: "12:00", to: "13:00", what: "Lunch" },
      { days: [TUE, THU], from: "8:00", to: "12:00", what: "Procedures" },
    ],
    bookedSoon: 0.7,
    bookedLater: 0.4,
  },
  {
    // 15. Closed on Wednesdays, and easy to get into.
    label: "Mon, Tue, Thu and Fri, 9 AM to 5 PM",
    hours: open([MON, TUE, THU, FRI], "9:00", "17:00"),
    busy: [{ days: [MON, TUE, THU, FRI], from: "12:00", to: "12:45", what: "Lunch" }],
    bookedSoon: 0.3,
    bookedLater: 0.1,
  },
];

// "9:30" -> 570, the number of minutes after midnight.
function toMinutes(clock) {
  const [hours, minutes] = clock.split(":").map(Number);
  return hours * 60 + minutes;
}

// Turns any text into a number from 0 up to (not including) 1. The same text
// always gives the same number, and similar texts give unrelated numbers, so
// it works as a "random" choice that never changes. (FNV-1a hash, then a
// final scramble so that a one-letter change moves the whole result.)
function steadyChance(text) {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  hash ^= hash >>> 16;
  hash = Math.imul(hash, 2246822507);
  hash ^= hash >>> 13;
  hash = Math.imul(hash, 3266489909);
  hash ^= hash >>> 16;
  // >>> 0 reads the 32 bits as a positive number; dividing by 2^32 gives 0..1.
  return (hash >>> 0) / 4294967296;
}

// The text that stands for one doctor in steadyChance.
const doctorKey = (doctor) => String(doctor._id ?? doctor.name ?? "");

export function officeHoursFor(doctor) {
  const index = Math.floor(steadyChance(`schedule|${doctorKey(doctor)}`) * OFFICE_HOURS.length);
  return OFFICE_HOURS[index];
}

export function describeOfficeHours(doctor) {
  return officeHoursFor(doctor).label;
}

export function hoursOn(doctor, weekday) {
  const hours = officeHoursFor(doctor).hours[weekday];
  if (!hours) return null;
  return { openMinute: toMinutes(hours[0]), closeMinute: toMinutes(hours[1]) };
}

export function busyOn(doctor, date, daysOut) {
  const hours = hoursOn(doctor, date.weekday);
  if (!hours) return [];
  const schedule = officeHoursFor(doctor);

  // Layer 2: the blocks that repeat every week.
  const busy = schedule.busy
    .filter((block) => block.days.includes(date.weekday))
    .map((block) => ({ startMinute: toMinutes(block.from), endMinute: toMinutes(block.to), what: block.what }));

  // Layer 3: made-up patient visits. The share that is taken slides from
  // bookedSoon (today) down to bookedLater (FILL_DAYS from now or later).
  const nearness = Math.max(0, 1 - Math.max(0, daysOut) / FILL_DAYS);
  const bookedShare = schedule.bookedLater + (schedule.bookedSoon - schedule.bookedLater) * nearness;

  for (let start = hours.openMinute; start + VISIT_MINUTES <= hours.closeMinute; start += VISIT_MINUTES) {
    // Each visit keeps one fixed number. It is taken once the share for its
    // day passes that number, so as a day comes closer, visits only ever go
    // from open to taken, never back.
    const visitKey = `visit|${doctorKey(doctor)}|${date.year}-${date.month}-${date.day}|${start}`;
    if (steadyChance(visitKey) < bookedShare) {
      busy.push({ startMinute: start, endMinute: start + VISIT_MINUTES, what: "Patient visit" });
    }
  }
  return busy;
}
