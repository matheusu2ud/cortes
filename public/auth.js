import {Cloud} from './cloud.js';
import {renderIcons} from './icons.js';
import {notify} from './notifications.js';

renderIcons();
const cloud=new Cloud();
const form=document.querySelector('#auth-form');
const mode=document.body.dataset.auth;
const errorEl=document.querySelector('#auth-error');
const submit=document.querySelector('#auth-submit');
try{const theme=localStorage.getItem('clipflow.theme');if(theme==='light'||theme==='dark')document.documentElement.dataset.theme=theme}catch{}

function setError(message,type='error'){errorEl.textContent=message||'';if(message)notify(message,type)}
function messageFrom(error){return error?.message||'Não foi possível concluir a operação.';}

for(const button of document.querySelectorAll('[data-toggle-password]')){
 button.addEventListener('click',()=>{const input=document.querySelector(button.dataset.togglePassword);input.type=input.type==='password'?'text':'password';button.setAttribute('aria-pressed',String(input.type==='text'));});
}

if(form)form.addEventListener('submit',async event=>{
 event.preventDefault();setError('');submit.disabled=true;
 try{
  if(!cloud.connected)throw new Error('Supabase não configurado neste ambiente.');
  const email=document.querySelector('#email').value.trim();
  if(mode==='signup'){
   const name=document.querySelector('#name').value.trim();
   const password=document.querySelector('#password').value;
   const confirm=document.querySelector('#confirm-password').value;
   const terms=document.querySelector('#terms').checked;
   if(name.length<2)throw new Error('Informe seu nome completo.');
   if(password.length<6)throw new Error('Use uma senha com pelo menos 6 caracteres.');
   if(password!==confirm)throw new Error('As senhas não coincidem.');
   if(!terms)throw new Error('Aceite os termos de uso para criar sua conta.');
   await cloud.signUp(email,password,name,new URL('index.html',location.href).href);
   if(cloud.session)location.href='index.html#studio';
   else{setError('Conta criada. Confira seu email para confirmar o cadastro.','success');form.reset();}
  }else{
   const password=document.querySelector('#password').value;
   await cloud.signIn(email,password);
   location.href='index.html#studio';
  }
 }catch(error){setError(messageFrom(error))}finally{submit.disabled=false}
});

const openReset=document.querySelector('#open-reset');
if(openReset)openReset.addEventListener('click',()=>{document.querySelector('#auth-form').hidden=true;document.querySelector('#reset-form').hidden=false;document.querySelector('#reset-email').value=document.querySelector('#email').value;document.querySelector('#reset-email').focus();});

const resetForm=document.querySelector('#reset-form');
if(resetForm)resetForm.addEventListener('submit',async event=>{
 event.preventDefault();setError('');const button=resetForm.querySelector('button[type=submit]');button.disabled=true;
 try{
  await cloud.reset(document.querySelector('#reset-email').value.trim(),new URL('index.html',location.href).href);
  setError('Se existir uma conta com este email, enviaremos um link de recuperação.','success');
 }catch(error){setError(messageFrom(error))}finally{button.disabled=false}
});
