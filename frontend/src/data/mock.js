// MOCK DATA. Everything in this file is made up for the demo.
// The shapes follow what the backend is collecting:
//   doctor  = id, specialty, location, insurance, patient list, schedule
//   patient = id, insurance, location, doctor list, visit stats
// Replace the exports here (or the functions in src/lib/referral.js that read
// them) with real API calls when the backend is ready.

export const TODAY = { label: 'Friday, December 4', short: 'Fri Dec 4', long: 'December 4, 2026' };

// The week the mock schedules cover. `daysOut` is counted from TODAY.
export const DAYS = [
  { dow: 'Mon', date: 'Dec 7', long: 'Monday', dayBefore: 'Sun Dec 6', daysOut: 3 },
  { dow: 'Tue', date: 'Dec 8', long: 'Tuesday', dayBefore: 'Mon Dec 7', daysOut: 4 },
  { dow: 'Wed', date: 'Dec 9', long: 'Wednesday', dayBefore: 'Tue Dec 8', daysOut: 5 },
  { dow: 'Thu', date: 'Dec 10', long: 'Thursday', dayBefore: 'Wed Dec 9', daysOut: 6 },
  { dow: 'Fri', date: 'Dec 11', long: 'Friday', dayBefore: 'Thu Dec 10', daysOut: 7 },
];

// The signed-in referring doctor.
export const REFERRER = {
  id: 'D-1001',
  name: 'Dr FeeFee',
  specialty: 'Internal medicine',
  clinic: 'Chelsea Primary Care',
  portrait: '/portraits/feefee_sq.svg',
};

export const SPECIALTIES = [
  { name: 'Cardiology', plural: 'cardiologists', plain: 'heart specialist', onFile: 64 },
  { name: 'Dermatology', plural: 'dermatologists', plain: 'skin specialist', onFile: 41 },
  { name: 'Endocrinology', plural: 'endocrinologists', plain: 'hormone specialist', onFile: 23 },
  { name: 'Orthopedics', plural: 'orthopedists', plain: 'bone and joint specialist', onFile: 52 },
];

// schedule[i] lists the open referral times on DAYS[i].
// distance is in miles from the patient's home and from the referring clinic.
// fit is the ranking score the backend would return (0 to 100).
export const DOCTORS = [
  {
    id: 'ryanalex', name: 'Dr RyanAlex', specialty: 'Cardiology',
    clinic: 'Eastside Heart Center', address: '410 E 61st St',
    portrait: '/portraits/ryanalex_sq.svg',
    distance: { home: 2.4, clinic: 3.1 }, travelMin: 14, fit: 96, rating: 4.8, reviews: 37,
    insurance: ['Aetna', 'Cigna', 'Empire BCBS'], priorApproval: [], copay: 40,
    schedule: [[], ['9:20 AM', '2:40 PM'], ['11:20 AM'], ['8:40 AM', '1:20 PM', '3:20 PM'], ['10:40 AM']],
  },
  {
    id: 'rao', name: 'Dr Anika Rao', specialty: 'Cardiology',
    clinic: 'Hudson Cardiology Group', address: '225 W 34th St',
    portrait: '/portraits/rao_sq.svg',
    distance: { home: 1.1, clinic: 0.6 }, travelMin: 8, fit: 91, rating: 4.6, reviews: 22,
    insurance: ['Aetna', 'UnitedHealthcare', 'Oxford'], priorApproval: ['Aetna'], copay: 40,
    schedule: [[], [], [], ['9:00 AM', '4:20 PM'], ['11:40 AM', '2:00 PM']],
  },
  {
    id: 'brandt', name: 'Dr Jonah Brandt', specialty: 'Cardiology',
    clinic: 'Bridge St Heart and Vascular', address: '88 Bridge St, Brooklyn',
    portrait: '/portraits/brandt_sq.svg',
    distance: { home: 4.6, clinic: 5.2 }, travelMin: 27, fit: 88, rating: 4.4, reviews: 15,
    insurance: ['Aetna', 'Fidelis Care', 'Healthfirst'], priorApproval: [], copay: 40,
    schedule: [['3:00 PM'], ['8:20 AM'], [], ['12:40 PM'], ['9:40 AM', '1:00 PM']],
  },
  {
    id: 'marchetti', name: 'Dr Sofia Marchetti', specialty: 'Cardiology',
    clinic: 'Gramercy Cardiac Associates', address: '142 E 19th St',
    portrait: '/portraits/marchetti_sq.svg',
    distance: { home: 1.9, clinic: 1.4 }, travelMin: 12, fit: 84, rating: 4.5, reviews: 18,
    insurance: ['Aetna', 'Cigna', 'Oxford'], priorApproval: [], copay: 40,
    schedule: [[], [], ['10:00 AM', '3:20 PM'], ['2:00 PM'], []],
  },
  {
    id: 'dawson', name: 'Dr Malik Dawson', specialty: 'Cardiology',
    clinic: 'Uptown Heart Clinic', address: '2090 Broadway',
    portrait: '/portraits/dawson_sq.svg',
    distance: { home: 3.4, clinic: 3.9 }, travelMin: 19, fit: 79, rating: 4.7, reviews: 29,
    insurance: ['Aetna', 'Empire BCBS', 'Healthfirst'], priorApproval: [], copay: 60,
    schedule: [[], [], [], ['1:40 PM'], ['9:00 AM', '11:20 AM']],
  },
  {
    id: 'park', name: 'Dr Leo Park', specialty: 'Cardiology',
    clinic: 'Battery Cardiology', address: '20 Rector St',
    portrait: '/portraits/park_sq.svg',
    distance: { home: 3.3, clinic: 3.6 }, travelMin: 21, fit: 73, rating: 4.2, reviews: 9,
    insurance: ['Aetna', 'Cigna', 'Fidelis Care'], priorApproval: [], copay: 40,
    schedule: [[], [], [], [], ['3:40 PM']],
  },
  {
    id: 'okoye', name: 'Dr Imani Okoye', specialty: 'Endocrinology',
    clinic: 'Midtown Endocrine Partners', address: '330 W 42nd St',
    portrait: '/portraits/okoye_sq.svg',
    distance: { home: 1.8, clinic: 1.5 }, travelMin: 11, fit: 93, rating: 4.7, reviews: 31,
    insurance: ['Aetna', 'Empire BCBS', 'Cigna'], priorApproval: [], copay: 40,
    schedule: [['2:20 PM'], [], ['9:40 AM'], [], ['11:00 AM', '3:00 PM']],
  },
  {
    id: 'lindqvist', name: 'Dr Hana Lindqvist', specialty: 'Dermatology',
    clinic: 'Flatiron Skin Clinic', address: '12 W 21st St',
    portrait: '/portraits/lindqvist_sq.svg',
    distance: { home: 3.2, clinic: 0.4 }, travelMin: 16, fit: 90, rating: 4.9, reviews: 44,
    insurance: ['Aetna', 'Cigna', 'UnitedHealthcare'], priorApproval: [], copay: 40,
    schedule: [[], [], ['10:00 AM'], ['1:00 PM', '2:40 PM'], []],
  },
  {
    id: 'reyes', name: 'Dr Tomás Reyes', specialty: 'Orthopedics',
    clinic: 'Hudson Yards Orthopedics', address: '505 W 37th St',
    portrait: '/portraits/reyes_sq.svg',
    distance: { home: 0.9, clinic: 1.2 }, travelMin: 6, fit: 89, rating: 4.6, reviews: 26,
    insurance: ['Aetna', 'Empire BCBS', 'Oxford'], priorApproval: [], copay: 60,
    schedule: [[], ['8:00 AM'], [], ['4:00 PM'], ['10:20 AM']],
  },
];

