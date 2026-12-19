// A target describes one send. Only real, persistent agents live in chat.agents.
const autoChoice=()=>({kind:'auto'});
let newChatChoice=autoChoice();
function validModel(value){
 return value&&Object.hasOwn(providers,value.provider)&&typeof value.model==='string'&&!!value.model.trim()
}
function restoreChoice(c,previous){
 if(c.choice){
   if(c.choice.kind==='agent'&&c.agents.some(a=>a.id===c.choice.id))return c.choice;
   if(c.choice.kind==='model'&&validModel(c.choice))return c.choice;
   return autoChoice()
 }
 // 5.9 inserted a built-in conversation partner as the first entry.
 const first=c.agents[0];
 if(first&&!first.prompt&&!first.preset&&first.role==='Собеседник'&&
    (first.name==='Kimi'&&first.provider==='nano'&&first.model===banks.nano[0][0]||
     first.name==='Astra'&&first.provider==='codex'&&first.model===banks.codex[0][0])){
   c.agents.shift()
 }
 return previous&&c.agents.includes(previous)?{kind:'agent',id:previous.id}:autoChoice()
}
function autoModel(){
 if(connectedProvider('codex')||cfg.codexPending||!cfg.key){
   const models=catalogs.codex,astra='gpt-6.3-astra';
   const recent=recentRoutes();
   const healthy=id=>recent.get('codex:'+id)!=='error';
   const preferred=!models.size||models.has(astra)?astra:models.keys().next().value;
   return {provider:'codex',model:healthy(preferred)?preferred:[...models.keys()].find(healthy)||preferred}
 }
 const recent=recentRoutes(),models=[...catalogs.nano.values()].filter(m=>m.tools===true);
 const first=models.find(m=>recent.get('nano:'+m.id)!=='error'&&!profileTags(m).includes('noText'))||models[0];
 return {provider:'nano',model:first?.id||banks.nano[0][0]}
}
function selected(){
 const c=chat.choice;
 if(c.kind==='agent')return byId(c.id);
 if(c.kind==='model')return {role:'Руководитель',id:'model:'+c.provider+':'+c.model,provider:c.provider,model:c.model,name:modelTitle(c),prompt:''};
 return {...autoModel(),id:'auto',name:'Авто',role:'Руководитель',prompt:''}
}
// Show the route that can actually receive a manual assignment. Keep the
// agent's saved model intact so unlocking restores the original roster.
function chatTargets(){
 const lock=chat.modelLock;
 if(!lock)return chat.agents;
 return chat.agents.filter(a=>!fixedProvider(a)||a.provider===lock.provider).map(a=>({...a,...lock}))
}
function choose(choice){
 if(busy)return;
 if(choice.kind==='agent'&&!byId(choice.id))return;
 if(choice.kind==='model'&&!banks[choice.provider]?.some(([id])=>id===choice.model))return;
 if(choice.kind!=='agent')newChatChoice={...choice};
 chat.choice=choice;
 hideModes();save();render(false);$('question').focus()
}
function chooseModel(key){
 const i=key.indexOf(':');
 choose({kind:'model',provider:key.slice(0,i),model:key.slice(i+1)})
}
function hideModes(){
 $('modes').hidden=true;$('mode').setAttribute('aria-expanded','false')
}
function toggleModes(){
 if(!$('modes').hidden)return hideModes();
 const menu=$('modes'),search=$('choiceSearch');
 search.value='';menu.hidden=false;
 $('mode').setAttribute('aria-expanded','true');
 menu.style.maxHeight=Math.min(440,Math.max(150,$('mode').getBoundingClientRect().top-24))+'px';
 renderChoices();
 search.focus();
 if(!catalogState){catalogState='Загружаю каталог NanoGPT…';post('catalog')}
}
function renderChoices(){
 if($('modes').hidden)return;
 const choice=chat.choice,recent=recentRoutes();
 const words=$('choiceSearch').value.toLowerCase().trim().split(/\s+/);
 const matches=(...parts)=>{
   const text=parts.join(' ').toLowerCase();
   return words.every(w=>text.includes(w))
 };
 function item(action,id,mark,name,sub,active){
   return `<button data-act="${action}" data-id="${esc(id)}" aria-pressed="${active}">${mark}<span>${esc(name)}${sub?'<small>'+esc(sub)+'</small>':''}</span>${active?icon('check'):''}</button>`
 }
 function group(title,rows){
   return rows.length?'<div class="choiceLabel">'+esc(title)+'</div>'+rows.join(''):''
 }
 let html='';
 if(matches('Авто','auto'))html=item('useAuto','',autoIcon(),'Авто',cfg.key?'Выбор по задаче. Возможны расходы NanoGPT.':'Выбрать основную модель автоматически',choice.kind==='auto');
 html+=group('Агенты чата',chatTargets().filter(a=>matches(a.name,a.role,modelTitle(a),a.model,providers[a.provider]))
   .map(a=>item('choose',a.id,identity(a),a.name,a.role+' · '+modelTitle(a),choice.kind==='agent'&&choice.id===a.id)));
 for(const provider of ['codex','nano']){
   const rows=[];
   for(const [id,name] of banks[provider]){
     const row=catalogs[provider].get(id)||{id,name};
     const key=provider+':'+id;
     const tags=profileTags(row),labels=[profileLabel(tags)];
     if(row.tools===false)labels.push('Без инструментов');
     if(recent.get(key)==='error')labels.push('Недавний сбой');
     const label=labels.join(' · ');
     if(matches(providers[provider],id,name,label,...tags.map(k=>useCases[k]||k)))
       rows.push(item('useModel',key,'',name,label,choice.kind==='model'&&choice.provider===provider&&choice.model===id))
   }
   html+=group(providers[provider],rows)
 }
 const box=$('choices');
 box.innerHTML=html||'<div class="empty">Ничего не найдено</div>';
 box.scrollTop=0
}
function autoIcon(){return '<i class="autoIcon">'+orbit(6)+'</i>'}
function choiceButton(){
 const a=selected(),kind=chat.choice.kind;
 const mark=kind==='auto'?autoIcon():kind==='agent'?identity(a):avatar(stamp(a),'mini');
 $('mode').innerHTML=mark+'<span>'+esc(a.name)+'</span>'+icon('down');
 $('mode').title=kind==='auto'&&cfg.key?'Выбор по задаче. Для чувствительных тем возможен платный запрос к NanoGPT.':routeLabel(a)+' · Для больших задач подключит агентов';
 $('mode').disabled=!!busy
}
function initChoices(){
 const input=$('choiceSearch');
 input.oninput=renderChoices;
 $('modes').addEventListener('keydown',e=>{
   if(e.isComposing)return;
   if(!['ArrowDown','ArrowUp','Enter'].includes(e.key))return;
   const items=[...$('choices').querySelectorAll('button')];
   if(e.key==='Enter'&&e.target===input){e.preventDefault();items[0]?.click();return}
   if(e.key==='Enter')return;
   e.preventDefault();
   const index=items.indexOf(e.target)+(e.key==='ArrowDown'?1:-1);
   (index<0?input:items[index])?.focus()
 })
}
