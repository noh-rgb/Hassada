import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { api, loadToken, saveToken, setSignedOutHandler } from './api';

const Ctx = createContext(null);

export function AuthProvider({ children }) {
  const [state, setState] = useState({ ready: false, signedIn: false });
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    setSignedOutHandler(() => setState({ ready: true, signedIn: false }));
    loadToken().then(t => setState({ ready: true, signedIn: !!t }));
  }, []);

  const signIn = useCallback(async (phone, password) => {
    const r = await api('/auth/login', { method: 'POST', body: { phone, password } });
    await saveToken(r.token);
    setState({ ready: true, signedIn: true });
  }, []);
  const register = useCallback(async body => {
    const r = await api('/auth/register', { method: 'POST', body });
    await saveToken(r.token);
    setState({ ready: true, signedIn: true });
  }, []);
  const signOut = useCallback(async () => {
    await api('/auth/logout', { method: 'POST' }).catch(() => {});
    await saveToken(null);
    setState({ ready: true, signedIn: false });
  }, []);

  return <Ctx.Provider value={{ ...state, signIn, register, signOut, unread, setUnread }}>{children}</Ctx.Provider>;
}

export const useAuth = () => useContext(Ctx);
