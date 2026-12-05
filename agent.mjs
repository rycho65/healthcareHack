/*
FILE DESCRIPTION
----------------
The chat assistant: a Claude tool-use loop over the app's own functions.

The model can only read and propose. No tool saves a referral or sends a text:
propose_referral stores a proposal and shows a card, and sendProposal() runs
only when the doctor presses the button on it.

Cards are built here from database and calendar results, never from the model's
text. Conversations live in memory and are lost when the server restarts.

Needs in .env: ANTHROPIC_API_KEY

FUNCTION DICTIONARY
-------------------
conversationFor(id, doctor)
    The doctor's conversation with that id, or a new one.

chat(conversation, doctor, message, emit)
    Runs one turn. emit() receives { type: "text", text }, { type: "status",
    text } and { type: "card", card }.

sendProposal(conversation, doctor, proposalId)
    Saves the referral on a proposal and texts the patient. Safe to call twice.

The in-chat form uses these two, with no call to the model:

doctorTimes(conversation, doctorId, include)
    A doctor and three of their open times, on different days where possible.
    include (an ISO time) is kept as one of them if it is still open.

sendForm(conversation, doctor, formId, input)
    The form's Send button: prepareProposal, then sendProposal. The same formId
    sends once.
*/

import { randomUUID } from "node:crypto";
import Anthropic from "@anthropic-ai/sdk";
import mongoose from "mongoose";
import { Doctor, Patient, Referral } from "./db.mjs";
import { createReferral, openSlotsFor, patientLink, referralMessage, referralStatus, textPatientLink, ReferralError } from "./referrals.mjs";
import { BOROUGHS, findCandidates, pickThree, recommendThree } from "./recommend.mjs";
import { formatSlot } from "./calendar.mjs";
import { rankDoctors } from "./rank.mjs";

const MODEL = "claude-opus-5-5";
const MAX_STEPS = 10;
const URGENCY = ["EMERGENT", "URGENT", "SEMI-URGENT", "ROUTINE", "ELECTIVE"];

let client;
const anthropic = () => (client ??= new Anthropic());

// ---- Conversations ----------------------------------------------------------

const conversations = new Map();

export function conversationFor(id, doctor) {
  const found = conversations.get(id);
  if (found && found.doctorId === String(doctor._id)) return found;
  const conversation = { id: randomUUID(), doctorId: String(doctor._id), messages: [], proposals: new Map(), notes: [], busy: false, system: null, tools: null, forms: new Map() };
  conversations.set(conversation.id, conversation);
  return conversation;
}

export function findConversation(id, doctor) {
  const found = conversations.get(id);
  return found && found.doctorId === String(doctor._id) ? found : null;
}

// Built once per conversation, so the cached prefix never changes.
async function setUp(conversation, doctor) {
  if (conversation.system) return;
  const [specialties, plans] = await Promise.all([Doctor.distinct("specialty"), Doctor.distinct("insurance")]);
  const today = new Date().toLocaleDateString("en-US", { timeZone: "America/New_York", weekday: "long", year: "numeric", month: "long", day: "numeric" });
  conversation.tools = toolDefinitions(specialties.sort(), plans.sort());
  conversation.system = `You are the referral assistant inside Relay, a physician referral app for New York City. You are helping ${doctor.name} (${doctor.specialty}, ${doctor.location}), the referring doctor. Today is ${today}.

How a referral works: you find specialists, compare their open times and recommend three options. The doctor reviews a referral card and presses its Send button. The patient then gets a text with the options and a link and taps one. The specialist then accepts or declines it. On a decline the patient is texted fresh options automatically.

- Doctors, times, patients and referral status come only from your tools. Never state one you did not get from a tool in this conversation. If a search finds nothing, say so and suggest what to relax.
- Do the comparing yourself: when the doctor describes a need, call recommend_three. Do not ask them to choose times.
- When the doctor wants to refer, look the patient up with find_patients. For a new patient you need full name, phone, insurance and home address with ZIP; ask only for what is missing, in one question. Then call propose_referral.
- You cannot send or save anything. Only the Send button on the referral card does, so never say something was sent or booked unless referral_status or a system note says so.
- A time shows as picked once the patient chooses it through their link, however they got the link. It is booked only when the specialist accepts.
- Use gender-neutral language. Refer to doctors and patients by name or as "they", and never guess anyone's gender from a name.
- A system note may say the doctor sent a referral from the on-screen form.
- Open times come from one Google Calendar that every doctor shares, so doctors show the same availability and a booking blocks that time for all of them. Ratings and wait times are sample data.
- The cards on screen already show names, addresses, ratings, distances and times. Reply in one to three short sentences that add what the cards do not, such as which option you would take and why. Plain text, no markdown.
- Quote times exactly as the tool's "when" field gives them.`;
}