// Patients Dr FeeFee saw today. `note` is the longer text that fills the referral.
export const PATIENTS = [
  {
    id: 'P-20418', name: 'Prisha LLM', phone: '(917) 555-0142',
    plan: 'Aetna Choice POS II', home: '214 W 23rd St, New York, NY 10011',
    reason: 'Chest tightness on exertion',
    note: 'Three weeks of chest tightness on exertion that eases with rest. Resting ECG on Dec 1 showed nonspecific ST changes. Please evaluate and advise on stress testing.',
  },
  {
    id: 'P-20377', name: 'Omar Haddad', phone: '(646) 555-0117',
    plan: 'Empire BCBS PPO', home: '31-18 37th Ave, Queens, NY 11101',
    reason: '', note: '',
  },
  {
    id: 'P-20291', name: 'June Castellanos', phone: '(718) 555-0163',
    plan: 'Cigna Open Access Plus', home: '402 Atlantic Ave, Brooklyn, NY 11217',
    reason: '', note: '',
  },
];

// Referrals already under way, shown on the home screen.
export const IN_MOTION = [
  {
    patient: 'Omar Haddad', doctorId: 'okoye', doctorName: 'Dr Imani Okoye',
    line: 'Endocrinology, 1.8 mi from Omar',
    status: 'Omar picked Mon 2:20 PM. Waiting on Dr Okoye.', tone: 'waiting',
  },
  {
    patient: 'June Castellanos', doctorId: 'lindqvist', doctorName: 'Dr Hana Lindqvist',
    line: 'Dermatology, 3.2 mi from June',
    status: 'Booked for Wed Dec 9, 10:00 AM', tone: 'booked',
  },
  {
    patient: 'Wen Zhao', doctorId: 'reyes', doctorName: 'Dr Tomás Reyes',
    line: 'Orthopedics, 0.9 mi from Wen',
    status: 'Seen Dec 2. Notes and feedback are back.', tone: 'done',
  },
];

export const LATEST_FEEDBACK = {
  quote: 'On time, and the plan finally made sense.',
  from: 'Wen Zhao on Dr Reyes',
  rating: 5,
};

export const TIMELINES = ['Within 1 week', 'Within 2 weeks', 'Within a month', 'None needed'];

export const REFERRAL_NO = 'R-2026-1204-07';
