// A chat owns its task until completion. Only the displayed task drives the composer.
const jobs=new Map(), activeRuns=new Map(), waitingRuns=new Map(), attachments=new WeakMap();
function setJob(c,job){
 if(job)jobs.set(c,job);else jobs.delete(c);
 if(c===chat)busy=job;
 else if(!job)c.unread=true
}
function refreshChat(c){
 if(c===chat)render(false);
 else {list();restartWhenIdle()}
}
function enqueue(job,run,action,data){
 waitingRuns.set(run.id,{job,run,action,data});
 run.phase='В очереди';
 pump()
}
// Swift accepts one exclusive operation or up to three inspections in the same batch.
// FIFO also prevents continuous read requests from starving a pending writer.
function pump(){
 for(const [id,entry] of waitingRuns){
   const {job,run,action,data}=entry;
   const first=activeRuns.values().next().value;
   const read=action==='agent'&&data.inspection===true&&!data.computerUse;
   if(first&&(!read||!first.data.batch||activeRuns.size>=3))break;
   if(read)data.batch=first?.data.batch||uid();
   waitingRuns.delete(id);
   activeRuns.set(id,entry);
   run.phase=job.intent?'Определяю намерение':action==='plain'?'Подключение к NanoGPT':'Запуск Codex';
   run.lastEvent=Date.now();
   try{post(action,data);run.sent=true}
   catch{
     activeRuns.delete(id);
     const reason='Не удалось запустить задачу. Ошибка интерфейса Relay.';
     if(job.intent)endIntent(job,reason);
     else if(job.runs)endAuto(job,reason);
     else finish(job,'stopped',reason)
   }
 }
}
function stopRun(id){
 waitingRuns.delete(id);
 if(activeRuns.delete(id))post('stop',{id})
}
function routeEvent(e){
 const entry=activeRuns.get(e.id);
 if(!entry)return;
 const {job}=entry;
 const terminal=['error','done','cancelled'].includes(e.type);
 if(terminal)activeRuns.delete(e.id);
 try{
   if(job.intent)receiveIntent(job,e);
   else if(job.runs)receiveAuto(job,e);
   else receiveDirect(job,e)
 }catch(err){
   if(job.intent)endIntent(job,'Не удалось определить намерение.');
   else if(job.runs)endAuto(job,err.message||'Ошибка управления агентами');
   else finish(job,'error',err.message)
 }finally{
   if(terminal)pump()
 }
}
function cancel(){
 if(!busy)return;
 if(busy.runs)return endAuto(busy,'Остановлено пользователем',true);
 stopRun(busy.id);
 finish(busy,'stopped','Остановлено пользователем');
 pump()
}
