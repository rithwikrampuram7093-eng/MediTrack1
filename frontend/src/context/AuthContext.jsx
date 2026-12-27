import { createContext, useContext, useEffect, useState } from 'react';
import { api, errorMessage, paths } from '../api/client';
const AuthContext = createContext(null);
export function AuthProvider({ children }) { const [user,setUser]=useState(null); const [loading,setLoading]=useState(true); const [apiReady,setApiReady]=useState(false); const [error,setError]=useState('');
 useEffect(()=>{api.get(paths.health).then(()=>{setApiReady(true);setError('');return api.get(paths.auth.me).then(r=>setUser(r.data.data.user)).catch(()=>setUser(null));}).catch(e=>{setUser(null);setError(e.response?.status===404?'MediTrack API was not found at /api/health. Start the MediTrack backend on port 5000.':errorMessage(e));}).finally(()=>setLoading(false));},[]);
 const login=async credentials=>{setError('');try{const r=await api.post(paths.auth.login,credentials);setUser(r.data.data.user);return r.data.data.user;}catch(e){setError(errorMessage(e));throw e;}};
 const register=async details=>{setError('');try{const r=await api.post(paths.auth.register,details);return r.data.data.user;}catch(e){setError(errorMessage(e));throw e;}};
 const logout=async()=>{try{await api.post(paths.auth.logout);}finally{setUser(null);}};
 return <AuthContext.Provider value={{user,loading,apiReady,error,login,register,logout}}>{children}</AuthContext.Provider>;
}
export const useAuth=()=>useContext(AuthContext);
