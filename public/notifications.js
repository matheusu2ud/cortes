const labels={success:'Concluído',error:'Erro',warning:'Atenção',info:'Informação'};

function ensureContainer(){
 let container=document.querySelector('#notification-container');
 if(!container){container=document.createElement('div');container.id='notification-container';container.className='notification-container';container.setAttribute('aria-live','polite');container.setAttribute('aria-label','Notificações');document.body.append(container)}
 return container;
}

function notificationIcon(type){
 const icons={success:'<path d="m5 12 4 4 10-10"/>',error:'<path d="m7 7 10 10M17 7 7 17"/>',warning:'<path d="M12 3 2.8 20h18.4zM12 9v5m0 3h.01"/>',info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10h.01"/>'};
 return '<svg viewBox="0 0 24 24" aria-hidden="true">'+icons[type]+'</svg>';
}

export function notify(message,type='info',options={}){
 const container=ensureContainer();
 const notification=document.createElement('article');
 notification.className='notification notification-'+type;
 notification.setAttribute('role',type==='error'?'alert':'status');
 notification.innerHTML='<span class="notification-icon"></span><div class="notification-copy"><strong></strong><p></p></div><button type="button" class="notification-close" aria-label="Fechar notificação"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 7 10 10M17 7 7 17"/></svg></button><span class="notification-progress"></span>';
 notification.querySelector('.notification-icon').innerHTML=notificationIcon(type);
 notification.querySelector('strong').textContent=labels[type]||labels.info;
 notification.querySelector('p').textContent=message;
 const duration=typeof options.duration==='number'?options.duration:5500;
 const close=()=>{if(!notification.isConnected)return;notification.classList.add('notification-leaving');notification.addEventListener('animationend',()=>notification.remove(),{once:true});};
 notification.querySelector('.notification-close').addEventListener('click',close);
 notification.style.setProperty('--notification-duration',duration+'ms');
 container.append(notification);
 if(duration>0)setTimeout(close,duration);
 return notification;
}

function ensureDialog(){
 let dialog=document.querySelector('#clipflow-dialog');
 if(dialog)return dialog;
 dialog=document.createElement('dialog');dialog.id='clipflow-dialog';dialog.className='clipflow-dialog';
 dialog.innerHTML='<form method="dialog" class="clipflow-dialog-card"><div class="clipflow-dialog-head"><span class="clipflow-dialog-icon"></span><div><h2></h2><p></p></div></div><label class="clipflow-dialog-field" hidden><span></span><input></label><div class="clipflow-dialog-actions"><button type="button" class="clipflow-dialog-cancel">Cancelar</button><button type="submit" class="clipflow-dialog-confirm">Confirmar</button></div></form>';
 document.body.append(dialog);return dialog;
}

export function confirmAction({title='Confirmar ação',message='Deseja continuar?',confirmText='Confirmar',cancelText='Cancelar',danger=false}={}){
 return new Promise(resolve=>{const dialog=ensureDialog();const card=dialog.querySelector('.clipflow-dialog-card');dialog.className='clipflow-dialog'+(danger?' clipflow-dialog-danger':'');dialog.querySelector('h2').textContent=title;dialog.querySelector('p').textContent=message;dialog.querySelector('.clipflow-dialog-field').hidden=true;const confirm=dialog.querySelector('.clipflow-dialog-confirm');confirm.textContent=confirmText;dialog.querySelector('.clipflow-dialog-cancel').textContent=cancelText;dialog.querySelector('.clipflow-dialog-icon').innerHTML=notificationIcon(danger?'warning':'info');let settled=false;const finish=value=>{if(settled)return;settled=true;dialog.close();resolve(value)};confirm.onclick=e=>{e.preventDefault();finish(true)};dialog.querySelector('.clipflow-dialog-cancel').onclick=()=>finish(false);dialog.oncancel=e=>{e.preventDefault();finish(false)};card.onsubmit=e=>{e.preventDefault();finish(true)};if(!dialog.open)dialog.showModal();});
}

export function promptAction({title='Informe um valor',message='',label='Valor',defaultValue='',confirmText='Salvar',cancelText='Cancelar'}={}){
 return new Promise(resolve=>{const dialog=ensureDialog();const card=dialog.querySelector('.clipflow-dialog-card');dialog.className='clipflow-dialog clipflow-dialog-prompt';dialog.querySelector('h2').textContent=title;dialog.querySelector('p').textContent=message;const field=dialog.querySelector('.clipflow-dialog-field');field.hidden=false;field.querySelector('span').textContent=label;const input=field.querySelector('input');input.value=defaultValue;const confirm=dialog.querySelector('.clipflow-dialog-confirm');confirm.onclick=null;confirm.textContent=confirmText;dialog.querySelector('.clipflow-dialog-cancel').textContent=cancelText;dialog.querySelector('.clipflow-dialog-icon').innerHTML=notificationIcon('info');let settled=false;const finish=value=>{if(settled)return;settled=true;dialog.close();resolve(value)};dialog.querySelector('.clipflow-dialog-cancel').onclick=()=>finish(null);dialog.oncancel=e=>{e.preventDefault();finish(null)};card.onsubmit=e=>{e.preventDefault();finish(input.value)};if(!dialog.open)dialog.showModal();requestAnimationFrame(()=>{input.focus();input.select()});});
}
