// The one referral in progress. It is kept in localStorage so the doctor's
// screen, the patient's phone and the specialist's screen stay in step when
// they are open in different tabs of the same browser (handy for the demo).
// With a backend, replace the storage calls with requests and a subscription.

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { DEMO_PATIENT, coverage, getDoctor, person, searchSpecialists, slotLabel } from '../lib/referral.js';
import { DOCTORS } from '../data/mock.js';

const KEY = 'relay-flow-v1';

export const BLANK_PATIENT = { id: '', name: '', phone: '', plan: '', home: '' };

export const DEFAULT_NEED = {
  specialty: 'Cardiology',
  reason: '',
  maxMiles: 5, // null means any distance
  origin: 'home', // or 'clinic'
  withinDays: 14,
  inNetworkOnly: true,
};

const INITIAL = {
  patient: BLANK_PATIENT,
  need: DEFAULT_NEED,
  doctorId: null,
  note: '', // reason for referral as it will be sent
  // One of ACUITY's values, rated by the referring doctor. Mock: the Refer
  // page saves the real one to the database, so this stands in for it here.
  acuity: 'SEMI-URGENT',
  stage: 'draft', // draft -> sent -> picked -> approved
  slot: null, // { day, time } once the patient picks
  schedules: {}, // open times specialists entered by hand, keyed by doctor id
  feedback: null, // { rating: 1 to 5, comments } once the patient sends the feedback form
};

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    if (saved && typeof saved === 'object') return { ...INITIAL, ...saved, need: { ...DEFAULT_NEED, ...saved.need } };
  } catch {
    // ignore unreadable storage
  }
  return INITIAL;
}

const FlowContext = createContext(null);

export function FlowProvider({ children }) {
  const [flow, setFlow] = useState(load);

  useEffect(() => {
    try {
      const text = JSON.stringify(flow);
      if (localStorage.getItem(KEY) !== text) localStorage.setItem(KEY, text);
    } catch {
      // storage can be unavailable (private mode); the app still works in one tab
    }
  }, [flow]);

  // Follow changes made in another tab.
  useEffect(() => {
    const onStorage = (e) => {
      if (e.key === KEY) setFlow(load());
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const update = useCallback((patch) => setFlow((f) => ({ ...f, ...patch })), []);
  const updateNeed = useCallback((patch) => setFlow((f) => ({ ...f, need: { ...f.need, ...patch } })), []);
  const updatePatient = useCallback((patch) => setFlow((f) => ({ ...f, patient: { ...f.patient, ...patch } })), []);

  // Start a referral, blank or for a patient already on file.
  const start = useCallback((patient) => {
    setFlow((f) => ({
      ...INITIAL,
      schedules: f.schedules,
      patient: patient ? { id: patient.id, name: patient.name, phone: patient.phone, plan: patient.plan, home: patient.home } : BLANK_PATIENT,
      need: { ...DEFAULT_NEED, reason: patient?.reason || '' },
      note: patient?.note || '',
    }));
  }, []);

  const value = useMemo(() => ({ flow, update, updateNeed, updatePatient, start }), [flow, update, updateNeed, updatePatient, start]);
  return <FlowContext.Provider value={value}>{children}</FlowContext.Provider>;
}

export function useFlow() {
  const ctx = useContext(FlowContext);
  if (!ctx) throw new Error('useFlow must be used inside <FlowProvider>');
  return ctx;
}

// Everything the later screens need, already resolved. If someone opens a
// later screen directly, it falls back to the demo patient and the top match
// so the page still renders.
export function useReferral() {
  const { flow, update, updateNeed, updatePatient, start } = useFlow();
  return useMemo(() => {
    const patient = flow.patient.name.trim() ? flow.patient : DEMO_PATIENT;
    const who = person(patient);
    const ranked = searchSpecialists(flow.need, patient, flow.schedules);
    const doctor = getDoctor(flow.doctorId, flow.schedules) || ranked[0] || DOCTORS[0];
    const cover = coverage(doctor, patient.plan);
    const firstDay = doctor.schedule.findIndex((t) => t.length);
    // Until the patient picks, show the first open time as a stand-in.
    const slot = flow.slot || { day: firstDay, time: doctor.schedule[firstDay][0] };
    return {
      flow, update, updateNeed, updatePatient, start,
      patient, who, doctor, cover, slot,
      slotText: slotLabel(slot),
      stage: flow.stage,
    };
  }, [flow, update, updateNeed, updatePatient, start]);
}
