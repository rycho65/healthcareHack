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

## Backend

Every page reads and writes MongoDB through the
Express JSON API in `api.mjs` (Vite forwards `/api` to `http://127.0.0.1:3000`;
set `API_URL` to change it). Run `npm start` in the project root alongside
`npm run dev` here.

Each browser tab signs in as one of the two demo doctors (Dr FeeFee refers,
Dr RyanAlex receives), created with `npm run seed:demo` in the project root.
The choice is kept per tab, so two tabs can play both doctors.

## Pages

| Route | Who | Screen | Pop-up | File (in `src/pages/`) |
| --- | --- | --- | --- | --- |
| `/` | Doctor | Home: a button to each page below | | `Home.jsx` |
| `/refer` | Doctor | Filter nearby doctors | Doctor info and refer form, where the doctor rates the acuity | `Refer.jsx` |
| `/incoming` | Doctor | Patients who picked a time | Approve, or offer another time | `Incoming.jsx` |
| `/patient` | Patient | Pick a time | | `patient/PickTime.jsx` |
| `/patient/feedback` | Patient | Rate the doctor from 1 to 5 stars (tap twice for a half), add a comment | | `patient/Feedback.jsx` |

The top bar links Home, Refer a patient and Incoming patients. The patient
pages are phone sized and are not linked from the top bar. They are
meant to be sent to the patient as a link.

## Demo script

1. On `/refer`, pick a specialty, click a doctor, fill in the form and send.
2. Open `/patient` in a second tab, tap a time and ask for it.
3. Open `/incoming`, click the request and approve it.

The referral in progress is saved in the browser, so the tabs stay in step.
Only one referral is held at a time.

## Project layout

```
src/
  main.jsx, App.jsx        entry and routes
  index.css                Tailwind import, design tokens, a few shared classes
  data/mock.js             all mock data: doctors, patients
  lib/referral.js          search, ranking, insurance check, text message wording
  state/flow.jsx           the referral in progress (React context + localStorage)
  components/              Modal (pop-up), Headers (top bar), Choice, Avatar, ...
  pages/                   one file per page (see the table above)
public/portraits/          illustrated stand-in portraits (SVG)
```

## Hooking up the backend

1. **`src/lib/referral.js`**: `searchSpecialists()` returns the doctor list and
   `coverage()` is the insurance check. Replace with API calls.
2. **`src/state/flow.jsx`**: `update()` is called at every step that would be a
   write: sending the referral, the patient picking a time and approval.
3. **`src/pages/patient/Feedback.jsx`**: opened as `/patient/feedback?r=<token>`
   with the patient's link token. It saves `{ rating, comments }` through
   `POST /api/patient-link/<token>/feedback` as a `Feedback` record (`db.mjs`),
   which also updates the doctor's average rating.
4. **Acuity**: the Refer page gets the five levels from `/api/options`
   (`ACUITY_LEVELS` in `db.mjs`) and saves the one the doctor picks with the
   referral. The Incoming page and its pop-up show it.

Distances are made-up numbers stored per doctor, and the calendar week is fixed
to Dec 7 to 11.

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