// ---- Tools ------------------------------------------------------------------

function toolDefinitions(specialties, plans) {
  const text = (description) => ({ type: "string", description });
  const filters = {
    specialty: { type: "string", enum: specialties },
    insurance: { type: "string", enum: plans, description: "The patient's plan" },
    borough: { type: "string", enum: BOROUGHS },
    near_address: text("Street address with ZIP to measure distance from, e.g. the patient's home. Default: the referring doctor's clinic."),
    max_miles: { type: "number" },
  };
  const doctorIds = { type: "array", items: { type: "string" }, description: "Doctor ids from earlier tool results" };
  const tool = (name, description, properties, required = []) => ({
    name,
    description,
    input_schema: { type: "object", properties, required, additionalProperties: false },
  });
  return [
    tool("search_doctors", "Find specialists in the database, ranked by rating, distance and wait. Shows doctor cards.", filters, ["specialty"]),
    tool("get_availability", "Open appointment times of specific doctors, the one free soonest first. Shows a card.", { doctor_ids: doctorIds }, ["doctor_ids"]),
    tool(
      "recommend_three",
      "Compare calendars and pick the three best (doctor, time) options for the patient. Give doctor_ids to choose among those doctors (one id: three times with that doctor); otherwise the search filters pick the doctors. Shows a card.",
      { ...filters, doctor_ids: doctorIds, urgency: { type: "string", enum: URGENCY, description: "Target: EMERGENT 1 day, URGENT 2 days, SEMI-URGENT 7 days, ROUTINE 30 days, ELECTIVE 90 days" } },
    ),
    tool("find_patients", "Look up this doctor's existing patients by name (empty name lists them).", { name: { type: "string" } }),
    tool("referral_status", "This doctor's recent referrals and where each one stands.", { patient_name: { type: "string" } }),
    tool(
      "propose_referral",
      "Show a referral card with a Send button. Saves and sends nothing. Give patient_id for an existing patient, or new_patient. Any new_patient field given with patient_id replaces the one on file.",
      {
        patient_id: { type: "string" },
        new_patient: {
          type: "object",
          properties: { name: { type: "string" }, phone: { type: "string" }, insurance: { type: "string", enum: plans }, home_address: { type: "string" } },
          additionalProperties: false,
        },
        option_ids: { type: "array", items: { type: "string" }, description: "One to three option_id values from recommend_three or get_availability" },
        reason: { type: "string" },
        urgency: { type: "string", enum: URGENCY },
      },
      ["option_ids"],
    ),
  ];
}

const STATUS_TEXT = {
  search_doctors: "Searching doctors",
  get_availability: "Checking calendars",
  recommend_three: "Comparing open times",
  find_patients: "Looking up the patient",
  referral_status: "Checking referrals",
  propose_referral: "Preparing the referral",
};

// What the card and the model each need to know about a doctor.
const doctorFacts = (d) => ({
  id: String(d._id),
  name: d.name,
  specialty: d.specialty,
  institution: d.institution || d.clinic || "",
  location: d.location,
  distanceMiles: d.distanceMiles ?? null,
  rating: d.rating ?? null,
  waitMinutes: d.waitMinutes ?? null,
});

const optionJson = (doctor, slot) => ({
  option_id: `${doctor._id}|${slot.start.toISOString()}`,
  start: slot.start.toISOString(),
  when: formatSlot(slot, doctor.timezone),
});

async function doctorsByIds(ids) {
  if (!Array.isArray(ids) || ids.length === 0) throw new ReferralError("Give at least one doctor id.");
  const valid = ids.filter((id) => mongoose.isValidObjectId(id)).slice(0, 8);
  const found = await Doctor.find({ _id: { $in: valid }, appUser: { $ne: true } }).lean();
  if (found.length === 0) throw new ReferralError("None of those doctor ids exist. Search again.");
  return found;
}

