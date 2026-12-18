let projects=[],projectEdit=null;
const projectBy=id=>projects.find(p=>p.id===id);
const currentProject=()=>projectBy(chat.projectId);
const roots=()=>currentProject()?.folders||[];
const leaf=path=>path.split('/').filter(Boolean).pop()||'/';
function restoreProjects(state){
 projects=state.projects||[];
 for(const c of chats){
   // Import the old per-chat folder binding, without merging distinct roots by basename.
   if(c.folder&&!projectBy(c.projectId)){
     let same=projects.find(p=>p.folders.length===1&&p.folders[0]===c.folder);
     if(!same){
       let name=leaf(c.folder),suffix=2;
       while(projects.some(p=>p.name===name))name=leaf(c.folder)+' '+suffix++;
       same={name,id:uid(),folders:[c.folder]};projects.push(same)
     }
     c.projectId=same.id
   }
   if(!projectBy(c.projectId))c.projectId='';
   delete c.folder
 }
 for(const r of ledger)if(r.project===undefined)r.project=chats.find(c=>c.id===r.chat)?.projectId||''
}
function scrollChatTitle({target}){
 if(!target.matches('.hist'))return;
 const label=target.querySelector('.chatTitle span');
 const distance=label.scrollWidth-label.clientWidth;
 label.classList.toggle('marquee',distance>0);
 label.style.setProperty('--travel',distance)
}
function list(){
 const q=$('search').value.toLowerCase().trim();
 function rows(cs){
  return cs.map(c=>`<div class="hist ${c===chat?'active':''}">
    <button data-act="chat" data-id="${esc(c.id)}" title="${esc(c.title)}">
      ${jobs.has(c)?'<i class="dot busy" title="В работе"></i>':c.unread?'<i class="dot on" title="Новый результат"></i>':''}
      <span class="chatTitle"><span>${esc(c.title)}</span></span>
    </button>
    <button data-act="rename" data-id="${esc(c.id)}" title="Настройки чата">${icon('sliders')}</button>
  </div>`).join('')
 }
 const groups=projects.map(p=>{
   const all=chats.filter(c=>c.projectId===p.id);
   const match=[p.name,...p.folders].some(t=>t.toLowerCase().includes(q));
   const visible=match?all:all.filter(c=>c.title.toLowerCase().includes(q));
   if(!match&&!visible.length)return '';
   const open=!p.folded||q;
   return `<section class="projectGroup ${chat.projectId===p.id?'selectedProject':''}">
    <div class="projectHead"><button data-act="fold" data-id="${p.id}" title="${esc(p.name)}"><i class="${open?'':'folded'}">${icon('down')}</i>${icon('folder')}<span>${esc(p.name)}</span></button>
    <button data-act="newIn" data-id="${p.id}" title="Новый чат в проекте">${icon('plus')}</button><button data-act="editProject" data-id="${p.id}" title="Настройки проекта">${icon('sliders')}</button></div>
    ${open?'<div class="branch">'+(rows(visible)||'<button class="link" data-act="newIn" data-id="'+p.id+'">Создать чат</button>')+'</div>':''}</section>`
 }).join('');
 const free=rows(chats.filter(c=>!c.projectId&&c.title.toLowerCase().includes(q)));
 $('chats').innerHTML=groups+(free?'<div class="loose">Чаты вне проектов</div>'+free:'')||'<div class="empty">'+(q?'Ничего не найдено':'Здесь появятся проекты и чаты')+'</div>';
}
function newIn(id=''){
 const p=projectBy(id);
 if(p)p.folded=false;
 $('search').value='';
 change(fresh(p?.id||''))
}
function projectForm(id,bind=false){
 const prev=projectBy(id);
 projectEdit={id:prev?.id||uid(),bind,folders:[...(prev?.folders||[])]};
 modal(prev?'Настройки проекта':'Новый проект',`
 <label for="pname">Название проекта</label><input id="pname" maxlength="70" value="${esc(prev?.name||'')}" placeholder="Например, Skupka">
 <div class="row rootHead"><b>Рабочие папки</b><button data-act="addRoots" class="link">${icon('plus')}Добавить папки</button></div>
 <div id="roots"></div>
 <p>Все агенты запускают Codex из основной папки. В режиме правок доступны все папки проекта. Содержимое открытых файлов и вывод команд могут попасть к провайдеру выбранной модели.</p>
 <small>${prev?'Папки изменятся во всех чатах проекта. Режимы доступа сохранятся.':bind?'Текущий чат вместе с агентами перейдёт в этот проект.':'У каждого чата свои агенты, история и разрешения.'}</small>
 <div class="foot">${prev?'<button class="danger" data-act="deleteProject">Удалить проект</button>':''}<button data-act="close">Отмена</button><button class="primary" data-act="saveProject">${prev?'Сохранить':'Создать проект'}</button></div>`,'projectForm');
 renderFolders();$('pname').focus()
}
function renderFolders(){
 $('roots').innerHTML=projectEdit.folders.map((path,i)=>`<div class="rootItem">
  ${icon('folder')}<div><b>${esc(leaf(path))}</b><small>${esc(path)}</small></div>
  ${i===0?'<span class="badge">Основная</span>':'<button data-act="primaryRoot" data-i="'+i+'">Сделать основной</button>'}
  <button data-act="removeRoot" data-i="${i}" title="Отвязать папку">${icon('x')}</button></div>`).join('')||
  `<button data-act="addRoots" class="rootEmpty">${icon('folder')}Выбрать папку на Mac</button>`
}
function pickedFolders(paths){
 if(tab!=='projectForm'||!$('modal').open)return;
 projectEdit.folders=[...new Set([...projectEdit.folders,...paths.filter(p=>p.startsWith('/'))])];
 if(!$('pname').value.trim()&&projectEdit.folders.length)$('pname').value=leaf(projectEdit.folders[0]).slice(0,70);
 renderFolders()
}
function storeProject(){
 const name=$('pname').value.trim(),{id,folders,bind}=projectEdit;
 if(!name)return notice('Введи название проекта');
 if(!folders.length)return notice('Добавь хотя бы одну рабочую папку');
 if(projects.some(p=>p.id!==id&&p.name.toLowerCase()===name.toLowerCase()))return notice('Проект с таким именем уже есть');
 const existing=projectBy(id);
 if(existing)Object.assign(existing,{folders,name});
 else projects.unshift({id,name,folders});
 $('modal').close();$('search').value='';
 if(!existing&&!bind)return newIn(id);
 if(bind)chat.projectId=id;
 render();save()
}
function chooseProject(){
 const p=currentProject();
 modal('Проект чата',`<p>При переносе сохраняются история, агенты и режим доступа чата. Следующий запуск Codex использует папки выбранного проекта.</p>
 <div class="choices">${projects.map(item=>`<button data-act="bind" data-id="${item.id}">${icon('folder')}<span>${esc(item.name)}<small>${esc(item.folders.join(' · '))}</small></span>${item===p?icon('check'):''}</button>`).join('')}</div>
 <div class="foot">${p?'<button data-act="bind" class="danger">Вне проекта</button><button data-act="editProject" data-id="'+p.id+'">Настроить</button>':''}<button data-act="createHere" class="primary">Создать проект</button></div>`)
}
function projectAction(act,id,i){
 const projectId=act==='saveProject'?projectEdit.id:id;
 if(['dropProject','saveProject'].includes(act)&&[...jobs.keys()].some(c=>c.projectId===projectId))
   return notice('В проекте идёт работа. Дождись завершения перед изменением папок.');
 switch(act){
  case 'fold':{const p=projectBy(id);p.folded=!p.folded;list();save();break}
  case 'newProject':projectForm();break;
  case 'createHere':projectForm(null,true);break;
  case 'editProject':projectForm(id);break;
  case 'folder':projects.length?chooseProject():projectForm(null,true);break;
  case 'addRoots':post('folder');break;
  case 'primaryRoot':case 'removeRoot':{
   const [path]=projectEdit.folders.splice(+i,1);
   if(act==='primaryRoot')projectEdit.folders.unshift(path);
   renderFolders();break
  }
  case 'saveProject':storeProject();break;
  case 'bind':{
   const p=projectBy(id);
   if(p)p.folded=false;
   chat.projectId=p?.id||'';$('modal').close();save();render();break
  }
  case 'deleteProject':
   modal('Удалить проект?',`<p>Чаты останутся в разделе «Чаты вне проектов». Папки и файлы на Mac останутся на месте.</p><div class="foot"><button data-act="close">Отмена</button><button class="danger" data-act="dropProject" data-id="${projectEdit.id}">Удалить проект</button></div>`);break;
  case 'dropProject':
   projects=projects.filter(p=>p.id!==id);
   for(const c of chats)if(c.projectId===id)c.projectId='';
   $('modal').close();save();render();break
 }
}
