// Take one snapshot per job. A catalog update must not change a pending decision.
const catalogs={codex:new Map(),nano:new Map()};
const connectedProvider=p=>p==='codex'?cfg.auth==='ChatGPT':p==='nano'&&cfg.key;
const routeLabel=a=>providers[a.provider]+' · '+modelTitle(a);
function fixedProvider(a){
 return !!a?.prompt&&!roleLibrary.some(r=>r.id===a.preset&&r.prompt===a.prompt)
}
const specialties={
 code:/\b(?:coding|code|coder|programming|debugging|software engineering)\b|код(?:[ауе]|ом)?(?![а-я])|программ|разработ|рефактор|тестир/i,
 math:/math|scientific|алгебр|математ|вычисл|формул/i,
 analysis:/reasoning|analysis|research|аналит|анализ|исслед|аудит|провер/i,
 translation:/translat|multilingual|перев[ое]|многоязыч/i,
 writing:/writing|storytelling|fiction|creative|редакт|напис|рассказ|стил[ья]/i,
 data:/data analysis|data engineering|sql|статист|данны|таблиц/i
};
function modelPool(){
 const pool=[];
 for(const provider of ['codex','nano']){
   if(!connectedProvider(provider))continue;
   const source=catalogs[provider];
   const rows=source.size?source.values():banks[provider].map(([id,name])=>({id,name}));
   for(const r of rows){
     if(!/^[a-zA-Z0-9][a-zA-Z0-9._:/@+-]{0,255}$/.test(r.id))continue;
     const text=[r.id,r.name,r.description].join(' ');
     const tags=Object.keys(specialties).filter(k=>specialties[k].test(text));
     if(/\b(fast|low latency|low-latency)\b/i.test(text))tags.push('fast');
     if(/complex|most capable|flagship/i.test(text))tags.push('complex');
     if(/previous generation|legacy model/i.test(text))tags.push('legacy');
     if(r.reasoning)tags.push('reasoning');
     if(r.structured)tags.push('json');
     pool.push({provider,model:r.id,tools:provider==='codex'||r.tools,context:r.context,maxOutput:r.maxOutput,
       input:r.input,output:r.output,tags})
   }
 }
 return pool
}
function catalogBrief(f){
 return {
   fields:['provider','model','tools','contextTokens','maxOutputTokens','USDinPerMillion','USDoutPerMillion','tags'],
   models:f.models.map(m=>[m.provider,m.model,m.tools,m.context,m.maxOutput,m.input,m.output,m.tags.join(' ')]),
   nanoBudgetLeftUSD:f.options.budget?Math.max(0,f.options.budget-f.spent):null
 }
}
// Reserve room for instructions and the reply. Token counts are estimates, not billing.
function inputTokens(text){
 return Math.ceil((text.length+(text.match(/[^\x00-\x7f]/g)||[]).length)/3)+512
}
function routeCost(m,tokens){
 if(m.provider==='codex')return 0;
 if(!Number.isFinite(m.input)||!Number.isFinite(m.output))return Infinity;
 return (tokens*m.input+Math.min(1024,m.maxOutput||1024)*m.output)/1e6
}
const routeKey=a=>a.provider+':'+a.model;
function routeTask(f,t,worker,retryTokens=0){
 const declined=f.declined.get(worker?.id);
 const direct=!retryTokens&&(t.provider!==undefined||t.model!==undefined);
 if(direct&&(!autoText(t.model)||!['codex','nano'].includes(t.provider)))
   throw new DecisionFormatError('Укажи provider (codex или nano) и точный model из одной строки models.');
 const provider=direct?t.provider:worker?.provider;
 const model=direct?t.model:worker&&!declined?.has(routeKey(worker))?worker.model:null;
 const tokens=retryTokens||inputTokens(f.full+t.task+(worker?.prompt||'')+(t.criteria||''));
 const topic=[worker?.role,t.role,t.task].join(' ');
 const candidates=f.models.filter(m=>{
   if(provider&&m.provider!==provider||model&&m.model!==model||declined?.has(routeKey(m)))return false;
   if(fixedProvider(worker)&&worker.provider!==m.provider)return false;
   if(t.mode==='text'?m.provider!=='nano':m.tools===false)return false;
   if(m.context&&m.context<tokens+512)return false;
   return !f.options.budget||routeCost(m,tokens)<=f.options.budget-f.spent
 });
 if(!candidates.length)
   throw new DecisionFormatError('Проверь provider и model, доступ к инструментам, размер контекста и остаток бюджета. Для агента со своим промптом сохрани сервис.');
 // Legacy decisions can omit the pair. Rank compatible models using the assignment.
 function score(m){
   const fit=m.tags.filter(k=>specialties[k]?.test(topic)).length;
   return 4*fit+Number(m.tools===true&&t.mode!=='text')+Number(m.provider==='codex')+
     Number(m.tags.includes('reasoning')&&specialties.analysis.test(topic))-Math.min(1,routeCost(m,tokens))
 }
 const chosen=candidates.reduce((a,b)=>score(b)>score(a)?b:a);
 const cost=routeCost(chosen,tokens);
 const why=direct&&autoText(t.why)?t.why.trim().slice(0,240):
   (t.mode==='text'?'Текстовое поручение без инструментов':'Работа с инструментами')+(chosen.context?' · контекст '+chosen.context:'');
 return {provider:chosen.provider,model:chosen.model,why,cost}
}
