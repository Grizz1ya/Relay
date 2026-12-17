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
function renderLog(){
 const box=$('events'),near=box.scrollHeight-box.scrollTop-box.clientHeight<70;
 box.innerHTML=chat.log.map((e,i)=>{
   if(inspected&&e.agent!==inspected)return '';
   const fresh=!seenEvents.has(e)&&e===chat.log.at(-1)&&busy;
   seenEvents.add(e);
   return '<div class="event'+(fresh?' fresh':'')+'">'+esc(e.text)+(previews.has(e)?'<button class="link output" data-act="output" data-i="'+i+'">Показать вывод</button>':'')+'<small>'+esc(e.time)+'</small></div>'
 }).join('')||'<div class="empty">Здесь появятся поручения, команды и результаты проверок.</div>';
 if(near)box.scrollTop=box.scrollHeight
}
function log(job,agent,text,preview){
 const c=job.flow.chat;
 const event={text,agent:agent.id,taskId:job.flow.taskId,time:new Date().toLocaleTimeString('ru-RU')};
 if(preview)previews.set(event,preview);
 c.log.push(event);if(c.log.length>350)c.log.shift();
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
 const handoff=!inspected&&!busy&&!m.err&&!m.interrupted&&chat.agents.some(a=>a.id!==m.a)&&i===chat.msgs.length-1;
 return `<div class="msg"><div class="msghead">${identity(m)}${esc(m.name)}<span class="modelLabel">${esc(m.a.startsWith('model:')?providers[m.provider]:m.assignment?routeLabel(m):modelTitle(m))}</span>${copy}</div>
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
   return change+replyMessage(m,i)
 }).join('')|| (inspected?'<div class="empty">У этого агента пока нет поручений.</div>':'');
 if(scroll||near)box.scrollTop=box.scrollHeight;
 if(scroll)$('events').scrollTop=$('events').scrollHeight
}
