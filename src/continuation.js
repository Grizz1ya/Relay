// New turns persist the leader's decision. Never reinterpret old wording.
function continuesTurn(origin){
 return origin.relation==='resume'||origin.relation==='repeat'||origin.relation==='followup'
}

// Before 5.13.12 a BLOCKED result interrupted the turn. Its first 500
// characters identify the final diagnostic without replaying progress logs.
function legacyDiagnostic(origin,m){
 const prefix=m.name+' · ';
 if(!autoText(origin.problem)||!origin.problem.startsWith(prefix))return;
 const fragment=origin.problem.slice(prefix.length),at=m.text.lastIndexOf(fragment);
 if(at>=0&&reportStatus(fragment)==='blocked')return m.text.slice(at)
}

function restoredSteps(origin,turn){
 const steps=new Map();
 for(const m of turn){
   if(Array.isArray(m.plan))for(const t of m.plan){
     if(autoText(t?.assignment))steps.set(t.stepId,{agent:t.agent,assignment:t.assignment,mode:t.mode,status:'deferred'})
   }
   if(!autoText(m.assignment)||m.pending)continue;
   const planned=steps.get(m.stepId);
   const diagnostic=origin.interrupted&&legacyDiagnostic(origin,m);
   const accepted=['Принято','Принято с оговоркой'].includes(m.verdict);
   // Never include unfinished output. Older cancelled runs have no reliable
   // completion record unless their supervisor already accepted a result.
   if(origin.interrupted&&!diagnostic&&!accepted&&!m.reportStatus&&m.transport!=='answered'&&!planned)continue;
   const failed=m.err||['failed','refused'].includes(m.reportStatus);
   const partial=!!(diagnostic||m.partial);
   let status='reported';
   if(failed)status=m.reportStatus||'interrupted';
   else if(accepted)status='accepted';
   else if(partial)status='partial';
   else if(['На доработку','Не подтверждено'].includes(m.verdict))status='revise';
   const assignment=planned?.assignment||m.assignment;
   steps.set(m.stepId||m,{agent:m.name,assignment,mode:planned?.mode,access:m.permission,status,
     correction:assignment!==m.assignment?m.assignment:undefined,
     partial,blocker:m.blocker,verdict:m.verdict,reason:m.reason,actionsStarted:m.actionsStarted,
     report:failed?undefined:diagnostic||m.text})
 }
 return [...steps.values()]
}

function excerpt(text,limit){
 if(!autoText(text)||text.length<=limit)return text;
 if(limit<8)return '…';
 const tail=Math.floor(limit/4);
 return text.slice(0,limit-tail-3)+'\n…\n'+text.slice(-tail)
}

// Read only contiguous continuations for the same leader service. Rebuild
// from the original messages, without recursively storing copies of reports.
function previousAttempt(history,provider){
 const steps=[];
 let request,turn=[],actionsStarted=false;
 for(let i=history.length-1;i>=0;i--){
   const origin=history[i];
   if(origin.a!=='user'){turn.push(origin);continue}
   const messages=turn.reverse().filter(m=>m.taskId===origin.taskId);
   turn=[];
   if(origin.controlOnly)continue;
   const lead=messages.findLast(m=>!m.assignment&&!m.reviewFor);
   if(!lead&&origin.interrupted&&!origin.relation)continue;
   if(lead?.provider!==provider)break;
   if(origin.interrupted||lead.outcome||messages.some(m=>m.verdict)){
     const restored=restoredSteps(origin,messages);
     // A final status message can follow the actual tool call. Inspect all
     // leader messages in this turn, without replaying unfinished output.
     const unfinished=origin.interrupted||lead.outcome==='blocked'||lead.outcome==='partial';
     const pendingActions=unfinished&&messages.some(m=>
       !m.assignment&&!m.reviewFor&&m.provider===provider&&m.actionsStarted);
     const interruptedPlan=origin.interrupted&&origin.relation&&lead.internal;
     if(restored.length||pendingActions||interruptedPlan){
       if(pendingActions)actionsStarted=true;
       request=origin.text;
       steps.unshift(...restored)
     }
   }
   if(origin.relation?!continuesTurn(origin):steps.length||origin.problem==='Остановлено пользователем')break
 }
 if(!steps.length&&!autoText(request))return;
 return {request,steps,actionsStarted:actionsStarted||undefined}
}

