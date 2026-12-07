import { createAuthClient } from 'better-auth/react';
const KEY='doutor_session';
export function getToken() { return sessionStorage.getItem(KEY)??''; }
export function clearToken() { sessionStorage.removeItem(KEY); }
export const authClient=createAuthClient({
  baseURL:window.location.origin,
  basePath:'/api/auth',
  fetchOptions:{
    auth:{type:'Bearer',token:getToken},
    onSuccess:(ctx)=>{ const token=ctx.response.headers.get('set-auth-token'); if(token) sessionStorage.setItem(KEY,token); },
  },
});