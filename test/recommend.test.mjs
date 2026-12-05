import { test } from "node:test";
import assert from "node:assert/strict";
import { boroughOf, pickThree } from "../recommend.mjs";
import { cancelAppointment, getOpenSlots, requestAppointment, SlotTakenError } from "../calendar.mjs";
import { referralMessage } from "../referrals.mjs";
import { pickReplacement } from "../specialist.mjs";

const NOW = new Date("2026-12-07T12:00:00Z"); // a Monday
const DAY = 24 * 60 * 60 * 1000;
const slot = (days, hours = 0) => {
  const start = new Date(NOW.getTime() + days * DAY + hours * 3600_000);
  return { start, end: new Date(start.getTime() + 30 * 60_000) };
};
const doctor = (name, extra = {}) => ({ _id: name, name, rating: 4.2, ratingCount: 20, distanceMiles: 1, waitMinutes: 20, ...extra });

test("boroughOf reads the ZIP code", () => {
  assert.equal(boroughOf("622 W 168th St, New York, NY 10032"), "Manhattan");
  assert.equal(boroughOf("88 Bridge St, Brooklyn, NY 11201"), "Brooklyn");
  assert.equal(boroughOf("1 Main St, Flushing, NY 11354-1234"), "Queens");
  assert.equal(boroughOf("1 Fordham Rd, Bronx, NY 10458"), "Bronx");
  assert.equal(boroughOf("1 Hylan Blvd, Staten Island, NY 10305"), "Staten Island");
  assert.equal(boroughOf("1 River Rd, Hoboken, NJ 07030"), null);
  assert.equal(boroughOf("no zip"), null);
});

test("pickThree offers three different doctors, earliest first", () => {
  const candidates = ["A", "B", "C", "D"].map((name, i) => ({ doctor: doctor(name), slots: [slot(4 - i), slot(5)] }));
  const picks = pickThree(candidates, { now: NOW });
  assert.equal(picks.length, 3);
  assert.equal(new Set(picks.map((p) => p.doctor.name)).size, 3);
  assert.deepEqual(picks.map((p) => p.slot.start.getTime()), picks.map((p) => p.slot.start.getTime()).sort((a, b) => a - b));
});

test("pickThree prefers the better doctor when times are equal", () => {
  const candidates = [
    { doctor: doctor("far", { distanceMiles: 12 }), slots: [slot(1)] },
    ...["near1", "near2", "near3"].map((name) => ({ doctor: doctor(name), slots: [slot(1)] })),
  ];
  assert.ok(!pickThree(candidates, { now: NOW }).some((p) => p.doctor.name === "far"));
});

test("pickThree with one doctor spreads the times over different days", () => {
  const slots = [slot(1), slot(1, 1), slot(2), slot(3)];
  const picks = pickThree([{ doctor: doctor("A"), slots }], { now: NOW });
  assert.equal(new Set(picks.map((p) => p.slot.start.toISOString().slice(0, 10))).size, 3);
});

test("pickThree puts times within the urgency target first and flags the rest", () => {
  const candidates = [
    { doctor: doctor("great", { rating: 5, ratingCount: 200, distanceMiles: 0.1 }), slots: [slot(15)] },
    { doctor: doctor("ok"), slots: [slot(1)] },
  ];
  const [first, second] = pickThree(candidates, { now: NOW, acuity: "URGENT", count: 2 });
  assert.equal(first.doctor.name, "ok");
  assert.equal(first.withinTarget, true);
  assert.equal(second.withinTarget, false);
  assert.equal(pickThree(candidates, { now: NOW, acuity: "URGENT", count: 1 })[0].doctor.name, "ok");
});

test("pickThree returns nothing when nobody is free", () => {
  assert.deepEqual(pickThree([{ doctor: doctor("A"), slots: [] }], { now: NOW }), []);
});

