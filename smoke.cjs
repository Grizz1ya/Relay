const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict');
const els={},requests=[],handlers={},listeners={};
const doc={querySelectorAll:()=>[],getElementById(id){return els[id]??={value:'',classList:{add(){},remove(){},toggle(){}},style:{},setAttribute(){},addEventListener(ev,fn){listeners[id+ev]=fn},getBoundingClientRect(){return {top:10,left:10,bottom:400,right:500}},appendChild(){},focus(){},select(){},showModal(){this.open=true},close(){this.open=false},insertAdjacentHTML(){}}},addEventListener(ev,fn){handlers[ev]=fn}};
doc.body=doc.getElementById('b');
// Simulate the leader at the same native bridge as the other model calls.
// Tests specify the decision, never infer it by parsing the input.
const intentCalls=[]
let nextIntent={}
const intent=decision=>{nextIntent=decision}
function postMessage(o){
 if(!o.intent){requests.push(structuredClone(o));return}
 intentCalls.push(structuredClone(o))
 const reply=nextIntent;nextIntent={}
 if(reply===null)return
 const input=JSON.parse(o.prompt||o.messages[1].content)
 const result={id:o.id,relation:'new',mode:'task',rule:'keep',readOnly:false,skills:[],complex:false,sensitive:false,...reply}
 if(result.evidence===true)result.evidence=input.message
 w.receive({type:'message',id:o.id,text:JSON.stringify(result)})
 w.receive({type:'done',id:o.id})
}
const w={webkit:{messageHandlers:{relay:{postMessage}}}};
const context=vm.createContext({structuredClone,document:doc,window:w,crypto,innerWidth:1280,Blob,clearTimeout,setTimeout:f=>setTimeout(f,1)});
const run=code=>vm.runInContext(code,context);
for(const file of ['vendor/markdown-it','roles','projects','permissions','runner','routing','intent','reviews','continuation','orchestrator','conversation','choices','chat'])run(fs.readFileSync('src/'+file+'.js','utf8'));
const reply=(type,text)=>w.receive({id:run("busy.runs?[...busy.runs.keys()][0]:busy.id"),type,text});
const direct=()=>run('confirmQueue([selected()],$("question").value,$("question").value)');
const click=(act,id,i)=>handlers.click({target:{closest(){return {dataset:{act,id,i}}}}});
const load=state=>w.receive({type:'load',state});
require('./tests/intents.cjs')({assert,run,requests,els,click,load,w,intent,intentCalls})
require('./tests/choices.cjs')({assert,run,requests,els,click,load,w,intent,intentCalls})
load({chats:[]})
w.receive({type:'config',key:true,cli:true,auth:'ChatGPT'})
click('newProject')
w.receive({type:'folders',paths:['/tmp/skupka','/tmp/other','/tmp/skupka']})
assert.equal(els.pname.value,'skupka')
click('saveProject')
const id=run('chat.id'),project=run('chat.projectId')
assert.equal(run('roots().length'),2)
assert.ok(project)
const values=obj=>Object.entries(obj).forEach(([k,v])=>doc.getElementById(k).value=v)
values({provider:'nano',preset:''})
click('add')
values({aname:'Архитектор',role:'План',provider:'nano',model:'test/custom',preset:'',prompt:'private one'})
click('saveAgent')
click('add')
values({preset:'developer'})
els.preset.onchange()
assert.equal(els.role.value,'Разработчик')
assert.match(els.prompt.value,/архитектуры/)
values({preset:'analysis'})
els.preset.onchange()
assert.equal(els.purpose.hidden,true)
els.prompt.value='CUSTOM';assert.equal(els.preset.value,'analysis')
assert.doesNotMatch(els.inside.innerHTML,/Когда работает|Доступ к проекту/)
assert.equal(els.role.value,'Аналитик')
values({preset:'',presetName:'Инженер'})
els.preset.onchange();assert.equal(els.purpose.hidden,false);els.customRole.checked=true
values({aname:'Исполнитель',role:'Правки',provider:'codex',model:'gpt-6.3-astra',prompt:'private two'})
click('saveAgent')
els.customRole.checked=false
assert.equal(run('chat.presets.length'),1)
assert.equal(run('chat.agents.length'),2)
click('newIn',project)
assert.equal(run('chat.agents.length'),0)
assert.equal(run('chat.presets.length'),0)
assert.equal(run('roots()[0]'),'/tmp/skupka')
const sibling=run('chat.id')
click('chat',id)
assert.equal(run('chat.presets[0].name'),'Инженер')
const other=run('chat.agents[1].id')
click('new')
assert.equal(run('chat.agents.length'),0)
assert.equal(run('roots()[0]||""'),'')
assert.equal(run('selected().prompt'),'')
click('chat',id)
click('permission','ask')
const snap=requests.at(-1).state
load(snap)
assert.equal(run('chat.id'),id)
assert.equal(run('accessFor()'),'ask')
assert.equal(run('roots()[0]||""'),'/tmp/skupka')
w.receive({type:'files',files:[{name:'a.txt',text:'JUST_THIS_ATTACHMENT'}]})
els.question.value='Проверь код'
run('confirmQueue(chat.agents.slice(),$("question").value,$("question").value)')
assert.equal(run('tab'),'taskConfirm')
assert.equal(run('busy'),null)
click('approveTask','project')
assert.equal(requests.at(-1).model,'test/custom')
assert.equal(requests.at(-1).action,'agent')
assert.equal(requests.at(-1).provider,'nano')
assert.equal(requests.at(-1).folder,'/tmp/skupka')
assert.deepEqual(requests.at(-1).additional,['/tmp/other'])
assert.equal(requests.at(-1).permission,'project')
assert.match(requests.at(-1).system,/private one/)
assert.match(requests.at(-1).prompt,/JUST_THIS_ATTACHMENT/)
reply('delta','<img src=x>Отчёт')
w.receive({type:'meter',id:run('busy.id'),data:{usd:0.005,input:111,output:12}})
reply('done')
assert.equal(requests.at(-1).action,'agent')
assert.equal(requests.at(-1).provider,'codex')
assert.equal(requests.at(-1).permission,'project')
assert.equal(requests.at(-1).folder,'/tmp/skupka')
assert.deepEqual(requests.at(-1).additional,['/tmp/other'])
assert.match(requests.at(-1).system,/private two/)
assert.match(requests.at(-1).prompt,/Отчёт/)
assert.doesNotMatch(JSON.stringify(requests.at(-1)),/JUST_THIS_ATTACHMENT|private one/)
assert.ok(!els.feed.innerHTML.includes('<img src=x>'))
reply('log','ls');reply('message','Проверил')
w.receive({type:'meter',id:run('busy.id'),data:{input:400,output:33}})
reply('done')
assert.ok(els.events.innerHTML.includes('ls'))
assert.ok(els.feed.innerHTML.includes('Проверил'))
click('stats');assert.match(els.inside.innerHTML,/0.005/)
w.receive({type:'billing',totals:{requests:3,netCostUsd:5.2},from:'a',to:'b'})
click('scope','key');assert.match(els.inside.innerHTML,/5.20/)
click('close')
click('choose',other)
assert.equal(run('selected().id'),other)
assert.match(els.mode.innerHTML,/Исполнитель/)
const starred=requests.at(-1).state
load(starred);assert.equal(run('selected().id'),other)
assert.ok(!JSON.stringify(starred).includes('"stage"'))
els.question.value='привет';click('send')
assert.equal(run('tab'),'taskConfirm')
const event=(n)=>({target:els.modal,clientX:n,clientY:n,stopPropagation(){},preventDefault(){}})
listeners.modalpointerdown(event(15));listeners.modalclick(event(15));assert.equal(els.modal.open,true)
listeners.modalpointerdown(event(20));listeners.modalclick(event(2));assert.equal(els.modal.open,true)
listeners.modalpointerdown(event(2));listeners.modalclick(event(2));assert.equal(els.modal.open,false)
listeners.modalclose()
assert.equal(run('busy'),null)
assert.equal(els.question.value,'привет')
click('send');click('approveTask','read')
assert.equal(requests.at(-1).action,'agent')
assert.equal(requests.at(-1).provider,'codex')
assert.equal(requests.at(-1).permission,'read')
click('send');assert.equal(run('busy'),null)
click('permission','project');els.question.value='Тест';click('send')
assert.equal(requests.at(-1).permission,'project');assert.equal(run('busy.flow.permission'),'project');click('send')
click('permission','full')
assert.equal(run('accessFor()'),'project')
click('close');listeners.modalclose()
assert.equal(run('accessFor()'),'project')
click('permission','full');click('grant')
assert.equal(run('accessFor()'),'full')
els.question.value='test';click('send')
assert.equal(requests.at(-1).permission,'full');assert.equal(run('busy.flow.permission'),'full')
click('send')
assert.equal(requests.at(-1).state.chats[0].access,'full')
click('chat',sibling);assert.equal(run('accessFor()'),'read')
click('chat',id);assert.equal(run('selected().id'),other)
click('editProject',project)
run("projectAction('primaryRoot',null,1)")
els.pname.value='Репозиторий'
click('saveProject')
assert.equal(run('accessFor()'),'full')
click('chat',sibling)
assert.equal(run('roots()[0]'),'/tmp/other')
click('scope','project')
assert.match(els.inside.innerHTML,/0.005/)
click('close')
click('dropProject',project)
assert.equal(run('projects.length'),0)
assert.equal(run('roots().length'),0)
assert.equal(run('chats.some(c=>c.id===chat.id)'),true)
load({chats:[{id:'prev',msgs:[{a:'kimi',text:'abc'}],title:'Старый',mode:'team',log:[]}]})
assert.equal(run('chat.agents.length'),3)
assert.equal(run('chat.msgs[0].name'),'Kimi')
console.log('PASS: migration, agent editor, switching chat, session restore, prompts, model IDs, permissions, routing, stats, cancellation.')
const old=run('fresh()')
load({chats:[{...old,folder:'/tmp/front'},{...old,id:'two',folder:'/tmp/front'},{...old,id:'three',folder:'/data/front'}]})
assert.equal(run('projects.length'),2)
assert.equal(run('chats[0].projectId===chats[1].projectId'),true)
assert.equal(run('projects[1].name'),'front 2')
console.log('PASS: role templates, per-chat custom presets, multiple folders, main folder, shared project chats, v2 import, project statistics.')
const withAgent=(project='')=>{
 const c=run('fresh()'),a=run('agent("Alex","Аналитик")')
 c.projectId=project;c.agents=[a];c.choice={kind:'agent',id:a.id}
 return c
}
const legacy=withAgent();delete legacy.choice
legacy.agents.push({...legacy.agents[0],id:'legacy',stage:'main',write:true})
legacy.target='';delete legacy.access
load({chats:[legacy]})
assert.equal(run('selected().id'),'legacy')
assert.equal(run('accessFor()'),'ask')
assert.equal(run('chat.agents.some(a=>"stage" in a || "write" in a)'),false)
console.log('PASS: selected agent, custom purpose, access modes, pending cancellation, chat isolation, modal backdrop, v3 migration.')
const agentChat=withAgent()
agentChat.projectId='demo-id'
agentChat.access='project'
agentChat.agents[0].model='test/regular:thinking'
const state={chats:[agentChat],projects:[{id:'demo-id',name:'test',folders:['/tmp/test','/tmp/test2']}]}
load(structuredClone(state))
assert.equal(run('accessFor()'),'ask')
load({...structuredClone(state),version:5})
assert.equal(run('accessFor()'),'project')
w.receive({type:'catalog',rows:[{id:'test/regular:thinking',tools:true,name:'Regular',input:3,output:12,cache:1}]})
els.question.value='Измени файл'
direct()
assert.ok(!els.modal.open)
assert.equal(requests.at(-1).action,'agent')
assert.equal(requests.at(-1).provider,'nano')
assert.equal(requests.at(-1).permission,'project')
assert.equal(requests.at(-1).model,'test/regular:thinking')
assert.deepEqual(requests.at(-1).additional,['/tmp/test2'])
reply('log','Изменены файлы · test.py')
w.receive({type:'log',id:run('busy.id'),text:'Выход 0 · тест',preview:'<secret-output>'})
assert.match(els.events.innerHTML,/Показать вывод/)
run('save()')
assert.doesNotMatch(JSON.stringify(requests.at(-1)),/secret-output/)
reply('message','готово')
w.receive({type:'meter',id:run('busy.id'),data:{input:120,output:10,cached:40}})
reply('done')
assert.equal(run('ledger.at(-1).usd'),0.0004)
assert.match(els.feed.innerHTML,/≈ \$0\.0004/)
assert.match(els.events.innerHTML,/test\.py/)
for(const mode of ['read','ask','project','full']){
 click('permission',mode)
 if(mode==='full')click('grant')
 els.question.value='probe';click('send')
 if(mode==='ask'){
   assert.equal(run('busy'),null)
   assert.match(els.inside.innerHTML,/Разрешения на эту задачу/)
   assert.doesNotMatch(els.inside.innerHTML,/rememberNano|Разрешить инструменты/)
   click('approveTask','full');assert.equal(run('busy'),null)
   click('approveTask','read')
 }
 assert.equal(requests.at(-1).action,'agent')
 assert.equal(requests.at(-1).permission,mode==='ask'?'read':mode)
 assert.equal(run('busy.flow.permission'),mode==='ask'?'read':mode)
 click('send');assert.equal(run('busy'),null)
}
const persisted=requests.at(-1).state
load(persisted)
assert.equal(run('accessFor()'),'full')
els.question.value='probe';click('send')
assert.equal(requests.at(-1).permission,'full');assert.equal(run('busy.flow.permission'),'full')
click('send')
w.receive({type:'config',key:true,auth:'ChatGPT',cli:false})
els.question.value='probe';click('send')
assert.match(els.inside.innerHTML,/Codex CLI не найден/)
click('approveTask','plain')
assert.equal(requests.at(-1).action,'plain')
assert.equal(requests.at(-1).folder,undefined)
assert.equal(requests.at(-1).permission,undefined)
reply('message',JSON.stringify({action:'answer',review:'OK',answer:'ответ'}));reply('done')
w.receive({type:'config',key:true,auth:'ChatGPT',cli:true})
w.receive({type:'catalog',rows:[{id:'test/regular:thinking',name:'Regular',tools:false}]})
els.question.value='Тест';click('send')
assert.equal(els.modal.open,false)
assert.equal(requests.at(-1).action,'plain')
assert.match(requests.at(-1).messages[0].content,/delegate/)
click('send')
console.log('PASS: direct NanoGPT tools, chat permissions, billing estimate, unsupported model, explicit text-only turn, v4 migration.')
const shared=[]
const recovered=withAgent()
recovered.agents.push({...recovered.agents[0],id:'two',name:'Two',prompt:'private'})
recovered.msgs=shared
recovered.log=shared
recovered.presets=shared
load({version:5,chats:[recovered],ledger:shared,projects:shared})
els.question.value='neutral fixture';click('send')
assert.equal(requests.at(-1).action,'agent')
assert.equal(run('chat.msgs.length'),2)
assert.equal(run('chat.log.length'),1)
assert.equal(run('ledger.length'),0)
assert.equal(run('chat.presets.length'),0)
assert.equal(run('projects.length'),0)
click('new')
assert.equal(run('busy'),null)
assert.notEqual(run('chat.id'),recovered.id)
assert.equal(run('jobs.size'),1)
assert.equal(run('chat.msgs.length'),0)
assert.equal(run('chats[1].agents[1].prompt'),'private')
click('chat',recovered.id)
assert.ok(run('busy'))
handlers.keydown({metaKey:true,code:'KeyN',preventDefault(){}})
assert.equal(run('busy'),null)
click('chat',recovered.id);click('send')
assert.equal(run('busy'),null)
assert.ok(run('chat.msgs[1].err'))
const mixed=[{a:'user',text:'not for next request',files:[]},{a:recovered.agents[0].id,model:'fixture',name:'one',provider:'nano',pending:true,text:''},{text:'record',time:'10:00'}]
const restored={...recovered,msgs:mixed,log:mixed,presets:mixed}
let before=requests.length
load({version:5,chats:[restored],ledger:mixed,projects:[]})
assert.ok(!requests.slice(before).some(r=>['agent','plain'].includes(r.action)))
assert.equal(run('chat.msgs.length'),2)
assert.ok(run('chat.msgs[1].err'))
assert.equal(run('chat.log.length'),1)
assert.equal(run('ledger.length'),0)
assert.equal(run('chat.presets.length'),0)
assert.doesNotMatch(els.feed.innerHTML+els.events.innerHTML,/undefined/)
assert.equal(run('chat.agents.length'),2)
click('new');assert.notEqual(run('chat.id'),recovered.id)
click('chat',recovered.id)
assert.equal(run('chat.agents[1].prompt'),'private')
console.log('PASS: shared WebKit arrays, damaged history, pending recovery, new chat, background navigation.')
// A synchronous failure before dispatch must release the UI without retries.
click('new')
els.question.value='neutral fixture'
let transport=w.webkit.messageHandlers.relay
const original=transport.postMessage
transport.postMessage=o=>{if(o.action==='agent'&&!o.intent)throw new Error('test bridge failure');original(o)}
click('send')
transport.postMessage=original
assert.equal(run('busy'),null)
assert.ok(run('chat.msgs.at(-1).err'))
assert.equal(run('chat.msgs.at(-2).interrupted'),true)
assert.equal(els.send.title,'Отправить')
const failedChat=run('chat.id')
click('new')
assert.notEqual(run('chat.id'),failedChat)
console.log('PASS: startup failure releases UI without a retry.')
// Cancellation is a context boundary even when previous team members completed.
{
 const source=run('fresh()')
 source.agents=['one','two','three'].map((id,i)=>({id,name:id,model:'fixture-'+id,role:'tester',prompt:'',provider:i===1?'codex':'nano'}))
 source.choice={kind:'agent',id:'one'}
 source.msgs=[{a:'user',text:'KEEP-IN'},{a:'one',provider:'nano',name:'one',model:'fixture-one',text:'KEEP-OUT'}]
 const reset=()=>load({version:5,chats:[structuredClone(source)]})
 const start=()=>{
  els.question.value='DROP-INPUT'
  run('confirmQueue(chat.agents.slice(),$("question").value,$("question").value)')
  assert.ok(run('busy'))
 }
 const verify=(plain=false)=>{
  els.question.value='NEW-TASK'
  if(plain)w.receive({type:'config',key:true,auth:'ChatGPT',cli:false})
  direct()
  if(plain){
   click('approveTask','plain')
   w.receive({type:'config',key:true,auth:'ChatGPT',cli:true})
  }
  const job=requests.at(-1)
  assert.equal(job.action,plain?'plain':'agent')
  const prompt=plain?JSON.stringify(job.messages):job.prompt
  assert.match(prompt,/KEEP-IN/)
  assert.match(prompt,/KEEP-OUT/)
  assert.match(prompt,/NEW-TASK/)
  assert.doesNotMatch(prompt,/DROP-/)
  reply('message','OK');reply('done')
 }
 const saved=()=>structuredClone(requests.filter(r=>r.action==='save').at(-1).state)
 for(const pos of [0,1,2]){
  reset();start()
  for(let n=0;n<pos;n++){reply('message','DROP-EARLY-'+n);reply('done')}
  reply('delta','DROP-PARTIAL')
  const id=run('busy.id')
  click('send')
  assert.equal(run('busy'),null)
  assert.equal(requests.filter(r=>r.action==='stop'&&r.id===id).length,1)
  assert.match(els.feed.innerHTML,/DROP-INPUT/)
  assert.match(els.feed.innerHTML,/DROP-PARTIAL/)
  assert.equal(run('ledger.length'),pos+1)
  const state=saved()
  verify()
  load(state);verify(true)
 }
 reset();start();reply('message','DROP-EARLY');reply('done')
 const crashed=saved()
 run('busy=null');load(crashed)
 assert.equal(run('chat.msgs.some(m=>m.pending)'),false)
 verify()
 reset();start();reply('message','DROP-FIRST');reply('done')
 reply('cancelled','cancelled')
 verify()
 reset();start();click('new');click('chat',source.id);click('send')
 verify()
 const old=structuredClone(source)
 old.msgs.push({a:'user',text:'DROP-OLD'},{a:'one',provider:'nano',name:'one',model:'fixture-one',text:'DROP-OLD-STEP'},{a:'two',name:'two',provider:'codex',model:'fixture-two',text:'',err:'Остановлено пользователем'})
 old.msgs.push({a:'user',text:'KEEP-OTHER'},{a:'one',name:'one',model:'fixture-one',provider:'nano',text:'ALSO-KEEP'})
 load({version:5,chats:[old]})
 verify()
 assert.equal(run('chat.msgs.find(m=>m.text==="ALSO-KEEP").interrupted'),undefined)
 reset();click('handoff');click('forward','two')
 reply('delta','DROP-FORWARD');click('send')
 const fromHandoff=saved()
 load(fromHandoff);verify()
 console.log('PASS: cancellation at every team position, interrupted sessions, older history, background stop, manual handoff and plain chat.')
}
// Copy the raw message, even in a filtered agent thread or during a run.
{
 const c=withAgent(),a=c.agents[0]
 const text='Сравни <a> & "b"\n\n  **текст** 🪴'
 c.msgs=[{a:'user',text:'Первый',taskId:'a'},
  {a:'auto',name:'Авто',text:'Ответ',taskId:'a'},
  {a:'user',text,files:['notes.txt'],taskId:'b',interrupted:true},
  {a:a.id,name:a.name,model:a.model,provider:a.provider,text:'Отчёт',taskId:'b',internal:true}]
 load({version:6,chats:[c]})
 const copy=(i,expected)=>{
   assert.match(els.feed.innerHTML,new RegExp('data-act="copy" data-i="'+i+'"'))
   click('copy',undefined,String(i))
   assert.equal(requests.at(-1).action,'copy')
   assert.equal(requests.at(-1).text,expected)
 }
 assert.doesNotMatch(els.feed.innerHTML,/removeTurn|Удалить задачу/)
 copy(0,'Первый');copy(1,'Ответ');copy(2,text)
 click('inspect',a.id)
 assert.doesNotMatch(els.feed.innerHTML,/Первый/)
 copy(2,text)
 click('overview')
 w.receive({type:'config',auth:'ChatGPT',cli:true,key:true})
 els.question.value='Ещё один запрос'
 click('send')
 assert.ok(run('busy'))
 copy(4,'Ещё один запрос')
 assert.ok(run('busy'))
 click('send')
 console.log('PASS: copy user and assistant messages, filtered indexes, multiline text, attachments and active runs.')
}
// Startup uses the system keychain dialog directly without any Relay unlock controls.
{
 const main=fs.readFileSync('src/main.swift','utf8')
 const startup=main.split('case "ready":')[1].split('case "prepare":')[0]
 assert.match(startup,/loadNano\(\)/)
 assert.doesNotMatch(main,/case "unlock"/)
 const accounts=fs.readFileSync('src/Accounts.swift','utf8')
 assert.match(accounts,/try Vault\.read\(\)/)
 assert.doesNotMatch(accounts,/SecKeychainSetUserInteractionAllowed|kSecUseAuthenticationUIFail/)
 assert.match(startup,/checkLogin\(\)/)
 assert.doesNotMatch(startup,/interactive:true|checkLogin\(true|promptKey\(|codex\(b|self\.nano\(/)
 assert.deepEqual(requests.filter(r=>['unlock','refresh','login','key'].includes(r.action)),[])
 const config={type:'config',key:false,auth:'',cli:true,nanoPending:true,codexPending:true}
 const c=withAgent()
 c.agents[0].provider='nano'
 c.agents.push({...c.agents[0],id:'chatgpt',provider:'codex'})
 load({version:5,chats:[c]});w.receive(config)
 click('settings');assert.match(els.inside.innerHTML,/Проверяю ключ/i)
 click('close');listeners.modalclose()
 els.question.value='fixture'
 direct()
 const probe=requests.at(-1)
 assert.equal(probe.action,'prepare')
 assert.equal(probe.nano,true)
 assert.equal(probe.codex,false)
 assert.ok(!JSON.stringify(probe).includes('fixture'))
 click('close')
 w.receive({...config,key:true,nanoPending:false,probe:probe.id})
 assert.equal(run('busy'),null)
 assert.equal(els.modal.open,false)
 w.receive(config)
 direct()
 const second=requests.at(-1)
 w.receive({...config,key:true,nanoPending:false,probe:probe.id})
 assert.equal(run('tab'),'prepare')
 w.receive({...config,nanoPending:false,vault:'Нет доступа',probe:second.id})
 assert.equal(run('tab'),'accounts')
 assert.equal(els.question.value,'fixture')
 assert.doesNotMatch(els.inside.innerHTML,/data-act="unlock"|Разблокировать/)
 assert.equal(run('chat.msgs.length'),0)
 assert.doesNotMatch(els.inside.innerHTML,/Разблокировать/)
 click('refresh');assert.equal(requests.at(-1).action,'refresh')
 w.receive({...config,key:true,nanoPending:false})
 click('close');listeners.modalclose();direct()
 assert.equal(requests.at(-1).provider,'nano')
 assert.ok(!els.modal.open)
 click('send');els.question.value='fixture'
 click('choose','chatgpt');w.receive(config)
 direct()
 const check=requests.at(-1)
 assert.equal(check.nano,false)
 assert.equal(check.codex,true)
 w.receive({...config,auth:'ChatGPT',codexPending:false,probe:check.id})
 assert.equal(requests.at(-1).action,'agent')
 assert.equal(requests.at(-1).provider,'codex')
 reply('done','ok')
 w.receive(config)
 els.question.value='team'
 run('confirmQueue(chat.agents,"team","team")')
 const both=requests.at(-1)
 assert.equal(both.nano&&both.codex,true)
 w.receive({...config,key:true,auth:'ChatGPT',nanoPending:false,codexPending:false,probe:both.id})
 assert.equal(requests.at(-1).provider,'nano')
 assert.ok(!els.modal.open)
 click('send')
 console.log('PASS: automatic account startup, per-provider fallback, locked vault, draft, cancellation, stale checks and immediate launch.')
}
// Round-trip the saved JSON exactly as the native bridge does. No real agents.
{
 const saved=()=>JSON.parse(JSON.stringify(requests.findLast(r=>r.action==='save').state))
 const restart=()=>{const s=saved();load(s);w.receive({type:'config',key:true,auth:'ChatGPT',cli:true})}
 const c=withAgent('p')
 c.agents[0].provider='codex'
 c.access='full'
 c.rememberNano=true
 const projects=[{id:'p',name:'A',folders:['/tmp/test']},{id:'q',name:'B',folders:['/tmp/other']}]
 load({version:5,chats:[c],projects})
 assert.equal(run('accessFor()'),'read')
 assert.ok(!run('chat.rememberNano'))
 for(const mode of ['full','project','ask','read','full']){
   click('permission',mode)
   if(mode==='full')click('grant')
   assert.equal(saved().chats.find(x=>x.id===c.id).access,mode)
   restart()
   assert.equal(run('accessFor()'),mode)
   assert.ok(els.permissionList.innerHTML.includes('data-id="'+mode+'" aria-pressed="true"'))
   els.question.value='fixture';click('send')
   if(mode==='ask'){
     assert.equal(run('tab'),'taskConfirm')
     click('approveTask','project')
   }
   assert.equal(requests.at(-1).permission,mode==='ask'?'project':mode)
   assert.equal(run('busy.flow.permission'),mode==='ask'?'project':mode)
   reply('message',JSON.stringify({action:'answer',review:'OK',answer:'Ответ'}));reply('done')
   restart()
   assert.equal(run('accessFor()'),mode)
 }
 click('newIn','p');assert.equal(run('accessFor()'),'read')
 click('chat',c.id)
 click('bind','q');restart();assert.equal(run('accessFor()'),'full')
 click('permission','project');click('bind');restart()
 assert.equal(run('accessFor()'),'project')
 els.question.value='no folder';click('send')
 assert.equal(run('busy'),null)
 click('bind','p');restart()
 assert.equal(run('accessFor()'),'project')
 run("chat.agents[0].provider='nano'")
 for(const path of ['/tmp/test','/tmp/test','/tmp/other']){
   if(path==='/tmp/other')click('bind','q')
   restart()
   assert.equal(run('accessFor()'),'project')
   assert.doesNotMatch(els.permissionList.innerHTML,/forgetNanoConsent/)
   els.question.value='NanoGPT';click('send')
   assert.ok(!els.modal.open)
   assert.equal(requests.at(-1).action,'agent')
   assert.equal(requests.at(-1).folder,path)
   assert.equal(requests.at(-1).permission,'project')
   assert.equal(run('busy.flow.permission'),'project')
   reply('message',JSON.stringify({action:'answer',review:'OK',answer:'Ответ'}));reply('done')
 }
 const bad=saved()
 bad.chats.find(x=>x.id===c.id).access='invalid'
 load(bad);assert.equal(run('accessFor()'),'read')
 console.log('PASS: all chat modes persist, explicit downgrade, isolated new chats, folder moves and tools without provider prompts.')
}
// The progress strip outlives intermediate replies. No timer should fabricate model activity.
{
 const c=withAgent()
 c.agents[0].provider='codex'
 load({version:6,chats:[c]})
 w.receive({type:'config',key:true,auth:'ChatGPT',cli:true})
 els.question.value='neutral progress';direct()
 assert.equal(els.activity.hidden,false)
 const id=run('busy.id')
 reply('phase','Ожидание ответа')
 reply('message','Проверю.')
 assert.match(els.activityStage.textContent,/продолжения/i)
 w.receive({id,type:'log',text:'Запуск · printf ok',phase:'Выполняется команда'})
 assert.match(els.activityStage.textContent,/команда/)
 assert.match(els.activityDetail.textContent,/printf ok/)
 const when=run('busy.lastEvent')
 run('paintActivity(busy.lastEvent+46000)')
 assert.match(els.activityDetail.textContent,/Без событий 00:46/)
 assert.equal(run('busy.lastEvent'),when)
 reply('phase','Ожидание ответа')
 assert.doesNotMatch(els.activityDetail.textContent,/Без событий 00:46/)
 reply('error','Поток прерван')
 assert.equal(els.activity.hidden,true)
 assert.equal(els.send.title,'Отправить')
 assert.match(els.feed.innerHTML,/Проверю\./)
 els.question.value='new';direct()
 w.receive({type:'phase',id,text:'STALE'})
 assert.doesNotMatch(els.activityStage.textContent,/STALE/)
 const expected=els.feed.innerHTML
 for(let i=0;i<1000;i++)reply('delta','z')
 assert.equal(els.feed.innerHTML,expected)
 assert.equal(run('busy.msg.text.length'),1000)
 click('send');assert.equal(els.activity.hidden,true)
 console.log('PASS: live status, 46s silence, recovery, partial responses, stale events, 1000 incremental updates and stop.')
}
// Coordinator protocol. Uses only synthetic agents, no provider calls.
{
 const team=run("fresh()")
 team.agents=['Lead','A','B','C'].map((name,i)=>({name,id:name,provider:i===1?'nano':'codex',role:'tester',prompt:'private-'+name,model:'fixture-'+name}))
 team.target='Lead';team.access='ask'
 const todo=()=>requests.filter(x=>x.action==='agent')
 const start=(limit=3,budget='')=>{
  load({version:6,chats:[structuredClone(team)]})
  w.receive({type:'config',key:true,auth:'ChatGPT',cli:true})
  els.question.value='ORIGINAL'
  run('confirmQueue(chat.agents.slice(0,3),"ORIGINAL","ORIGINAL",false,{rounds:'+limit+',budget:'+Number(budget)+'})')
  assert.equal(run('tab'),'taskConfirm')
  click('approveTask','read')
  assert.equal(todo().at(-1).model,'fixture-Lead')
  return todo().at(-1)
 }
 const assign=(agent,task,mode='read')=>({agent,task,mode})
 const verdict=(agent,pass,reason)=>({agent,pass,reason})
 const plan={action:'delegate',review:'Check both',tasks:[assign(1,'first'),assign(2,'second')]}
 const fix={action:'delegate',review:'Wrong number',checks:[verdict(1,false,'count wrong'),verdict(2,true,'ok')],tasks:[assign(1,'recalculate')]}
 const accept={action:'finish',review:'Verified',checks:[verdict(1,true,'42 matches 6*7')],answer:'RESULT_OK'}
 const send=(job,value)=>{
  w.receive({id:job.id,type:'message',text:typeof value==='string'?value:JSON.stringify(value)})
  w.receive({id:job.id,type:'done'})
 }
 const idle=()=>{assert.equal(run('busy'),null);assert.equal(run('chat.msgs.some(m=>m.inProgress||m.pending)'),false)}
 const before=todo().length
 const leader=start()
 send(leader,{...plan,tasks:plan.tasks.map(({agent,task})=>({agent,task}))})
 const [a,b]=todo().slice(-2)
 assert.equal(a.permission,'read');assert.equal(b.permission,'read');
 assert.equal(a.model,'fixture-A');assert.equal(b.model,'fixture-B')
 assert.match(a.prompt,/ORIGINAL/);assert.doesNotMatch(a.prompt,/private-Lead/)
 send(b,'other evidence')
 assert.equal(todo().length,before+3)
 send(a,'41')
 const review=todo().at(-1)
 assert.equal(review.model,'fixture-Lead');assert.match(review.prompt,/other evidence/);assert.match(review.prompt,/41/)
 send(review,fix)
 assert.equal(todo().at(-1).model,'fixture-A')
 assert.match(todo().at(-1).prompt,/count wrong/)
 send(todo().at(-1),'42')
 send(todo().at(-1),accept)
 idle()
 assert.match(els.feed.innerHTML,/RESULT_OK/)
 assert.equal(run('ledger.length'),6)
 assert.equal(todo().length,before+6)
 assert.equal(run('chat.msgs.at(-1).err'),undefined)
 for(const bad of [{...plan,tasks:[assign(3,'excluded')]},{...plan,tasks:[assign(1,'write','work')]},{...plan,tasks:[assign(1,'upgrade','full')]},accept,{...plan,tasks:[assign(1,'a'),assign(1,'b')]},{action:'blocked',review:''}]){
  const lead=start(),n=todo().length;send(lead,bad)
  if(bad.tasks?.[0]?.mode==='work'){
    assert.equal(todo().length,n)
    assert.match(run('chat.msgs.at(-1).text'),/чтение/)
  }else{
    assert.equal(todo().length,n+1)
    assert.equal(todo().at(-1).model,lead.model)
    assert.equal(todo().at(-1).permission,'read')
    send(todo().at(-1),bad)
    assert.equal(todo().length,n+1)
  }
  idle()
  assert.ok(!run('chat.msgs.some(m=>m.assignment||m.err||m.interrupted)'))
 }
 send(start(1),plan);const pair=todo().slice(-2);pair.forEach(j=>send(j,'check'))
 const n=todo().length;send(todo().at(-1),fix)
 assert.equal(todo().at(-1).model,'fixture-Lead')
 send(todo().at(-1),fix);idle();assert.equal(todo().length,n+1)
 assert.equal(run('chat.msgs.at(-1).outcome'),'partial')
 send(start(),plan);const active=todo().slice(-2)
 click('send');idle()
 for(const job of active){
  assert.ok(requests.some(r=>r.action==='stop'&&r.id===job.id))
  send(job,'late')
 }
 assert.doesNotMatch(els.feed.innerHTML,/late/)
 send(start(),{action:'blocked',review:'need data'});idle()
 assert.match(els.feed.innerHTML,/need data/)
 assert.ok(!run('chat.msgs.some(m=>m.err||m.interrupted)'))
 send(start(),plan);const limited=todo().slice(-2)
 send(limited[0],'BLOCKED: cannot proceed')
 assert.ok(!requests.some(r=>r.action==='stop'&&r.id===limited[1].id))
 send(limited[1],'evidence')
 assert.match(todo().at(-1).prompt,/cannot proceed/)
 send(todo().at(-1),'BLOCKED: missing access');idle()
 assert.match(els.feed.innerHTML,/missing access/)
 assert.ok(!run('chat.msgs.some(m=>m.err||m.interrupted)'))
 send(start(2,'0.01'),plan)
 const costly=todo().slice(-2)
 w.receive({type:'meter',id:costly[0].id,data:{usd:0.03}})
 send(costly[0],'ok');send(costly[1],'ok')
 idle();assert.match(els.feed.innerHTML,/бюджет/i)
 send(start(2,'1'),plan)
 const unknown=todo().slice(-2),count=todo().length
 unknown.forEach(j=>send(j,'check'))
 idle();assert.equal(todo().length,count);assert.match(els.feed.innerHTML,/цене/)
 for(const invalid of [{...fix,tasks:[assign(2,'wrong recipient')]},{...fix,checks:fix.checks.slice(0,1)},{...accept,checks:fix.checks}]){
  send(start(),plan);todo().slice(-2).forEach(j=>send(j,'report'))
  const steps=todo().length
  send(todo().at(-1),invalid)
  assert.equal(todo().at(-1).model,'fixture-Lead')
  assert.equal(run('chat.msgs.filter(m=>m.verdict).length'),0)
  send(todo().at(-1),invalid);idle()
  assert.equal(todo().length,steps+1)
  assert.ok(!run('chat.msgs.some(m=>m.err||m.interrupted)'))
  assert.equal(run('chat.msgs.at(-1).outcome'),'partial')
 }
 const begin=todo().length
 send(start(6),plan)
 for(let round=1;round<=6;round++){
  const pair=todo().slice(-2)
  assert.deepEqual(pair.map(j=>j.model),['fixture-A','fixture-B'])
  pair.reverse().forEach(j=>send(j,'evidence '+round))
  const checks=[1,2].map(i=>verdict(i,round===6,'review '+round))
  send(todo().at(-1),round===6?{...accept,checks}:{...plan,checks})
 }
 idle();assert.equal(todo().length,begin+19)
 assert.match(els.feed.innerHTML,/RESULT_OK/)
 assert.equal(new Set(todo().slice(begin).map(j=>j.id)).size,19)
 console.log('PASS: manager dispatch, parallel wait, targeted revisions, final verification, fail closed, caps, cancellation and late events.')
}
{
 const c=run('fresh("project")')
 c.access='project';c.agents=['Lead','A','B','C'].map(id=>({id,name:id,model:id,provider:'codex',role:'tester',prompt:''}))
 c.target='Lead'
 const reset=()=>{
  load({version:6,chats:[structuredClone(c)],projects:[{name:'project',id:'project',folders:['/tmp/test']}]})
  w.receive({type:'config',auth:'ChatGPT',cli:true})
  run("startQueue(chat.agents.slice(),'goal','goal',false,'project',{rounds:2,budget:0})")
 }
 const jobs=()=>requests.filter(r=>r.action==='agent')
 const send=(id,text)=>{w.receive({id,type:'message',text});w.receive({id,type:'done'})}
 const plan=JSON.stringify({action:'delegate',review:'plan',tasks:[{agent:1,mode:'work',task:'edit'},{agent:2,mode:'read',task:'verify'},{agent:3,mode:'read',task:'inspect'}]})
 reset();const n=jobs().length
 assert.equal(jobs().at(-1).permission,'project')
 send(jobs().at(-1).id,plan)
 assert.equal(jobs().length,n+1)
 assert.equal(jobs().at(-1).permission,'project')
 send(jobs().at(-1).id,'edited')
 assert.equal(jobs().length,n+3)
 const [a,b]=jobs().slice(-2)
 assert.equal(a.permission,'read');assert.equal(b.permission,'read')
 assert.equal(a.batch,b.batch)
 click('new');click('chat',c.id);click('send');click('new')
 assert.equal(run('busy'),null)
 assert.notEqual(run('chat.id'),c.id)
 assert.equal(run('chats.some(c=>c.msgs.some(m=>m.pending||m.inProgress))'),false)
 reset();send(jobs().at(-1).id,plan)
 w.receive({id:jobs().at(-1).id,type:'error',text:'failed'})
 assert.equal(run('busy'),null)
 console.log('PASS: leader inherits project access, writes run alone, checks parallelize, explicit stop clears all, errors stop the wave.')
}

// Existing settings keep their limits. New chats do not import rosters, history or access.
{
 const source=withAgent('p')
 source.agents[0].prompt='private'
 source.agents.push({...source.agents[0],id:'worker',name:'Old worker'})
 source.teamSettings={mode:'sequence',workers:['worker'],rounds:5,budget:0.25}
 source.access='full';source.rememberNano=true
 const projects=[{id:'p',name:'Project',folders:['/tmp/p']}]
 load({version:6,projects,chats:[source]})
 w.receive({type:'config',key:true,auth:'ChatGPT',cli:true})
 assert.doesNotMatch(fs.readFileSync('src/index.html','utf8'),/data-act="team"/)
 click('useAuto')
 click('mode')
 assert.doesNotMatch(els.choices.innerHTML,/autoSettings|Настройки Авто/)
 click('useAuto')
 els.question.value='Задача'
 handlers.keydown({key:'Enter',target:els.question,preventDefault(){}})
 assert.equal(run('busy.flow.options.rounds'),5)
 assert.equal(run('busy.flow.options.budget'),0.25)
 click('send');click('newIn','p')
 assert.equal(run('chat.agents.length'),0)
 assert.equal(run('accessFor()'),'read')
 assert.doesNotMatch(run('JSON.stringify(chat)'),/private|Old worker|rememberNano/)
 click('chat',source.id)
 assert.equal(run('chat.agents[0].prompt'),'private')
 assert.equal(run('chat.agents.length'),2)
 console.log('PASS: independent rosters, migration, limits and automatic Enter.')
}
require('./tests/automatic.cjs')({assert,run,requests,els,click,load,w,intent})
require('./tests/routing.cjs')({assert,run,requests,els,click,load,w})
require('./tests/delegation.cjs')({assert,run,requests,els,click,load,w})
require('./tests/updates.cjs')({assert,run,requests,els,click,load,w})
require('./tests/modelRecovery.cjs')({assert,run,requests,els,click,load,w})
require('./tests/sensitiveRouting.cjs')({assert,run,requests,els,click,load,w,intent})
require('./tests/switchLimit.cjs')({assert,run,requests,els,click,load,w})
require('./tests/earlyReview.cjs')({assert,run,requests,els,click,load,w})
require('./tests/currentTurn.cjs')({assert,run,requests,els,click,load,w,intent})
require('./tests/workLog.cjs')({assert,run,requests,els,click,load,w})
require('./tests/roleFit.cjs')({assert,run,requests,els,click,load,w})
require('./tests/toolHistory.cjs')({assert,run,requests,els,click,load,w})
require('./tests/branch.cjs')({assert,run,requests,els,click,load,w})
require('./tests/modelLock.cjs')({assert,run,requests,els,click,load,w,intent})
require('./tests/continuation.cjs')({assert,run,requests,els,click,load,w,intent})

require('./tests/reviewRecovery.cjs')({assert,run,requests,els,click,load,w,intent})
require('./tests/resumeIntent.cjs')({assert,run,requests,els,click,load,w,intent,intentCalls})
require('./tests/workflowAudit.cjs')({assert,run,requests,els,click,load,w,intent,intentCalls})
