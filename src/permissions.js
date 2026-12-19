function waitingForCatalog(){
 return cfg.nanoPending||cfg.codexPending||cfg.key&&cfg.catalogLoading
}
function confirmQueue(seq,text,input,forward=false,auto=null){
 if(!seq.length||busy)return;
 // Startup publishes account status and the catalogs independently.
 if(auto&&waitingForCatalog()){
   pending={chatId:chat.id,choice:chat.choice,text,input,forward,auto,draft:$('question').value};
   modal('Загружаю модели','<p>Проверяю подключённые сервисы.</p><div class="foot"><button data-act="close">Отмена</button></div>','catalogWait');
   return
 }
 const lock=chat.modelLock,asWorker=!auto||chat.choice.kind==='agent';
 if(lock&&(asWorker||!lock.agentsOnly)&&!modelPool().some(m=>routeKey(m)===routeKey(lock)))
   return notice(routeLabel(lock)+' недоступна. Проверь подключение.');
 if(auto)auto={...auto,original:seq[0]};
 try{seq=[pinnedLeader(seq[0],asWorker,lock),...seq.slice(1)]}
 catch(error){return notice(error.message)}
 if(auto&&lock)auto.lock=lock;
 const checkNano=!!cfg.nanoPending&&seq.some(a=>a.provider==='nano');
 const checkCodex=!!cfg.codexPending&&seq.some(a=>a.provider==='codex');
 if(checkCodex&&cfg.checking)return notice('Проверка входа в Codex ещё идёт');
 if(checkNano||checkCodex){
   const id=uid();
   pending={id,chatId:chat.id,seq,text,input,forward,auto,draft:$('question').value};
   modal('Проверяю подключения','<p>Задача ещё не отправлена.</p><div class="foot"><button data-act="close">Отмена</button></div>','prepare');
   post('prepare',{id,nano:checkNano,codex:checkCodex});
   return
 }
 if(seq.some(a=>a.provider==='nano'&&!cfg.key||a.provider==='codex'&&cfg.auth!=='ChatGPT'))return settings();
 const nano=seq.filter(a=>a.provider==='nano');
 const unsupported=nano.filter(a=>catalogModels.get(a.model)?.tools===false);
 const plainAllowed=seq.length===1&&nano.length===1;
 if(!cfg.cli||(!auto&&unsupported.length)){
   pending={seq,text,input,forward,auto,plainAllowed};
   modal(!cfg.cli?'Codex CLI не найден':'Нет поддержки инструментов',`<p>${!cfg.cli?'Для работы с файлами и командами установи Codex CLI или приложение ChatGPT.':'По данным NanoGPT, эти модели не поддерживают вызовы инструментов. Выбери другую модель для работы с проектом.'}</p>
   <p>${unsupported.map(a=>esc(a.model)).join(', ')}</p>
   <div class="foot"><button data-act="close">Отмена</button>${plainAllowed?'<button class="subtle" data-act="approveTask" data-id="plain">Отправить без инструментов</button>':''}</div>`,'taskConfirm');return
 }
 startQueue(seq,text,input,forward,'full',auto)
}
const validRounds=n=>Number.isInteger(n)&&n>=1&&n<=6;
const validBudget=n=>n===0||Number.isFinite(n)&&n>=0.01;
function limits(c){
 const s=c.teamSettings||{};
 return {rounds:validRounds(s.rounds)?s.rounds:3,budget:validBudget(s.budget)?s.budget:0}
}
function computerNotice(){
 // Never submit a draft to the model. Explain capability before sending.
 $('computerNotice').hidden=!(canControlComputer(chat,selected(),files.length)&&$('question').value.trim())
}
function submit(){
 if(busy)return cancel();
 const text=$('question').value.trim();if(!text||!loaded)return;
 confirmQueue([selected()],text,text,false,limits(chat))
}
function approveTask(id){
 if(tab!=='taskConfirm'||!pending||!$('modal').open||busy)return;
 const {seq,text,input,forward,auto,plainAllowed}=pending;
 if(id!=='plain'||!plainAllowed)return;
 pending=null;$('modal').close();startQueue(seq,text,input,forward,id,auto)
}
function outsideDialog(event){
 const dialog=$('modal');
 if(event.target!==dialog)return false;
 const {left,right,top,bottom}=dialog.getBoundingClientRect();
 return event.clientX<left||event.clientX>right||event.clientY<top||event.clientY>bottom
}
function initDismiss(){
 const dialog=$('modal');
 let startedOutside=false;
 dialog.addEventListener('pointerdown',e=>{startedOutside=outsideDialog(e)});
 dialog.addEventListener('pointercancel',()=>{startedOutside=false});
 dialog.addEventListener('click',e=>{
   if(startedOutside&&outsideDialog(e)){e.preventDefault();e.stopPropagation();dialog.close()}
   startedOutside=false
 });
 dialog.addEventListener('close',()=>{
   if(!dialog.open){tab='';pending=null;projectEdit=null;draftAgent=null;restartWhenIdle()}
 })
}
