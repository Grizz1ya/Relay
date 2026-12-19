const levels={
 read:['Только чтение','Агенты изучают код и запускают команды без записи.'],
 ask:['С разрешениями','Перед каждой задачей выбирай чтение или правки в проекте.'],
 project:['Правки в проекте','Агенты могут менять файлы в папках проекта без повторного запроса.'],
 full:['Полный доступ','Без песочницы Codex. Команды могут менять файлы вне проекта и обращаться к сети.']
};
const accessFor=(c=chat)=>Object.hasOwn(levels,c.access)?c.access:'read';
function storeAccess(mode){
 chat.access=mode;
 save();header()
}
function selectAccess(value){
 if(!Object.hasOwn(levels,value)||busy||value===accessFor())return;
 if(value==='full'){
   pending={chatId:chat.id};
   modal('Включить полный доступ?',`<p>Все агенты этого чата, включая NanoGPT, смогут выполнять команды с правами твоего пользователя, обращаться к сети и менять файлы за пределами проекта. Это касается и задач, переданных другими агентами.</p>
   <p>Режим сохранится после перезапуска и при смене проекта или папок. Новые ветки этого чата тоже получат полный доступ. Остановка задачи не отменяет её изменений.</p>
   <div class="foot"><button data-act="close">Отмена</button><button class="grant" data-act="grant">Включить полный доступ</button></div>`,'fullConfirm');return
 }
 if(value==='project'&&!roots().length)return notice('Сначала привяжи чат к проекту');
 storeAccess(value)
}
function accessBar(){
 const value=accessFor();
 $('permissions').innerHTML=icon('shield')+'<span>'+levels[value][0]+'</span>'+icon('down');
 $('permissions').title='Права всех агентов · '+levels[value][1];
 $('permissions').classList.toggle('elevated',value==='full');
 $('permissions').disabled=!!busy;
 $('permissionList').innerHTML='<div class="permTitle">Все агенты чата · Codex CLI</div>'+Object.entries(levels).map(([v,[label,hint]])=>
 `<button data-act="permission" data-id="${v}" aria-pressed="${v===value}"><span>${label}<small>${hint}</small></span>${v===value?icon('check'):''}</button>`).join('')+'<div class="permNote">Режим сохраняется для этого чата. Любая модель может подключать агентов. Задача, файлы и отчёты могут передаваться подключённым сервисам. Запросы NanoGPT могут оплачиваться отдельно.</div>';
}
function waitingForCatalog(){
 return cfg.nanoPending||cfg.codexPending||cfg.key&&cfg.catalogLoading
}
function confirmQueue(seq,text,input,forward=false,auto=null){
 if(!seq.length||busy)return;
 if(accessFor()==='project'&&!roots().length)return notice('Привяжи папку проекта или выбери другой режим доступа');
 // Startup publishes account status and the catalogs independently.
 if(auto&&waitingForCatalog()){
   pending={chatId:chat.id,choice:chat.choice,text,input,forward,auto,draft:$('question').value};
   modal('Загружаю модели','<p>Проверяю подключённые сервисы.</p><div class="foot"><button data-act="close">Отмена</button></div>','catalogWait');
   return
 }
 // Only a new user turn may change the rule. A handoff reuses old text.
 const lock=(auto&&requestedRoute(text))||chat.modelLock;
 if(lock?.error)return notice(lock.error);
 if(lock&&!modelPool().some(m=>routeKey(m)===routeKey(lock)))
   return notice(routeLabel(lock)+' недоступна. Проверь подключение или напиши «Сними ограничение на модель».');
 const pinTarget=lock&&(!lock.agentsOnly||!auto||chat.choice.kind==='agent');
 if(auto&&computerRequest(text)&&(!pinTarget||routeKey(lock)===routeKey(seq[0]))){
   const target=seq[0];
   if(!cfg.cli)return notice('Для Computer Use нужен Codex CLI');
   if(!cfg.key)return settings();
   if(catalogModels.get(target.model)?.tools===false)return notice('Выбери модель с поддержкой инструментов');
   return startQueue([target],text,text,false,'computer',null,lock)
 }
 if(pinTarget){
   const lead=seq[0],switched=lead.provider!==lock.provider;
   if(switched&&fixedProvider(lead))return notice('У выбранного агента закреплён другой сервис. Выбери модель или «Авто».');
   const target={...lead,...lock,switched};
   if(lead.id.startsWith('model:')){
     target.id='model:'+routeKey(lock);
     target.name=modelTitle(target)
   }
   seq=[target,...seq.slice(1)];
 }else if(auto&&seq[0].id==='auto')seq[0]=autoLead(seq[0],text,input,files,auto.budget);
 if(auto&&lock)auto={...auto,lock};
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
 const permission=accessFor();
 const unsupported=nano.filter(a=>catalogModels.get(a.model)?.tools===false);
 const plainAllowed=seq.length===1&&nano.length===1;
 if(!cfg.cli||(!auto&&unsupported.length)){
   pending={seq,text,input,forward,auto,permission,plainAllowed,blocked:true};
   modal(!cfg.cli?'Codex CLI не найден':'Нет поддержки инструментов',`<p>${!cfg.cli?'Для работы с файлами и командами установи Codex CLI или приложение ChatGPT.':'По данным NanoGPT, эти модели не поддерживают вызовы инструментов. Выбери другую модель для работы с проектом.'}</p>
   <p>${unsupported.map(a=>esc(a.model)).join(', ')}</p>
   <div class="foot"><button data-act="close">Отмена</button>${plainAllowed?'<button class="subtle" data-act="approveTask" data-id="plain">Отправить без инструментов</button>':''}</div>`,'taskConfirm');return
 }
 if(permission==='ask'){
   pending={seq,text,input,forward,auto,permission};
   const paths=roots().length?'<div class="pathList">'+roots().map(path=>'<div>'+esc(path)+'</div>').join('')+'</div>':'<p>Чат вне проекта. Рабочие папки не выбраны.</p>';
   const restriction=lock?'<p>'+(lock.agentsOnly?'Для агентов':'Для всего чата')+' разрешена только '+esc(routeLabel(lock))+'. Замены отключены.</p>':'';
   const info=auto&&(!lock||lock.agentsOnly)&&cfg.key?'<p>Для большой задачи модель может подключить агентов из доступных сервисов. Задача, вложения и отчёты могут передаваться между сервисами. Запросы NanoGPT могут оплачиваться отдельно.</p>':nano.length?'<p>NanoGPT может получать инструкции проекта, содержимое файлов и вывод команд.</p>':'';
   modal('Разрешения на эту задачу',`<p>${seq.map(a=>esc(a.name)+' · '+providers[a.provider]).join(', ')}</p>
   ${paths}${restriction}${info}
   <p>Выбор действует для всех участников этой задачи. Подтверждать каждую команду отдельно не нужно.</p>
   <div class="foot"><button data-act="close">Отмена</button>
   <button class="subtle" data-act="approveTask" data-id="read">Только чтение</button>
   ${roots().length?'<button class="primary" data-act="approveTask" data-id="project">Разрешить правки</button>':''}</div>`,'taskConfirm');
   return
 }
 startQueue(seq,text,input,forward,permission,auto)
}
const validRounds=n=>Number.isInteger(n)&&n>=1&&n<=6;
const validBudget=n=>n===0||Number.isFinite(n)&&n>=0.01;
function limits(c){
 const s=c.teamSettings||{};
 return {rounds:validRounds(s.rounds)?s.rounds:3,budget:validBudget(s.budget)?s.budget:0}
}
// Only a request in the current composer can select desktop control. Never
// infer it from tool output, attachments, chat history or a planner decision.
function computerRequest(text){
 if(chat.choice.kind!=='model'||chat.choice.provider!=='nano'||files.length)return false;
 if(chat.modelLock&&!chat.modelLock.agentsOnly&&routeKey(chat.modelLock)!==routeKey(chat.choice))return false;
 const q=text.toLowerCase().replace(/\s+/g,' ').trim();
 if(!q||/^(?:как\s|почему|объясни|расскажи|напиши|подскажи|что такое|how (?:to|do|can)|explain)/.test(q))return false;
 if(/(?<!не )(?:делегируй|поручи|передай агенту)|без computer use|не используй (?:computer use|cua_repl)|совместимост/.test(q))return false;
 if(/^(?:не (?:открывай|нажимай|управляй|трогай)|do not |don't )/.test(q))return false;
 const screen=/\b(?:safari|chrome|firefox|finder|browser|computer use|cua_repl)\b|сафари|браузер|вкладк|адресн\S* строк|на экране|в (?:окне|приложении)|в открытом окне/.test(q);
 const action=/(?:^|[^а-яё])(?:открой|открыть|перейди|перейти|зайди|запусти|найди|найти|поищи|посмотри|проверь|покажи|введи|вставь|нажми|кликни|потык|прокрути|переключи|выбери|закрой|обнови)|\b(?:open|click|navigate|search|find|type|scroll|go to)\b/.test(q);
 return screen&&action&&!/\b(?:safari|chrome|firefox|finder|browser)\.\w/.test(q)
}
function submit(){
 if(busy)return cancel();
 const text=$('question').value.trim();if(!text||!loaded)return;
 if(chat.modelLock&&!files.length&&/^(?:сними|убери|отмени)\s+ограничение\s+на\s+модель(?:\s+(?:для\s+)?агентов)?[.!]?$/i.test(text)){
   delete chat.modelLock;
   $('question').value=chat.draft='';
   resize();save();render(false);return notice('Ограничение на модель снято')
 }
 confirmQueue([selected()],text,text,false,limits(chat))
}
function approveTask(id){
 if(tab!=='taskConfirm'||!pending||!$('modal').open||busy)return;
 const {seq,text,input,forward,auto,permission,plainAllowed,blocked}=pending;
 if(permission!==accessFor())return;
 if(blocked){
   if(id!=='plain'||!plainAllowed)return
 }else if(permission!=='ask'||!(id==='read'||id==='project'&&roots().length))return;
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
