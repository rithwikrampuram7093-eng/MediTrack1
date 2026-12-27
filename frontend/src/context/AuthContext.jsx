import { createContext, useContext, useEffect, useState } from 'react';
import { api, errorMessage, paths } from '../api/client';
const AuthContext = createContext(null);
export function AuthProvider({ children }) { const [user,setUser]=useState(null); const [loading,setLoading]=useState(true); const [apiReady,setApiReady]=useState(false); const [error,setError]=useState('');
 useEffect(()=>{let active=true;async function restoreSession(){try{await api.get(paths.health);if(active)setError('');try{const r=await api.get(paths.auth.me);if(active)setUser(r.data.data.user);}catch(e){if(active){setUser(null);if(e.response?.status!==401)setError(errorMessage(e));}}if(active)setApiReady(true);}catch(e){if(active){setUser(null);setError(e.response?.status===404?'MediTrack API was not found at /api/health. Start the MediTrack backend on port 5000.':errorMessage(e));}}finally{if(active)setLoading(false);}}restoreSession();return()=>{active=false;};},[]);
 const login=async credentials=>{setError('');try{const r=await api.post(paths.auth.login,credentials);setUser(r.data.data.user);return r.data.data.user;}catch(e){setError(errorMessage(e));throw e;}};
 const register=async details=>{setError('');try{const r=await api.post(paths.auth.register,details);return r.data.data.user;}catch(e){setError(errorMessage(e));throw e;}};
 const logout=async()=>{try{await api.post(paths.auth.logout);}finally{setUser(null);}};
 return <AuthContext.Provider value={{user,loading,apiReady,error,login,register,logout}}>{children}</AuthContext.Provider>;
}
export const useAuth=()=>useContext(AuthContext);
