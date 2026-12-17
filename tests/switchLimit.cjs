module.exports=({assert,run,requests,els,click,load,w})=>{
 const latest=()=>requests.findLast(r=>r.action==='agent')
 const start=()=>{
   els.question.value='Сравни результаты';click('send')
   return latest()
 }
 const send=(job,value)=>{
   w.receive({type:'message',id:job.id,text:typeof value==='string'?value:JSON.stringify(value)})
   w.receive({type:'done',id:job.id})
 }
 const saved=()=>structuredClone(requests.findLast(r=>r.action==='save').state)
 function setLimit(n){
   click('settings');click('general')
   els.switchLimit.value=String(n)
   els.switchLimit.oninput()
   click('close')
 }
 const catalog=Array.from({length:7},(_,i)=>({id:'m'+i,tools:true}))
 load({version:6,chats:[]})
 w.receive({type:'config',auth:'ChatGPT',cli:true,key:true})
 w.receive({type:'catalog',rows:catalog})
 w.receive({type:'codexCatalog',rows:catalog})
 click('settings')
 assert.match(els.inside.innerHTML,/Главное/)
 click('general')
 assert.equal(run('modelSwitchLimit'),3)
 click('close')
 setLimit(1)
 const state=saved()
 assert.equal(state.modelSwitchLimit,1)
 setLimit(4)
 load(state);click('new')
 assert.equal(saved().modelSwitchLimit,1)
 // Changing the global value while a leader is running affects the next task only.
 const initial=start()
 setLimit(0)
 send(initial,'REFUSED')
 assert.notEqual(latest().id,initial.id)
 send(latest(),'REFUSED')
 assert.equal(run('busy'),null)
 const disabled=start()
 w.receive({type:'error',failure:'incomplete',text:'Пустой ответ',id:disabled.id})
 assert.equal(latest().id,disabled.id)
 assert.equal(run('busy'),null)
 load(saved())
 assert.equal(run('modelSwitchLimit'),0)
 // The limit counts replacements, not the initial attempt, and is separate per worker.
 setLimit(4)
 const work=provider=>({name:provider,role:'Аналитик',task:'Сверь выводы',provider,model:'m0'})
 send(start(),{action:'delegate',review:'Сверить',tasks:[work('nano'),work('codex')]})
 const [nano,codex]=requests.filter(r=>r.action==='agent').slice(-2)
 for(const first of [nano,codex]){
   let attempt=first
   for(let i=0;i<4;i++){
     send(attempt,'REFUSED')
     assert.notEqual(latest().id,attempt.id)
     assert.equal(latest().provider,first.provider)
     attempt=latest()
   }
   send(attempt,'REFUSED')
   if(first===nano)assert.equal(latest().id,attempt.id)
 }
 const reports=JSON.parse(latest().prompt.split('Данные команды Relay:\n').at(-1)).currentReports
 assert.deepEqual(reports.map(r=>r.attempted.length),[5,5])
 assert.ok(reports.every(r=>r.reason.includes('4')))
 click('send')
 for(const invalid of [-1,0.5,'5',null]){
   load({version:6,chats:[],modelSwitchLimit:invalid})
   assert.equal(run('modelSwitchLimit'),3)
 }
 console.log('PASS: global switch limit, persistence, zero, in-flight isolation, independent workers and both providers.')
}
