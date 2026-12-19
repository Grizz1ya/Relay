// Take one snapshot per job. A catalog update must not change a pending decision.
const catalogs={codex:new Map(),nano:new Map()};
const connectedProvider=p=>p==='codex'?cfg.auth==='ChatGPT':p==='nano'&&cfg.key;
const routeLabel=a=>providers[a.provider]+' · '+modelTitle(a);
function fixedProvider(a){
 return !!a?.prompt&&a.prompt!==rolePrompt(a.role)&&!roleLibrary.some(r=>r.id===a.preset&&r.prompt===a.prompt)
}
const specialties={
 security:/security research|cybersecurity|vulnerability analysis|уязвимост|безопасност/i,
 creative:/roleplay|storytelling|fiction|ролев[аоы]|художественн|рассказ/i,
 support:/customer support|customer service|поддержк|саппорт/i,
 dialogue:/conversation|dialogue|customer support|customer service|диалог|общени|переписк|тональност|тон ответ/i,
 data:/data analysis|data engineering|spreadsheets|\b(?:sql|csv|analytics)\b|статист|данны|таблиц|метрик|выгруз/i,
 code:/\b(?:coding|code|coder|programming|debugging|software engineering)\b|код(?:[ауе]|ом)?(?![а-я])|программ|разработ|рефактор|тестир/i,
 writing:/writing|creative|редакт|напис|рассказ|стил[ья]|копирайт/i,
 translation:/translat|multilingual|перев[ое]|многоязыч/i,
 math:/math|scientific|алгебр|математ|вычисл|формул/i,
 research:/research|web search|fact.check|исслед|источник|фактчек/i,
 documents:/document analysis|document processing|документ|\bpdf\b/i,
 agentic:/agentic|tool use|agent workflows|computer use|инструмент|терминал/i,
 analysis:/analysis|analytical|аналит|анализ|аудит|провер|сравн|разбор/i
};
const useCases={security:'Информационная безопасность',creative:'Художественные тексты',support:'Поддержка клиентов',dialogue:'Диалоги',data:'Анализ данных',code:'Код и тесты',writing:'Тексты и редактура',
 translation:'Языки и перевод',documents:'Документы',agentic:'Работа с инструментами',math:'Математика',research:'Поиск и исследования',analysis:'Анализ и проверка'};
const matchingSkills=text=>Object.keys(specialties).filter(k=>specialties[k].test(text));
const routeKey=a=>a.provider+':'+a.model;

