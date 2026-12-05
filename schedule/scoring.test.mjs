/*
FILE DESCRIPTION
----------------
Checks the scoring module against the worked numbers in docs/scheduling-math.md.

Run: npm test
*/

import assert from "node:assert/strict";
import { test } from "node:test";
import {
  acuityLevel,
  delayCost,
  doctorQuality,
  expectedLateness,
  expectedWaitMinutes,
  noShowProbability,
} from "./predict.mjs";
import { scoreOptions } from "./score.mjs";

const close = (actual, expected, tolerance = 0.005) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `expected about ${expected}, got ${actual}`);

const visits = (attended, missed) => [
  ...Array.from({ length: attended }, () => ({ success: true })),
  ...Array.from({ length: missed }, () => ({ success: false })),
];

test("Model A: no-show history is pulled toward the population rate", () => {
  close(noShowProbability([]), 0.2); // new patient
  close(noShowProbability(visits(2, 2)), 0.333); // 2 misses in 4
  close(noShowProbability(visits(10, 0)), 0.067); // 0 misses in 10
  close(noShowProbability([{ time: new Date() }]), 0.2); // unknown outcome is ignored
});

test("Model A: booking further ahead or further away raises the risk", () => {
  const typical = noShowProbability([], { leadDays: 7, distanceMiles: 2 });
  close(typical, 0.2);
  assert.ok(noShowProbability([], { leadDays: 30, distanceMiles: 2 }) > typical);
  assert.ok(noShowProbability([], { leadDays: 7, distanceMiles: 8 }) > typical);
  assert.ok(noShowProbability([], { leadDays: 1, distanceMiles: 0.5 }) < typical);
});

test("Model B: lateness is averaged over attended visits", () => {
  const at = (minutesLate) => ({
    success: true,
    scheduledTime: "2026-12-01T15:00:00Z",
    time: new Date(Date.parse("2026-12-01T15:00:00Z") + minutesLate * 60_000),
  });
  assert.deepEqual(expectedLateness([]), { minutes: 0, spread: 0 });
  const usuallyLate = expectedLateness([at(10), at(20), at(30)]);
  close(usuallyLate.minutes, 10); // (3 * 0 + 60) / (3 + 3)
  close(usuallyLate.spread, 10);
  // A missed visit says nothing about lateness.
  close(expectedLateness([at(10), at(20), at(30), { success: false }]).minutes, 10);
});

test("Model C: few reviews cannot beat many", () => {
  close(doctorQuality(5.0, 2), 4.33);
  close(doctorQuality(4.7, 200), 4.68);
  close(doctorQuality(undefined, 0), 4.2); // no ratings yet
});

test("Model D: in-office wait is pulled toward the typical wait", () => {
  close(expectedWaitMinutes([]), 20);
  close(expectedWaitMinutes([{ waitTimeMinutes: 60 }, { waitTimeMinutes: 60 }, {}]), 31.43, 0.01); // (5*20 + 120) / 7
});

test("Model E: delay is mild inside the target and steep past it", () => {
  close(delayCost(0, "ROUTINE"), 0);
  close(delayCost(15, "ROUTINE"), 0.5); // target is 30 days
  close(delayCost(30, "ROUTINE"), 1);
  close(delayCost(45, "ROUTINE"), 3.5); // 1 + 5 * 0.5
  close(delayCost(7, "SEMI-URGENT"), 1);
  close(delayCost(15), 0.5); // no acuity given counts as routine
});

test("Model E: each acuity level has a target and a weight", () => {
  assert.deepEqual(acuityLevel("URGENT"), { withinDays: 2, weight: 1 });
  assert.deepEqual(acuityLevel("semi-urgent"), { withinDays: 7, weight: 0.5 });
  assert.deepEqual(acuityLevel(), { withinDays: 30, weight: 0.25 });
  assert.throws(() => acuityLevel("SOON"), /Unknown acuity/);
});

test("Model F: quality is rescaled across the shortlist and the parts sum to the score", () => {
  const base = { distanceMiles: 1, waitMinutes: 20, seenBefore: false, daysOut: 3 };
  const ranked = scoreOptions(
    [
      { name: "worst rated", ...base, quality: 4.2 },
      { name: "best rated", ...base, quality: 4.7 },
      { name: "middle", ...base, quality: 4.45 },
    ],
    { acuity: "SEMI-URGENT" },
  );
  assert.deepEqual(ranked.map((option) => option.name), ["best rated", "middle", "worst rated"]);
  close(ranked[0].breakdown.quality, 0.3);
  close(ranked[1].breakdown.quality, 0.15);
  close(ranked[2].breakdown.quality, 0);
  for (const option of ranked) {
    close(Object.values(option.breakdown).reduce((a, b) => a + b, 0), option.score, 1e-9);
  }
  // One doctor, or all equal: quality sits in the middle.
  close(scoreOptions([{ ...base, quality: 4.7 }])[0].breakdown.quality, 0.15);
});

test("Model F: an urgent referral prefers the sooner slot, an elective one the better doctor", () => {
  const options = [
    { name: "great, far off", quality: 4.8, distanceMiles: 2, waitMinutes: 20, seenBefore: false, daysOut: 12 },
    { name: "fine, tomorrow", quality: 4.3, distanceMiles: 2, waitMinutes: 20, seenBefore: false, daysOut: 1 },
  ];
  assert.equal(scoreOptions(options, { acuity: "URGENT" })[0].name, "fine, tomorrow");
  assert.equal(scoreOptions(options, { acuity: "ELECTIVE" })[0].name, "great, far off");
});

test("Model F: an unknown distance earns no proximity, a missing wait counts as typical", () => {
  const base = { quality: 4.5, seenBefore: false, daysOut: 3 };
  const [unknown] = scoreOptions([{ ...base, distanceMiles: null, waitMinutes: undefined }]);
  assert.equal(unknown.breakdown.proximity, 0);
  close(unknown.breakdown.shortWait, 0.15 * Math.exp(-20 / 30));
  assert.ok(Number.isFinite(unknown.score));

  const ranked = scoreOptions([
    { name: "unknown", ...base, distanceMiles: null, waitMinutes: 20 },
    { name: "one mile", ...base, distanceMiles: 1, waitMinutes: 20 },
  ]);
  assert.equal(ranked[0].name, "one mile");
});