test("sample calendar is stable, in office hours, and honors holds", async () => {
  const who = { _id: "sample-doctor", name: "X", timezone: "America/New_York" };
  const options = { from: NOW, days: 28 };
  const slots = await getOpenSlots(who, options);
  assert.ok(slots.length > 3);
  assert.deepEqual(await getOpenSlots(who, options), slots);
  // A later look still offers the same later times.
  const later = await getOpenSlots(who, { from: new Date(NOW.getTime() + 7 * DAY), days: 21 });
  assert.deepEqual(later, slots.filter((s) => s.start >= later[0].start));
  for (const { start } of slots) {
    const hour = Number(start.toLocaleString("en-US", { timeZone: who.timezone, hour: "numeric", hourCycle: "h23" }));
    assert.ok(hour >= 9 && hour < 17);
  }
  const hold = await requestAppointment(who, slots[0]);
  await assert.rejects(requestAppointment(who, slots[0]), SlotTakenError);
  assert.notEqual((await getOpenSlots(who, options))[0].start.getTime(), slots[0].start.getTime());
  await cancelAppointment(who, hold.id);
  assert.deepEqual(await getOpenSlots(who, options), slots);
});

const textFor = (names) =>
  referralMessage({
    referringDoctor: { name: "Dr Lee" },
    patient: { name: "Jane Doe" },
    patientToken: "abc123",
    options: names.map((name, i) => ({ doctor: doctor(name, { specialty: "Cardiology", location: "1 Main St" }), start: slot(i + 1).start })),
  });

test("the text with one specialist names them once and not the referrer", () => {
  const message = textFor(["Doc A", "Doc A", "Doc A"]);
  assert.match(message, /^Hi Jane, here are three times with Doc A \(Cardiology\), 1 Main St:/);
  assert.equal(message.match(/Doc A/g).length, 1);
  assert.doesNotMatch(message, /Dr Lee/);
  assert.match(message, /\n3\) /);
  assert.match(message, /patient\?r=abc123/);
});

test("the text with several specialists names each and not the referrer", () => {
  const message = textFor(["Doc 1", "Doc 2"]);
  assert.match(message, /here are two times to see a specialist/);
  assert.match(message, /1\) .*Doc 1/);
  assert.match(message, /2\) .*Doc 2/);
  assert.doesNotMatch(message, /Dr Lee/);
});

test("a replacement is a fresh time, on an unused day when there is one", () => {
  const declined = slot(1);
  const kept = [slot(2)];
  const slots = [declined, slot(1, 1), slot(2), slot(2, 1), slot(3)];
  assert.equal(pickReplacement(slots, kept, declined.start), slots[4]);
  assert.equal(pickReplacement(slots.slice(0, 4), kept, declined.start), slots[1]);
  assert.equal(pickReplacement([declined, slot(2)], kept, declined.start), undefined);
});

test("the text after a decline says which time fell through", () => {
  const who = doctor("Doc A", { specialty: "Cardiology", location: "1 Main St" });
  const message = referralMessage(
    { patient: { name: "Jane Doe" }, patientToken: "abc123", options: [1, 2, 3].map((n) => ({ doctor: who, start: slot(n).start })) },
    undefined,
    { start: slot(5).start, doctor: who },
  );
  assert.match(message, /^Hi Jane, .* with Doc A didn't work out\. Here are three times with Doc A/);
});

test("with one shared calendar the three options are three different times", () => {
  const slots = [slot(1), slot(1, 1), slot(2), slot(3)];
  const candidates = ["A", "B", "C", "D"].map((name) => ({ doctor: doctor(name), slots }));
  const picks = pickThree(candidates, { now: NOW });
  assert.equal(new Set(picks.map((p) => p.slot.start.getTime())).size, 3);
  assert.equal(new Set(picks.map((p) => p.doctor.name)).size, 3);
  assert.equal(new Set(picks.map((p) => p.slot.start.toISOString().slice(0, 10))).size, 3);
});

test("an urgent referral prefers times inside the target over new days outside it", () => {
  const candidates = ["A", "B", "C"].map((name) => ({ doctor: doctor(name), slots: [slot(1), slot(1, 1), slot(1, 2), slot(9)] }));
  assert.ok(pickThree(candidates, { now: NOW, acuity: "URGENT" }).every((p) => p.withinTarget));
});
