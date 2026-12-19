// Markdown is rendered offline. No model-supplied HTML, links or remote images.
const markdown=markdownit({html:false,breaks:true}).disable(['image','link','autolink']);
markdown.renderer.rules.table_open=()=>'<div class="tableScroll" tabindex="0"><table>';
markdown.renderer.rules.table_close=()=>'</table></div>';
const rendered=new WeakMap();
function format(text,message){
 if(message&&rendered.has(message))return rendered.get(message);
 const html=markdown.render(text);
 if(message&&!message.pending)rendered.set(message,html);
 return html
}

let inspected=null;
const seenSteps=new WeakMap(),seenEvents=new WeakSet();
function inspectAgent(id){
 if(id&&!byId(id)&&!chat.msgs.some(m=>m.a===id))return;
 inspected=id;
 if(id&&innerWidth<=980)document.body.classList.add('noRight');
 render();
 if(id)$('backToChat')?.focus();else $('question').focus()
}
function identity(a){
 if(a.a==='auto')return autoIcon();
 if(a.a?.startsWith('model:'))return avatar(stamp(a));
 const letter=Array.from(a.name||'?')[0];
 return '<i class="avatar initial tone'+letter.codePointAt(0)%5+'">'+esc(letter.toUpperCase())+'</i>'
}
function reportLabel(m){
 if(m.err)return m.retryLabel||'Остановлено';
 if(m.pending)return m.stage?.startsWith('Доработка')?'Дорабатывает':'В работе';
 if(m.assignment&&busy?.runs&&m.taskId===busy.flow.taskId&&[...busy.runs.values()].some(r=>r.review?.msg===m))return 'На проверке';
 if(m.partial&&(!m.verdict||m.verdict==='Принято'))return m.verdict?'Принято с оговоркой':'Частичный отчёт';
 return m.verdict||'Ответ готов'
}
function panel(){
 const runs=busy?.runs?[...busy.runs.values()]:busy?[busy]:[];
 $('count').textContent=chat.agents.length;
 $('agents').innerHTML=chat.agents.map(a=>{
   const picked=chat.choice.kind==='agent'&&chat.choice.id===a.id,run=runs.find(r=>r.agent.id===a.id);
   const last=chat.msgs.findLast(m=>m.a===a.id);
   let state=last?reportLabel(last):modelTitle(a);
   if(run)state=run.msg.assignment||run.msg.stage||run.phase||'Запуск';
   const label='Настройки агента · '+a.name;
   return `<div class="agentRow ${inspected===a.id?'viewing':picked?'favorite':''}">
   <button class="agent" data-act="inspect" data-id="${esc(a.id)}" title="${esc([a.name,a.role,routeLabel(run?.agent||a),state].join(' · '))}">
   ${identity(run?.agent||a)}<span class="ainfo"><span>${esc(a.name)}</span><small>${esc(a.role)}</small>
   <small class="${run?'liveStatus':''}">${run?'<i class="dot busy"></i>':''}${esc(state)}</small></span></button>
   <button class="agentSettings" data-act="edit" data-id="${esc(a.id)}" aria-label="${esc(label)}" title="${esc(label)}" ${busy?'disabled':''}>${icon('sliders')}</button></div>`
 }).join('');
 renderLog()
}
const commandLines=new WeakMap();
function commandLine(text){
 return text.replace(/^(?:Запуск|Выход (?:-?\d+|—)|Прервано) · /,'')
}
function commandTitle(line){
 // Hide only the outer shell invocation. The inspector retains the original.
 const inner=line.trim().replace(/^(?:\/\S+\/)?(?:ba|z|fi)?sh\s+-[il]*c\s+(['"])([\s\S]*)\1$/,'$2');
 return inner.replace(/\s+/g,' ').trim()||'Команда'
}
function commandStatus(c){
 if(c.state==='running')return 'Выполняется';
 if(c.state==='stopped')return 'Прервано';
 if(c.state==='failed')return c.code==null?'Ошибка':'Код '+c.code;
 return c.state==='done'?'Готово':'Код неизвестен'
}
function stopCommand(e){
 e.command.state='stopped';
 e.text='Прервано · '+commandLine(e.text)
}
function closeCommands(run){
 for(const e of run.commands?.values()||[])stopCommand(e);
 run.commands?.clear()
}
// Older sessions stored separate start/exit records without an item ID.
function restoreLog(entries){
 const log=[],pending=new Map();
 for(const e of entries){
   if(e.command?.state==='running')stopCommand(e);
   const match=!e.command&&/^(?:(.+?) · )?(Запуск|Выход (-?\d+|—)) · ([\s\S]*)$/.exec(e.text);
   if(!match){log.push(e);continue}
   const [,name,status,exit,line]=match;
   if(name)e.name=name;
   e.text=status+' · '+line;
   const key=JSON.stringify([e.taskId,e.agent,line]);
   if(!exit){
     e.command={state:'running'};
     const queue=pending.get(key)||[];
     queue.push(e);pending.set(key,queue);log.push(e)
   }else{
     const code=Number(exit),prior=pending.get(key)?.shift();
     e.command=Number.isInteger(code)?{state:code?'failed':'done',code}:{state:'unknown'};
     if(prior)Object.assign(prior,{text:e.text,command:e.command});else log.push(e)
   }
 }
 for(const queue of pending.values())for(const e of queue)stopCommand(e);
 return log
}
function commandRow(e,i){
 const c=e.command,state=['running','done','failed','stopped'].includes(c.state)?c.state:'unknown';
 const label=commandStatus(c),line=commandTitle(commandLines.get(e)||commandLine(e.text)).slice(0,380);
 const action=previews.has(e)?'Показать вывод':'Показать команду';
 const mark=state==='done'?'check':state==='failed'||state==='stopped'?'x':'terminal';
 return '<button class="commandRow '+state+'" data-act="output" data-i="'+i+'" aria-label="'+esc([action,e.name,label,line].join(' · '))+'">'+
   '<i class="eventMark">'+icon(mark)+'</i><span class="commandMeta"><strong>'+esc(e.name||byId(e.agent)?.name||'Команда')+'</strong><span>'+esc(label)+'</span></span>'+
   '<span class="commandCode">'+icon('terminal')+'<code>'+esc(line)+'</code>'+icon('down')+'</span></button>'
}
function renderLog(){
 const box=$('events'),near=box.scrollHeight-box.scrollTop-box.clientHeight<70;
 box.innerHTML=chat.log.map((e,i)=>{
   if(inspected&&e.agent!==inspected)return '';
   const fresh=!seenEvents.has(e)&&e===chat.log.at(-1)&&busy;
   seenEvents.add(e);
   const start='<div class="event'+(fresh?' fresh':'')+'">';
   if(e.command)return start+commandRow(e,i)+'</div>';
   const split=e.text.indexOf(' · ');
   const title=split<0?e.text:e.text.slice(0,split);
   const detail=split<0?'':e.text.slice(split+3);
   const long=detail.length>60||detail.includes('\n');
   return start+'<div class="eventHead"><strong>'+esc(title)+'</strong><time>'+esc(e.time)+'</time></div>'+
     (long?'<button class="eventMore" data-act="output" data-i="'+i+'"><span>'+esc(detail)+'</span>'+icon('down')+'</button>':
     detail?'<div class="eventDetail">'+esc(detail)+'</div>':'')+
     (previews.has(e)?'<button class="link output" data-act="output" data-i="'+i+'">Показать вывод</button>':'')+'</div>'
 }).join('')||'<div class="empty">Здесь появятся поручения, команды и результаты проверок.</div>';
 if(near)box.scrollTop=box.scrollHeight
}
function showEvent(e){
 if(!e)return;
 const c=e.command;
 const heading=c?[e.name,commandStatus(c),e.time].filter(Boolean).join(' · '):e.time;
 const text=c?commandLines.get(e)||commandLine(e.text):e.text;
 const output=previews.has(e)?'<h3>Вывод</h3><pre>'+esc(previews.get(e))+'</pre>':'';
 modal(c?'Команда':'Ход работы','<p>'+esc(heading)+'</p>'+(c?'<pre>'+esc(text)+'</pre>':'<p>'+esc(text)+'</p>')+output,'commandOutput')
}
function log(job,agent,text,preview,command,run){
 const c=job.flow.chat;
 const key=command&&(command.id||commandLine(text));
 const commands=command&&(run.commands??=new Map());
 let event=commands?.get(key);
 if(!event){
   event={agent:agent.id,name:agent.name,taskId:job.flow.taskId,time:new Date().toLocaleTimeString('ru-RU')};
   c.log.push(event);if(c.log.length>350)c.log.shift()
 }
 if(command?.state==='running')commands.set(key,event);
 else commands?.delete(key);
 event.text=text;
 if(command){
   event.command={state:command.state,code:command.code};
   if(command.line)commandLines.set(event,command.line)
 }
 if(preview)previews.set(event,preview);
 job.dirty=true;
 if(c!==chat)return;
 if(!window.requestAnimationFrame)return renderLog();
 if(!log.frame)log.frame=window.requestAnimationFrame(()=>{log.frame=0;renderLog()})
}
function scheduleReport(run){
 if(run.draw)return;
 const draw=()=>{
   run.draw=0;
   if(!busy?.runs?.has(run.id)||inspected!==run.agent.id)return;
   const target=$('reportText'),box=$('stream');
   if(!target)return;
   const near=box.scrollHeight-box.scrollTop-box.clientHeight<80;
   target.innerHTML=format(run.msg.text);
   if(near)box.scrollTop=box.scrollHeight
 };
 if(!window.requestAnimationFrame)return draw();
 run.draw=window.requestAnimationFrame(draw)
}
function stepRow(m,previous){
 const status=reportLabel(m);
 const changed=busy&&m.taskId===busy.flow.taskId&&seenSteps.get(m)!==status;
 seenSteps.set(m,status);
 const state=m.err?'failed':m.pending||status==='На проверке'?'working':m.partial||m.verdict==='На доработку'?'revision':'complete';
 const route=m.assignment?esc(m.from||'Руководитель')+'<i class="transfer">'+icon('arrow')+'</i>':'';
 const detail=m.assignment||m.stage;
 const changedModel=previous&&routeKey(previous)!==routeKey(m);
 const change=m.pending&&changedModel?'Замена модели · ':'';
 return `<button class="step ${state} ${changed?'fresh':''}" data-act="inspect" data-id="${esc(m.a)}" title="${esc([routeLabel(m),m.choiceReason,m.reason||detail].filter(Boolean).join(' · '))}">
  <i class="stepMark">${icon(m.err?'x':m.pending?'play':m.verdict==='На доработку'?'code':'check')}</i>
  <span class="stepRoute">${route}<b>${esc(m.name)}</b></span><span class="stepState">${esc(status)}</span>
  <span class="stepTask">${esc(detail)}</span>
  ${m.assignment?'<span class="stepModel">'+change+esc(routeLabel(m))+'</span>':''}</button>`
}
function workSummary(origin,steps){
 if(!steps.length)return '';
 const active=origin.inProgress,problem=origin.problem||steps.findLast(m=>m.err)?.err;
 // A worker has at most one assignment at a time. Keep its original position
 // across retries and revisions, including in sessions from earlier releases.
 const workers=new Map(),previous=new Map();
 let lead;
 for(const m of steps){
   if(m.reviewFor)continue;
   if(!m.assignment){lead=m;continue}
   previous.set(m.a,workers.get(m.a));
   workers.set(m.a,m)
 }
 const rows=[...workers.values()];
 if(lead&&(!rows.length||lead.pending||lead.err))rows.push(lead);
 const count=workers.size;
 const title=active?'В работе':origin.interrupted?'Работа прервана':'Ход работы';
 return `<details class="progress" ${active?'open':''}><summary>${icon('down')}${title}
  ${count?'<span>Поручений · '+count+'</span>':''}</summary>
  ${rows.map(m=>stepRow(m,previous.get(m.a))).join('')}</details>`+
  (problem&&origin.interrupted?'<div class="problem">'+esc(problem)+'</div>':'')
}
function branchButton(m,i){
 if(!canBranch(m))return '';
 return '<button data-act="branch" data-i="'+i+'" title="Продолжить в новом чате" aria-label="Продолжить в новом чате">'+icon('branch')+'</button>'
}
function branchMarker(){
 const source=chats.find(c=>c.id===chat.branch.source);
 const origin=source?'<button data-act="branchSource" title="К исходному ответу">'+icon('branch')+'<span>Ветка из «'+esc(source.title)+'»</span></button>':'Начало ветки';
 return '<div class="branchMarker">'+origin+'</div>'
}
function copyButton(i){
 return '<button data-act="copy" data-i="'+i+'" title="Копировать сообщение" aria-label="Копировать сообщение">'+icon('copy')+'</button>'
}
function userMessage(m,i){
 return '<div class="msg user">'+copyButton(i)+esc(m.text)+(m.files?.length?'<small>'+esc(m.files.join(' · '))+'</small>':'')+(m.interrupted?'<small>Прервано · исключено из контекста</small>':'')+'</div>'
}
function assignmentChange(prev,m){
 if(!prev||prev.taskId!==m.taskId)return '';
 const changes=[];
 if(routeKey(prev)!==routeKey(m))changes.push('Модель заменена на '+modelTitle(m)+' · '+providers[m.provider]);
 if(m.assignment&&prev.assignment!==m.assignment)changes.push('Задание изменено');
 return changes.map(text=>'<div class="assignmentChange">'+icon('arrow')+esc(text)+'</div>').join('')
}
function replyMessage(m,i){
 const extra=m.meter?meterText(m.meter):'';
 const streaming=m===busy?.msg?'liveText':m.pending&&m.assignment?'reportText':'';
 const text=m.internal&&m.pending&&!m.assignment?'':m.text;
 const copy=text?copyButton(i):'';
 const local=m.controlOnly&&!m.modelQuestion;
 const author=local?autoIcon()+'Relay':identity(m)+esc(m.name);
 const label=local?'Служебное сообщение':m.a.startsWith('model:')?providers[m.provider]:m.assignment?routeLabel(m):modelTitle(m);
 const handoff=!inspected&&!busy&&!m.err&&!m.interrupted&&i===chat.msgs.length-1&&chatTargets().some(a=>a.id!==m.a);
 return `<div class="msg" id="reply-${i}"><div class="msghead">${author}<span class="modelLabel">${esc(label)}</span><span class="replyActions">${branchButton(m,i)}${copy}</span></div>
 ${m.stage?'<div class="autoStage">'+esc(m.stage)+'</div>':''}
 ${m.assignment?'<div class="autoWork">'+esc(m.assignment)+(m.choiceReason?'<small>'+esc(m.choiceReason)+'</small>':'')+'</div>':''}
 <div class="content"${streaming?' id="'+streaming+'"':''}>${text?format(text,m):m.pending?'<span class="dot busy"></span>':''}</div>
 ${m.reason?'<div class="verdict">'+esc(m.verdict)+' · '+esc(m.reason)+'</div>':''}
 ${m.review?'<details class="review"><summary>Что проверено</summary>'+esc(m.review)+'</details>':''}
 ${m.err?'<div class="problem">'+esc(m.err)+'</div>':''}${extra?'<small>'+esc(extra)+'</small>':''}
 ${handoff?'<button class="handoff" data-act="handoff">Передать агенту '+icon('down')+'</button>':''}</div>`
}
function feed(scroll=true){
 const box=$('stream'),near=box.scrollHeight-box.scrollTop-box.clientHeight<80;
 const thread=$('thread');
 document.body.classList.toggle('start',!chat.msgs.length&&!inspected);
 document.body.classList.toggle('observing',!!inspected);
 thread.hidden=!inspected;
 const agent=byId(inspected);
 if(inspected){
   const name=agent?.name||chat.msgs.find(m=>m.a===inspected)?.name;
   thread.innerHTML=`<button id="backToChat" data-act="overview">${icon('arrow')}К диалогу</button><b>${esc(name)}</b>
    ${agent&&!busy?'<button data-act="edit" title="Настройки агента" data-id="'+esc(inspected)+'">'+icon('sliders')+'</button>':''}
    ${busy?'<button data-act="send" title="Остановить всю задачу чата">'+icon('stop')+'Остановить задачу</button>':''}`
 }
 const groups=new Map();
 for(const m of chat.msgs){
   if(inspected?m.a!==inspected:!m.internal)continue;
   if(!groups.has(m.taskId))groups.set(m.taskId,[]);
   groups.get(m.taskId).push(m)
 }
 let previous;
 $('feed').innerHTML=chat.msgs.map((m,i)=>{
   if(inspected&&m.a!==inspected&&!(m.a==='user'&&groups.has(m.taskId)))return '';
   if(m.a==='user')return userMessage(m,i)+(inspected?'':workSummary(m,groups.get(m.taskId)||[]));
   if(!inspected&&m.internal)return '';
   const change=inspected?assignmentChange(previous,m):'';
   previous=m;
   return change+replyMessage(m,i)+(!inspected&&chat.branch?.at===i?branchMarker():'')
 }).join('')|| (inspected?'<div class="empty">У этого агента пока нет поручений.</div>':'');
 if(scroll||near)box.scrollTop=box.scrollHeight;
 if(scroll)$('events').scrollTop=$('events').scrollHeight
}
