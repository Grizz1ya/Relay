module.exports=({assert,run,requests,els,click,load,w,intent})=>{
 const jobs=()=>requests.filter(r=>r.action==='agent')
 const last=()=>jobs().at(-1)
 const data=()=>JSON.parse(last().prompt.split('Данные команды Relay:\n').at(-1))
 const send=value=>{
   const id=last().id
   w.receive({type:'message',id,text:typeof value==='string'?value:JSON.stringify(value)})
   w.receive({type:'done',id})
 }
 function start(history,text='Продолжай',relation='resume'){
   intent({relation,...(relation==='repeat'?{evidence:true}:{})})
   load({version:6,chats:[{...run('fresh()'),msgs:structuredClone(history),choice:{kind:'auto'},access:'full'}]})
   w.receive({type:'config',auth:'ChatGPT',cli:true,key:false})
   w.receive({type:'codexCatalog',rows:[{id:'gpt-6.3-astra'}]})
   els.question.value=text;click('send')
 }
 const audit='Проверь код обработки заявок, очередь задач, повторы запросов, лимиты сервиса, журнал ошибок и причины сбоев. Укажи файлы и строки.'
 const query='Сверь статистику с выгрузкой'
 const accepted='PARTIAL: аудит проверен по коду. '+ 'a'.repeat(13500)+' END_AUDIT'
 const blocked='BLOCKED: нет доступа к выгрузке'
 const check=(agent,pass)=>({agent,pass,reason:pass?'Код проверен':'Требуется выгрузка'})
 const task=(name,task,mode='read')=>({name,role:'Аналитик',task,mode})
 const plan=(tasks,checks=[])=>({action:'delegate',review:'Подтверди результат',tasks,checks})
 const old=[
   {a:'user',text:'Исследуй сбои',problem:'Б · '+blocked},
   {a:'auto',text:'PRIVATE_PLAN',provider:'codex',internal:true},
   {a:'a',name:'А',assignment:audit,text:accepted,partial:true,verdict:'Принято',reason:'Код проверен',permission:'read',provider:'nano',internal:true},
   {a:'b',name:'Б',assignment:query,text:'PRIVATE_LOG\n\n'+blocked,permission:'full',provider:'codex',internal:true},
   {a:'auto',provider:'codex',text:'',err:'Б · '+blocked,internal:true}
 ].map(m=>({...m,taskId:'old',interrupted:true}))
 start(old)
 const prior=data().previousAttempt
 assert.equal(prior.request,'Исследуй сбои')
 assert.equal(prior.steps?.length,2,'restore accepted and blocked work from the same interrupted run')
 assert.equal(prior.steps[0].report,accepted)
 assert.equal(prior.steps[0].status,'accepted')
 assert.equal(prior.steps[0].reason,'Код проверен')
 assert.equal(prior.steps[1].report,blocked)
 assert.doesNotMatch(last().prompt,/PRIVATE_/)
 assert.deepEqual(data().currentReports,[])
 const duplicate=task('Другой','Снова проверь код обработки заявок, повторы запросов, очередь задач, лимиты сервиса и причины сбоев, журнал ошибок. Покажи файлы и строки.')
 send(plan([duplicate,task('Б',query)]))
 assert.equal(run('chat.agents.length'),0)
 assert.deepEqual(data().previousAttempt,prior)
 assert.match(last().system,/уже принят/i)
 send(plan([task('Б',query)]))
 assert.equal(data().assignment.task,query)
 assert.doesNotMatch(last().prompt,/END_AUDIT/)
 send('Нужные числа')
 assert.equal(data().previousAttempt.steps[0].report,accepted)
 send({action:'finish',review:'Сверено',checks:[check(1,true)],answer:'Готово'})
 assert.equal(run('busy'),null)
 // The asynchronous reviewer must not reassign the finished audit either.
 start(old)
 send(plan([{...task('А',query),independent:true},task('Б','Сравни метрики за прошлый месяц')]))
 const [reader,other]=jobs().slice(-2)
 w.receive({type:'message',id:reader.id,text:'Числа из выгрузки'})
 w.receive({type:'done',id:reader.id})
 assert.equal(data().report.result,'Числа из выгрузки')
 const reviewCount=jobs().length
 send({action:'revise',task:audit,reason:'Проверь код'})
 assert.equal(jobs().length,reviewCount)
 w.receive({type:'message',id:other.id,text:'Метрики'})
 w.receive({type:'done',id:other.id})
 assert.equal(data().currentReports.length,2)
 click('send')
 // Repeated invalid proposals must not launch even one duplicate.
 start(old)
 send(plan([task('В',audit)]))
 const before=jobs().length
 send(plan([task('В',audit)]))
 assert.equal(jobs().length,before)
 assert.equal(run('busy'),null)
 assert.ok(!run('chat.msgs.at(-1).err'))
 start(old,'Продолжай, не повторяй сделанное')
 assert.equal(data().previousAttempt?.steps[0].report,accepted)
 send(plan([task('В',audit)]))
 assert.ok(!data().assignment)
 click('send')
 // Reports should only be shortened when their combined size requires it.
 const long=structuredClone(old)
 long[2].text=accepted+'y'.repeat(16000)
 long.splice(3,0,{...old[2],assignment:'Сверь расчёт',text:'Сверено'},{...old[2],assignment:'Проверь итог',text:'Вывод'})
 start(long)
 assert.equal(data().previousAttempt.steps[0].report.length,long[2].text.length)
 click('send')
 long[2].text='START'+ 'z'.repeat(97000)+'END'
 start(long)
 const limited=data().previousAttempt
 assert.equal(limited.steps.length,4)
 assert.ok(JSON.stringify(limited).length<100000)
 assert.match(limited.steps[0].report,/^START[^]*END$/)
 click('send')
 start(old,'Повтори аудит заново','repeat')
 send(plan([task('А',audit)]))
 assert.equal(data().assignment.task,audit)
 click('send')
 // Persist unstarted writes, reviews and multiple rounds across restarts.
 start([],'Проверь заявки и обнови документ','new')
 send(plan([task('А',audit)]))
 send(accepted)
 send(plan([task('Б',query),task('В','Обнови документ','work')],[check(1,true)]))
 send(blocked)
 assert.equal(data().deferred.length,1)
 send({action:'partial',review:'Не хватает данных',answer:'Дай выгрузку',checks:[check(2,false)]})
 const saved=()=>structuredClone(requests.filter(r=>r.action==='save').at(-1).state)
 const again=()=>{
   const state=saved()
   intent({relation:'resume'})
   load(state);els.question.value='Продолжай';click('send')
 }
 again()
 const steps=data().previousAttempt.steps
 assert.deepEqual(steps.map(s=>s.status),['accepted','partial','deferred'])
 assert.equal(steps[2].assignment,'Обнови документ')
 assert.equal(steps[2].mode,'work')
 assert.equal(steps[0].report,accepted)
 send(plan([{agent:1,role:'Аналитик',task:'Сопоставь вчерашние данные с новыми записями',mode:'read'}]))
 assert.match(data().assignment.task,/вчерашние/)
 send('Уточнение')
 send({action:'partial',review:'Ещё нужны данные',answer:'Дай вторую выгрузку',checks:[check(1,true)]})
 again()
 assert.equal(data().previousAttempt.request,'Проверь заявки и обнови документ')
 assert.equal(data().previousAttempt.steps.filter(s=>s.status==='accepted').length,2)
 send({action:'partial',review:'Учтены оба отчёта',answer:'Осталось получить данные',checks:[]})
 assert.equal(run('busy'),null)
 assert.ok(!run('chat.msgs.at(-1).err'))
 // A completed reader survives a stop. A writing agent's unfinished
 // stream must not be used as evidence, and no work starts on reload.
 start([],'Проверь код и обнови документ','new')
 send(plan([task('А',audit),task('Б','Исправь заголовок','work')]))
 send('Проверено целиком')
 const writing=last()
 w.receive({type:'phase',id:writing.id,text:'Изменение файлов'})
 w.receive({type:'delta',id:writing.id,text:'UNFINISHED_WRITE'})
 click('send')
 assert.equal(run('busy'),null)
 const n=jobs().length
 again()
 assert.equal(jobs().length,n+1)
 const stopped=data().previousAttempt.steps
 assert.deepEqual(stopped.map(s=>s.status),['reported','interrupted'])
 assert.equal(stopped[1].actionsStarted,true)
 assert.doesNotMatch(last().prompt,/UNFINISHED_WRITE/)
 send(plan([task('А',audit)]))
 assert.ok(!data().assignment)
 click('send')
 assert.equal(run("sameAssignment('Проанализируй только файл a.js','Проанализируй только файл b.js')"),false)
 console.log('PASS: resume progress, accepted partial audit, duplicate plans, explicit repeat, unfinished assignments and cumulative reports.')
}
