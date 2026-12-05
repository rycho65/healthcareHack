# Relay referrals

A doctor refers a patient to one specialist. The patient gets a text, picks a
time that works for them, the specialist approves it, and everyone's calendar
is updated. This is the front end for that flow, built with React, Vite and
Tailwind CSS.

**Everything you see is mock data.** Names, clinics, schedules, phone numbers
and plans are invented, and the portraits are illustrated stand-ins. Nothing
talks to a server yet.

## Run it

You need Node 20.19 or newer (Node 22 is what it was built on).

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # production build in dist/
npm run preview  # serve the production build
```

## The flow, and where each step lives

| Step | Who | Route | File |
| --- | --- | --- | --- |
| 1 Open app | Referring doctor | `/` | `src/pages/Home.jsx` |
| 2 Enter basic patient info | Referring doctor | `/referral/patient` | `src/pages/PatientForm.jsx` |
| 2 (other half) Link or enter a schedule | Specialist | `/specialist/schedule` | `src/pages/specialist/Schedule.jsx` |
| 3 Ranked list of specialists | Referring doctor | `/referral/specialists` | `src/pages/Specialists.jsx` |
| 4 Pick the specialist, see open times | Referring doctor | `/referral/specialists/:id` | `src/pages/SpecialistDetail.jsx` |
| 4b Referral, filled in | Referring doctor | `/referral/review` | `src/pages/ReferralSheet.jsx` |
| 5 Patient gets a text with a link | Patient | `/patient/texts` | `src/pages/patient/Texts.jsx` |
| 6 Patient picks a time | Patient | `/patient/pick` | `src/pages/patient/PickTime.jsx` |
| 7 Specialist approves the time | Specialist | `/specialist/referrals` | `src/pages/specialist/Approve.jsx` |
| 8 Confirmation, calendar, reminder | Referring doctor | `/referral/status` | `src/pages/Status.jsx` |
| After the visit: feedback | Patient | `/patient/feedback` | `src/pages/patient/Feedback.jsx` |

The doctor and specialist screens are laid out for a laptop. The patient
screens are phone sized: full width on a phone, a centered phone frame on a
larger screen.

## Demo script (about a minute)

1. On the home screen click **Prisha LLM** under "Seen today", or **New
   referral** to type a patient in from scratch.
2. Adjust what they need, then **Show the 6 cardiologists**.
3. Click a row to see that specialist, then **Refer Prisha LLM to Dr RyanAlex**.
4. Check the referral and click **Text the link to Prisha**.
5. On the status screen, **Demo: open Prisha's phone**, tap a time, **Ask for** it.
6. **Demo: open Dr RyanAlex's screen**, then **Approve**.
7. Back on the status screen the referral is booked. **See the texts Prisha
   gets** shows the whole thread, and the last link opens the feedback form.

The referral in progress is saved in the browser, so you can also open the
three roles in three tabs side by side (`/referral/status`, `/patient/pick`,
`/specialist/referrals`) and watch each one update as the others act.

## Project layout

```
src/
  main.jsx, App.jsx        entry and routes
  index.css                Tailwind import, design tokens, a few shared classes
  data/mock.js             ALL mock data: doctors, patients, the week, home screen rows
  lib/referral.js          search, ranking, insurance cross-check, text wording
  state/flow.jsx           the referral in progress (React context + localStorage)
  components/              Logo, headers, Choice (underlined options), ReferralLine, Stars, ...
  pages/                   one file per screen (see the table above)
public/portraits/          illustrated stand-in portraits (SVG)
```

## Hooking up the backend

The data shapes in `src/data/mock.js` follow the fields the backend is
gathering:

- doctor: id, specialty, location (clinic, address, distance), insurance, schedule
- patient: id, insurance (plan), location (home), plus name and phone

Three places to swap mock for real:

1. **`src/lib/referral.js`**. `searchSpecialists(need, patient)` returns the
   ranked list (it filters by specialty, distance, soonest opening and
   insurance, then sorts by `fit`). Replace its body with a call to the
   matching endpoint. `coverage(doctor, plan)` is the insurance cross-check.
   `funnel()` has made-up ratios for the three directory counts; only the last
   number is real.
2. **`src/state/flow.jsx`**. `update()` is called at every step that would be
   a write: sending the text (`stage: 'sent'`), the patient picking a time
   (`stage: 'picked'`, `slot`), the specialist approving (`stage: 'approved'`)
   and a specialist entering open times by hand (`schedules`). Today it writes
   to localStorage.
3. **`src/pages/patient/Feedback.jsx`**. `send()` has a comment where the
   feedback POST goes.

Distances are stored per doctor and do not change with the patient's address
yet, and the calendar week is fixed to Dec 7 to 11.

## Styling

Tailwind CSS v4, configured in CSS rather than a config file. The tokens are
at the top of `src/index.css` under `@theme`:

- Colors: `ground` (page), `ink`, `muted`, `line`, `brand` (blue), `tint`
  (light blue, marks autofilled values), `accent` (orange).
  Use them as `bg-brand`, `text-muted`, `border-line`, and so on.
- Type scale: `text-small` 13, `text-base` 15, `text-lead` 18, `text-h3` 24,
  `text-h2` 28, `text-h1` 34, `text-display` 44. Add `wide` for the wide
  display cut used on headlines and big numbers.
- Shared classes: `btn-primary`, `btn-ghost`, `link`, `label`, `sheet`,
  `token` (the patient's initials disc), `field`, `autofill`.

House rules the design follows: grey ground with white sheets, blue for
actions and orange only for "waiting" or "best of" marks, options as
underlined text instead of pills, centered compositions, and no helper text
under headings unless it says something the heading does not.

The font is Mona Sans (SIL Open Font License), bundled through
`@fontsource-variable/mona-sans`, so it works offline.
