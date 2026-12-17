const roleLibrary=[
 ['analysis','Аналитик','Разбери входные данные и зависимости. Отделяй подтверждённые факты от гипотез. Указывай конкретные значения, файлы и источники, если они доступны. В конце перечисли выводы, риски и недостающие данные.'],
 ['developer','Разработчик','Реализуй задачу с учётом существующей архитектуры и стиля проекта. Перед правкой проверь связанные участки и тесты. Внеси минимальные достаточные изменения, прогони доступные проверки и опиши результат. Без доступа к записи покажи конкретный патч или пример кода.'],
 ['architect','Архитектор','Определи границы задачи, связи между компонентами и требования к совместимости. Предложи обоснованное решение. Подготовь последовательный план реализации, критерии приёмки, миграцию и откат там, где они нужны.'],
 ['review','Ревьюер','Проверь изменения на ошибки, регрессии, нарушения контрактов и пробелы в тестах. Для каждой проблемы укажи приоритет, место, сценарий воспроизведения и исправление. Если кода нет, обозначь, что проверено только по отчёту.'],
 ['qa','Тестировщик','Выведи проверяемые требования и составь тестовые сценарии. Проверь основной путь, границы, неверные входы и параллельные запросы. Для найденных сбоев укажи шаги, ожидаемый и фактический результат. Отдельно отметь проверки, которые не запускались.'],
 ['backend','Бэкенд-разработчик','Изучи контракты API, структуру хранилища и зависимости сервисов. Учитывай транзакции, повторные запросы, конкуренцию, права доступа и обратную совместимость. Проверь изменения модульными и интеграционными тестами, когда они доступны.'],
 ['frontend','Фронтенд-разработчик','Реализуй интерфейс в стиле проекта, переиспользуя его компоненты. Проверь загрузку, ошибки, пустые состояния, доступность с клавиатуры и адаптивность. Укажи, что проверено визуально и какие тесты прошли.'],
 ['ops','DevOps-инженер','Разбери окружение, конфигурацию сервисов, зависимости и логи. Предложи воспроизводимые изменения с планом проверки, мониторинга и отката. Не публикуй секреты. Не изменяй рабочие серверы без отдельного разрешения.'],
 ['writer','Технический писатель','Подготовь документацию для целевой аудитории. Проверь команды и примеры по доступным исходникам. Опиши предварительные условия, шаги, ожидаемый результат и способы диагностики частых ошибок.']
].map(([id,name,prompt])=>({id,name,prompt,role:name}));
const availableRoles=()=>[...roleLibrary,...(chat.presets||[])];
function presetSelect(a){
 return `<div><label for="preset">Роль</label><select id="preset">${options([['','Своя роль'],...availableRoles().map(p=>[p.id,p.name])],a.preset||'')}</select></div>`
}
function purposeField(a){
 return `<div id="purpose" hidden><label for="role">Назначение</label><input id="role" maxlength="260" value="${esc(a.role)}" placeholder="Например, анализ логов"></div>`
}
function customControls(){
 return `<div class="custom"><label><input type="checkbox" id="customRole">Сохранить как пресет этого чата</label><button data-act="forgetRole" class="danger" id="forgetRole" hidden>Удалить пресет</button></div>
 <input id="presetName" maxlength="55" placeholder="Название нового пресета" hidden>`
}
function initRoles(a){
 const current=()=>availableRoles().find(p=>p.id===$('preset').value);
 const drafts=new Map();
 let previous=$('preset').value;
 const toggle=()=>{
   $('purpose').hidden=!!current();
   $('forgetRole').hidden=!(chat.presets||[]).some(p=>p.id===$('preset').value)
 };
 $('preset').onchange=()=>{
   drafts.set(previous,{role:$('role').value,prompt:$('prompt').value});
   previous=$('preset').value;
   const p=drafts.get(previous)||current()||{role:'',prompt:''};
   $('role').value=p.role;$('prompt').value=p.prompt;toggle()
 };
 $('customRole').onchange=()=>{$('presetName').hidden=!$('customRole').checked;if($('customRole').checked)$('presetName').focus()};
 toggle()
}
function saveRole(a){
 a.preset=$('preset').value||'';
 if(!$('customRole').checked)return true;
 const name=$('presetName').value.trim();
 if(!name||availableRoles().some(p=>p.name.toLowerCase()===name.toLowerCase())){
   notice('Укажи уникальное название пресета');return false
 }
 a.preset=uid();
 (chat.presets??=[]).push({id:a.preset,name,role:a.role,prompt:a.prompt});
 return true
}
function forgetRole(){
 const id=$('preset').value;
 if(!chat.presets?.some(p=>p.id===id))return;
 chat.presets=chat.presets.filter(p=>p.id!==id);
 for(const a of chat.agents)if(a.preset===id)a.preset='';
 $('preset').value='';$('preset').innerHTML=options([['','Своя роль'],...availableRoles().map(p=>[p.id,p.name])],'');
 $('forgetRole').hidden=true;$('purpose').hidden=false;save();notice('Пресет удалён. Инструкции агентов сохранены.')
}
