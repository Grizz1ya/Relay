module.exports=({assert,run,requests,els,click,load,w})=>{
 const config={type:'config',auth:'ChatGPT',cli:true,key:true}
 const nano=Array.from({length:600},(_,i)=>({id:'lab/model:'+i,tools:true,input:1,output:3,context:64000}))
 nano.push({id:'shared',tools:false,context:8192,input:1,output:2,description:'Creative writing and translation'})
 const codex=[{id:'gpt-6.3-astra',context:272000},{id:'shared',context:128000}]
 const latest=()=>requests.findLast(r=>['agent','plain'].includes(r.action))
 function send(value){
  const id=latest().id
  w.receive({type:'message',id,text:typeof value==='string'?value:JSON.stringify(value)})
  w.receive({type:'done',id})
 }
 function start(cfg=config,overrides={}){
  load({chats:[{...run('fresh()'),choice:{kind:'auto'},...overrides}]})
  w.receive(cfg)
  w.receive({type:'codexCatalog',rows:codex})
  w.receive({type:'catalog',rows:nano})
  run("chat.msgs.push({a:'user',text:'EARLIER'})")
  els.question.value='Проверь код и переведи текст';click('send')
  return latest()
 }
 const lead=start()
 assert.equal(lead.provider,'codex')
 assert.equal(lead.model,'gpt-6.3-astra')
 assert.match(lead.prompt,/lab\/model:599/)
 assert.match(lead.prompt,/8192/)
 assert.match(lead.prompt,/translation/)
 assert.doesNotMatch(lead.system,/lab\/model/)
 const first={name:'Лев',role:'Аналитик',task:'Анализ кода',provider:'nano',model:'lab/model:599',why:'Поддержка инструментов'}
 const second={name:'Лиза',role:'Ревьюер',task:'Аудит',provider:'codex',model:'shared',why:'Длинный контекст'}
 const plan={action:'delegate',review:'Проверка',tasks:[first,second]}
 send(plan)
 const [a,b]=requests.filter(r=>r.action==='agent').slice(-2)
 assert.equal(a.provider,'nano');assert.equal(a.model,first.model)
 assert.equal(b.provider,'codex');assert.equal(b.model,'shared')
 assert.equal(a.batch,b.batch)
 assert.doesNotMatch(a.prompt,/EARLIER|lab\/model:598/)
 assert.match(els.feed.innerHTML,/NanoGPT/)
 w.receive({id:a.id,type:'message',text:'nano report'});w.receive({id:a.id,type:'done'})
 send('codex report')
 assert.match(latest().prompt,/nano report/)
 assert.match(latest().prompt,/codex report/)
 send({...plan,checks:[1,2].map(agent=>({agent,pass:true,reason:'OK'})),tasks:[
  {agent:1,provider:'nano',model:'shared',specialty:'translation',mode:'text',task:'Переведи текст',why:'Перевод'}]})
 const plain=latest()
 assert.equal(plain.action,'plain')
 assert.equal(plain.folder,undefined)
 assert.doesNotMatch(JSON.stringify(plain.messages),/codex report/)
 assert.equal(run('chat.agents[0].model'),first.model)
 assert.equal(run('chat.agents[2].role'),'Переводчик')
 assert.match(plain.messages[0].content,/перевод по оригиналу/)
 send('перевод')
 send({action:'finish',review:'OK',answer:'Готово',checks:[{agent:3,pass:true,reason:'OK'}]})
 assert.equal(run('chat.msgs.at(-1).text'),'Готово')
 assert.equal(run('busy'),null)
 for(const bad of [{model:'missing'},{model:'shared',mode:'work'},{model:'shared',mode:'read'}]){
  start()
  send({...plan,tasks:[second,{...first,...bad}]})
  assert.equal(run('chat.agents.length'),0)
  if(run('busy')){assert.equal(latest().model,lead.model);click('send')}
 }
 assert.doesNotMatch(start({...config,key:false}).prompt,/lab\/model:599/)
 click('send')
 assert.equal(start({...config,auth:''}).provider,'nano')
 click('send')
 // Don't silently route private agent instructions to another service.
 const privateAgent={name:'Марк',role:'Задачи',prompt:'PERSONAL_PROMPT',id:'manual',provider:'codex',model:'shared'}
 start(config,{agents:[privateAgent]})
 send({...plan,tasks:[{agent:1,provider:'nano',model:first.model,task:'Ревью'}]})
 assert.equal(latest().provider,'codex')
 assert.match(latest().system,/сохрани сервис/)
 assert.doesNotMatch(latest().prompt,/PERSONAL_PROMPT/)
 send({...plan,tasks:[{agent:1,provider:'codex',model:'gpt-6.3-astra',task:'Ревью'}]})
 assert.match(latest().system,/PERSONAL_PROMPT/)
 assert.equal(run('chat.agents[0].model'),'shared')
 click('send')
 // One assignment fits the estimated threshold but two together do not.
 nano.at(-2).output=6
 start(config,{teamSettings:{budget:0.01}})
 send({...plan,tasks:[first,{...first,name:'Тим'}]})
 assert.equal(run('chat.agents.length'),0)
 assert.match(latest().system,/Общая оценка/)
 send({...plan,tasks:[first,second]})
 assert.equal(run('chat.agents.length'),2)
 click('send')
 const original=start(config,{choice:{kind:'model',provider:'nano',model:first.model}})
 assert.equal(original.model,first.model)
 send({...plan,tasks:[second]})
 assert.equal(latest().provider,'codex')
 click('send')
 // Small-context leaders should still be able to delegate from the full local catalog.
 nano.at(-2).description='Data engineering and coding'
 const small=start(config,{choice:{kind:'model',provider:'nano',model:'shared'}})
 assert.equal(small.action,'plain')
 assert.doesNotMatch(JSON.stringify(small.messages),/lab\/model:599/)
 send({...plan,tasks:[{name:'Лев',role:'Разработчик',task:'Проверить код',skills:['code','analysis'],specialty:'developer',mode:'read'}]})
 assert.equal(latest().model,first.model)
 click('send')
 const count=requests.filter(r=>r.action==='agent').length
 start({...config,auth:'',codexPending:true,catalogLoading:true})
 w.receive({...config,catalogLoading:true})
 assert.equal(requests.filter(r=>r.action==='agent').length,count)
 w.receive(config)
 assert.equal(latest().model,'gpt-6.3-astra')
 assert.match(latest().prompt,/lab\/model:599/)
 click('send')
 console.log('PASS: full catalog, ChatGPT default, mixed assignments, text-only routing, isolation, validation and offline providers.')
}
