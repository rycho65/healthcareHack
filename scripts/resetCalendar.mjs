// Clears a demo: deletes the events this app put on the shared Google Calendar
// (and no others), and cancels the matching appointments, so those patients can
// pick again.   npm run reset:calendar

import mongoose from "mongoose";
import { Appointment, Referral, connectToDatabase } from "../db.mjs";
import { deleteAppEvent, formatSlot, listAppEvents, usesGoogle } from "../calendar.mjs";

if (!usesGoogle()) {
  console.error("GOOGLE_TEST_CALENDAR_ID is not set; nothing to reset.");
  process.exit(1);
}

await connectToDatabase();
try {
  const events = await listAppEvents();
  for (const event of events) {
    await deleteAppEvent(event.id);
    console.log("removed:", formatSlot({ start: new Date(event.start.dateTime) }), "|", event.summary);
    const appointment = await Appointment.findOneAndUpdate(
      { googleEventId: event.id, status: { $in: ["requested", "confirmed"] } },
      { status: "cancelled" },
    );
    if (appointment) await Referral.updateMany({ appointment: appointment._id }, { $unset: { appointment: 1 } });
  }
  console.log(`${events.length} app event(s) removed. Other calendar events were not touched.`);
} finally {
  await mongoose.disconnect();
}
