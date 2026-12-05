// Which doctor this browser tab is signed in as. Every doctor page needs one;
// until then the app shows the sign-in screen (pages/SignIn.jsx).
//
//   const { doctor, signIn, signOut } = useSession();
//   doctor: { id, label, name, specialty, clinic, location, portrait }

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { ApiError, apiGet, setSignedInDoctorId, signedInDoctorId } from '../lib/api.js';

const SessionContext = createContext(null);

export function SessionProvider({ children }) {
  // status: 'loading' (checking a saved sign-in), 'signedOut', 'signedIn', or
  // 'error' (the server could not be reached; `error` says why).
  const [state, setState] = useState(() => ({ status: signedInDoctorId() ? 'loading' : 'signedOut', doctor: null, error: null }));

  // Confirm a sign-in saved in this tab with the server.
  const check = useCallback(async () => {
    if (!signedInDoctorId()) return setState({ status: 'signedOut', doctor: null, error: null });
    setState((s) => ({ ...s, status: 'loading', error: null }));
    try {
      setState({ status: 'signedIn', doctor: await apiGet('/me'), error: null });
    } catch (error) {
      // 401: the saved id is no longer a demo doctor, so sign out.
      if (error instanceof ApiError && error.status === 401) {
        setSignedInDoctorId(null);
        setState({ status: 'signedOut', doctor: null, error: null });
      } else {
        setState({ status: 'error', doctor: null, error: error.message });
      }
    }
  }, []);

  useEffect(() => { check(); }, [check]);

  const signIn = useCallback((doctor) => {
    setSignedInDoctorId(doctor.id);
    setState({ status: 'signedIn', doctor, error: null });
  }, []);

  const signOut = useCallback(() => {
    setSignedInDoctorId(null);
    setState({ status: 'signedOut', doctor: null, error: null });
  }, []);

  const value = useMemo(() => ({ ...state, signIn, signOut, retry: check }), [state, signIn, signOut, check]);
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('useSession must be used inside <SessionProvider>');
  return ctx;
}
