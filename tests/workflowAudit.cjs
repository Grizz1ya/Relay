module.exports=({assert,run,requests,els,click,load,w,intent,intentCalls})=>{
 const test=(label,fn)=>{
   try{fn();console.log('PASS:',label)}
   finally{if(run('busy'))click('send');intent({})}
 }
 const last=()=>requests.findLast(m=>m.action==='agent')
 const data=()=>JSON.parse(last().prompt.split('Данные команды Relay:\n').at(-1))
 const send=(text,decision={})=>{intent(decision);els.question.value=text;click('send')}
 const complete=(value,id=last().id)=>{
   w.receive({type:'message',id,text:typeof value==='string'?value:JSON.stringify(value)})
   w.receive({type:'done',id})
 }
 const start=(overrides={})=>{
   load({version:6,chats:[{...run('fresh()'),access:'full',choice:{kind:'model',provider:'codex',model:'lead'},...overrides}]})
   w.receive({type:'config',auth:'ChatGPT',cli:true,key:true})
   w.receive({type:'codexCatalog',rows:[{id:'lead'},{id:'worker'}]})
   w.receive({type:'catalog',rows:[{id:'nano',tools:true}]})
 }
 const task=(name,task,mode='read')=>({name,task,role:'Аналитик',mode,model:'worker',provider:'codex'})
 const plan=(tasks,checks=[])=>({action:'delegate',review:'Сверка',tasks,checks})
 const accept=agent=>({agent,pass:true,reason:'Сверено'})
 const msg='Сверь таблицы и исправь опечатку'
 const step='Добавить новую строку в таблицу'
 test('interruption before first assignment preserves request without leaking unfinished output',()=>{
   start()
   send(msg)
   w.receive({type:'delta',id:last().id,text:'UNVERIFIED_PREVIEW'})
   click('send')
   const saved=requests.findLast(r=>r.action==='save').state
   load(structuredClone(saved))
   send('Go on',{relation:'resume'})
   assert.ok(last().prompt.includes(msg),'original request missing')
   assert.doesNotMatch(last().prompt,/UNVERIFIED_PREVIEW/)
 })
 test('a fresh turn cannot accept and reissue the very same write',()=>{
   start()
   send(msg)
   complete(plan([task('A',step,'work')]))
   complete('Запись добавлена')
   complete(plan([task('B',step,'work')],[accept(1)]))
   assert.ok(!data().assignment,'accepted write was repeated')
 })
 test('subsequent rounds remember previously accepted work without resuming',()=>{
   start();send(msg)
   complete(plan([task('A',step,'work')]))
   complete('Результат')
   complete(plan([task('B','Сверить итог')],[accept(1)]))
   complete('Результат')
   complete(plan([task('C',step,'work')],[accept(2)]))
   assert.ok(!data().assignment,'earlier write was repeated')
 })
 for(const resume of [false,true])test('similar instructions for distinct files '+(resume?'on resume':'in successive rounds'),()=>{
   const update=file=>'В таблице '+file+' исправь формат поля даты, сохрани заголовки столбцов, проверь количество строк, числовые значения, уникальность ключей и целостность ссылок'
   start();send(msg)
   complete(plan([task('A',update('a.csv'),'work')]))
   complete('Исправлена первая таблица')
   if(resume){
     complete({action:'partial',review:'Проверено',answer:'Осталась вторая таблица',checks:[accept(1)]})
     send('Продолжай',{relation:'resume'})
   }
   complete(plan([task('B',update('b.csv'),'work')],resume?[]:[accept(1)]))
   assert.equal(data().assignment?.task,update('b.csv'))
 })
 test('completed review can lead to a distinct writing phase',()=>{
   start();send(msg)
   complete(plan([task('A',step)]))
   complete('Готов план')
   complete(plan([task('B',step,'work')],[accept(1)]))
   assert.equal(last().permission,'full')
   assert.equal(data().assignment.task,step)
 })
 test('late classifier replies do not act in a different chat',()=>{
   start();send(msg,null)
   const source=run('chat'),gate=intentCalls.at(-1)
   click('new')
   complete({mode:'task',rule:'keep',readOnly:true,relation:'new',id:gate.id},gate.id)
   assert.equal(run('busy'),null)
   assert.equal(last().permission,'read')
   assert.equal(run('chat.msgs.length'),0)
   complete({action:'answer',review:'Сверено',answer:'Ответ'})
   assert.equal(source.msgs.at(-1).text,'Ответ')
   assert.equal(source.unread,true)
 })
 test('broken classifier output on interrupted turn gets a bounded recheck',()=>{
   start();send(msg);complete(plan([task('A',step)]));click('send')
   const n=intentCalls.length
   send('continue',null)
   const previous=intentCalls.at(-1)
   intent(null)
   complete('{"mode":"task",',previous.id)
   assert.equal(intentCalls.length,n+2,'no second semantic check')
   complete({resume:true,readOnly:true},intentCalls.at(-1).id)
   assert.ok(run('busy.flow.resuming'))
   assert.equal(last().permission,'read')
 })
 test('new request following a different provider cannot revive another service’s reports',()=>{
   start({msgs:[{a:'user',text:'PRIVATE_TASK',taskId:'previous',interrupted:true,relation:'new'},{a:'auto',text:'PRIVATE_PLAN',taskId:'previous',interrupted:true,provider:'nano'}]})
   send('Продолжай',{relation:'resume'})
   assert.doesNotMatch(last().prompt,/PRIVATE_/)
 })
 test('resume checks possible effects of an interrupted leader before enabling new writes',()=>{
   start();send(msg)
   w.receive({type:'phase',id:last().id,text:'Изменение файлов'})
   click('send')
   send('Продолжай',{relation:'resume'})
   assert.equal(last().permission,'read')
   assert.equal(data().previousAttempt.actionsStarted,true)
   assert.equal(data().previousAttempt.request,msg)
   assert.equal(run('chat.access'),'full')
 })
 test('first possible write is checkpointed before a manual stop or periodic save',()=>{
   start();send(msg)
   const startIndex=requests.length
   w.receive({type:'phase',id:last().id,text:'Изменение файлов'})
   w.receive({type:'phase',id:last().id,text:'Изменение файлов'})
   const saves=requests.slice(startIndex).filter(r=>r.action==='save')
   assert.equal(saves.length,1)
   const saved=structuredClone(saves[0].state)
   click('send')
   load(saved)
   send('Продолжай',{relation:'resume'})
   assert.equal(last().permission,'read')
   assert.equal(data().previousAttempt.actionsStarted,true)
 })
 test('a malformed decision after tools cannot lose the previous action marker',()=>{
   start();send(msg)
   w.receive({type:'phase',id:last().id,text:'Изменение файлов'})
   complete('broken')
   assert.equal(run('busy'),null)
   send('Продолжай',{relation:'resume'})
   assert.equal(last().permission,'read')
   assert.equal(data().previousAttempt.actionsStarted,true)
 })
 test('an explicit repeat can reuse a previous result but not loop in the same turn',()=>{
   start();send(msg)
   complete(plan([task('A',step,'work')]))
   complete('Готово')
   complete({action:'finish',review:'Проверено',answer:'Ответ',checks:[accept(1)]})
   send('Повтори ещё раз',{relation:'repeat',evidence:true})
   complete(plan([task('B',step,'work')]))
   assert.equal(data().assignment.task,step)
   complete('Добавлена ещё одна запись')
   complete(plan([task('C',step,'work')],[accept(2)]))
   assert.ok(!data().assignment)
 })
 test('permission and worker pin persist across a delayed recovery with original chat in background',()=>{
   start({modelLock:{provider:'codex',model:'worker',agentsOnly:true},access:'read'})
   send(msg);complete(plan([task('A',step)]));click('send')
   const source=run('chat')
   send('continue',null)
   const gate=intentCalls.at(-1)
   click('new')
   intent(null);complete({mode:'clarify',id:gate.id,rule:'keep'},gate.id)
   complete({resume:true,readOnly:false},intentCalls.at(-1).id)
   assert.deepEqual(data().models.map(m=>m.slice(0,2)),[['codex','worker']])
   assert.equal(last().permission,'read')
   assert.equal(last().model,'lead')
   assert.equal(run('chat.modelLock'),undefined)
   assert.equal(run('chat.msgs.length'),0)
   click('chat',source.id)
   assert.equal(run('busy.flow.resuming'),true)
 })
}