// Keeps what a search learned (distance, wait) for later cards.
const remember = (conversation, doctors) => {
  conversation.seen ??= new Map();
  for (const d of doctors) conversation.seen.set(String(d._id), d);
};
const recall = (conversation, doctors) => doctors.map((d) => ({ ...d, ...conversation?.seen?.get(String(d._id)) }));

const search = (input, doctor, limit) =>
  findCandidates({
    from: input.near_address?.trim() || doctor.location,
    specialty: input.specialty,
    insurance: input.insurance,
    borough: input.borough,
    maxMiles: input.max_miles ?? null,
    exclude: [doctor._id],
    limit,
  });

const handlers = {
  async search_doctors(input, { conversation, doctor, emit }) {
    const { total, doctors } = await search(input, doctor, 5);
    remember(conversation, doctors);
    const list = await Promise.all(
      doctors.map(async (d) => {
        const [next] = await openSlotsFor(d, { limit: 1, days: 21 });
        return { ...doctorFacts(d), insurance: d.insurance, nextOpening: next ? optionJson(d, next) : null };
      }),
    );
    if (list.length) emit({ type: "card", card: { kind: "doctors", total, doctors: list } });
    return { total_matches: total, shown: list.map(({ insurance, ...d }) => d) };
  },

  async get_availability(input, { conversation, emit }) {
    const doctors = recall(conversation, await doctorsByIds(input.doctor_ids));
    const list = await Promise.all(
      doctors.map(async (d) => {
        const slots = await openSlotsFor(d, { limit: 6, days: 21 });
        return { ...doctorFacts(d), slots: slots.map((s) => optionJson(d, s)) };
      }),
    );
    list.sort((a, b) => (a.slots[0]?.start ?? "z").localeCompare(b.slots[0]?.start ?? "z"));
    emit({ type: "card", card: { kind: "availability", doctors: list } });
    return { doctors_soonest_first: list };
  },

  async recommend_three(input, { conversation, doctor, emit }) {
    let doctors;
    if (input.doctor_ids?.length) {
      // rankDoctors adds the wait time the scoring needs.
      doctors = recall(conversation, await rankDoctors(await doctorsByIds(input.doctor_ids)));
    } else {
      if (!input.specialty) throw new ReferralError("Give a specialty or doctor_ids.");
      ({ doctors } = await search(input, doctor, 15));
      remember(conversation, doctors);
    }
    const picks = await recommendThree({ doctors, acuity: input.urgency });
    const options = picks.map((p) => ({ ...optionJson(p.doctor, p.slot), withinTarget: p.withinTarget, doctor: doctorFacts(p.doctor) }));
    if (options.length) {
      // The card also gets each doctor's plans, for the form; the model does not need them.
      const shown = options.map((o, i) => ({ ...o, doctor: { ...o.doctor, insurance: picks[i].doctor.insurance } }));
      emit({ type: "card", card: { kind: "recommendations", urgency: input.urgency ?? "ROUTINE", options: shown } });
    }
    return options.length ? { options_earliest_first: options } : { options_earliest_first: [], note: "No matching doctor has an open time in the next three weeks." };
  },

  async find_patients(input, { doctor }) {
    const patients = await Patient.find({ doctors: doctor._id, synthetic: { $ne: true } }).sort({ name: 1 }).lean();
    const wanted = (input.name ?? "").trim().toLowerCase();
    // Phone numbers and addresses stay on the server.
    return {
      patients: patients
        .filter((p) => p.name.toLowerCase().includes(wanted))
        .slice(0, 20)
        .map((p) => ({ patient_id: String(p._id), name: p.name, insurance: p.insurance, has_phone: !!p.contactInfo?.phone, has_address: !!p.location })),
    };
  },

  async referral_status(input, { doctor }) {
    const referrals = await Referral.find({ referringDoctor: doctor._id }).sort({ createdAt: -1 }).limit(20).populate(["doctor", "patient", "appointment"]);
    const wanted = (input.patient_name ?? "").trim().toLowerCase();
    return {
      referrals: referrals
        .filter((r) => r.patient?.name.toLowerCase().includes(wanted))
        .map((r) => {
          const state = referralStatus(r);
          const chosen = state !== "sent";
          const waiting = r.declined?.length ? "a specialist declined; waiting for the patient to pick a new time" : "waiting for the patient to pick";
          return {
            patient: r.patient.name,
            status: { sent: waiting, picked: "picked; waiting for the specialist to accept", approved: "booked" }[state],
            doctor: chosen ? r.doctor.name : null,
            when: chosen ? formatSlot(r.appointment, r.doctor.timezone) : null,
            sent_on: r.createdAt.toISOString().slice(0, 10),
          };
        }),
    };
  },

  async propose_referral(input, { conversation, doctor, emit }) {
    const { card } = await prepareProposal(conversation, doctor, input);
    emit({ type: "card", card });
    return {
      card_shown: true,
      sent: false,
      next: "The doctor must press Send on the card.",
      plan_not_listed_for: card.options.filter((o) => !o.takesPlan).map((o) => o.doctor.name),
    };
  },
};