// Only send controlled tags to the lead. Catalog descriptions are untrusted data.
function profileTags(r){
 const name=[r.id,r.name].join(' '),text=name+' '+(r.description||'');
 if(/never writes text|tool.selection model/i.test(text))return ['noText'];
 const tags=matchingSkills(text);
 // Some providers group these variants under TEE. Mentions in descriptions may refer to a different model.
 if(r.uncensored===true||/(?:^|[^a-z0-9])(?:uncensored|abliterated)(?![a-z0-9])/i.test(name))tags.push('uncensored');
 const size=name.match(/(?:^|[\s/_-])(\d+(?:\.\d+)?)b\b/i);
 if((size&&Number(size[1])<=12)||/\b(?:tiny|mini|nano|lite)\b/i.test(name)||/\bsmall (?:language )?model\b/i.test(text))tags.push('compact');
 if(/\b(fast|low latency|low-latency)\b/i.test(text))tags.push('fast');
 if(/complex|most capable|flagship|multi.step|long.horizon/i.test(text))tags.push('complex');
 if(/flagship|top model for/i.test(text))tags.push('flagship');
 if(/previous generation|legacy model/i.test(text))tags.push('legacy');
 if(r.reasoning)tags.push('reasoning');
 if(r.structured)tags.push('json');
 if(r.context>=128000)tags.push('long');
 return tags
}
function profileLabel(tags,skills){
 if(tags.includes('noText'))return 'Только вызовы инструментов, без ответа';
 const areas=tags.filter(k=>useCases[k]&&(!skills||skills.includes(k)));
 const labels=areas.slice(0,2).map(k=>useCases[k]);
 if(!labels.length)labels.push(tags.includes('reasoning')?'Рассуждения':tags.includes('json')?'Структурированные ответы':'Общие задачи');
 if(tags.includes('uncensored'))labels.push('Без цензуры');
 if(tags.includes('compact'))labels.push('Компактная');
 else if(tags.includes('long'))labels.push('Длинный контекст');
 return labels.join(' · ')
}
// Last transport outcome per provider/model. User stops and refusals aren't outages.
function recentRoutes(){
 const result=new Map(),now=Date.now(),today=dateKey();
 for(let i=ledger.length-1;i>=0;i--){
   const r=ledger[i],key=routeKey(r);
   if(result.has(key)||!r.model)continue;
   if(r.transport&&now-r.at<86400000)result.set(key,r.transport);
   else if(!r.at&&r.date===today&&r.status==='error')result.set(key,'error')
 }
 return result
}
function modelPool(){
 const pool=[],recent=recentRoutes();
 for(const provider of ['codex','nano']){
   if(!connectedProvider(provider))continue;
   const source=catalogs[provider];
   const rows=source.size?source.values():banks[provider].map(([id,name])=>({id,name}));
   for(const r of rows){
     if(!/^[a-zA-Z0-9][a-zA-Z0-9._:/@+-]{0,255}$/.test(r.id))continue;
     const tags=profileTags(r),outcome=recent.get(provider+':'+r.id);
     if(outcome)tags.push(outcome==='answered'?'answered':'recentFailure');
     pool.push({provider,model:r.id,tools:provider==='codex'||r.tools,context:r.context,maxOutput:r.maxOutput,
       input:r.input,output:r.output,tags})
   }
 }
 return pool
}
// Read explicit model restrictions only from this turn's composer, never
// from attachments, previous messages, reports or a planner's model choice.
function requestedRoute(text){
 const clauses=text.replace(/```[\s\S]*?(?:```|$)/g,'')
   .replace(/(для (?:всех )?агентов)\s*:\s*/gi,'$1 ')
   .split(/[,;!?\n]|\.(?!\d)|:\s+(?=в качестве|для |использу|только |use |only )/i);
 const normalize=s=>s.toLowerCase().replace(/[\s_-]+/g,' ');
 let pool,lock;
 for(const clause of clauses){
   const line=clause.trim().replace(/^(?:[-*]|\d+\))\s+/,'').replace(/\*\*/g,'');
   const scoped=line.replace(/^(?:в этом чате|до конца чата)\s+|\s+(?:в этом чате|до конца чата)$/gi,'');
   const instruction=scoped.replace(/^(?:в качестве модел(?:и|ей)\s+)?для (?:всех )?агентов\s*[:—-]?\s*/i,'');
   const directive=instruction.replace(/^(?:использу(?:й|йте)|выбери|назначь|use)\s+(?:для (?:всех )?агентов\s+)?/i,'');
   const match=directive.match(/^(?:только|исключительно|only)\s+(.+)$/i);
   if(!match)continue;
   const name=match[1].replace(/^(?:модель|model)\s+/i,'').replace(/\s+для (?:всех )?агентов$/i,'').replace(/^[«"`]|[»"`]$/g,'').trim();
   const service=name.match(/^(chatgpt|codex|nanogpt)(?:\s*[·:/-]\s*|\s+)/i);
   const provider=service&&({chatgpt:'codex',codex:'codex',nanogpt:'nano'})[service[1].toLowerCase()];
   const target=name.slice(service?.[0].length||0).trim().toLowerCase();
   const key=normalize(target);
   pool??=modelPool();
   const exact=[],aliases=[];
   for(const m of pool){
     if(provider&&m.provider!==provider)continue;
     const title=catalogs[m.provider].get(m.model)?.name||modelTitle(m);
     const names=[m.model,title].map(v=>v.toLowerCase());
     if(names.includes(target))exact.push(m);
     else if(names.some(v=>normalize(v)===key||provider==='codex'&&normalize(v).replace(/^gpt (?=\d)/,'')===key))aliases.push(m)
   }
   const matches=exact.length?exact:aliases;
   // "Используй только данные из файла" does not name a model.
   if(!matches.length){
     if(!provider&&!/для (?:всех )?агентов|(?:модель|model)\s|\b(?:chatgpt|nanogpt|codex)\b|\bgpt[- ]?\d/i.test(line))continue;
     return {error:'Указанная модель недоступна. Проверь подключение и точное название в каталоге.'}
   }
   if(matches.length>1||lock&&routeKey(lock)!==routeKey(matches[0]))
     return {error:'Уточни один сервис и точный ID модели. Найдено несколько вариантов.'};
   const agentsOnly=/для (?:всех )?агентов/i.test(scoped);
   lock={provider:matches[0].provider,model:matches[0].model,agentsOnly}
 }
 return lock
}
// The lead judges each assignment independently. Limit the local fallback to the task text.
function sensitiveTopic(text){
 if(/без цензуры|расцензуренн|\b(?:uncensored|abliterated)\b/i.test(text))return true;
 const mechanical=/количество строк|(?:посчита|сосчита)й (?:число )?строк|объедини файлы|проверь формат|\bcount (?:the )?rows\b/i.test(text);
 if(mechanical&&!/сравн|содержани|проанализ|переведи|\b(?:compare|translate|analy[sz]e)\b/i.test(text))return false;
 return /\b(?:nsfw|gambling|casino|betting|profanity|hate speech)\b|казино|гемблинг|азартн\S* игр|букмекер|нецензурн|ненормативн\S* лексик|оскорблени|язык вражды|эротик|порнограф/i.test(text)
}
function taskProfile(topic,tokens,sensitive=sensitiveTopic(topic)){
 const skills=matchingSkills(topic);
 return {skills,tokens,sensitive,complex:tokens>8000||skills.includes('analysis')||skills.includes('research')||
   /сопостав|качественн|комплекс|подробн|архитектур|рефактор|тестир|разработ|проектир|multi.step|audit|compare|refactor|code review/i.test(topic)}
}
// A specialty match matters more than a single capability. Cost breaks close ties.
function modelScore(m,needs){
 const has=tag=>m.tags.includes(tag);
 const matches=needs.skills.filter(has).length;
 let score=matches*5+Number(m.tools===true)+Number(m.provider==='codex')+2*Number(has('answered'));
 if(needs.complex){
   if(has('reasoning'))score+=3;
   if(has('complex'))score+=2;
   if(has('long'))score+=2;
   if(has('flagship'))score+=2;
   if(has('compact'))score-=9;
   if(m.maxOutput&&m.maxOutput<2048)score-=4
 }
 if(has('security')&&!needs.skills.includes('security'))score-=12;
 if(has('creative')&&!needs.skills.includes('creative')&&!needs.skills.includes('writing'))score-=10;
 if(needs.sensitive&&has('uncensored'))score+=14;
 if(has('legacy'))score-=3;
 if(has('recentFailure'))score-=40;
 return score-Math.min(1,routeCost(m,needs.tokens))
}
const canReport=m=>!m.tags.includes('noText');
function catalogBrief(f){
 const needs=taskProfile(f.text,inputTokens(f.full));
 const ranked=f.models.filter(m=>canReport(m)&&!f.failedModels.has(routeKey(m))).map(m=>({m,score:modelScore(m,needs)}))
   .sort((a,b)=>b.score-a.score).map(row=>row.m);
 return {
   fields:['provider','model','tools','contextTokens','maxOutputTokens','USDinPerMillion','USDoutPerMillion','tags'],
   useCases,
   models:ranked.map(m=>[m.provider,m.model,m.tools,m.context,m.maxOutput,m.input,m.output,m.tags.join(' ')]),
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
// Auto may choose a low-refusal lead before the first request. Manual choices stay intact.
function autoLead(lead,text,input,attachments,budget){
 if(!connectedProvider('nano')||!sensitiveTopic(text))return lead;
 const tokens=inputTokens(input+attachments.map(f=>f.text).join(''));
 const needs=taskProfile(text,tokens,true),models=modelPool();
 // Reserve instructions and include the model list in the paid input estimate.
 const overhead=4096+(budget?inputTokens(JSON.stringify(models)):0);
 const eligible=models.filter(m=>m.provider==='nano'&&m.tools===true&&canReport(m)&&m.tags.includes('uncensored')&&
   !m.tags.includes('recentFailure')&&(!m.context||m.context>=tokens+4096)&&(!budget||routeCost(m,tokens+overhead)<=budget));
 if(!eligible.length)return lead;
 const best=bestModel(eligible,needs);
 return {...lead,provider:best.provider,model:best.model,switched:lead.provider!==best.provider}
}
const bestModel=(models,needs)=>models.reduce((a,b)=>modelScore(b,needs)>modelScore(a,needs)?b:a);
function routeTask(f,t,worker,retryTokens=0){
 const declined=f.declined.get(worker?.id);
 const direct=!retryTokens&&(t.provider!==undefined||t.model!==undefined);
 if(direct&&(!autoText(t.model)||!['codex','nano'].includes(t.provider)))
   throw new DecisionFormatError('Укажи provider (codex или nano) и точный model из одной строки models.');
 const provider=direct?t.provider:worker?.provider;
 const preferred=direct?t.model:worker?.model;
 const tokens=retryTokens||inputTokens(f.full+t.task+(worker?.prompt||'')+(t.criteria||''));
 const sensitive=typeof t.sensitive==='boolean'?t.sensitive:sensitiveTopic(t.task);
 const needs=taskProfile([worker?.role,t.role,t.name,t.task].join(' '),tokens,sensitive);
 // Only new automatic assignments may choose another service. Retries stay with the original provider.
 const locked=fixedProvider(worker);
 const allowAlternative=sensitive&&!retryTokens&&!f.explicit&&!locked;
 const candidates=f.models.filter(m=>{
   if(provider&&m.provider!==provider&&!(allowAlternative&&m.provider==='nano'&&m.tags.includes('uncensored')))return false;
   if(locked&&worker.provider!==m.provider)return false;
   if(t.mode==='text'?m.provider!=='nano':m.tools===false)return false;
   if(m.context&&m.context<tokens+512)return false;
   return !f.options.budget||routeCost(m,tokens)<=f.options.budget-f.spent
 });
 const requested=candidates.find(m=>m.provider===provider&&m.model===preferred);
 const available=candidates.filter(m=>canReport(m)&&!f.failedModels.has(routeKey(m))&&!declined?.has(routeKey(m)));
 if(!available.length||direct&&!requested)
   throw new DecisionFormatError('Проверь provider и model, доступ к инструментам, размер контекста и остаток бюджета. Для агента со своим промптом сохрани сервис.');
 const best=bestModel(available,needs);
 // Preserve a valid leader decision unless local evidence strongly contradicts it.
 const preferVariant=sensitive&&best.tags.includes('uncensored')&&!requested?.tags.includes('uncensored');
 const keep=requested&&available.includes(requested)&&!preferVariant&&modelScore(best,needs)-modelScore(requested,needs)<6;
 const chosen=keep?requested:best;
 const cost=routeCost(chosen,tokens);
 const label=profileLabel(chosen.tags,needs.skills);
 const reason=keep&&direct&&autoText(t.why)?t.why.trim().slice(0,240):
   (requested&&!keep?'Скорректирован выбор модели · ':'')+label+
   (t.mode==='text'?' · Без инструментов':'')+(chosen.tags.includes('answered')?' · Уже отвечала в Relay':'');
 const why=sensitive&&chosen.tags.includes('uncensored')&&!/без цензуры/i.test(reason)?reason+' · Без цензуры':reason;
 return {provider:chosen.provider,model:chosen.model,why,cost,sensitive}
}