// Budget the model's copy only. Duplicate checks always see the full tasks.
// Divide space left by short reports among longer ones.
function progressForPrompt(attempt,limit=85000){
 if(JSON.stringify(attempt).length<=limit)return attempt;
 const budget=Math.floor(limit/(attempt.steps.length+1));
 const steps=attempt.steps.map(step=>({...step,
   assignment:excerpt(step.assignment,Math.floor(budget/4)),
   reason:excerpt(step.reason,Math.floor(budget/10)),
   correction:excerpt(step.correction,Math.floor(budget/10)),
   report:undefined}));
 const summary={...attempt,request:excerpt(attempt.request,budget),steps};
 let remaining=limit-JSON.stringify(summary).length;
 const indices=steps.map((s,i)=>i).filter(i=>attempt.steps[i].report);
 indices.sort((a,b)=>attempt.steps[a].report.length-attempt.steps[b].report.length);
 indices.forEach((i,k)=>{
   const share=Math.floor(remaining/(indices.length-k));
   steps[i].report=excerpt(attempt.steps[i].report,share);
   remaining-=JSON.stringify(steps[i].report).length+10
 });
 return summary
}

// Check the work itself, not the assignee. Reordered long audit briefs
// often differ in wording, while short task names need an exact match.
function sameAssignment(a,b,allowSimilar=true){
 const normalize=s=>s.trim().toLowerCase().replace(/\s+/g,' ').replace(/[.!?]+$/,'');
 if(normalize(a)===normalize(b))return true;
 if(!allowSimilar)return false;
 // Short filenames drop out of the word overlap below. Distinct paths
 // should not turn two otherwise identical briefs into a duplicate.
 const files=s=>new Set((s.toLowerCase().match(/[\p{L}\p{N}_./-]+/gu)||[])
   .map(token=>token.replace(/\.$/,'')).filter(token=>token.length>1&&token.includes('.')));
 const left=files(a),right=files(b);
 if(left.size&&right.size&&![...left].some(file=>right.has(file)))return false;
 const words=s=>new Set((s.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu)||[]).map(w=>w.slice(0,6)));
 const x=words(a),y=words(b);
 if(Math.min(x.size,y.size)<12)return false;
 const common=[...x].filter(w=>y.has(w)).length;
 const threshold=Math.min(x.size,y.size)<40?0.8:0.55;
 return common>=Math.max(x.size,y.size)*threshold
}
// A change of agent is not a change of conditions. Compare the work and
// the actual permission, including earlier rounds and saved continuations.
function repeatsBlockedWork(f,t){
 if(!autoText(t?.task))return false;
 const access=runPermission(f,t);
 const matches=r=>r.status==='partial'&&(r.blocker==='policy'||
   r.access===access&&!(r.mode==='read'&&t.mode==='work'&&r.blocker==='access'))&&
   sameAssignment(r.correction||r.task||r.assignment,t.task);
 if(f.reports.some(matches)||f.historyRounds.some(round=>round.reports.some(matches)))return true;
 const changed=f.intent?.changedInput||f.origin?.files?.length||f.intent?.relation==='repeat';
 return f.progress?.steps.some(s=>s.mode&&(!changed||s.blocker==='policy')&&matches(s))
}
function repeatsCompletedWork(f,tasks,checks=[]){
 // An approved inspection can legitimately precede a write with the same
 // title. A different worker alone is not a new task.
 const repeats=(assignment,mode,allowSimilar)=>tasks.some(t=>autoText(t?.task)&&
   !(mode==='read'&&t.mode==='work')&&sameAssignment(assignment,t.task,allowSimilar));
 // In a live plan, templated assignments often differ only by a target.
 // Reserve approximate matching for reconstructing old assignments.
 const approved=(reports,verdicts)=>reports.some(r=>
   verdicts.some(c=>c.agent===r.agent&&c.pass)&&repeats(r.task,r.mode,false));
 if(approved(f.reports,checks)||f.historyRounds.some(r=>approved(r.reports,r.checks)))return true;
 // An explicit redo concerns work from previous turns only.
 return f.intent?.relation!=='repeat'&&f.progress?.steps.some(s=>
   ['accepted','reported'].includes(s.status)&&repeats(s.assignment,s.mode,true))
}
