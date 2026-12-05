# Relay: chat referral assistant (local experiment)

## Run
Two terminals:

    npm start                      # backend, port 3000
    cd frontend && npm run dev     # chat UI, http://localhost:5173

`.env` needs `MONGODB_URI`, `ANTHROPIC_API_KEY`, the `SENDBLUE_*` settings, `GOOGLE_SERVICE_ACCOUNT_KEY` and `GOOGLE_TEST_CALENDAR_ID`.
First time: `npm install` in this folder and in `frontend/`.

## Use
1. Enter your name, specialty and clinic address.
2. Describe the referral. The assistant searches, compares open times and recommends three options.
3. Tap a doctor or time to open a short patient form (no API call), or type the details to the assistant. Press **Send to patient**.
4. The patient opens the link and requests an option.
5. Press **View as ...** on the sent card: the specialist accepts or declines. A decline swaps in a fresh time and texts the patient again.

## Good to know
- Every doctor uses **one shared Google Calendar**, so they show the same open times. Ratings and wait times are sample data.
- After a demo, `npm run reset:calendar` removes the events the app created (only those).
- Texts only go to `SENDBLUE_TO_NUMBER`. Use that number as the patient's phone to receive one.
- The link points to `localhost`. To open it on a phone, set `PATIENT_APP_URL` to an address the phone can reach.
- Chat memory is lost when the backend restarts.

## Where things are
| File | What |
|---|---|
| `agent.mjs` | Claude tool loop; the Send button |
| `recommend.mjs` | the three recommendations |
| `referrals.mjs` | referrals, texts, the patient's pick |
| `specialist.mjs`, `pages/Specialist.jsx` | the specialist's requests and calendar |
| `api.mjs` | HTTP routes |
| `frontend/src/pages/Chat.jsx`, `components/ChatCards.jsx` | chat UI |

Tests: `npm test`.