// Checks the patient and the times, and stores a proposal ready to send.
async function prepareProposal(conversation, doctor, input) {
  const ids = input.option_ids ?? [];
  if (ids.length < 1 || ids.length > 3) throw new ReferralError("Give one to three option_ids.");

  let onFile = null;
  if (input.patient_id) {
    onFile = mongoose.isValidObjectId(input.patient_id) ? await Patient.findOne({ _id: input.patient_id, doctors: doctor._id }).lean() : null;
    if (!onFile) throw new ReferralError("That patient is not on this doctor's list.");
  }
  const given = input.new_patient ?? {};
  const patient = {
    name: (given.name ?? onFile?.name ?? "").trim(),
    phone: (given.phone ?? onFile?.contactInfo?.phone ?? "").trim(),
    insurance: (given.insurance ?? onFile?.insurance ?? "").trim(),
    location: (given.home_address ?? onFile?.location ?? "").trim(),
  };
  const missing = Object.entries(patient).filter(([, v]) => !v).map(([k]) => (k === "location" ? "home address" : k));
  if (missing.length) throw new ReferralError(`Missing patient details: ${missing.join(", ")}. Ask the doctor.`);

  const options = [];
  for (const id of ids) {
    const [doctorId, start] = String(id).split("|");
    const [specialist] = await doctorsByIds([doctorId]);
    const wanted = new Date(start).getTime();
    const slot = (await openSlotsFor(specialist, { days: 30, limit: Infinity })).find((s) => s.start.getTime() === wanted);
    if (!slot) throw new ReferralError(`${specialist.name} is not free at that time. Get the times again.`);
    const [known] = recall(conversation, [specialist]);
    options.push({ ...optionJson(specialist, slot), takesPlan: specialist.insurance.includes(patient.insurance), doctor: doctorFacts(known) });
  }

  const proposal = { id: randomUUID(), patient, options, reason: (input.reason ?? "").trim(), timeline: input.urgency ?? "ROUTINE", result: null, sending: null };
  conversation.proposals.set(proposal.id, proposal);
  const preview = referralMessage(
    { referringDoctor: doctor, patient: { name: patient.name }, options: options.map((o) => ({ doctor: o.doctor, start: new Date(o.start) })) },
    "[the patient's link]",
  );
  const card = { kind: "referral", proposalId: proposal.id, patient, options, reason: proposal.reason, urgency: proposal.timeline, preview };
  return { proposal, card };
}

async function runTool(block, context) {
  try {
    const handler = Object.hasOwn(handlers, block.name) ? handlers[block.name] : null;
    if (!handler) throw new ReferralError(`Unknown tool ${block.name}.`);
    return { type: "tool_result", tool_use_id: block.id, content: JSON.stringify(await handler(block.input ?? {}, context)) };
  } catch (error) {
    if (!(error instanceof ReferralError)) console.error(`Tool ${block.name} failed:`, error);
    const known = error instanceof ReferralError || error.name === "CalendarError";
    const message = known ? error.message : "The tool failed on the server. Tell the doctor it could not be done.";
    return { type: "tool_result", tool_use_id: block.id, content: message, is_error: true };
  }
}

// ---- The loop ---------------------------------------------------------------

