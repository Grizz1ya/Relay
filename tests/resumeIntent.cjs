module.exports=({assert,run,requests,els,click,load,w,intent,intentCalls})=>{
 const model='lead', lock={provider:'codex',model:'astra',agentsOnly:true}
 const history=[
   {a:'user',text:'PRIVATE_TASK',taskId:'old',interrupted:true,relation:'new'},
   {a:'worker',name:'A',assignment:'PRIVATE_ASSIGNMENT',provider:'codex',text:'PRIVATE_REPORT',taskId:'old',reportStatus:'partial',partial:true,internal:true,interrupted:true},
   {a:'auto',text:'PRIVATE_PLAN',taskId:'old',provider:'nano',model,internal:true,interrupted:true,err:'Invalid review'},
   {a:'user',text:'PRIVATE_RETRY',taskId:'retry',controlOnly:true},
   {a:'auto',text:'PRIVATE_CLARIFICATION',taskId:'retry',provider:'nano',model,controlOnly:true}
 ]
 const reset=(overrides={})=>{
   const chat={...run('fresh()'),access:'full',choice:{kind:'model',provider:'nano',model},modelLock:{...lock},msgs:structuredClone(history),...overrides}
   load({version:6,chats:[chat]})
   w.receive({type:'config',auth:'ChatGPT',cli:true,key:true})
   w.receive({type:'codexCatalog',rows:[{id:'astra'}]})
   w.receive({type:'catalog',rows:[{id:model,tools:true,input:1,output:1}]})
 }
 const start=(text='я разрешаю тебе все, продолжай')=>{
   intent(null);els.question.value=text;click('send')
   return intentCalls.at(-1)
 }
 const reply=(call,decision,cost)=>{
   if(cost!=null)w.receive({id:call.id,type:'meter',data:{usd:cost}})
   w.receive({id:call.id,type:'message',text:typeof decision==='string'?decision:JSON.stringify(decision)})
   intent(null)
   w.receive({id:call.id,type:'done'})
   intent({})
 }
 const input=call=>JSON.parse(call.messages[1].content)
 const tasks=()=>requests.filter(m=>['agent','plain'].includes(m.action))
 const checkResume=(inspection=false)=>{
   assert.equal(run('busy?.flow.resuming'),true)
   const task=tasks().at(-1)
   assert.equal(task.model,model)
   assert.equal(task.permission,'full')
   assert.equal(task.inspection,inspection)
   assert.ok(!task.computerUse)
   const payload=JSON.parse(task.prompt.split('Данные команды Relay:\n').at(-1))
   assert.equal(payload.previousAttempt.request,'PRIVATE_TASK')
   assert.equal(payload.previousAttempt.steps[0].report,'PRIVATE_REPORT')
   assert.deepEqual(payload.models.map(r=>r.slice(0,2)),[['codex','astra']])
   assert.doesNotMatch(task.prompt,/PRIVATE_RETRY|PRIVATE_CLARIFICATION|PRIVATE_PLAN/)
 }
 reset()
 const first=start()
 assert.equal(input(first).previousInterrupted,true)
 reply(first,{id:first.id,relation:'resume',mode:'task',rule:'keep',readOnly:false,provider:'codex',model:'astra',skills:['code','bad-tag']})
 checkResume()
 assert.equal(run('busy.flow.intent.skills.join()'),'code')
 click('send')
 console.log('PASS: existing interruption, echoed worker pin and optional metadata cannot block a clear resume.')
 for(const [access,message] of [['full','я разрешаю тебе все, продолжай'],['read','Je t’autorise, tu peux continuer.'],['full','go ahed']]){
   reset({access})
   const gate=start(message)
   assert.equal(input(gate).access,'full')
   const count=tasks().length
   reply(gate,{id:gate.id,mode:'clarify',rule:'keep',relation:'followup',readOnly:false},0.002)
   const retry=intentCalls.at(-1)
   assert.notEqual(retry.id,gate.id)
   assert.equal(retry.model,gate.model)
   assert.equal(input(retry).message,message)
   assert.equal(tasks().length,count)
   assert.doesNotMatch(JSON.stringify(retry),/PRIVATE_/)
   reply(retry,{resume:true,readOnly:false},0.003)
   checkResume()
   assert.equal(run('busy.flow.spent'),0.005)
   assert.equal(tasks().length,count+1)
   click('send')
 }
 console.log('PASS: narrow semantic retry, real permission ceiling, prior progress and cumulative cost.')
 for(const decision of [{resume:false,readOnly:false},{resume:true,mode:'computer',readOnly:false},{resume:true,rule:'clear',readOnly:false},'broken']){
   reset()
   const count=tasks().length,attempts=intentCalls.length
   const gate=start('Explain what happened, do not continue')
   reply(gate,{id:gate.id,rule:'keep',mode:'clarify'})
   reply(intentCalls.at(-1),decision)
   assert.equal(intentCalls.length,attempts+2)
   assert.equal(run('busy'),null)
   assert.equal(run('chat.modelLock.model'),'astra')
   assert.equal(tasks().length,count)
   assert.doesNotMatch(run('chat.msgs.at(-1).text'),/модел/i)
 }
 reset()
 const unsure=start('Please do it')
 reply(unsure,{mode:'clarify',rule:'keep',id:unsure.id})
 const question='Which part of the task should I continue?'
 reply(intentCalls.at(-1),{resume:false,readOnly:true,question})
 assert.equal(run('chat.msgs.at(-1).text'),question)
 assert.ok(run('chat.msgs.at(-1).modelQuestion'))
 assert.match(els.feed.innerHTML,/Relay<span class="modelLabel">Служебное сообщение/)
 reset()
 const downgraded=start('Continue with inspection only')
 reply(downgraded,{id:downgraded.id,mode:'clarify',rule:'keep',readOnly:true})
 reply(intentCalls.at(-1),{resume:true,readOnly:false})
 checkResume(true)
 click('send')
 reset()
 const n=tasks().length,gate=start()
 reply(gate,{id:gate.id,mode:'clarify',rule:'keep',readOnly:true})
 const retry=intentCalls.at(-1)
 click('send')
 reply(retry,{resume:true,readOnly:false})
 assert.equal(tasks().length,n)
 assert.equal(run('busy'),null)
 reset({teamSettings:{budget:0.01}})
 const paid=start()
 reply(paid,{id:paid.id,mode:'clarify',rule:'keep'},0.0099)
 assert.equal(intentCalls.at(-1).id,paid.id)
 assert.equal(run('busy'),null)
 assert.match(run('chat.msgs.at(-1).text'),/бюджет/i)
 console.log('PASS: no automatic resume on ambiguity, unexpected controls, cancellation or exhausted budget.')
}
