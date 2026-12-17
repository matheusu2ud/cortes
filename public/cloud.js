import {SUPABASE_URL,SUPABASE_PUBLIC_KEY} from './config.js';
const sessionName='clipflow.supa.session';
function read(k){try{return JSON.parse(localStorage.getItem(k)||'null')}catch{return null}}
export function translateSupabaseError(error,status){
 const code=String(error?.code||error?.error_code||'').toLowerCase()
 const message=String(error?.msg||error?.message||error?.error_description||error?.error||'').toLowerCase()
 if(code==='invalid_credentials'||message.includes('invalid login credentials'))return 'Email ou senha incorretos.';
 if(code==='email_not_confirmed'||message.includes('email not confirmed'))return 'Confirme seu email antes de entrar.';
 if(code==='weak_password'||message.includes('password should be'))return 'Use uma senha mais forte, com pelo menos 6 caracteres.';
 if(code==='user_already_exists'||code==='email_exists'||message.includes('already registered'))return 'Já existe uma conta com este email.';
 if(code==='signup_disabled')return 'Novos cadastros estão temporariamente indisponíveis.';
 if(code==='over_email_send_rate_limit'||status===429)return 'Muitas tentativas. Aguarde alguns minutos e tente novamente.';
 if(code==='invalid_recovery_token'||code==='expired_token')return 'O link expirou ou não é mais válido. Solicite um novo link.';
 if(code==='otp_expired')return 'O código expirou. Solicite outro para continuar.';
 if(status===401||status===403)return 'Sua sessão expirou ou você não tem autorização para esta ação.';
 if(status===404)return 'Não foi possível encontrar o recurso solicitado.';
 if(status>=500)return 'O serviço está temporariamente indisponível. Tente novamente em instantes.';
 return 'Não foi possível concluir a operação. Verifique os dados e tente novamente.';
}
export class Cloud{
 constructor(){this.config={url:SUPABASE_URL,key:SUPABASE_PUBLIC_KEY};this.session=read(sessionName);}
 get connected(){return !!(this.config.url&&this.config.key)}
 setSession(s){this.session=s;s?localStorage.setItem(sessionName,JSON.stringify(s)):localStorage.removeItem(sessionName)}
 async request(path,{method='GET',data,auth=false,prefer}={}){
  if(!this.connected)throw Error('Configure o Supabase primeiro.');
  if(auth)await this.refresh();
  const headers={apikey:this.config.key,'Content-Type':'application/json'};
  if(this.session?.access_token)headers.Authorization='Bearer '+this.session.access_token;
  else if(this.config.key.split('.').length===3)headers.Authorization='Bearer '+this.config.key;
  if(prefer)headers.Prefer=prefer;
  const r=await fetch(this.config.url+path,{method,headers,...(data!==undefined?{body:JSON.stringify(data)}:{})});
  const raw=await r.text();let result;try{result=raw?JSON.parse(raw):null}catch{throw Error('Não foi possível interpretar a resposta do serviço.')}
  if(!r.ok)throw Error(translateSupabaseError(result,r.status));return result;
 }
 async refresh(){if(!this.session?.access_token)throw Error('Entre na sua conta.');if((this.session.expires_at||0)>Date.now()/1000+60)return;const s=await this.request('/auth/v1/token?grant_type=refresh_token',{method:'POST',data:{refresh_token:this.session.refresh_token}});this.storeAuth(s);}
 storeAuth(s){if(s?.access_token){this.setSession({...s,expires_at:s.expires_at||Date.now()/1000+Number(s.expires_in||3600)})}}
 async signIn(email,password){const s=await this.request('/auth/v1/token?grant_type=password',{method:'POST',data:{email,password}});this.storeAuth(s);return s;}
 async signUp(email,password,fullName='',redirectTo=''){const s=await this.request('/auth/v1/signup',{method:'POST',data:{email,password,data:{full_name:fullName},...(redirectTo?{redirect_to:redirectTo}:{})}});this.storeAuth(s);return s;}
 async reset(email,redirectTo=''){return this.request('/auth/v1/recover',{method:'POST',data:{email,...(redirectTo?{redirect_to:redirectTo}:{})}});}
 async changePassword(password){return this.request('/auth/v1/user',{method:'PUT',auth:true,data:{password}})}
 async updateProfile(profile){return this.request('/auth/v1/user',{method:'PUT',auth:true,data:{data:profile}})}
 async profile(){if(!this.session?.user?.id)return null;const rows=await this.request('/rest/v1/clip_profiles?select=*',{auth:true});return rows?.[0]||null}
 async saveProfile(profile){return this.request('/rest/v1/clip_profiles',{method:'POST',auth:true,data:{user_id:this.session.user.id,...profile},prefer:'resolution=merge-duplicates,return=minimal'})}
 async user(){return this.request('/auth/v1/user',{auth:true});}
 async logout(){try{await this.request('/auth/v1/logout',{method:'POST',auth:true})}finally{this.setSession(null)}}
 async history(){return this.request('/rest/v1/clip_projects?select=*&order=created_at.desc&limit=100',{auth:true});}
 async saveProject(project){return this.request('/rest/v1/clip_projects',{method:'POST',auth:true,data:project,prefer:'resolution=merge-duplicates,return=minimal'});}
 async deleteProject(id){return this.request('/rest/v1/clip_projects?id=eq.'+encodeURIComponent(id),{method:'DELETE',auth:true});}
 async renameProject(id,title){return this.request('/rest/v1/clip_projects?id=eq.'+encodeURIComponent(id),{method:'PATCH',auth:true,data:{title},prefer:'return=minimal'})}
 async favoriteProject(id,favorite){return this.request('/rest/v1/clip_projects?id=eq.'+encodeURIComponent(id),{method:'PATCH',auth:true,data:{favorite},prefer:'return=minimal'})}
 async isAdmin(){return !!(await this.request('/rest/v1/rpc/clip_is_admin',{method:'POST',auth:true,data:{}}));}
 async admin(){return this.request('/rest/v1/rpc/clip_admin_overview',{method:'POST',auth:true,data:{}})}
 async setUserBlocked(userId,blocked){return this.request('/rest/v1/rpc/clip_set_user_blocked',{method:'POST',auth:true,data:{target_user_id:userId,blocked}})}
}