export async function chat(conversation, doctor, message, emit) {
  if (conversation.busy) throw new ReferralError("Still working on your last message.", 409);
  conversation.busy = true;
  const before = conversation.messages.length;
  const notes = conversation.notes.splice(0);
  try {
    await setUp(conversation, doctor);
    const content = [...notes.map((n) => ({ type: "text", text: `[System note: ${n}]` })), { type: "text", text: message }];
    conversation.messages.push({ role: "user", content });

    for (let step = 0; step < MAX_STEPS; step++) {
      const stream = anthropic().beta.messages.stream({
        model: MODEL,
        max_tokens: 16000,
        output_config: { effort: "low" },
        cache_control: { type: "ephemeral" },
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        system: conversation.system,
        tools: conversation.tools,
        messages: conversation.messages,
      });
      let started = false;
      stream.on("text", (delta) => {
        // A blank line between the text of one step and the next.
        if (!started && step > 0) emit({ type: "text", text: "\n\n" });
        started = true;
        emit({ type: "text", text: delta });
      });
      const response = await stream.finalMessage();

      if (response.stop_reason === "refusal") {
        conversation.messages.length = before;
        emit({ type: "text", text: "I can't help with that request." });
        return;
      }
      const calls = response.content.filter((b) => b.type === "tool_use");
      if (response.stop_reason === "max_tokens") throw new Error("The reply was cut off.");
      conversation.messages.push({ role: "assistant", content: response.content });
      if (response.stop_reason !== "tool_use") return;

      // One at a time, so cards appear in the order the model asked.
      const results = [];
      for (const call of calls) {
        emit({ type: "status", text: STATUS_TEXT[call.name] ?? "Working" });
        results.push(await runTool(call, { conversation, doctor, emit }));
      }
      conversation.messages.push({ role: "user", content: results });
    }
    throw new Error("The assistant took too many steps.");
  } catch (error) {
    // Drop the unfinished turn, so the history stays valid for the next one.
    conversation.messages.length = before;
    conversation.notes.unshift(...notes);
    throw error;
  } finally {
    conversation.busy = false;
  }
}

// ---- The Send button --------------------------------------------------------

export async function sendProposal(conversation, doctor, proposalId) {
  const proposal = conversation.proposals.get(proposalId);
  if (!proposal) throw new ReferralError("This card has expired. Ask for the referral again.", 404);
  if (proposal.result) return proposal.result;
  // Store the promise, so a double click sends once.
  proposal.sending ??= (async () => {
    const referral = await createReferral({
      referringDoctor: doctor,
      patient: proposal.patient,
      reason: proposal.reason,
      timeline: proposal.timeline,
      options: proposal.options.map((o) => ({ doctorId: o.doctor.id, start: o.start })),
    });
    const text = await textPatientLink(referral);
    const specialists = [...new Map(proposal.options.map((o) => [o.doctor.id, { id: o.doctor.id, name: o.doctor.name }])).values()];
    proposal.result = { referralId: String(referral._id), patientLink: patientLink(referral), message: referralMessage(referral), text, specialists };
    const offered = proposal.options.map((o) => `${o.when} with ${o.doctor.name}`).join("; ");
    conversation.notes.push(
      `The doctor pressed Send. The referral for ${proposal.patient.name} is saved, offering ${offered}. ${text.sent ? "The text was sent." : `The text was NOT sent (${text.reason}). The patient's link still works if the doctor shares it another way.`}`,
    );
    return proposal.result;
  })().finally(() => { proposal.sending = null; });
  return proposal.sending;
}

// ---- The in-chat form -------------------------------------------------------

export async function doctorTimes(conversation, doctorId, include) {
  // rankDoctors adds the wait time the scoring needs.
  const [doctor] = recall(conversation, await rankDoctors(await doctorsByIds([doctorId])));
  const slots = await openSlotsFor(doctor, { limit: 60, days: 21 });
  const wanted = slots.find((s) => s.start.toISOString() === include);
  const day = (s) => s.start.toISOString().slice(0, 10);
  const others = wanted ? slots.filter((s) => day(s) !== day(wanted)) : slots;
  const picks = pickThree([{ doctor, slots: others }], { count: wanted ? 2 : 3 });
  const chosen = [...(wanted ? [wanted] : []), ...picks.map((p) => p.slot)].sort((a, b) => a.start - b.start);
  const facts = { ...doctorFacts(doctor), insurance: doctor.insurance };
  return { doctor: facts, options: chosen.map((slot) => ({ ...optionJson(doctor, slot), doctor: facts })) };
}

export async function sendForm(conversation, doctor, formId, input) {
  if (!formId) throw new ReferralError("The form is missing its id. Open it again.");
  // Store the promise, so a repeated request cannot make a second referral.
  let sending = conversation.forms.get(formId);
  if (!sending) {
    sending = prepareProposal(conversation, doctor, input).then(({ proposal }) => sendProposal(conversation, doctor, proposal.id));
    conversation.forms.set(formId, sending);
    sending.catch(() => conversation.forms.delete(formId));
  }
  return sending;
}
