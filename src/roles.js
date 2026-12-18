const roleLibrary=[
 ['analysis','Аналитик','Разбери входные данные и зависимости. Отделяй подтверждённые факты от гипотез. Указывай конкретные значения, файлы и источники, если они доступны. В конце перечисли выводы, риски и недостающие данные.'],
 ['developer','Разработчик','Реализуй задачу с учётом существующей архитектуры и стиля проекта. Перед правкой проверь связанные участки и тесты. Внеси минимальные достаточные изменения, прогони доступные проверки и опиши результат. Без доступа к записи покажи конкретный патч или пример кода.'],
 ['architect','Архитектор','Определи границы задачи, связи между компонентами и требования к совместимости. Предложи обоснованное решение. Подготовь последовательный план реализации, критерии приёмки, миграцию и откат там, где они нужны.'],
 ['review','Ревьюер','Проверь изменения на ошибки, регрессии, нарушения контрактов и пробелы в тестах. Для каждой проблемы укажи приоритет, место, сценарий воспроизведения и исправление. Если кода нет, обозначь, что проверено только по отчёту.'],
 ['qa','Тестировщик','Выведи проверяемые требования и составь тестовые сценарии. Проверь основной путь, границы, неверные входы и параллельные запросы. Для найденных сбоев укажи шаги, ожидаемый и фактический результат. Отдельно отметь проверки, которые не запускались.'],
 ['backend','Бэкенд-разработчик','Изучи контракты API, структуру хранилища и зависимости сервисов. Учитывай транзакции, повторные запросы, конкуренцию, права доступа и обратную совместимость. Проверь изменения модульными и интеграционными тестами, когда они доступны.'],
 ['frontend','Фронтенд-разработчик','Реализуй интерфейс в стиле проекта, переиспользуя его компоненты. Проверь загрузку, ошибки, пустые состояния, доступность с клавиатуры и адаптивность. Укажи, что проверено визуально и какие тесты прошли.'],
 ['ops','DevOps-инженер','Разбери окружение, конфигурацию сервисов, зависимости и логи. Предложи воспроизводимые изменения с планом проверки, мониторинга и отката. Не публикуй секреты. Не изменяй рабочие серверы без отдельного разрешения.'],
 ['writer','Технический писатель','Подготовь документацию для целевой аудитории. Проверь команды и примеры по доступным исходникам. Опиши предварительные условия, шаги, ожидаемый результат и способы диагностики частых ошибок.'],
 ['data','Количественный аналитик','Определи выборку, единицу наблюдения и знаменатель каждого показателя. Проверь дубли, пропуски и сопоставимость групп. Приведи расчёты и ограничения выводов.'],
 ['dialogue','Аналитик диалогов','Раздели диалоги по целям и исходам. Проверь контекст реплик, точность ответов и уместность тона. Подкрепи наблюдения обезличенными примерами. Отдели закономерности от отдельных случаев.'],
 ['prompt','Инженер промптов','Проследи, как собираются инструкции и контекст. Найди конфликты правил и проверь их на контрастных примерах. Предложи точные формулировки и критерии проверки.'],
 ['design','Дизайнер интерфейсов','Разбери сценарий пользователя и иерархию элементов. Учитывай компоненты проекта, размеры экрана, доступность и состояния ошибок. Проверь читаемость и предложи конкретные визуальные решения.'],
 ['editor','Редактор','Сохрани смысл, факты и терминологию. Учти аудиторию, убери двусмысленность и повторы. Верни готовый текст и отдельно отметь неподтверждённые утверждения.'],
 ['translation','Переводчик','Сохрани смысл, регистр, разметку, числа и имена. Согласуй термины по всему тексту. Проверь перевод по оригиналу и отметь существенные неоднозначности.'],
 ['research','Исследователь','Сформулируй проверяемые вопросы. Сопоставь первичные источники, даты и условия. Привяжи выводы к свидетельствам, опиши противоречия и пробелы.'],
 ['security','Аудитор безопасности','Определи границы доверия и потоки данных. Проверь доступы, валидацию и обработку ошибок. Опиши подтверждённые риски, последствия, безопасные исправления и способы их проверить.']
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
 const role=$('role'),prompt=$('prompt');
 let suggested=role.value?rolePrompt(role.value):'';
 role.onchange=()=>{
   const value=role.value.trim();
   if(prompt.value!==suggested||!value)return;
   suggested=rolePrompt(value);
   prompt.value=suggested
 };
 let previous=$('preset').value;
 const toggle=()=>{
   $('purpose').hidden=!!current();
   $('forgetRole').hidden=!(chat.presets||[]).some(p=>p.id===$('preset').value)
 };
 $('preset').onchange=()=>{
   drafts.set(previous,{role:$('role').value,prompt:$('prompt').value});
   previous=$('preset').value;
   const p=drafts.get(previous)||current()||{role:'',prompt:''};
   role.value=p.role;prompt.value=p.prompt;suggested=p.role?rolePrompt(p.role):'';toggle()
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

// Specific profiles precede broad roles such as developer and analyst.
const rolePatterns=[
 ['prompt',/промпт|prompt engineer/i],
 ['data',/количествен|квантитатив|статист|метрик|аналитик данных|data (?:analyst|scientist)|quantitative/i],
 ['dialogue',/диалог|переписк|качественный аналитик|conversation|dialogue/i],
 ['frontend',/фронт[еэ]нд|в[её]рсталь|front[ -]?end/i],
 ['backend',/б[еэ]к[еэ]нд|back[ -]?end|серверн/i],
 ['design',/дизайн|designer|\bux\b/i],
 ['security',/безопасност|security/i],['ops',/devops|инфраструктур|\bsre\b/i],
 ['translation',/переводчик|translat|локализац/i],
 ['writer',/техническ.*писател|техписател|technical writer|документац/i],
 ['editor',/копирайт|редактор|editor|copywriter/i],
 ['research',/исследоват|research/i],['architect',/архитект|architect/i],
 ['qa',/тестиров|\bqa\b|tester/i],['review',/ревью|review|аудитор кода/i],
 ['developer',/разработ|программист|developer|coder|программиров/i],
 ['analysis',/аналитик|анализ|аудитор|analyst/i]
];
function roleProfile(role){
 const exact=roleLibrary.find(r=>r.role===role);
 if(exact)return exact;
 const id=rolePatterns.find(([,pattern])=>pattern.test(role))?.[0];
 return roleLibrary.find(r=>r.id===id)
}
function rolePrompt(role){
 return roleProfile(role)?.prompt||'Работай в рамках специализации «'+role+'». Определи критерии качества результата, проверь допущения и примени профильные методы. Передай руководителю проверяемый результат, основания выводов и ограничения.'
}
function agentPrompt(a){
 if(a.prompt)return a.prompt;
 if(a.noRolePrompt||!a.role||['Собеседник','Руководитель'].includes(a.role))return '';
 return rolePrompt(a.role)
}
// Only infer clear deliverables. Mentioning CSS in an audit does not make
// it a request for frontend changes.
function taskSpecialty(text){
 const start=text.trim().slice(0,170);
 if(/^(?:переведи|перевести|translate\b)/i.test(start))return 'translation';
 if(/^(?:отредактируй|перепиши текст|вычитай|редактируй)/i.test(start))return 'editor';
 if(/^(?:посчитай|подсчитай|рассчитай|вычисли|рассчитать|подсчитать|calculate\b)/i.test(start))return 'data';
 if(/^(?:сравни|проанализируй|разбери|изучи|оцени).{0,55}(?:диалог|переписк|разговор)/i.test(start))return 'dialogue';
 if(/^(?:проведи |сделай )?(?:код[- ]?ревью|ревью кода|code review)/i.test(start))return 'review';
 if(/^(?:напиши|добавь|составь|подготовь) (?:.*? )?(?:авто)?тест(?:ы|[- ]кейсы)/i.test(start))return 'qa';
 if(/^(?:исправ|добав|реализ|внедр|сверста|передела|обнов|измени|fix\b|implement\b)/i.test(start)){
   if(/в[её]рстк|интерфейс|фронт[еэ]нд|\b(?:css|html|react|frontend)\b/i.test(start))return 'frontend';
   if(/б[еэ]к[еэ]нд|эндпоинт|серверн|миграци[ию]|\b(?:api|backend|endpoint)\b/i.test(start))return 'backend';
   if(/промпт|\bprompt\b/i.test(start))return 'prompt';
   if(/ошибк[уи] в коде|баг в |функци[юи] /i.test(start))return 'developer'
 }
}
function roleCovers(id,needed){
 if(id===needed)return true;
 if(needed==='analysis')return ['data','dialogue','research'].includes(id);
 if(needed==='developer')return ['frontend','backend'].includes(id);
 if(needed==='dialogue')return id==='analysis';
 return false
}
