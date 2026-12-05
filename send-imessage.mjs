/*
 * File Description
 *   Provides one function that sends a text through Sendblue, a hosted iMessage service.
 *     1. Other files import sendImessage() and call it with the message string.
 *     2. The function reads the keys and phone numbers from environment variables (loaded from .env).
 *     3. It sends one HTTP request asking Sendblue to text SENDBLUE_TO_NUMBER.
 *     4. It returns Sendblue's reply, or throws an error if the request failed.
 *   This file can also be run by itself as a quick test.
 *
 *   Use it:    import { sendImessage } from "./send-imessage.mjs";
 *              await sendImessage("Your referral was approved");
 *   Test it:   node --env-file=.env send-imessage.mjs "hello from my laptop"
 *
 * Function Dictionary
 *   sendImessage(messageText, toNumber)
 *     Purpose:      text one message to toNumber, or to SENDBLUE_TO_NUMBER if not given.
 *     Parameters:   messageText, a non-empty string; toNumber, like "+12015550123" (optional).
 *   phoneForTexting(phone)
 *     Purpose:      turn "(201) 555-0123" into "+12015550123", or null if it is not a US number.
 *     Returns:      a Promise of Sendblue's reply object (includes status, e.g. "QUEUED").
 *     Side effects: sends a real text. Throws if a setting is missing or Sendblue rejects the request.
 *
 * Struct / Class Dictionary
 *   None.
 */

/*
 * sendImessage
 *   Purpose: send one text message.
 *   Inputs:  messageText, the words to send.
 *   Output:  Sendblue's reply as a JavaScript object.
 *   How:     check the settings, POST to Sendblue, check the answer.
 *   Concepts: "async" lets the function use "await" to wait for the network, so callers
 *             must also "await" it. "export" lets other files import it.
 */
export async function sendImessage(messageText, toNumber = process.env.SENDBLUE_TO_NUMBER) {
  // process.env is Node's object of environment variables. The --env-file flag fills it from .env.
  // This "destructuring" syntax pulls four of them into four constants with the same names.
  const { SENDBLUE_API_KEY, SENDBLUE_API_SECRET, SENDBLUE_FROM_NUMBER, SENDBLUE_TO_NUMBER } = process.env;

  // Fail early with a clear message instead of sending a broken request.
  if (!SENDBLUE_API_KEY || !SENDBLUE_API_SECRET || !SENDBLUE_FROM_NUMBER || !SENDBLUE_TO_NUMBER) {
    throw new Error("A SENDBLUE_ setting is missing. Check .env and run with --env-file=.env");
  }

  // fetch() is built into Node and makes an HTTP request.
  const sendblueResponse = await fetch("https://api.sendblue.co/api/send-message", {
    method: "POST",
    // The two key headers are how Sendblue knows the request comes from your account.
    headers: {
      "sb-api-key-id": SENDBLUE_API_KEY,
      "sb-api-secret-key": SENDBLUE_API_SECRET,
      "Content-Type": "application/json",
    },
    // JSON.stringify() turns the JavaScript object into the JSON text sent over the network.
    body: JSON.stringify({
      number: toNumber,
      from_number: SENDBLUE_FROM_NUMBER,
      content: messageText,
    }),
  });

  // .json() reads the whole reply body and turns the JSON text back into an object.
  const sendblueReply = await sendblueResponse.json();

  // fetch() does not throw on error statuses, so we do it. .ok is true only for 2xx statuses.
  if (!sendblueResponse.ok) {
    throw new Error(`Sendblue rejected the message (HTTP ${sendblueResponse.status}): ${sendblueReply.error_message ?? sendblueReply.message}`);
  }

  return sendblueReply;
}

/*
 * phoneForTexting
 *   Purpose: write a US phone number the way Sendblue wants it, "+1" and ten digits.
 *   Input:   phone, as typed, e.g. "(201) 555-0123" or "201-555-0123".
 *   Output:  "+12015550123", or null when it is not ten digits (eleven starting with 1).
 */
export function phoneForTexting(phone) {
  const digits = String(phone ?? "").replace(/\D/g, "");
  if (digits.length === 10) return "+1" + digits;
  if (digits.length === 11 && digits.startsWith("1")) return "+" + digits;
  return null;
}

// import.meta.main is a Node feature: true only when this file is the one being run,
// false when another file imports it. So importing the function never sends a test text.
if (import.meta.main) {
  // process.argv holds the command line: [path to node, path to this file, first argument, ...].
  const testMessageText = process.argv[2] ?? "Test text from healthcareHack";
  const sendblueReply = await sendImessage(testMessageText);
  console.log("Sendblue status:", sendblueReply.status);
}
