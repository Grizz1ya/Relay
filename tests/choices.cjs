module.exports=({assert,run,requests,els,click,load,w})=>{
 const config={type:'config',key:true,cli:true,auth:'ChatGPT'}
 load({chats:[]})
 w.receive(config)
 assert.equal(run('chat.agents.length'),0)
 assert.match(els.mode.innerHTML,/Авто/)
 const old=run('agent()')
 const other={...old,id:'own',name:'Координатор',prompt:'private'}
 const before={...run('fresh()'),target:old.id,agents:[old],draft:'Сохранить'}
 delete before.choice
 load({version:6,chats:[before,{...before,id:'different',agents:[other],target:'own'}]})
 assert.equal(run('chat.agents.length'),0)
 assert.equal(els.question.value,'Сохранить')
 const restore=()=>load(structuredClone(requests.findLast(x=>x.action==='save').state))
 click('chat','different')
 assert.equal(run('selected().prompt'),'private')
 click('new')
 const id=run('chat.id')
 w.receive({type:'catalog',rows:[{id:'acme/shared',name:'Nebula',tools:true}]})
 w.receive({type:'codexCatalog',rows:[{id:'acme/shared',name:'Nebula Pro'}]})
 click('mode')
 els.choiceSearch.value='nebula';els.choiceSearch.oninput()
 assert.match(els.choices.innerHTML,/NanoGPT/)
 assert.match(els.choices.innerHTML,/ChatGPT/)
 assert.doesNotMatch(els.choices.innerHTML,/Kimi/)
 click('useModel','codex:acme/shared')
 restore()
 assert.equal(run('chat.id'),id)
 assert.equal(run('chat.agents.length'),0)
 assert.equal(run('selected().model'),'acme/shared')
 assert.equal(run('selected().provider'),'codex')
 els.question.value='простой запрос';click('send')
 assert.equal(requests.at(-1).model,'acme/shared')
 assert.match(requests.at(-1).system,/delegate/)
 assert.doesNotMatch(requests.at(-1).system,/private/)
 assert.equal(run('!!busy.runs'),true)
 click('send')
 const safari='В Safari открыта страница. Можешь там найти настройки и потыкать вкладки?'
 els.question.value=safari
 run('resize()')
 assert.equal(els.computerNotice.hidden,true)
 click('useModel','nano:acme/shared')
 assert.equal(els.computerNotice.hidden,false)
 for(const text of [
   'Открой google.com в новой вкладке Safari',
   'В Safari на этом маке открой google.com в одной новой вкладке и проверь, что появилось поле поиска. Оставь её открытой, другие вкладки не трогай. Без скриншотов.',
   'Не делегируй. Перейди на google.com в Сафари',
   'В Safari открыто бла бла бла ты можешь там найти. и потыкать бла бла бла',
   'Open Google in Safari','В открытой вкладке нажми «Войти»'
 ]){
   els.question.value=text;run('resize()')
   assert.equal(els.computerNotice.hidden,false,text)
 }
 for(const text of [
   'Как открыть Google в Safari?','Почини CSS для Safari','Не открывай Safari, просто объясни',
   'Расскажи, как в Safari найти настройки','Напиши скрипт, чтобы открыть Safari','Открой файл Safari.swift',
   'Не используй Computer Use. Найди сайт в Safari','Делегируй агенту проверку. В Safari открой Google',
   'Что такое Computer Use?','Проверь код на совместимость с Safari','Как мне найти вкладку?'
 ]){
   els.question.value=text;run('resize()')
   assert.equal(els.computerNotice.hidden,true,text)
 }
 const beforeComputer=requests.filter(r=>r.action==='agent').length
 els.question.value=safari
 click('send')
 const desktop=requests.at(-1)
 assert.equal(els.computerNotice.hidden,true)
 assert.equal(desktop.batch,undefined)
 assert.equal(desktop.folder,'')
 assert.equal(desktop.provider,'nano')
 assert.equal(desktop.model,'acme/shared')
 assert.equal(desktop.computerUse,true)
 assert.equal(desktop.permission,'read')
 assert.equal(run('!!busy.runs'),false)
 assert.equal(desktop.prompt,safari)
 assert.doesNotMatch(desktop.prompt,/простой запрос/)
 assert.doesNotMatch(desktop.system,/delegate/)
 w.receive({type:'error',id:desktop.id,failure:'tool_history',text:'missing_tool_call_reasoning'})
 assert.match(els.feed.innerHTML,/Повторного запуска не было/)
 assert.equal(requests.filter(r=>r.action==='agent').length,beforeComputer+1)
 assert.equal(run('busy'),null)
 els.question.value='проверка';click('send')
 assert.ok(!requests.at(-1).computerUse)
 assert.ok(!els.modal.open)
 assert.equal(requests.at(-1).action,'agent')
 assert.equal(requests.at(-1).provider,'nano')
 assert.equal(run('!!busy.runs'),true)
 click('send')
 click('useAuto')
 restore()
 assert.equal(run('chat.agents.length'),0)
 assert.equal(run('chat.choice.kind'),'auto')
 assert.ok(!/id="(subtitle|hint|connection)"/.test(require('node:fs').readFileSync('src/index.html','utf8')))
 console.log('PASS: clean chat, old defaults, custom agents, provider-aware search, persisted routes and delegation with a selected model.')
 // A manual selection is shared by new chats, not overwritten by navigation or agents.
 click('useModel','nano:acme/shared')
 click('chat','different')
 click('choose','own')
 restore()
 assert.equal(run('selected().prompt'),'private')
 click('new')
 assert.equal(run('chat.choice.kind'),'model')
 assert.equal(run('selected().provider'),'nano')
 assert.equal(run('selected().model'),'acme/shared')
 assert.equal(run('chat.agents.length'),0)
 assert.equal(run('chat.access'),'read')
 click('useModel','codex:acme/shared')
 click('chat',id)
 assert.equal(run('selected().provider'),'nano')
 const project='example'
 load({...structuredClone(requests.findLast(x=>x.action==='save').state),projects:[{id:project,name:'Example',folders:['/tmp/proj']}]})
 click('newIn',project)
 assert.equal(run('chat.projectId'),project)
 assert.equal(run('selected().provider'),'codex')
 assert.equal(run('selected().model'),'acme/shared')
 click('useAuto')
 click('chat',id)
 restore()
 click('newIn',project)
 assert.equal(run('chat.choice.kind'),'auto')
 assert.equal(run('chat.projectId'),project)
 // Restore a pre-update choice before provider catalogs are available.
 const previous={...run('fresh()'),choice:{kind:'model',provider:'nano',model:'custom/last:thinking'}}
 load({version:6,active:previous.id,chats:[previous]})
 click('new')
 assert.equal(run('selected().model'),'custom/last:thinking')
 const saved=requests.findLast(x=>x.action==='save').state
 load({...saved,chats:[]})
 assert.equal(run('selected().model'),'custom/last:thinking')
 load({chats:[],newChatChoice:{kind:'agent',id:'own'}})
 assert.equal(run('chat.choice.kind'),'auto')
 console.log('PASS: last model and provider across projects, restarts, chat switches, agent isolation and explicit Auto reset.')
}
