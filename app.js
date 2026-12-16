const $ = s => document.querySelector(s);
const DAY_START_HOUR=15;
const habitDayDate = (d=new Date()) => { const x=new Date(d); if(x.getHours()<DAY_START_HOUR)x.setDate(x.getDate()-1); x.setHours(12,0,0,0); return x; };
const todayKey = (d=new Date()) => { const x=habitDayDate(d); return `${x.getFullYear()}-${String(x.getMonth()+1).padStart(2,'0')}-${String(x.getDate()).padStart(2,'0')}`; };
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`);
const weekday = d => d.getDay();
const dateFromKey = key => new Date(`${key}T15:00:00`);
const fmtDate = d => new Intl.DateTimeFormat('ru-RU',{weekday:'long',day:'numeric',month:'long'}).format(d);
let state = {habits:[],logs:{}}, activeFilter='Все', currentPage='home', calendarMonth=new Date(), selectedDate=todayKey();
const DB_NAME='HabitFlowDB', DB_VERSION=1, DB_STORE='app';
let db=null, storageMode='Инициализация…';
function validState(x){return !!(x&&Array.isArray(x.habits)&&x.logs&&typeof x.logs==='object')}
function readLegacy(){try{const x=JSON.parse(localStorage.getItem('habitflow-v1'));return validState(x)?x:null}catch(e){return null}}
function openDatabase(){return new Promise((resolve,reject)=>{if(!('indexedDB' in window))return reject(new Error('IndexedDB недоступен'));const req=indexedDB.open(DB_NAME,DB_VERSION);req.onupgradeneeded=()=>{const d=req.result;if(!d.objectStoreNames.contains(DB_STORE))d.createObjectStore(DB_STORE)};req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error||new Error('Не удалось открыть IndexedDB'))})}
function dbGet(){return new Promise((resolve,reject)=>{const tx=db.transaction(DB_STORE,'readonly'),req=tx.objectStore(DB_STORE).get('state');req.onsuccess=()=>resolve(req.result||null);req.onerror=()=>reject(req.error)})}
function dbPut(value){return new Promise((resolve,reject)=>{const tx=db.transaction(DB_STORE,'readwrite');tx.objectStore(DB_STORE).put(value,'state');tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error||new Error('Ошибка записи'));tx.onabort=()=>reject(tx.error||new Error('Запись отменена'))})}
async function initializeStorage(){
  try{
    db=await openDatabase();
    const stored=await dbGet();
    if(validState(stored)){state=stored;storageMode='IndexedDB — активно';}
    else {const legacy=readLegacy();state=legacy||{habits:[],logs:{}};if(legacy)await dbPut(state);storageMode=legacy?'IndexedDB — данные перенесены':'IndexedDB — активно';}
    try{if(navigator.storage?.persist){const persisted=await navigator.storage.persist();storageMode+=persisted?' · постоянное хранение запрошено':' · браузер управляет очисткой';}}catch(e){}
  }catch(err){const legacy=readLegacy();state=legacy||{habits:[],logs:{}};storageMode='Резервный режим localStorage';console.warn('HabitFlow storage:',err)}
  render();updateStorageStatus();
}
async function save(){
  let saved=false;
  try{if(db){await dbPut(state);saved=true;}}
  catch(err){console.error('IndexedDB save failed:',err)}
  try{localStorage.setItem('habitflow-v1',JSON.stringify(state));saved=true;}
  catch(err){console.error('localStorage save failed:',err)}
  updateStorageStatus(saved?'Данные сохранены на этом устройстве':'Не удалось сохранить данные');
  if(!saved)toast('Ошибка сохранения. Экспортируй резервную копию.');
  return saved;
}
function updateStorageStatus(message){const el=$('#storageStatus');if(el)el.textContent=message||storageMode;}
function scheduled(h,date){const d=weekday(date);if(h.schedule==='daily')return true;if(h.schedule==='weekdays')return d>=1&&d<=5;if(h.schedule==='weekends')return d===0||d===6;return (h.days||[]).includes(d)}
function logStatus(id,key=todayKey()){return state.logs[key]?.[id]||''}
async function setStatus(id,status,key=todayKey()){if(key>todayKey())return;state.logs[key] ||= {};if(status)state.logs[key][id]=status;else delete state.logs[key][id];render();await save();toast(status==='done'?'Отметка сохранена!':'Отметка снята');}
function eligible(date){const key=todayKey(date);return state.habits.filter(h=>h.active!==false&&(!h.createdAt||h.createdAt<=key)&&scheduled(h,date))}
function pctFor(date){const hs=eligible(date);if(!hs.length)return 0;return Math.round(hs.filter(h=>logStatus(h.id,todayKey(date))).length/hs.length*100)}
function render(){const key=todayKey(),day=dateFromKey(key);const hs=eligible(day),done=hs.filter(h=>logStatus(h.id,key)==='done').length,remaining=Math.max(0,hs.length-done),p=hs.length?Math.round(done/hs.length*100):0;$('#dateLabel').textContent=fmtDate(day).toUpperCase();$('#completedCount').textContent=done;$('#totalCount').textContent=hs.length;$('#progressPercent').textContent=p+'%';$('#progressRing').style.setProperty('--progress',p+'%');$('#progressMessage').textContent=hs.length?(remaining===0?'Все запланированные привычки выполнены. Отличная работа!':`Осталось выполнить: ${remaining}. Не спеши — двигайся в своём темпе.`):'Добавь первую привычку и начни свой путь.';
renderHabits();renderWeek();renderCalendar();renderStats();}
function renderHabits(){const list=$('#habitList'),now=dateFromKey(todayKey());const all=eligible(now).filter(h=>activeFilter==='Все'||h.category===activeFilter);list.innerHTML='';all.forEach(h=>{const done=logStatus(h.id)==='done';const card=document.createElement('article');card.className='habit-card';card.innerHTML=`<div class="habit-emoji">${escapeHtml(h.icon||'✦')}</div><div class="habit-info"><div class="habit-title">${escapeHtml(h.name)}</div><div class="habit-meta">${escapeHtml(h.category)}${h.negative?' · отказ от привычки':''}</div></div><div class="habit-actions"><button class="check-btn ${done?'done':''}" aria-label="${done?'Снять отметку':'Отметить выполненной'}">${done?'✓':''}</button><button class="more-btn" aria-label="Редактировать">⋯</button></div>`;card.querySelector('.check-btn').addEventListener('click',()=>setStatus(h.id,done?'':'done'));card.querySelector('.more-btn').addEventListener('click',()=>openDialog(h));list.append(card);});$('#emptyState').classList.toggle('hidden',state.habits.length>0);if(state.habits.length===0)list.classList.add('hidden');else list.classList.remove('hidden');}
function renderWeek(){const wrap=$('#weekBars');wrap.innerHTML='';const now=dateFromKey(todayKey()),monday=new Date(now);monday.setDate(now.getDate()-(now.getDay()+6)%7);let total=0,n=0;for(let i=0;i<7;i++){const d=new Date(monday);d.setDate(monday.getDate()+i);const val=pctFor(d);if(d<=now){total+=val;n++}const el=document.createElement('div');el.className='day-bar';el.innerHTML=`<div class="bar-track"><div class="bar-fill" style="height:${val}%"></div></div><div class="day-label">${['Пн','Вт','Ср','Чт','Пт','Сб','Вс'][i]}</div>`;wrap.append(el);}$('#weekAverage').textContent+(total/n||0);$('#weekAverage').textContent=(n?Math.round(total/n):0)+'%';}
function renderCalendar(){const y=calendarMonth.getFullYear(),m=calendarMonth.getMonth();$('#monthTitle').textContent=new Intl.DateTimeFormat('ru-RU',{month:'long',year:'numeric'}).format(calendarMonth);const grid=$('#calendarGrid');grid.innerHTML='';['Пн','Вт','Ср','Чт','Пт','Сб','Вс'].forEach(x=>{const e=document.createElement('div');e.className='calendar-cell weekday';e.textContent=x;grid.append(e)});const first=(new Date(y,m,1).getDay()+6)%7,days=new Date(y,m+1,0).getDate();for(let i=0;i<first;i++){const e=document.createElement('div');grid.append(e)}for(let day=1;day<=days;day++){const d=new Date(y,m,day,15),key=todayKey(d),hs=eligible(d),logs=state.logs[key]||{},count=hs.filter(h=>logs[h.id]==='done').length,e=document.createElement('button');e.className='calendar-cell';e.textContent=day;if(count)e.classList.add('has-data');if(hs.length&&count===hs.length)e.classList.add('all-done');if(key===selectedDate)e.classList.add('selected');e.addEventListener('click',()=>{selectedDate=key;renderCalendar();renderSelectedDate()});grid.append(e)}renderSelectedDate();}
function renderSelectedDate(){
  const d=dateFromKey(selectedDate), hs=eligible(d), logs=state.logs[selectedDate]||{};
  const done=hs.filter(h=>logs[h.id]==='done').length, percent=hs.length?Math.round(done/hs.length*100):0;
  $('#selectedDateTitle').textContent=fmtDate(d);
  const summary=hs.length?`<div class="history-summary"><strong>${done} из ${hs.length} · ${percent}%</strong><span class="muted">Выполнение за этот день</span></div>`:'';
  const editable=selectedDate<=todayKey();
  const rows=hs.length?hs.map(h=>{const done=logs[h.id]==='done';return `<div class="history-row"><span>${escapeHtml(h.icon||'✦')} ${escapeHtml(h.name)}</span><button class="history-toggle ${done?'is-done':''}" data-habit-id="${escapeHtml(h.id)}" ${editable?'':'disabled'}>${done?'✓ Выполнено':editable?'＋ Отметить':'— Нет отметки'}</button></div>`}).join(''):'<p class="muted">На этот день привычки не запланированы.</p>';
  $('#selectedDateDetails').innerHTML=summary+rows+(editable&&hs.length?'<p class="history-hint">Можно добавить или снять отметку за выбранный день.</p>':'');
  $('#selectedDateDetails').querySelectorAll('[data-habit-id]').forEach(button=>button.addEventListener('click',()=>{const id=button.dataset.habitId;setStatus(id,logs[id]==='done'?'':'done',selectedDate)}));
}
function renderStats(){const calc=days=>{let done=0,total=0;for(let i=0;i<days;i++){const d=dateFromKey(todayKey());d.setDate(d.getDate()-i);const hs=eligible(d);total+=hs.length;done+=hs.filter(h=>logStatus(h.id,todayKey(d))==='done').length}return total?Math.round(done/total*100):0};$('#stat7').textContent=calc(7)+'%';$('#stat30').textContent=calc(30)+'%';$('#statHabits').textContent=state.habits.filter(h=>h.active!==false).length;$('#statDone').textContent=Object.values(state.logs).reduce((a,x)=>a+Object.values(x).filter(v=>v==='done').length,0);$('#habitStats').innerHTML=state.habits.filter(h=>h.active!==false).map(h=>{let total=0,done=0;for(let i=0;i<30;i++){const d=dateFromKey(todayKey());d.setDate(d.getDate()-i);if(scheduled(h,d)){total++;if(logStatus(h.id,todayKey(d))==='done')done++}}const p=total?Math.round(done/total*100):0;return `<div><div class="stat-line-head"><span>${escapeHtml(h.icon||'✦')} ${escapeHtml(h.name)}</span><strong>${p}%</strong></div><div class="progress-line"><span style="width:${p}%"></span></div></div>`}).join('')||'<p class="muted">Пока нет привычек для статистики.</p>'}
function openDialog(h){$('#habitForm').reset();$('#habitId').value=h?.id||'';$('#dialogTitle').textContent=h?'Редактировать привычку':'Добавить привычку';$('#habitName').value=h?.name||'';$('#habitCategory').value=h?.category||'Здоровье';$('#habitIcon').value=h?.icon||'💧';$('#habitSchedule').value=h?.schedule||'daily';$('#negativeHabit').checked=!!h?.negative;$('#weekdayPicker').classList.toggle('hidden',!h||h.schedule!=='custom');document.querySelectorAll('#weekdayPicker input').forEach(x=>x.checked=h?(h.days||[]).includes(Number(x.value)):Number(x.value)>=1&&Number(x.value)<=5);$('#habitDialog').showModal();}
function toast(msg){const el=$('#toast');el.textContent=msg;el.classList.add('show');clearTimeout(toast.timer);toast.timer=setTimeout(()=>el.classList.remove('show'),2100)}
function escapeHtml(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
$('#addHabitBtn').onclick=$('#emptyAddBtn').onclick=()=>openDialog();
$('#cancelDialog').onclick=()=>$('#habitDialog').close();
$('#habitSchedule').onchange=()=>$('#weekdayPicker').classList.toggle('hidden',$('#habitSchedule').value!=='custom');
$('#habitForm').onsubmit=e=>{e.preventDefault();const id=$('#habitId').value||uid(),schedule=$('#habitSchedule').value,days=[...document.querySelectorAll('#weekdayPicker input:checked')].map(x=>Number(x.value));if(schedule==='custom'&&!days.length){toast('Выбери хотя бы один день');return}const old=state.habits.find(h=>h.id===id);const h={id,name:$('#habitName').value.trim(),category:$('#habitCategory').value,icon:$('#habitIcon').value,schedule,days,negative:$('#negativeHabit').checked,active:true,createdAt:old?.createdAt||todayKey()};if(!h.name)return;const i=state.habits.findIndex(x=>x.id===id);if(i>=0)state.habits[i]=h;else state.habits.push(h);$('#habitDialog').close();render();save().then(()=>toast('Привычка сохранена'));};
$('#categoryFilters').onclick=e=>{const b=e.target.closest('[data-filter]');if(!b)return;activeFilter=b.dataset.filter;document.querySelectorAll('.filter').forEach(x=>x.classList.toggle('active',x===b));renderHabits()};
document.querySelectorAll('.nav-item').forEach(b=>b.onclick=()=>showPage(b.dataset.page));
function showPage(page){currentPage=page;$('#homeView').classList.toggle('hidden',page!=='home');$('#weekPanel').classList.toggle('hidden',page!=='home');['calendar','stats','settings'].forEach(p=>$('#'+p+'View').classList.toggle('hidden',page!==p));document.querySelectorAll('.nav-item').forEach(b=>b.classList.toggle('active',b.dataset.page===page));}
$('#settingsShortcut').onclick=()=>showPage('settings');$('#todayBtn').onclick=()=>{showPage('home');selectedDate=todayKey();render()};
$('#prevMonth').onclick=()=>{calendarMonth.setMonth(calendarMonth.getMonth()-1);renderCalendar()};$('#nextMonth').onclick=()=>{calendarMonth.setMonth(calendarMonth.getMonth()+1);renderCalendar()};
$('#exportBtn').onclick=()=>{const blob=new Blob([JSON.stringify(state,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='habitflow-backup.json';a.click();URL.revokeObjectURL(url);toast('Резервная копия подготовлена')};
$('#importInput').onchange=async e=>{try{const data=JSON.parse(await e.target.files[0].text());if(!Array.isArray(data.habits)||!data.logs)throw Error();state=data;await save();render();toast('Данные импортированы')}catch{toast('Не удалось прочитать файл')}e.target.value=''};
$('#resetBtn').onclick=()=>{if(confirm('Удалить все привычки и историю? Это действие нельзя отменить.')){state={habits:[],logs:{}};save();render();toast('Данные сброшены')}};
if('serviceWorker'in navigator&&location.protocol.startsWith('http'))window.addEventListener('load',()=>{
  navigator.serviceWorker.register('./sw.js').then(reg=>reg.update()).catch(()=>{});
});
initializeStorage();
