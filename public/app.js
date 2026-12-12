import {makeSnapshot,readSnapshot,writeSnapshot,clearSnapshot,readCached,cacheVersionKey} from './cache.js';
window.addEventListener('storage',event=>{if(event.key===cacheVersionKey)location.reload();});
window.addEventListener('pageshow',event=>{if(event.persisted)location.reload();});
const $=id=>document.getElementById(id);
// First-load screen: one of these messages at random until the calendar is ready.
const loaderMessages=['열심히 경기들을 가져오고 있어요.','응원할 팀의 일정을 펼치는 중이에요.','달력에 경기를 하나씩 옮겨 적고 있어요.','오늘의 경기를 확인하고 있어요.','곧 경기장이 열려요. 잠시만요!','열심히 응원할 준비되셨나요?'];
let loaderIndex=Math.floor(Math.random()*loaderMessages.length);
$('page-loader-text').textContent=loaderMessages[loaderIndex];
// Every 3.5 seconds, fade to a different random message while the first load is still running.
const loaderTimer=setInterval(()=>{
  const text=$('page-loader-text');if(!text)return clearInterval(loaderTimer);
  text.classList.add('is-swapping');
  setTimeout(()=>{loaderIndex=(loaderIndex+1+Math.floor(Math.random()*(loaderMessages.length-1)))%loaderMessages.length;text.textContent=loaderMessages[loaderIndex];text.classList.remove('is-swapping');},400);
},3500);
function hidePageLoader(){const loader=$('page-loader');if(!loader||loader.classList.contains('is-done'))return;clearInterval(loaderTimer);loader.classList.add('is-done');loader.addEventListener('transitionend',()=>loader.remove(),{once:true});setTimeout(()=>loader.remove(),600);}
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const months=['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];
const weekdays=['Mo','Tu','We','Th','Fr','Sa','Su'];
const state={user:null,cacheMode:false,snapshot:null,dataset:'',datasets:[],meta:null,matches:[],year:2026,month:3,selected:'',savedOnly:false,scores:false,query:'',version:0};
let toastTimer,searchTimer,manageTeams=false,teamDeleting=false,snapshotGeneration=0;
const todayKST=()=>new Date(Date.now()+9*3600000).toISOString().slice(0,10);
const dayKey=(year,month,day)=>new Date(Date.UTC(year,month,day)).toISOString().slice(0,10);
const dateLabel=date=>new Intl.DateTimeFormat('ko-KR',{year:'numeric',month:'long',day:'numeric',weekday:'long',timeZone:'Asia/Seoul'}).format(new Date(date+'T12:00:00+09:00'));
function toast(message){$('toast').textContent=message;$('toast').classList.add('visible');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('visible'),3500);}
function error(message){$('feedback').innerHTML=message?`<div class="error">${esc(message)} <button id="retry">다시 시도 ↗</button></div>`:'';if($('retry'))$('retry').onclick=()=>init().catch(e=>error(e.message));}
async function api(path,options={},dataset=state.dataset){
  if(state.cacheMode&&!path.startsWith('/api/auth/')&&(!options.method||options.method==='GET')){const cached=readCached(state.snapshot,path,dataset);if(cached)return cached;throw new Error('기기 저장본에 없는 내용입니다. 로그인해서 갱신해 주세요.');}
  if(options.method&&options.method!=='GET'&&!path.startsWith('/api/auth/')&&!state.user)throw new Error('로그인 후 이용해 주세요.');
  const url=new URL(path,location.origin);
  if(dataset&&dataset!=='ALL')url.searchParams.set('dataset',dataset);
  const response=await fetch(url,{credentials:'same-origin',...options,headers:{...(options.body?{'Content-Type':'application/json'}:{}),...options.headers}});
  const data=await response.json();if(!response.ok)throw Object.assign(new Error(data.error||'요청에 실패했습니다.'),{code:data.code,retryAfter:data.retryAfter});return data;
}
const teamName=id=>state.meta?.teams.find(t=>t.id===id)?.name||id;
const teamShort=id=>state.meta?.teams.find(t=>t.id===id)?.short_name||id;
function statusLabel(m){
  if(m.status==='completed')return '종료';if(m.status==='postponed')return '연기';if(m.status==='cancelled')return '취소';
  const remaining=new Date(m.starts_at).getTime()-Date.now();
  if(remaining<=0)return '시작 시각 지남';
  const kstToday=new Date(todayKST()+'T00:00:00+09:00'),date=new Date(m.date+'T00:00:00+09:00');
  const days=Math.round((date-kstToday)/86400000);
  return days===0?'D-DAY':`D-${days}`;
}
function visibleMatches(){return state.matches.filter(m=>(!state.savedOnly||m.saved)&&(!state.query||`${m.team1} ${m.team2} ${teamName(m.team1)} ${teamName(m.team2)}`.toLowerCase().includes(state.query.toLowerCase())));}
function renderMini(){
  const next=new Date(Date.UTC(state.year,state.month,1));const y=next.getUTCFullYear(),m=next.getUTCMonth();
  const offset=(next.getUTCDay()+6)%7,count=new Date(Date.UTC(y,m+1,0)).getUTCDate();
  let cells=weekdays.map(w=>`<span class="mini-week">${w}</span>`).join('');
  for(let i=0;i<offset;i++)cells+='<span></span>';
  const matches=visibleMatches(),monthMatches=matches.filter(x=>x.date.startsWith(`${y}-${String(m+1).padStart(2,'0')}`));
  for(let day=1;day<=count;day++){const key=dayKey(y,m,day);cells+=`<span class="${matches.some(x=>x.date===key)?'mini-match':''}">${day}</span>`;}
  $('mini-next').innerHTML=`<div class="mini-head"><span>THIS MONTH</span><strong>${String(m+1).padStart(2,'0')}</strong></div><div class="mini-grid">${cells}</div>${monthMatches.length?`<div class="mini-summary">이달의 경기수: <b class="mini-count"><span class="mini-count-num">${monthMatches.length}</span>경기</b></div>`:''}`;
  $('mini-next').setAttribute('aria-label',`${y}년 ${m+1}월 ${monthMatches.length}경기, 큰 달력으로 이동`);
  alignMiniHead();
}
// 사용자 결정(2026-12-12): 하루에 경기가 여러 개인 칸은 2개가 아니라 3개까지 미리 보이게 칸 높이를 3등분한다.
// 한 칸이 두 줄(팀·시간)을 담기에 낮으면 팀과 시간을 한 줄로 줄인다. 4개부터는 칸 안에서 스크롤한다.
function fitDayEvents(){
  for(const list of document.querySelectorAll('#calendar .day-events')){
    const events=[...list.querySelectorAll('.stacked-event')];
    for(const e of events)e.style.removeProperty('height');
    list.classList.remove('is-compact');
    const gap=parseFloat(getComputedStyle(list).rowGap)||0,height=list.clientHeight;
    if(!height)continue;
    // 사용자 결정(2026-12-12): 모바일(≤740px)은 3등분하면 너무 낮아 각 경기 칸을 2.5배로 키우고 칸 안에서 스크롤한다.
    const each=(height-gap*2)/3*(matchMedia('(max-width:740px)').matches?2.5:1);
    list.classList.toggle('is-compact',each<26);
    for(const e of events)e.style.height=Math.max(12,each)+'px';
  }
}
let dayEventsFrame=0;window.addEventListener('resize',()=>{cancelAnimationFrame(dayEventsFrame);dayEventsFrame=requestAnimationFrame(fitDayEvents);});
function renderCalendar(){
  hideMemoTooltip();
  if(!state.meta)return;
  const all=visibleMatches().sort((a,b)=>a.starts_at.localeCompare(b.starts_at)||a.id.localeCompare(b.id)),first=new Date(Date.UTC(state.year,state.month,1));
  const offset=(first.getUTCDay()+6)%7,days=new Date(Date.UTC(state.year,state.month+1,0)).getUTCDate(),total=Math.ceil((offset+days)/7)*7;
  const monthKey=`${state.year}-${String(state.month+1).padStart(2,'0')}`;
  $('month-name').textContent=months[state.month];$('month-number').textContent=String(state.month+1).padStart(2,'0');
  $('year').innerHTML=`${String(state.year).slice(0,2)}<br>${String(state.year).slice(2)}`;
  $('month-korean').textContent=`${state.year}년 ${state.month+1}월`;
  $('calendar').setAttribute('aria-label',`${state.year}년 ${state.month+1}월 경기 달력`);
  let html=weekdays.map(w=>`<div class="weekday">${w}</div>`).join('');
  for(let i=0;i<total;i++){
    const key=dayKey(state.year,state.month,i-offset+1),date=new Date(key),outside=date.getUTCMonth()!==state.month;
    const matches=outside?[]:all.filter(x=>x.date===key),match=matches[0];
    const opponent=match?(state.meta.defaultTeam===match.team2?match.team1:match.team2):'';
    const score=match&&state.meta.defaultTeam===match.team2?[match.score2,match.score1]:match?[match.score1,match.score2]:[];
    const multi=matches.length>1;
    const event=multi?'<span class="day-events" tabindex="0" role="region" aria-label="시간순 경기 목록, 위아래로 스크롤">'+matches.map(m=>`<button type="button" class="stacked-event" data-fixture="${esc(m.id)}"><span class="stacked-teams"><span>${esc(teamShort(m.team1))}</span><span class="stacked-vs">vs</span><span>${esc(teamShort(m.team2))}</span></span><span class="stacked-time">${esc(m.time)}</span>${state.scores&&m.status==='completed'?`<span class="stacked-score">${m.score1} : ${m.score2}</span>`:''}</button>`).join('')+'</span>':match?`<span data-fixture="${esc(match.id)}" class="day-event ${state.meta.defaultTeam?'':'all-teams-event'}"><span class="opponent"><span class="self-team">${esc(teamShort(state.meta.defaultTeam||match.team1))} </span>vs ${esc(teamShort(opponent))}</span><span class="time">${esc(match.time)}</span>${state.scores&&match.status==='completed'?`<span class="score">${score[0]} : ${score[1]}</span>`:''}</span>`:'';
    const label=`${dateLabel(key)}${matches.length?' '+matches.map(x=>`${teamShort(x.team1)} 대 ${teamShort(x.team2)} ${x.time}`).join(', '):' 수록 경기 없음'}`;
    if(multi){html+=`<div class="day has-match multi-match ${key===state.selected?'selected':''} ${key===todayKST()?'today':''}"><button class="day-date-button" data-date="${key}" aria-label="${esc(label)}" aria-pressed="${key===state.selected}"><span class="day-num">${date.getUTCDate()}</span></button>${event}</div>`;}
    else{html+=`<button class="day ${outside?'outside':''} ${matches.length?'has-match':''} ${multi?'multi-match':''} ${key===state.selected?'selected':''} ${key===todayKST()?'today':''}" data-date="${key}" aria-label="${esc(label)}" aria-pressed="${key===state.selected}"><span class="day-num">${date.getUTCDate()}</span>${event}</button>`;}
  }
  $('calendar').innerHTML=html;applyMatchColors();fitDayEvents();$('calendar').setAttribute('aria-busy','false');hidePageLoader();
  renderMini();renderToday();renderMonthAgenda();
}
function setMonth(delta){const d=new Date(Date.UTC(state.year,state.month+delta,1));if(d.getUTCFullYear()<1900||d.getUTCFullYear()>2200)return;state.year=d.getUTCFullYear();state.month=d.getUTCMonth();const key=dayKey(state.year,state.month,1).slice(0,7);state.selected=visibleMatches().find(m=>m.date.startsWith(key))?.date||key+'-01';renderCalendar();}
async function refreshMatches(){
  if(state.dataset==='ALL'){await chooseAll(true);return;}
  const version=++state.version;const q=new URLSearchParams();if(state.meta.defaultTeam)q.set('team',state.meta.defaultTeam);
  const data=await api('/api/matches?'+q);if(version!==state.version)return;
  state.matches=data.matches;renderCalendar();
}
async function chooseAll(refresh=false){
  const version=++state.version;state.dataset='ALL';
  const data=await api('/api/all');if(version!==state.version||state.dataset!=='ALL')return;
  state.meta=data.meta;state.matches=data.matches;
  if(!refresh){state.savedOnly=false;state.query='';}
  renderBadges();document.title='MATCHDAY — 등록한 팀 전체';
  if(!state.selected){state.selected=todayKST();state.year=Number(state.selected.slice(0,4));state.month=Number(state.selected.slice(5,7))-1;}
  renderCalendar();
}
async function chooseDataset(id){
  if(id==='ALL')return chooseAll();
  state.dataset=id;state.version++;const meta=await api('/api/meta');if(state.dataset!==id)return;state.meta=meta;
  state.savedOnly=false;state.query='';
  renderBadges();
  applyColor(meta.displayColor||'#fa583b');
  document.title=`MATCHDAY — ${meta.title}${meta.defaultTeam?' · '+(meta.defaultTeamLabel||teamShort(meta.defaultTeam)):''}`;
  const data=await api('/api/matches'+(meta.defaultTeam?'?team='+encodeURIComponent(meta.defaultTeam):''));if(state.dataset!==id)return;
  state.matches=data.matches;
  // Open on the next upcoming fixture; when the season is over, stay on today's month (KST).
  const initial=state.matches.find(m=>m.status==='scheduled'&&m.date>=todayKST())?.date||todayKST();
  state.selected=initial;state.year=Number(initial.slice(0,4));state.month=Number(initial.slice(5,7))-1;renderCalendar();
}
async function toggleSave(id,button){
  const m=state.matches.find(x=>x.id===id);if(!m)return;
  if(button)button.disabled=true;
  try{
    const wasSaved=m.saved,original=m.original_id||id,dataset=m.dataset_id||state.dataset;
    const data=await api('/api/favorites/'+original,wasSaved?{method:'DELETE'}:{method:'PATCH',body:JSON.stringify({note:''})},dataset);
    applyMemo(original,dataset,!!data.saved,data.note??'');toast(wasSaved?'메모를 삭제했습니다.':'메모를 저장했습니다.');
  }
  catch(e){toast(e.message);}finally{if(button)button.disabled=false;}
}
// Update the memo of one match in the already-loaded list from the server response, then redraw (no list re-fetch).
function applyMemo(originalId,dataset,saved,note){
  for(const x of state.matches)if((x.original_id||x.id)===originalId&&(x.dataset_id||state.dataset)===dataset){x.saved=saved;x.note=saved?note:'';}
  renderCalendar();
}
async function showDetail(id){
  try{
    const shown=state.matches.find(x=>x.id===id),originalId=shown?.original_id||id,sourceDataset=shown?.dataset_id||state.dataset;
    const m=await api('/api/matches/'+originalId,{},sourceDataset);
    $('detail-content').innerHTML=`<p class="detail-tags">${esc(shown?.sourceTitle||state.meta.title)} / ${esc(m.format)}</p><h2 id="detail-title">${esc(teamShort(shown?.team1||m.team1))} <span class="vs">vs</span> ${esc(teamShort(shown?.team2||m.team2))}</h2><div class="detail-row"><span>경기 날짜</span><span>${esc(dateLabel(m.date))}</span></div><div class="detail-row"><span>편성 시각</span><span>${esc(m.time)} KST</span></div><div class="detail-row"><span>라운드</span><span>${esc(m.stage)}</span></div><div class="detail-row"><span>상태</span><span>${esc(statusLabel(m))}${state.scores&&m.status==='completed'?` · ${m.score1} : ${m.score2}`:''}</span></div>${m.venue?`<div class="detail-row"><span>경기장</span><span>${esc(m.venue)}</span></div>`:''}<label class="note-label" for="note">나의 관전 메모 <span>(최대 300자)</span></label><textarea id="note" maxlength="300" placeholder="다시 보고 싶은 장면, 관전 계획을 남겨보세요.">${esc(m.note)}</textarea><div class="dialog-actions"><button class="primary" id="save-note">${m.saved?'메모 수정':'메모 저장'}</button>${m.saved?'<button class="secondary" id="remove-favorite">메모 삭제</button>':''}</div><p class="muted-note">로그인하면 메모를 계정에 보관할 수 있습니다. 개인정보는 입력하지 마세요.<br>${esc(state.meta.timeNote)}</p><p id="detail-error" role="status" class="muted-note"></p>`;
    if(!$('detail').open)$('detail').showModal();
    $('save-note').onclick=async()=>{
      const button=$('save-note'),label=button.textContent;button.disabled=true;button.textContent='저장 중…';$('detail-error').textContent='';
      try{const data=await api('/api/favorites/'+originalId,{method:'PATCH',body:JSON.stringify({note:$('note').value})},sourceDataset);applyMemo(originalId,sourceDataset,true,data.note??'');$('detail').close();toast('메모를 저장했습니다.');}
      catch(e){$('detail-error').textContent=e.message;button.disabled=false;button.textContent=label;}
    };
    if($('remove-favorite'))$('remove-favorite').onclick=async()=>{await toggleSave(id,$('remove-favorite'));$('detail').close();};
  }catch(e){toast(e.message);}
}
let dayDialogVersion=0;
async function showDayDialog(date){
  hideMemoTooltip();
  const shown=visibleMatches().filter(m=>m.date===date).sort((a,b)=>a.starts_at.localeCompare(b.starts_at)||a.id.localeCompare(b.id));
  if(!shown.length)return;

  const version=++dayDialogVersion;
  try{
    // The month list already carries format, stage, venue, score and the user's note for every match,
    // so the dialog opens instantly instead of re-fetching each match from the server.
    const rows=shown;
    $('detail-content').innerHTML=`<h2 id="detail-title" class="day-dialog-title">${esc(dateLabel(date))}</h2><p class="day-dialog-summary">${shown.length}경기 · 시간순 · KST</p><div class="day-dialog-list">${rows.map((m,i)=>`<article class="day-dialog-card" aria-labelledby="day-game-${i}"><p class="detail-tags">${esc(shown[i].sourceTitle||state.meta.title)} · ${esc(m.format)}</p><h3 id="day-game-${i}">${esc(teamShort(shown[i].team1))} <span class="vs">vs</span> ${esc(teamShort(shown[i].team2))}</h3><p class="day-dialog-time">${esc(m.time)} KST <span>· ${esc(statusLabel(m))}${state.scores&&m.status==='completed'?` · ${m.score1} : ${m.score2}`:''}</span></p><p class="day-dialog-stage">${esc(m.stage)}${m.venue?' · '+esc(m.venue):''}</p><details class="day-game-notes"><summary>관전 메모${m.saved?' · 저장됨':''}</summary><form data-game-index="${i}"><label class="note-label" for="day-note-${i}">${esc(teamShort(shown[i].team1))} vs ${esc(teamShort(shown[i].team2))} 메모</label><textarea id="day-note-${i}" maxlength="300" placeholder="관전 계획을 남겨보세요. (최대 300자)">${esc(m.note)}</textarea><div class="dialog-actions"><button type="submit" class="primary">${m.saved?'메모 수정':'메모 저장'}</button><button type="button" class="secondary day-remove-note" ${m.saved?'':'hidden'}>메모 삭제</button></div><p class="muted-note day-note-status" role="status"></p></form></details></article>`).join('')}</div>`;
    for(const [i,article] of [...$('detail-content').querySelectorAll('.day-dialog-card')].entries()){
      article.style.setProperty('--fixture-color',fixtureColor(shown[i]));
      if(!state.user){const notes=article.querySelector('.day-game-notes');notes.outerHTML='<p class="muted-note">메모는 로그인 후 이용할 수 있습니다.</p>';continue;}
      const form=article.querySelector('form'),m=rows[i],id=shown[i].original_id||shown[i].id,dataset=shown[i].dataset_id||state.dataset;
      const submit=form.querySelector('[type=submit]'),remove=form.querySelector('.day-remove-note'),status=form.querySelector('.day-note-status'),summary=article.querySelector('summary');
      let busy=false,saved=!!m.saved;
      form.onsubmit=async e=>{e.preventDefault();if(busy)return;busy=true;submit.disabled=remove.disabled=true;const label=submit.textContent;submit.textContent='저장 중…';status.textContent='저장 중…';
        try{const data=await api('/api/favorites/'+id,{method:'PATCH',body:JSON.stringify({note:form.querySelector('textarea').value})},dataset);
          saved=true;remove.hidden=false;submit.textContent='메모 수정';summary.textContent='관전 메모 · 저장됨';status.textContent='저장했습니다.';applyMemo(id,dataset,true,data.note??'');
        }catch(e){submit.textContent=label;status.textContent=e.message;}finally{busy=false;submit.disabled=remove.disabled=false;}
      };
      remove.onclick=async()=>{if(busy)return;busy=true;submit.disabled=remove.disabled=true;
        try{await api('/api/favorites/'+id,{method:'DELETE'},dataset);saved=false;remove.hidden=true;form.querySelector('textarea').value='';submit.textContent='메모 저장';summary.textContent='관전 메모';status.textContent='메모를 삭제했습니다.';applyMemo(id,dataset,false,'');}
        catch(e){status.textContent=e.message;}finally{busy=false;submit.disabled=remove.disabled=false;}
      };
    }
    if(!$('detail').open)$('detail').showModal();
  }catch(e){if(version===dayDialogVersion&&$('detail').open)$('detail-content').innerHTML=`<h2 id="detail-title" class="day-dialog-title">${esc(dateLabel(date))}</h2><p role="alert">${esc(e.message)}</p>`;}
}
function showSources(){if(!state.meta)return;const m=state.meta;
  const sources=m.sources?.length?m.sources:[{name:m.sourceName,url:m.sourceUrl}];
  $('sources-content').innerHTML=`<div class="source-copy"><p><strong>${esc(m.title)} · ${esc(m.subtitle)}</strong><br>${esc(m.coverage)}</p><p>${esc(m.timeNote)}</p><p>출처 확인일: ${esc(m.verifiedAt)}<br>데이터 종류: ${m.isDemo?'연습용 가상 데이터':'출처를 확인해 수록한 경기 데이터'}</p>${sources.filter(s=>/^https:\/\//i.test(String(s.url||''))).map(s=>`<a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.name)} ↗</a>`).join('')}<p class="muted-note">이 사이트는 주최 측과 무관한 비공식 팬 프로젝트입니다. 수록되지 않은 경기는 달력에 표시되지 않습니다. 주황색 표시는 수록된 경기일을 뜻하며, 실시간 중계를 의미하지 않습니다.</p></div>`;
  if(m.personal){const actions=document.createElement('div');actions.className='source-actions';const remove=document.createElement('button');remove.textContent='이 개인 달력 삭제';remove.className='secondary';remove.onclick=async()=>{if(!confirm('이 달력과 해당 메모를 삭제할까요?'))return;try{await api('/api/datasets',{method:'DELETE'});state.dataset='';$('sources').close();await init();toast('개인 달력을 삭제했습니다.');}catch(e){toast(e.message);}};actions.append(remove);$('sources-content').append(actions);}
  $('sources').showModal();
}
function renderBadges(){
  const teamKeys=new Set(state.datasets.filter(d=>d.defaultTeam).map(d=>(d.sport||'')+':'+(d.defaultTeamLabel||d.defaultTeam)));
  const badges=state.datasets.filter(d=>d.defaultTeamLabel!=='ALL');
  $('team-badges').innerHTML=(teamKeys.size>=2?`<button class="team-badge-button" data-dataset="ALL" aria-pressed="${state.dataset==='ALL'}" title="등록한 팀 전체">ALL</button>`:'')+badges.map(d=>`<span class="team-badge-item"><button class="team-badge-button" data-dataset="${d.id}" title="${esc(d.title+' · '+d.subtitle)}" aria-pressed="${d.id===state.dataset}">${esc(d.defaultTeamLabel||d.defaultTeam||d.title)}${d.isDemo?' · 예제':''}</button>${manageTeams&&state.user?`<button type="button" class="team-badge-remove" data-remove-dataset="${d.id}" aria-label="${esc(d.defaultTeamLabel||d.defaultTeam||d.title)} 팀 삭제" ${teamDeleting?'disabled':''}>×</button>`:''}</span>`).join('');
  $('team-manage').hidden=!state.user;$('team-manage').setAttribute('aria-pressed',String(manageTeams));
}
function inkFor(color){
  const rgb=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
  return rgb.reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0)<.18?'#ffffff':'#10233d';
}
function fixtureColor(m){
  if(m.displayColor)return m.displayColor;
  if(state.meta.defaultTeam)return state.meta.displayColor||'#fa583b';
  const saved=state.datasets.find(d=>d.defaultTeam&&d.displayColor&&d.sport===state.meta.sport&&[m.team1,m.team2].some(id=>d.defaultTeam===id||d.defaultTeamLabel===teamShort(id)));
  return saved?.displayColor||state.meta.teams.find(t=>t.id===m.team1)?.color||state.meta.displayColor||'#fa583b';
}
function applyMatchColors(){
  const matches=new Map(state.matches.map(m=>[m.id,m]));
  for(const el of $('calendar').querySelectorAll('[data-fixture]')){
    const m=matches.get(el.dataset.fixture);if(!m)continue;
    const color=fixtureColor(m),target=el.classList.contains('day-event')?el.closest('.day'):el;
    target.style.setProperty('--match-color',color);target.style.setProperty('--match-ink',inkFor(color));
  }
}
function applyColor(color){
  if(!/^#[0-9a-f]{6}$/i.test(color))color='#fa583b';
  document.documentElement.style.setProperty('--orange',color);
  const [r,g,b]=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16));
  const luminance=[r,g,b].map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;}).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);
  document.documentElement.style.setProperty('--event-ink',luminance<.18?'#ffffff':'#10233d');
}
function quoteMarkup(date,gameDay){
  const quote=dailyQuote(date,gameDay),sentences=quote.match(/[^.]+\./g)||[quote];
  const emoji=gameDay?'📣':quote.includes('휴식')?'🫧':quote.includes('쉬어')?'🍊':quote.includes('에너지')?'⚡':quote.includes('즐거움')?'🍀':'✨';
  return sentences.map((sentence,index)=>'<span class="quote-line">'+(index===0&&state.user?'<strong class="quote-nickname">'+esc(state.user.nickname+'님,')+'</strong> ':'')+(index===sentences.length-1?quoteTail(sentence.trim(),emoji):esc(sentence.trim()))+'</span>').join('');
}
// 모바일 반쪽 폭: 낱말을 측정 폭(날짜 줄 폭)까지 채워 줄을 나눈다. 각 줄은 뒤에서 자간으로 폭을 맞춘다.
function flowQuoteMarkup(quote,limit){
  const text=dailyQuote(quote.dataset.quoteDate,!!quote.dataset.quoteGame),game=!!quote.dataset.quoteGame;
  const emoji=game?'📣':text.includes('휴식')?'🫧':text.includes('쉬어')?'🍊':text.includes('에너지')?'⚡':text.includes('즐거움')?'🍀':'✨';
  // 사용자 결정: 문장마다 새 줄에서 시작한다(첫 문장 / 둘째 문장). 한 문장이 칸보다 길면 그 안에서 어절 단위로 줄을 바꾼다.
  const sentences=text.trim().split(/(?<=[.!?])\s+/),tokens=[];
  sentences.forEach((sentence,si)=>{const words=sentence.split(/\s+/);words.forEach((word,i)=>tokens.push({...(si===sentences.length-1&&i===words.length-1?{tail:word}:{word}),start:i===0}));});
  const html=t=>t.nick?'<strong class="quote-nickname">'+esc(t.nick)+'</strong>':t.tail?'<span class="quote-tail">'+esc(t.tail)+'\u00a0<span class="quote-emoji" aria-hidden="true">'+emoji+'</span></span>':esc(t.word);
  const probe=document.createElement('span');probe.className='quote-line';probe.style.visibility='hidden';probe.style.position='absolute';quote.append(probe);
  // 사용자 결정: 닉네임은 한 줄에 두고, 다음 줄부터 들여쓰기 없이 문구를 이어 쓴다.
  const fits=(line,first)=>{probe.classList.toggle('quote-indent',first);probe.innerHTML=line.map(html).join(' ');return probe.getBoundingClientRect().width<=limit;};
  const lines=[];let line=[];
  for(const token of tokens){if(line.length&&(token.start||!fits([...line,token],!lines.length))){lines.push(line);line=[token];}else line.push(token);}
  if(line.length)lines.push(line);probe.remove();
  const nick=state.user?'<span class="quote-line quote-nick-line">'+html({nick:state.user.nickname+'님,'})+'</span>':'';
  // 문장이 끝나는 줄은 자간으로 늘리지 않는다(quote-end).
  return nick+lines.map((l,i)=>'<span class="quote-line'+(i===lines.length-1||lines[i+1][0].start?' quote-end':'')+'">'+l.map(html).join(' ')+'</span>').join('');
}
// 마지막 단어와 이모지를 한 묶음으로 두어 이모지만 다음 줄로 떨어지지 않게 한다.
function quoteTail(text,emoji){
  const cut=text.lastIndexOf(' ');
  return esc(text.slice(0,cut+1))+'<span class="quote-tail">'+esc(text.slice(cut+1))+'\u00a0<span class="quote-emoji" aria-hidden="true">'+emoji+'</span></span>';
}
function dailyQuote(date,gameDay){
  const key=gameDay?'matchday-cheer-quote':'matchday-daily-quote';
  // 사용자 요청: 문구는 모두 두 문장, 첫 문장 14~16자·둘째 문장 17~19자로 길이를 맞춰 일관성을 유지한다.
  const quotes=gameDay?[
    '오늘은 우리 팀 응원하는 날. 좋아하는 팀에 힘을 실어 주세요.',
    '기다리던 경기 날이 왔어요. 목소리를 모아 힘껏 응원해 봐요.',
    '오늘은 우리 팀이 뛰는 날. 마지막 순간까지 함께 응원해요.',
    '오늘도 우리 팀과 함께해요. 끝까지 믿고 크게 응원해 주세요.',
    '경기 날의 설렘을 즐겨봐요. 우리 팀의 멋진 플레이를 기대해요.',
    '드디어 경기가 열리는 날. 응원할 준비를 하고 함께해 봐요.'
  ]:[
    '오늘은 응원도 쉬어가는 날. 좋아하는 일로 하루를 채워보세요.',
    '기다리는 시간도 소중해요. 오늘의 나에게 응원을 보내주세요.',
    '경기 없는 날도 좋은 날. 작은 즐거움을 하나씩 찾아보세요.',
    '기다리는 마음도 응원이에요. 좋아하는 일로 마음을 채워보세요.',
    '휴식도 멋진 플레이의 일부. 오늘은 편안하게 마음을 놓아요.',
    '오늘의 좋은 순간을 모아요. 내일의 응원 에너지가 될 거예요.'
  ];
  try{const cached=JSON.parse(localStorage.getItem(key)||'null');if(cached?.date===date&&Number.isInteger(cached.index)&&quotes[cached.index])return quotes[cached.index];const index=crypto.getRandomValues(new Uint32Array(1))[0]%quotes.length;localStorage.setItem(key,JSON.stringify({date,index}));return quotes[index];}catch{return quotes[Number(date.replaceAll('-',''))%quotes.length];}
}
function renderToday(){
  const date=todayKST(),now=Date.now();
  const today=state.matches.filter(m=>m.date===date&&!['cancelled','postponed'].includes(m.status))
    .sort((a,b)=>Date.parse(a.starts_at)-Date.parse(b.starts_at));
  const m=today.find(game=>game.status!=='completed'&&Date.parse(game.starts_at)>=now)??today.at(-1);
  $('today-panel').innerHTML=`<div class="eyebrow today-heading"><time class="today-date" id="today-clock"></time></div><p data-quote-date="${date}" data-quote-game="${m?1:''}">${quoteMarkup(date,!!m)}</p>`;
  const feature=$('today-feature');
  const markup=m?`<h2 class="today-feature-title">곧 시작할 경기<span class="today-feature-note">현재 시간 기준으로 경기가 변경됩니다</span></h2><div class="today-game"><span class="orange-dot"></span><button data-match="${esc(m.id)}" aria-label="오늘 경기 ${esc(teamShort(m.team1))} 대 ${esc(teamShort(m.team2))} ${esc(m.time)}">${esc(teamShort(m.team1))} vs ${esc(teamShort(m.team2))} <time>· ${esc(m.time)}</time></button><small class="${statusLabel(m)==='D-DAY'?'soon':''}">${statusLabel(m)==='D-DAY'?'SOON!':esc(statusLabel(m))}</small></div>`:'';
  if(feature.innerHTML!==markup){feature.innerHTML=markup;fitTodayGame();}
  matchAgendaTitleFont();
}
// 사용자 요청(2026-12-12): '곧 시작할 경기' 제목은 '이달의 경기 일정' 제목과 글씨 크기·굵기·자간·글꼴을 똑같이 쓴다.
function matchAgendaTitleFont(){
  const agenda=$('month-agenda-title');if(!agenda)return;
  const cs=getComputedStyle(agenda);
  // '이달의 캘린더'(T1 배지·큰 달력 위) 제목도 같은 글씨를 쓴다.
  for(const title of [document.querySelector('#today-feature .today-feature-title'),$('calendar-title')].filter(Boolean))
    for(const prop of ['font-family','font-size','font-weight','letter-spacing','line-height','color'])title.style.setProperty(prop,cs.getPropertyValue(prop));
}
window.addEventListener('resize',()=>requestAnimationFrame(matchAgendaTitleFont));
// 사용자 요청(세로 배치): 곧 시작하는 경기 줄은 가운데 정렬하고, 좌우 여백이 크지 않게 내용 폭의 85%까지 자간을 넓힌다.
function fitTodayGame(){
  const game=document.querySelector('#today-feature .today-game'),button=game&&game.querySelector('button');
  if(!button)return;
  button.style.removeProperty('letter-spacing');
  if(matchMedia('(min-width:901px)').matches)return;
  const box=$('today-feature').getBoundingClientRect(),target=box.width*.85,count=[...button.textContent.replace(/\s+$/,'')].length;
  for(let pass=0;pass<3&&count>1;pass++){
    const parts=[...game.children].filter(el=>el.offsetWidth).map(el=>el.getBoundingClientRect());
    const gap=target-(Math.max(...parts.map(r=>r.right))-Math.min(...parts.map(r=>r.left)));if(Math.abs(gap)<.5)break;
    button.style.letterSpacing=Math.max(0,(parseFloat(button.style.letterSpacing)||0)+gap/count)+'px';
  }
}
const clockFormat=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Seoul',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
function updateTodayClock(){const el=$('today-clock');if(el){el.dateTime=new Date().toISOString();el.textContent=todayKST().replaceAll('-','.')+' '+clockFormat.format(new Date())+' KST';}}
function fitDailyQuote(){
  const quote=$('today-panel').querySelector('p:has(.quote-line)');
  if(!quote)return;
  quote.style.removeProperty('font-size');
  quote.classList.remove('quote-wide','quote-wrap');
  if(quote.dataset.split){delete quote.dataset.split;quote.innerHTML=quoteMarkup(quote.dataset.quoteDate,!!quote.dataset.quoteGame);}
  let lines=quote.querySelectorAll('.quote-line');
  lines.forEach(line=>line.style.removeProperty('letter-spacing'));
  const width=()=>Math.max(...Array.from(lines,line=>line.getBoundingClientRect().width));
  const available=()=>quote.getBoundingClientRect().width-1;
  if(matchMedia('(max-width:740px)').matches&&width()>available()){
    quote.classList.add('quote-wide');
    const bottom=$('mini-next').getBoundingClientRect().bottom;
    quote.style.setProperty('--quote-gap',Math.max(0,bottom+8-quote.getBoundingClientRect().top)+'px');
  }
  // 가장 긴 줄이 날짜·시간 줄 폭을 넘지 않게 글자 크기를 정한 뒤, 짧은 줄은 자간으로 같은 폭을 맞춘다.
  const clock=glyphBox($('today-clock')),clockWidth=clock?clock.right-quote.getBoundingClientRect().left:Infinity;
  const stacked=!matchMedia('(min-width:901px)').matches;
  const limit=stacked?available():Math.min(available(),clockWidth);
  // 세로 배치(≤900px)에서는 글자를 줄이지 않고 오른쪽 칸 폭에 맞춰 어절 단위로 줄을 채운다.
  if(!stacked&&limit>0&&width()>limit)shrinkDailyQuote(quote,width,limit);
  if(stacked&&quote.dataset.quoteDate&&limit>0){fitStackedQuote(quote,limit);return;}
  quote.style.removeProperty('height');quote.style.removeProperty('margin-top');
  if(quote.classList.contains('quote-wrap')&&quote.dataset.quoteDate&&limit>0){
    // 12px 하한에서 한 줄에 안 들어가면 문장을 두 줄로 나눠 각 줄을 날짜 줄 폭에 맞춘다.
    quote.classList.remove('quote-wrap','quote-wide');quote.style.removeProperty('--quote-gap');
    quote.dataset.split='1';quote.innerHTML=flowQuoteMarkup(quote,limit);lines=quote.querySelectorAll('.quote-line');
  }
  justifyQuoteLines(quote,lines);
}
// 사용자 요청(세로 배치 ≤900px): 문구는 월 글자 오른쪽에 두고, 글씨를 키워 왼쪽 묶음(월 글자 윗선~날짜·시간 줄 아랫선)과
// 위아래 높이를 맞춘다. 닉네임은 'ㅇㅇ님, 문구'로 이어 쓰고, 각 줄은 자간으로 칸 폭에 맞춘다.
function fitStackedQuote(quote,limit){
  // 사용자 결정(세로 배치): 닉네임 / 첫 문장 / 둘째 문장 3줄 고정. 문장 안에서는 줄을 바꾸지 않고,
  // 가장 긴 줄이 오른쪽 칸 폭에 꼭 맞는 글씨 크기를 계산한다(오른쪽 여백 없음, 4번째 줄 없음). 자간은 모든 줄 동일.
  quote.style.removeProperty('height');quote.style.removeProperty('margin-top');
  const month=glyphBox($('month-name')),clock=glyphBox($('today-clock'));
  if(!month||!clock)return;
  delete quote.dataset.split;
  quote.innerHTML=stackedQuoteMarkup(quote);
  const lines=[...quote.querySelectorAll('.quote-line')];
  const widest=()=>Math.max(...lines.map(line=>line.getBoundingClientRect().width));
  let low=6,high=60;
  while(high-low>.1){const size=(low+high)/2;quote.style.fontSize=size+'px';if(widest()<=limit)low=size;else high=size;}
  quote.style.fontSize=low+'px';
  // 사용자 결정(2026-12-12, 최종): 닉네임·첫째·둘째 줄의 글씨 크기와 자간(-0.04em)은 모두 같다. 줄마다 따로 키우거나 벌리지 않고, 가장 긴 줄이 칸 폭에 맞도록 공통 글씨 크기만 정한다.
  // 사용자 요청: 줄 간격을 넓혀 첫 줄 윗선=월 글자 윗선, 마지막 줄 아랫선=날짜·시간 줄 아랫선이 되게 위아래 여백을 채운다.
  const first=glyphBox(lines[0]),last=glyphBox(lines[lines.length-1],true);
  if(first&&last){
    const extra=(clock.bottom-month.top)-(last.bottom-first.top);
    // 사용자 재검토: 글씨를 키우고(가로 자간 -0.04em) 남는 높이의 45%만 줄 간격으로 쓰고, 나머지는 위아래 같은 여백으로 둔다(세로 가운데).
    const spread=extra>0&&lines.length>1?extra*.45:0;
    if(spread)quote.style.height=quote.getBoundingClientRect().height+spread+'px';
    const top=glyphBox(lines[0]);
    quote.style.marginTop=((parseFloat(getComputedStyle(quote).marginTop)||0)-(top.top-month.top)+(extra-spread)/2)+'px';
  }
}
function stackedQuoteMarkup(quote){
  const text=dailyQuote(quote.dataset.quoteDate,!!quote.dataset.quoteGame),game=!!quote.dataset.quoteGame;
  const emoji=game?'📣':text.includes('휴식')?'🫧':text.includes('쉬어')?'🍊':text.includes('에너지')?'⚡':text.includes('즐거움')?'🍀':'✨';
  const sentences=text.trim().split(/(?<=[.!?])\s+/);
  const nick=state.user?'<span class="quote-line quote-nick-line"><strong class="quote-nickname">'+esc(state.user.nickname+'님,')+'</strong></span>':'';
  return nick+sentences.map((sentence,i)=>'<span class="quote-line">'+(i===sentences.length-1?quoteTail(sentence,emoji):esc(sentence))+'</span>').join('');
}
// 사용자 요청: 문구 각 줄의 자간을 넓혀 위의 날짜·시간 줄과 가로 길이를 맞춘다(줄바꿈 모드에서는 하지 않는다).
function justifyQuoteLines(quote,lines){
  const clock=glyphBox($('today-clock'));
  if(!clock||quote.classList.contains('quote-wrap'))return;
  const qbox=quote.getBoundingClientRect(),target=matchMedia('(min-width:901px)').matches?clock.right-qbox.left:qbox.width-1;
  if(target>quote.getBoundingClientRect().width+1)return;
  for(const [index,line] of [...lines].entries()){
    // 나눈 줄의 마지막 줄이 많이 짧으면(70% 미만) 억지로 벌리지 않는다.
    if(quote.dataset.split&&matchMedia('(min-width:901px)').matches&&index===lines.length-1&&line.getBoundingClientRect().width<target*.7)continue;
    if(line.classList.contains('quote-nick-line'))continue;
    // 사용자 요청: 세로 배치에서는 문장 끝 줄도 자간으로 오른쪽 끝까지 채운다.
    const stackedLine=!matchMedia('(min-width:901px)').matches;
    if(!stackedLine&&line.classList.contains('quote-end'))continue;
    const count=[...line.textContent.replace(/\s+$/,'')].length;if(count<2)continue;
    for(let pass=0;pass<3;pass++){
      const current=parseFloat(line.style.letterSpacing)||0,gap=target-line.getBoundingClientRect().width;
      if(Math.abs(gap)<.3)break;
      // 모바일 줄 나누기에서는 자간이 글자 크기의 25%를 넘게 벌어져야 하는 줄은 억지로 맞추지 않는다.
      if(quote.dataset.split&&!stackedLine&&current+gap/count>parseFloat(getComputedStyle(line).fontSize)*.25){line.style.removeProperty('letter-spacing');break;}
      line.style.letterSpacing=Math.max(0,current+gap/count)+'px';
      if(current+gap/count<=0)break;
    }
  }
}
function shrinkDailyQuote(quote,width,limit){
  // 두 문장 중 긴 쪽을 기준으로 닉네임과 이모지를 포함한 실제 너비를 맞춘다.
  let low=0,high=parseFloat(getComputedStyle(quote).fontSize);
  while(high-low>.1){
    const size=(low+high)/2;
    quote.style.fontSize=size+'px';
    if(width()<=limit)low=size;
    else high=size;
  }
  quote.style.fontSize=low+'px';
  // 모바일 반반 배치에서는 12px 아래로 줄이지 않고 문장 안에서 줄을 바꾼다.
  if(low<12&&matchMedia('(max-width:740px)').matches){quote.style.fontSize='12px';quote.classList.add('quote-wrap');}
}
function sizeTodayHeading(){
  const month=document.querySelector('.month-lockup'),year=$('year'),heading=document.querySelector('.today-heading');
  if(!month||!year)return;
  // 사용자 결정(2026-12-12): 세로 배치에서 [큰 월 글자+날짜·시간] : [문구] = 4.2 : 5.8. 큰 월 글자 묶음이 왼쪽 42% 칸 폭을 채우도록 글자 크기를 맞춘다.
  const h1=$('month-name');h1.style.removeProperty('font-size');
  if(!matchMedia('(min-width:901px)').matches){
    for(let pass=0;pass<3;pass++){
      const column=month.parentElement.getBoundingClientRect().width*.42-(parseFloat(getComputedStyle(month.parentElement).columnGap)||0)*.42;
      const width=year.getBoundingClientRect().right-h1.getBoundingClientRect().left;
      if(!width||Math.abs(column-width)<1)break;
      h1.style.fontSize=parseFloat(getComputedStyle(h1).fontSize)*column/width+'px';
    }
  }
  $('today-panel').style.setProperty('--month-width',Math.floor(year.getBoundingClientRect().right-month.getBoundingClientRect().left)+'px');
  document.querySelector('.calendar-cover').style.setProperty('--lockup-width',Math.ceil(year.getBoundingClientRect().right-month.getBoundingClientRect().left)+'px');
  if(!heading)return;
  const time=$('today-clock');
  if(!time||!time.textContent)return;
  // 사용자 요청: 날짜·시간 한 줄이 위의 월 글자(DEC~2026) 묶음과 같은 가로 길이가 되도록 글자 크기를 맞춘다.
  // 상자가 아니라 실제 글자 잉크 기준: DEC의 D 왼쪽 선 ~ 2026 오른쪽 선.
  heading.style.removeProperty('margin-left');
  const monthInk=glyphBox($('month-name')),yearInk=[glyphBox(year),glyphBox(year,true)].filter(Boolean);
  const inkLeft=monthInk?monthInk.left:month.getBoundingClientRect().left,inkRight=yearInk.length?Math.max(...yearInk.map(g=>g.right)):year.getBoundingClientRect().right;
  const lineLeft=inkLeft,target=inkRight-inkLeft;
  const inkWidth=()=>{const g=glyphBox(time);return g?g.right-g.left:time.getBoundingClientRect().width};let low=6,high=64;
  while(high-low>.05){const size=(low+high)/2;heading.style.fontSize=size+'px';if(inkWidth()<=target)low=size;else high=size;}
  heading.style.fontSize=low+'px';
  const timeInk=glyphBox(time);if(timeInk)heading.style.marginLeft=(lineLeft-timeInk.left)+'px';
  fitDailyQuote();
  fitTodayGame();
  alignMonthAgenda();
}

new ResizeObserver(sizeTodayHeading).observe(document.querySelector('.month-lockup'));
new ResizeObserver(fitDailyQuote).observe($('mini-next'));
// 사용자 요청: 미니 달력 머리글의 THIS MONTH 왼쪽 선은 Mo 글자, 월 숫자 오른쪽 선은 Su 글자 잉크에 맞춘다.
function alignMiniHead(){
  const head=document.querySelector('.mini-head'),weeks=document.querySelectorAll('.mini-grid .mini-week');
  if(!head||weeks.length<7)return;
  head.style.paddingLeft=head.style.paddingRight='0px';

  const label=glyphBox(head.querySelector('span')),month=glyphBox(head.querySelector('strong')),mo=glyphBox(weeks[0]),su=glyphBox(weeks[6]);
  if(!label||!month||!mo||!su)return;
  if(matchMedia('(min-width:901px)').matches){
    head.style.paddingLeft=Math.max(0,mo.left-label.left)+'px';
    head.style.paddingRight=Math.max(0,month.right-su.right)+'px';
  }else{
    // 사용자 결정(세로 배치): 월 숫자 왼쪽 끝=Mo 글자 왼쪽 선, THIS MONTH 오른쪽 끝=Su 글자 오른쪽 선.
    head.style.paddingLeft=Math.max(0,mo.left-month.left)+'px';
    head.style.paddingRight=Math.max(0,label.right-su.right)+'px';
  }
  // 사용자 결정: 어떤 화면에서도 '이달의 경기수' 오른쪽 끝은 미니 달력 Su 글자 오른쪽 선과 맞춘다.
  const summary=document.querySelector('.mini-summary');
  if(summary){
    summary.style.paddingRight='0px';
    const ink=glyphBox(summary,true);
    if(ink)summary.style.paddingRight=Math.max(0,ink.right-su.right)+'px';
  }
}
new ResizeObserver(alignMiniHead).observe($('mini-next'));
document.fonts.addEventListener('loadingdone',alignMiniHead);
document.fonts.addEventListener('loadingdone',sizeTodayHeading);
new MutationObserver(()=>{updateTodayClock();sizeTodayHeading();}).observe($('today-panel'),{childList:true});
// 사용자 결정(2026-12-12): 초는 표시하지 않는다(분까지). 짧아진 줄은 DEC~2026 폭에 맞춰 글씨가 커진다. 글자 크기 재계산은 분이 바뀔 때만 한다.
setInterval(()=>{updateTodayClock();if(new Date().getSeconds()===0)sizeTodayHeading();},1000);
document.fonts.ready.then(sizeTodayHeading);
window.addEventListener("resize",sizeTodayHeading);
let providerChoices=[],teamLoadVersion=0,competitionTimer,autoTeams=[];
function updateTeamAvailability(){
  const t=autoTeams.find(t=>t.id===$('auto-team').value);
  $('collect-submit').disabled=!t||t.collectable===false;
  $('collect-submit').textContent=t?.local?'추가하기':'추가하기';
  if(t?.availabilityNote)$('provider-note').textContent=t.availabilityNote;
  if(t?.local)$('provider-note').textContent=t.id==='ALL'?'ALL은 현재 저장된 T1 관련 26경기를 표시합니다. LCK 전체 일정은 아직 연결되지 않았습니다.':t.collectable?'현재 저장된 T1 정규 라운드 1~4의 26경기를 추가합니다. 새 일정 자동 수집은 API 연결이 필요합니다.':'팀 선택은 가능하지만, 현재 저장된 일정은 T1 경기뿐입니다. 이 팀의 전체 일정은 API 연결 후 추가할 수 있습니다.';
}
// 사용자 결정: 확실한 대회 이름·별칭은 묻지 않고 정식 이름으로 바꿔 바로 팀을 받아온다. 오타는 가장 가까운 대회를 추측해 확인을 받는다.
const competitionAliases={'as-kbo':['KBO','KBO리그','KBO 리그','한국프로야구','한국 프로야구','크보','케이비오','Korean KBO League'],'espn-epl':['프리미어리그','프리미어 리그','Premier League','EPL','이피엘','잉글랜드 프리미어리그'],'espn-laliga':['La Liga','LaLiga','라 리가','스페인 리그'],'espn-bundesliga':['Bundesliga','분데스','독일 리그'],'espn-seriea':['Serie A','세리에A','세리에','이탈리아 리그'],'mlb':['메이저리그','메이저 리그','엠엘비','미국 프로야구','Major League Baseball'],'lp-lck':['롤챔스','엘씨케이','엘시케이','LoL Champions Korea','LCK컵','LCK 컵','롤 챔피언스 코리아','챔피언스 코리아'],'riot-worlds':['Worlds','World Championship','월즈','롤드컵','월드 챔피언십','롤 월드 챔피언십']};
const normalizeCompetition=text=>text.trim().toLowerCase().replace(/[\s·-]+/g,'');
function currentProviders(){return providerChoices.filter(p=>p.sport===$('auto-sport').value&&(p.sport!=='esports'||p.game==='lol'));}
function allProviders(){return providerChoices.filter(p=>p.sport!=='esports'||p.game==='lol');}
const providerNames=p=>[p.competition,...(competitionAliases[p.id]||[])];
// 한글은 자모로 풀어 비교해 '롤챔쓰'처럼 받침·쌍자음 오타도 가깝게 본다.
function jamo(text){let out='';for(const ch of text){const c=ch.charCodeAt(0)-0xac00;if(c>=0&&c<11172)out+=String.fromCharCode(0x1100+Math.floor(c/588),0x1161+Math.floor(c%588/28))+(c%28?String.fromCharCode(0x11a7+c%28):'');else out+=ch;}return out;}
function editDistance(a,b){const row=Array.from({length:b.length+1},(_,i)=>i);for(let i=1;i<=a.length;i++){let prev=row[0];row[0]=i;for(let j=1;j<=b.length;j++){const cur=row[j];row[j]=Math.min(row[j]+1,row[j-1]+1,prev+(a[i-1]===b[j-1]?0:1));prev=cur;}}return row[b.length];}
// 아직 연결하지 않은 대회는 비슷한 이름의 다른 대회로 추측하지 않는다(예: 한국프로야구 → 미국 프로야구 MLB 오인).
// 목록에 없는 대회는 비슷한 다른 대회로 추측하지 않고 서버 검색(API-Sports)으로 넘긴다(예: 한국프로야구 → MLB 오인 방지).
const unsupportedCompetitions=['NPB','일본프로야구','일본 프로야구','K리그','케이리그','KBL','한국프로농구','V리그','NBA','NFL','NHL','J리그','LPL','LEC','LCS','중국리그'];
// 이름에 나라가 들어 있으면 다른 나라 대회와는 맞추지 않는다.
const competitionCountries=['한국','미국','일본','중국','영국','잉글랜드','스페인','독일','이탈리아','프랑스','대만'];
function guessCompetition(text){
  const value=jamo(normalizeCompetition(text));if(value.length<2)return null;
  if(unsupportedCompetitions.some(name=>normalizeCompetition(name)===normalizeCompetition(text)))return null;
  const typedCountry=competitionCountries.find(c=>text.includes(c));
  let best=null;
  for(const p of allProviders())for(const name of providerNames(p)){
    const nameCountry=competitionCountries.find(c=>name.includes(c));
    if(typedCountry&&nameCountry&&typedCountry!==nameCountry)continue;
    const target=jamo(normalizeCompetition(name)),distance=editDistance(value,target),score=1-distance/Math.max(value.length,target.length);
    if(!best||score>best.score)best={provider:p,score};
  }
  return best&&best.score>=.5?best.provider:null;
}
function applyCompetition(p){
  if($('auto-sport').value!==p.sport){$('auto-sport').value=p.sport;updateCompetitionChoices(true);}
  $('auto-competition').value=p.competition;resolveCompetition();
}
function updateCompetitionChoices(keepValue=false){
  clearTimeout(competitionTimer);if(!keepValue){$('auto-competition').value='';$('competition-found').textContent='';}
  const choices=currentProviders();
  $('competition-suggestions').innerHTML=choices.map(p=>'<button type="button" data-competition="'+esc(p.competition)+'">'+esc(p.competition)+'</button>').join('');
  $('auto-competition').placeholder={football:'예: EPL, K리그',baseball:'예: KBO, MLB',esports:'예: LCK',basketball:'예: KBL, NBA',volleyball:'예: V리그'}[$('auto-sport').value]||'대회 이름(영문 가능)';
  if(!keepValue)resolveCompetition();
}
// 현재 종목에서 정확히 맞는 대회만 연결한다(대회 버튼·대회 찾기 결과에서 호출).
function resolveCompetition(){
  const value=normalizeCompetition($('auto-competition').value);
  const p=value?currentProviders().find(p=>providerNames(p).some(name=>normalizeCompetition(name)===value)):null;
  if(p&&$('auto-competition').value!==p.competition)$('auto-competition').value=p.competition;
  $('auto-provider').value=p?.id||'';
  for(const button of $('competition-suggestions').querySelectorAll('button'))button.setAttribute('aria-pressed',String(!!p&&button.dataset.competition===p.competition));
  loadAutoTeams();
}
// 사용자 결정(2026-12-12): 입력·대회 버튼만으로는 찾지 않는다. '대회 찾기'를 눌렀을 때만 정확히 맞거나 가장 비슷한 대회를 찾아
// 정식 이름을 입력칸에 넣고, 반드시 '이 대회가 맞습니까?'를 물어 '맞아요'를 눌렀을 때만 팀을 받아온다.
let pendingCompetition=null;
function resetCompetitionChoice(message){
  ++teamLoadVersion;clearTimeout(competitionTimer);pendingCompetition=null;$('competition-confirm').hidden=true;$('competition-found').classList.remove('is-loading');
  $('auto-provider').value='';$('provider-note').classList.remove('is-loading');$('provider-note').textContent='';
  $('auto-team').innerHTML='<option value="">대회 찾기를 먼저 눌러 주세요.</option>';$('auto-team').disabled=true;$('collect-submit').disabled=true;autoTeams=[];
  $('competition-found').textContent=message;
  for(const button of $('competition-suggestions').querySelectorAll('button'))button.setAttribute('aria-pressed','false');
}
function askCompetition(p,typed){
  resetCompetitionChoice('');
  pendingCompetition={provider:p,typed};$('auto-competition').value=p.competition;
  $('auto-team').innerHTML='<option value="">찾은 대회가 맞는지 확인해 주세요.</option>';
  $('competition-confirm-text').textContent=`'${typed}'(으)로 찾은 대회는 ${p.label.replace(' · ',' ')}${p.country?' ('+p.country+')':''}입니다.${p.scope==='twoWeeks'?' 무료로 받아오는 범위라 오늘부터 2주 동안의 경기만 가져옵니다.':''} 이 대회가 맞습니까?`;
  $('competition-confirm').hidden=false;$('competition-yes').focus();
}
// 사용자 결정(2026-12-12): 목록·비슷한 이름에서 못 찾으면 서버가 API-Sports 무료 키로 여러 종목 대회를 검색한다.
let competitionSearchVersion=0;
async function findCompetition(){
  const typed=$('auto-competition').value.trim(),value=normalizeCompetition(typed);
  if(!value){resetCompetitionChoice('대회 이름을 입력한 뒤 대회 찾기를 눌러 주세요.');$('auto-competition').focus();return;}
  const exact=allProviders().find(p=>providerNames(p).some(name=>normalizeCompetition(name)===value));
  const p=exact||guessCompetition(typed);
  if(p){askCompetition(p,typed);return;}
  const version=++competitionSearchVersion;
  resetCompetitionChoice(`'${typed}' 대회를 찾는 중입니다…`);$('competition-found').classList.add('is-loading');
  try{
    const {providers}=await api('/api/providers/search?'+new URLSearchParams({q:typed}));
    if(version!==competitionSearchVersion||$('auto-competition').value.trim()!==typed)return;
    $('competition-found').classList.remove('is-loading');
    if(!providers.length){resetCompetitionChoice(`'${typed}'와 비슷한 대회를 찾지 못했습니다. 영문 이름(예: K League, NBA)으로 다시 찾아 주세요.`);return;}
    const found=providers[0];
    if(!providerChoices.some(x=>x.id===found.id))providerChoices.push(found);
    askCompetition(found,typed);
  }catch(e){if(version!==competitionSearchVersion)return;$('competition-found').classList.remove('is-loading');resetCompetitionChoice(e.message);}
}

async function loadAutoTeams(){
  const version=++teamLoadVersion,p=providerChoices.find(p=>p.id===$('auto-provider').value),year=Number($('auto-year').value);
  autoTeams=[];$('collect-submit').textContent='추가하기';
  $('import-error').textContent='';$('auto-team').innerHTML='<option value="">팀 목록 불러오는 중…</option>';$('auto-team').disabled=true;$('collect-submit').disabled=true;
  $('provider-note').classList.remove('is-loading');$('provider-note').textContent=p?.note||'';
  if(!p){$('auto-team').innerHTML='<option value="">대회명을 입력해 주세요.</option>';$('provider-note').textContent='';return;}
  // 사용자 결정: 대회가 정해지면 '팀을 받아오는 중' 로딩을 띄우고, 받아오면 완료를 알린 뒤 팀을 고르게 한다.
  $('provider-note').classList.add('is-loading');$('provider-note').textContent=`${year} ${p.competition} 참가 팀을 받아오는 중입니다…`;
  if(!p.ready&&!(p.id==='panda-lck'&&year===2026)){$('auto-team').innerHTML='<option value="">참가 팀 조회를 위한 API 연결이 필요합니다.</option>';return;}
  try{const {teams}=await api('/api/providers/teams?'+new URLSearchParams({provider:p.id,year:String(year)}));if(version!==teamLoadVersion)return;if(!teams.length)throw new Error('선택한 연도에 팀 데이터가 없습니다.');$('provider-note').classList.remove('is-loading');$('provider-note').textContent=p.scope==='twoWeeks'?p.note:'';autoTeams=teams;$('auto-team').innerHTML=autoTeams.map(t=>`<option value="${esc(t.id)}">${esc(t.name)}${t.id==='ALL'||t.name===t.code?'':' ('+esc(t.code)+')'}</option>`).join('');$('auto-team').value=(teams.find(t=>t.collectable!==false)||teams[0]).id;$('auto-team').disabled=false;updateTeamAvailability();if(teams.some(t=>t.cached))$('provider-note').textContent='제공처 연결이 지연되어 저장된 팀 목록을 표시합니다. 일정 추가 시 최신 경기 데이터를 다시 조회합니다.';}
  catch(e){if(version!==teamLoadVersion)return;$('provider-note').classList.remove('is-loading');$('provider-note').textContent='';$('auto-team').innerHTML='<option value="">팀 목록을 가져오지 못했습니다.</option>';$('import-error').textContent=e.message;}
}
const palette=[['코랄','#fa583b'],['머스터드','#efb232'],['올리브','#82a844'],['민트','#2b9d85'],['스카이','#59b9ce'],['블루','#4075bc'],['퍼플','#8b68bd'],['로즈','#c96e9b'],['브라운','#b57b52'],['슬레이트','#607d8b']];
function usedPaletteColors(){return new Set(state.datasets.map(d=>(d.displayColor||'#fa583b').toLowerCase()));}
function choosePaletteColor(color){
  if(usedPaletteColors().has(color))return;
  $('new-color').value=color;
  $('palette-note').classList.toggle('is-warning',usedPaletteColors().has(color));
  $('palette-note').textContent=usedPaletteColors().has(color)?'이미 사용 중인 색상입니다. 다른 색상을 고르면 팀을 구분하기 쉽습니다.':'아직 사용하지 않은 색상입니다.';
}
function renderPalette(){
  const used=usedPaletteColors();
  const free=palette.filter(([,color])=>!used.has(color));
  const rgb=c=>[1,3,5].map(i=>parseInt(c.slice(i,i+2),16));
  const distance=c=>Math.min(...[...used].map(u=>rgb(c).reduce((sum,v,i)=>sum+(v-rgb(u)[i])**2,0)));
  const color=free.sort((a,b)=>distance(b[1])-distance(a[1]))[0]?.[1]||'';
  $('color-palette').innerHTML=palette.map(([name,value])=>`<label class="palette-choice"><input type="radio" name="palette-color" value="${value}" ${used.has(value)?'disabled':value===color?'checked':''} aria-label="${name}${used.has(value)?' · 사용 중':''}"><span class="palette-swatch" aria-hidden="true"></span><span class="palette-name">${name}</span><span class="palette-used">${used.has(value)?'사용 중':''}</span></label>`).join('');
  for(const label of $('color-palette').children)label.style.setProperty('--swatch',label.querySelector('input').value);
  choosePaletteColor(color);
  if(!color){$('palette-note').classList.add('is-warning');$('palette-note').textContent='모든 색상이 사용 중입니다. 등록된 팀을 정리한 뒤 추가해 주세요.';}
}
$('color-palette').onchange=e=>{if(e.target.matches('input'))choosePaletteColor(e.target.value);};
async function openAdd(){
  if(!requireLogin())return;
  renderPalette();
  $('import-error').textContent='';$('collect-status').textContent='';$('add-dialog').showModal();
  try{const {providers}=await api('/api/providers');providerChoices=providers;updateCompetitionChoices();}catch(e){$('import-error').textContent=e.message;}
}
// 사용자 결정(2026-12-12): 무료 범위(TheSportsDB)는 하루씩 천천히 받아 한 번에 끝나지 않으면, 받은 날짜는 서버에 저장된 채로 자동으로 이어서 받는다.
async function collectAndSelect(input,onContinue){
  for(let round=1;;round++){
    try{const result=await api('/api/collect',{method:'POST',body:JSON.stringify(input)});state.dataset=result.id;await init();return result;}
    catch(e){if(e.code!=='continue'||round>=10)throw e;const wait=Math.min(130,Number(e.retryAfter)||3);onContinue?.(round,wait,e.message);await new Promise(r=>setTimeout(r,wait*1000));}
  }
}
async function syncCurrent(){
  if(!requireLogin())return;
  const sources=state.dataset==='ALL'?state.datasets.filter(d=>d.syncSource).map(d=>d.syncSource):state.meta?.syncSource?[state.meta.syncSource]:[];
  if(!sources.length){toast('현재 달력은 저장된 수록형 일정입니다. 자동 수집 연결이 있는 팀만 갱신할 수 있습니다.');return;}
  const button=$('sync-dataset');button.disabled=true;button.textContent='갱신 중…';let updated=0,failed=0;
  try{for(const source of sources){try{await api('/api/collect',{method:'POST',body:JSON.stringify(source)});updated++;}catch{failed++;}}
    await init();toast(updated+'개 팀을 갱신했습니다.'+(failed?' '+failed+'개 팀은 연결 실패로 기존 일정을 유지합니다.':''));
  }catch(e){toast(e.message);}finally{button.disabled=false;button.textContent='일정 갱신';}
}
async function init(){error('');const {datasets}=await api('/api/datasets');state.datasets=datasets;if(!datasets.length){state.dataset='';state.meta={title:'나의 경기 달력',sport:'',teams:[],displayColor:'#fa583b'};state.matches=[];if(!state.selected){state.selected=todayKST();state.year=Number(state.selected.slice(0,4));state.month=Number(state.selected.slice(5,7))-1;}renderBadges();renderCalendar();if(state.user)await updateSnapshot();renderCacheStatus();return;}if(state.dataset==='ALL'&&datasets.filter(d=>d.defaultTeam).length>=2){await chooseAll();if(state.user)await updateSnapshot();renderCacheStatus();return;}const preferred=datasets.find(d=>d.id===state.dataset)||datasets[0];await chooseDataset(preferred.id);if(state.user)await updateSnapshot();renderCacheStatus();}
$('prev').onclick=()=>setMonth(-1);$('next').onclick=()=>setMonth(1);
$('mini-next').onclick=()=>$('calendar').scrollIntoView({behavior:'smooth',block:'start'});
$('today').onclick=()=>{const today=todayKST();state.year=Number(today.slice(0,4));state.month=Number(today.slice(5,7))-1;state.selected=today;renderCalendar();};
$('calendar').onclick=e=>{const fixture=e.target.closest('[data-fixture]'),button=e.target.closest('[data-date]');const date=fixture?state.matches.find(m=>m.id===fixture.dataset.fixture)?.date:button?.dataset.date;if(!date)return;if(visibleMatches().some(m=>m.date===date)){showDayDialog(date);return;}state.selected=date;state.year=Number(date.slice(0,4));state.month=Number(date.slice(5,7))-1;renderCalendar();};
$('calendar').onkeydown=e=>{if(e.target.closest('.day-events'))return;if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)||!e.target.matches('[data-date]'))return;e.preventDefault();const shift={ArrowLeft:-1,ArrowRight:1,ArrowUp:-7,ArrowDown:7}[e.key];const d=new Date(e.target.dataset.date);d.setUTCDate(d.getUTCDate()+shift);state.selected=d.toISOString().slice(0,10);state.year=d.getUTCFullYear();state.month=d.getUTCMonth();renderCalendar();document.querySelector(`[data-date="${state.selected}"]`)?.focus();};

$('close-detail').onclick=()=>$('detail').close();$('close-sources').onclick=()=>$('sources').close();
$('add-dataset').onclick=openAdd;$('close-add').onclick=()=>$('add-dialog').close();
$('auto-sport').onchange=updateCompetitionChoices;
$('auto-competition').oninput=()=>resetCompetitionChoice($('auto-competition').value.trim()?'입력을 마쳤으면 대회 찾기를 눌러 주세요.':'');
$('competition-yes').onclick=()=>{const p=pendingCompetition?.provider;if(!p)return;pendingCompetition=null;$('competition-confirm').hidden=true;$('competition-found').textContent='';applyCompetition(p);};
$('competition-no').onclick=()=>{const typed=pendingCompetition?.typed||'';$('auto-competition').value=typed;resetCompetitionChoice('팀을 받아오지 않았습니다. 대회 이름을 고쳐 다시 찾아 주세요.');$('auto-competition').focus();};
$('auto-competition').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();findCompetition();}};
$('competition-find').onclick=findCompetition;
// 사용자 요청: 대회를 찾기 전에 팀 선택을 누르면 대회를 먼저 찾으라고 알린다(비활성 select는 클릭을 받지 못해 투명 버튼을 덮는다).
new MutationObserver(()=>{$('team-lock').hidden=!$('auto-team').disabled;}).observe($('auto-team'),{attributes:true,attributeFilter:['disabled']});$('team-lock').hidden=!$('auto-team').disabled;
$('team-lock').onclick=()=>{
  const loading=$('provider-note').classList.contains('is-loading');
  $('competition-found').textContent=pendingCompetition?'찾은 대회가 맞는지 먼저 확인해 주세요.':loading?'참가 팀을 받아오는 중입니다. 잠시만 기다려 주세요.':'대회 이름을 입력하고 대회 찾기를 먼저 눌러 주세요.';
  if(pendingCompetition)$('competition-yes').focus();else if(!loading)$('auto-competition').focus();
};
$('competition-suggestions').onclick=e=>{const button=e.target.closest('[data-competition]');if(!button)return;$('auto-competition').value=button.dataset.competition;resetCompetitionChoice('대회 찾기를 눌러 주세요.');$('competition-find').focus();};
$('auto-year').onchange=loadAutoTeams;
$('auto-team').onchange=updateTeamAvailability;
$('sync-dataset').onclick=syncCurrent;
$('today-feature').onclick=e=>{const button=e.target.closest('[data-match]');if(button){const m=state.matches.find(m=>m.id===button.dataset.match);if(m)showDayDialog(m.date);}};
$('team-manage').onclick=()=>{if(!state.user||teamDeleting)return;manageTeams=!manageTeams;renderBadges();};
$('team-badges').onclick=async e=>{
 const remove=e.target.closest('[data-remove-dataset]');
 if(remove){
  if(teamDeleting||!state.user)return;
  const d=state.datasets.find(d=>d.id===remove.dataset.removeDataset);if(!d)return;
  const name=d.defaultTeamLabel||d.defaultTeam||d.title;
  if(!confirm(`${name} 팀을 삭제하시겠습니까?\n해당 일정과 저장한 메모가 함께 삭제됩니다.`))return;
  teamDeleting=true;renderBadges();
  try{
   await api('/api/datasets',{method:'DELETE'},d.id);++snapshotGeneration;
   if(state.snapshot){state.snapshot={...state.snapshot,entries:state.snapshot.entries.filter(x=>x.meta.id!==d.id)};try{await writeSnapshot(state.snapshot);}catch{await clearSnapshot();state.snapshot=null;}}
   if(state.dataset===d.id)state.dataset='';
   await init();toast(`${name} 팀을 삭제했습니다.`);
  }catch(err){toast(err.message);}finally{teamDeleting=false;renderBadges();}
  return;
 }
 const button=e.target.closest('[data-dataset]');if(button){chooseDataset(button.dataset.dataset).catch(err=>error(err.message));}
};
$('add-form').onsubmit=async e=>{
  e.preventDefault();if(!$('new-color').value||usedPaletteColors().has($('new-color').value)){$('import-error').textContent='사용하지 않은 색상을 선택해 주세요.';return;}if(!$('auto-provider').value||$('auto-team').disabled||$('collect-submit').disabled)return;const local=autoTeams.find(t=>t.id===$('auto-team').value)?.local;$('import-error').textContent='';$('collect-status').textContent=local?'저장된 일정을 추가하고 있습니다…':`${autoTeams.find(t=>t.id===$('auto-team').value)?.name||'선택한 팀'} 일정을 받아오는 중입니다…${providerChoices.find(p=>p.id===$('auto-provider').value)?.scope==='twoWeeks'?' 무료 범위라 하루씩 천천히 받아서 3~5분쯤 걸릴 수 있습니다. 창을 닫지 말고 기다려 주세요.':''}`;$('collect-submit').disabled=true;
  try{const result=await collectAndSelect({providerId:$('auto-provider').value,teamId:$('auto-team').value,year:Number($('auto-year').value),color:$('new-color').value},(round,wait)=>{$('collect-status').textContent=wait>10?`무료 API 요청 속도 제한 때문에 ${Math.round(wait/60)}분쯤 기다린 뒤 이어서 받습니다(받은 날짜는 저장됨, ${round+1}번째)…`:`무료 범위라 하루씩 천천히 받는 중입니다. 받은 날짜를 저장하고 이어서 받습니다(${round+1}번째)…`;});$('add-dialog').close();toast(result.reused?'이미 등록된 T1 달력으로 이동했습니다.':local?`저장된 ${result.count}경기를 추가했습니다. 새 일정 자동 수집은 아닙니다.`:`${result.count}경기를 자동 수집해 추가했습니다.`);}
  catch(err){$('import-error').textContent=err.message;}finally{$('collect-status').textContent='';updateTeamAvailability();}
};
function requireLogin(){
  if(state.user&&!state.cacheMode)return true;
  location.assign('/login');return false;
}
function renderCacheStatus(){
  $('guest-banner').hidden=!!state.user||!!state.snapshot?.entries.some(entry=>entry.matches?.length);
  // 사용자 결정: '이 기기 저장본 삭제'는 로그아웃 상태에서 저장본이 있을 때만 보인다(로그인 중에는 숨김).
  $('device-cache-clear').hidden=!!state.user||!state.snapshot;
  $('schedule-actions').hidden=!state.user&&!state.snapshot;
}
async function updateSnapshot(){
  const user=state.user,generation=snapshotGeneration;if(!user||state.cacheMode)return;
  try{
    const entries=await Promise.all(state.datasets.map(async d=>({meta:await api('/api/meta',{},d.id),matches:(await api('/api/matches'+(d.defaultTeam?'?team='+encodeURIComponent(d.defaultTeam):''),{},d.id)).matches})));
    if(state.user!==user||state.cacheMode||generation!==snapshotGeneration)return;
    const snapshot=makeSnapshot(entries);await writeSnapshot(snapshot);if(state.user===user){state.snapshot=snapshot;renderCacheStatus();}
  }catch{toast('계정 일정은 불러왔지만 기기 저장에 실패했습니다. 브라우저 저장 공간을 확인해 주세요.');}
}
$('device-cache-clear').onclick=async()=>{try{await clearSnapshot();state.snapshot=null;state.cacheMode=false;renderCacheStatus();if(!state.user){state.dataset='';await init();}toast('이 기기의 저장본만 삭제했습니다. 계정 데이터는 유지됩니다.');}catch(e){toast('기기 저장본을 삭제하지 못했습니다.');}};
function renderAccount(){
  hideMemoTooltip();
  const signedIn=!!state.user;if(!signedIn)manageTeams=false;
  renderCacheStatus();
  $('team-manage').hidden=!signedIn;$('add-dataset').hidden=!signedIn;$('sync-dataset').hidden=!signedIn;$('account-open').hidden=signedIn;$('account-nickname').hidden=true;$('account-logout').hidden=!signedIn;
  $('account-nickname').textContent=signedIn?state.user.nickname+'님':'';
  $('account-nickname').title=signedIn?state.user.nickname:'';
  if(state.meta)renderToday();
}
async function loadAccount(){const {user}=await api('/api/auth/me');state.user=user;state.cacheMode=!user&&!!state.snapshot;renderAccount();}
$('account-logout').onclick=async()=>{const button=$('account-logout');button.disabled=true;try{await api('/api/auth/logout',{method:'POST'});state.user=null;state.cacheMode=!!state.snapshot;state.dataset='';renderAccount();await init();toast(state.snapshot?'로그아웃했습니다. 기기에 저장된 일정을 볼 수 있습니다.':'로그아웃했습니다.');}catch(e){toast(e.message);}finally{button.disabled=false;}};
setInterval(()=>{if(state.meta){renderToday();updateAgendaTime();}},60000);
readSnapshot().catch(()=>null).then(async snapshot=>{state.snapshot=snapshot;try{await loadAccount();}catch(e){if(!snapshot)throw e;state.user=null;state.cacheMode=true;renderAccount();}await init();}).catch(e=>{error(e.message);$('calendar').setAttribute('aria-busy','false');$('calendar').innerHTML='<div class="loading">데이터를 불러오지 못했습니다.</div>';}).finally(hidePageLoader);


function renderMonthAgenda(){
  const prefix=dayKey(state.year,state.month,1).slice(0,7);
  const rows=visibleMatches().filter(m=>m.date.startsWith(prefix)).sort((a,b)=>Date.parse(a.starts_at)-Date.parse(b.starts_at)||a.id.localeCompare(b.id));
  // 사용자 결정: 모바일(≤740px)은 미니 달력 대신 제목 줄 오른쪽 끝에 이달의 경기수를 작게 둔다(0경기면 표시하지 않음, CSS로 모바일에서만 보임).
  $('month-agenda-title').innerHTML='이달의 경기 일정'+(rows.length?'<span class="agenda-count">이달의 경기수: <b><span class="agenda-count-num">'+rows.length+'</span>경기</b></span>':'');
  $('month-agenda-list').innerHTML=rows.length?rows.map(m=>'<button type="button" class="agenda-row" data-date="'+esc(m.date)+'"><span class="agenda-date">'+Number(m.date.slice(5,7))+'.'+m.date.slice(8)+'</span><span class="agenda-teams">'+esc(teamShort(m.team1))+' <span>vs</span> '+esc(teamShort(m.team2))+'</span><time>'+esc(m.time)+'</time></button>').join(''):'<p class="agenda-empty">이번 달 등록된 경기가 없습니다.</p>';
  const list=$('month-agenda-list');
  list.querySelectorAll('.agenda-row').forEach((button,i)=>{
    const match=rows[i];
    button.style.setProperty('--agenda-color',fixtureColor(match));
    button.dataset.start=['completed','cancelled','postponed'].includes(match.status)?'0':String(Date.parse(match.starts_at));
  });
  updateAgendaTime();
  requestAnimationFrame(sizeMonthAgenda);
}
function updateAgendaTime(){
  const now=Date.now();
  document.querySelectorAll('#month-agenda-list .agenda-row').forEach(row=>{
    row.classList.toggle('is-past',Number(row.dataset.start)<now);
  });
}
$('month-agenda-list').onclick=e=>{const row=e.target.closest('[data-date]');if(row)showDayDialog(row.dataset.date);};
new ResizeObserver(entries=>{document.querySelector('.calendar-cover').style.setProperty('--cover-height',Math.ceil(entries[0].contentRect.height)+'px');}).observe(document.querySelector('.cover-left'));

function markAgendaOverflow(){const list=$('month-agenda-list');list.classList.toggle('has-more',list.scrollTop+list.clientHeight<list.scrollHeight-2);}
// Glyph box of an element's first (or last) text line, so the cover blocks line up by the ink, not by line boxes.
const glyphCanvas=document.createElement('canvas').getContext('2d');
function glyphBox(el,last=false){
  if(!el)return null;
  const walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT,{acceptNode:n=>n.textContent.trim()&&!n.parentElement.closest('.quote-emoji')?NodeFilter.FILTER_ACCEPT:NodeFilter.FILTER_SKIP});
  let node,pick=null;while((node=walker.nextNode())){pick=node;if(!last)break;}
  if(!pick)return null;
  const range=document.createRange();range.selectNodeContents(pick);
  const rects=range.getClientRects(),rect=rects[last?rects.length-1:0];if(!rect||!rect.height)return null;
  const style=getComputedStyle(pick.parentElement);
  glyphCanvas.font=`${style.fontStyle} ${style.fontWeight} 100px ${style.fontFamily}`;
  const m=glyphCanvas.measureText(pick.textContent.trim()),scale=rect.height/(m.fontBoundingBoxAscent+m.fontBoundingBoxDescent);
  const baseline=rect.top+m.fontBoundingBoxAscent*scale;
  const em=rect.width/m.width; // 가로는 실제 그려진 폭으로 환산한다(가로 변형·줄 높이 반올림 영향 없음).
  return {top:baseline-m.actualBoundingBoxAscent*scale,bottom:baseline+m.actualBoundingBoxDescent*scale,left:rect.left-m.actualBoundingBoxLeft*em,right:rect.left+m.actualBoundingBoxRight*em};
}
// PC: the month letters and the mini calendar drop to the top line of the middle block (the next game),
// and the middle block ends on the daily quote's last line.
function shiftTop(el,delta){
  const margin=parseFloat(getComputedStyle(el).marginTop)||0,next=Math.round(margin+delta);
  if(Math.abs(next-margin)>.5)el.style.marginTop=next+'px';
}
function alignMonthAgenda(){
  const agenda=$('month-agenda'),left=document.querySelector('.cover-left'),aside=document.querySelector('.cover-aside');
  if(!matchMedia('(min-width:901px)').matches){
    for(const el of [agenda,left]){el.style.removeProperty('margin-top');el.style.removeProperty('height');}
    // 세로 배치(≤900px): 미니 달력은 날짜·문구 아래 전체 폭으로 내려가므로 높이·위치를 맞추지 않는다.
    for(const el of [aside]){el.style.removeProperty('margin-top');el.style.removeProperty('height');}
    return;
  }
  const first=glyphBox($('today-feature').querySelector('.today-feature-title'))||glyphBox($('today-feature').querySelector('button'))||glyphBox($('month-agenda-title'));
  const month=glyphBox($('month-name'));
  if(!first||!month)return;
  // 사용자 검토: 큰 월 글자는 같은 선이면 내려앉아 보여 글자 높이의 6%만큼 더 올린다.
  shiftTop(left,first.top-month.top-(month.bottom-month.top)*.06);
  const quote=glyphBox($('today-panel').querySelector('p'),true);
  if(quote){const box=agenda.getBoundingClientRect(),height=Math.round(quote.bottom-box.top);if(height>=120&&Math.abs(height-box.height)>.5)agenda.style.height=height+'px';}
  const head=[...document.querySelectorAll('.mini-head>*')].map(el=>glyphBox(el)).filter(Boolean);
  if(!head.length)return;
  shiftTop(aside,first.top-Math.min(...head.map(g=>g.top)));
  const last=glyphBox(document.querySelector('.mini-summary'),true)||glyphBox(document.querySelector('.mini-grid'),true);
  if(quote&&last){const box=aside.getBoundingClientRect(),height=Math.round(box.height+quote.bottom-last.bottom);if(height>=120&&Math.abs(height-box.height)>.5)aside.style.height=height+'px';}
}
function sizeMonthAgenda(){
 const panel=$('month-agenda'),list=$('month-agenda-list');
 // 사용자 결정(2026-12-12): 세로 배치에서는 목록 높이를 줄 단위(최대 3줄)로 맞춘다. 경기 수가 1개든 3개든
 // 마지막 줄이 잘리거나 흐려지지 않아, 목록 아래 T1 배지 줄까지의 여백이 항상 같다. 4개부터는 3줄 높이 안에서 스크롤한다.
 list.style.removeProperty('max-height');
 if(!matchMedia('(min-width:901px)').matches){
   const shown=[...list.querySelectorAll('.agenda-row')].slice(0,3);
   list.style.maxHeight=Math.ceil(shown.reduce((sum,r)=>sum+r.getBoundingClientRect().height,0))+'px';
 }
 if(!panel.clientHeight){markAgendaOverflow();return;}
 list.style.height='';list.style.removeProperty('--agenda-row-h');
 alignMonthAgenda();
 const row=list.querySelector('.agenda-row'),available=list.clientHeight;
 if(matchMedia('(min-width:901px)').matches&&row){
   // Fit whole rows so the last visible row's rule lands on the block's bottom edge.
   const natural=row.getBoundingClientRect().height,fit=Math.max(1,Math.round(available/natural));
   if(list.querySelectorAll('.agenda-row').length>=fit)list.style.setProperty('--agenda-row-h',available/fit+'px');
 }
 const next=list.querySelector('.agenda-row:not(.is-past)');
 list.scrollTop=next?list.scrollTop+next.getBoundingClientRect().top-list.getBoundingClientRect().top:0;
 markAgendaOverflow();
}
$('month-agenda-list').addEventListener('scroll',markAgendaOverflow,{passive:true});
const coverObserver=new ResizeObserver(()=>alignMonthAgenda());
coverObserver.observe($('mini-next'));
coverObserver.observe($('today-panel'));
const agendaObserver=new ResizeObserver(sizeMonthAgenda);
agendaObserver.observe($('month-agenda'));
agendaObserver.observe($('today-feature'));

// Keep the balloon outside the calendar so cell clipping cannot cut off notes.
const memoTooltip=document.createElement('div');
memoTooltip.id='memo-tooltip';memoTooltip.className='memo-tooltip';memoTooltip.setAttribute('role','tooltip');memoTooltip.hidden=true;document.body.append(memoTooltip);
let memoAnchor=null,memoDescription=null,memoHideTimer;
function hideMemoTooltip(fade=false){
 clearTimeout(memoHideTimer);
 const finish=()=>{
  if(memoAnchor){if(memoDescription===null)memoAnchor.removeAttribute('aria-describedby');else memoAnchor.setAttribute('aria-describedby',memoDescription);}
  memoAnchor=null;memoDescription=null;memoTooltip.hidden=true;memoTooltip.classList.remove('is-visible');memoTooltip.replaceChildren();
 };
 if(fade===true&&!memoTooltip.hidden){memoTooltip.classList.remove('is-visible');memoHideTimer=setTimeout(finish,180);}else finish();
}
function memoTarget(element){
 if(!(element instanceof Element))return null;
 const fixture=element.closest('#calendar [data-fixture]');
 // 사용자 결정: 메모 말풍선은 달력 칸에서만 보인다(월간 목록에서는 띄우지 않는다).
 return fixture?{anchor:fixture,rows:visibleMatches().filter(m=>m.id===fixture.dataset.fixture)}:null;
}
function showMemoTooltip(element){
 const target=memoTarget(element);
 if(!state.user){hideMemoTooltip();return;}if(!target){hideMemoTooltip(true);return;}
 const rows=target.rows.filter(m=>m.note?.trim()).sort((a,b)=>a.starts_at.localeCompare(b.starts_at));
 if(!rows.length){hideMemoTooltip(true);return;}
 if(memoAnchor===target.anchor&&!memoTooltip.hidden){clearTimeout(memoHideTimer);memoTooltip.classList.add('is-visible');return;}
 hideMemoTooltip();memoAnchor=target.anchor;memoDescription=memoAnchor.getAttribute('aria-describedby');
 memoAnchor.setAttribute('aria-describedby',[memoDescription,'memo-tooltip'].filter(Boolean).join(' '));
 memoTooltip.innerHTML='<svg class="memo-pixel-frame" aria-hidden="true" focusable="false"><path class="memo-pixel-shadow"></path><path class="memo-pixel-outline"></path></svg><div class="memo-tooltip-content">'+rows.map(m=>'<p class="memo-tooltip-note">'+esc(m.note)+'</p>').join('')+'</div>';
 memoTooltip.style.setProperty('--memo-accent',fixtureColor(rows[0]));memoTooltip.hidden=false;
 const rect=memoAnchor.getBoundingClientRect(),width=memoTooltip.offsetWidth,height=memoTooltip.offsetHeight,gap=12;
 // 사용자 결정(2026-12-12): 하루에 경기가 여러 개면 위 경기를 가리지 않도록 말풍선을 날짜 칸 오른쪽에 띄운다.
 const cell=(memoAnchor.closest('.day')||memoAnchor).getBoundingClientRect();
 // 재조정: 칸 밖으로 빼지 않고 날짜 칸 오른쪽 45%와 겹치게 둔다(왼쪽 55%는 비워 같은 날 다른 경기를 가리키기 쉽게).
 const left=Math.max(10,Math.min(innerWidth-width-10,cell.left+cell.width*.55));
 const below=rect.top<height+gap+10;
 // Overlap only the cell's blank edge, keeping date and fixture text clear.
 const textNodes=memoAnchor.matches('.day')?[...memoAnchor.querySelectorAll('.day-num,.day-event,.stacked-event')]:[...memoAnchor.children];
 const textRects=textNodes.map(el=>el.getBoundingClientRect()).filter(r=>r.width&&r.height);
 const firstText=textRects.length?Math.min(...textRects.map(r=>r.top)):rect.top+10;
 const lastText=textRects.length?Math.max(...textRects.map(r=>r.bottom)):rect.bottom-10;
 const tailX=rect.left+rect.width/2;
 const tailObstacles=textRects.filter(r=>r.left<tailX+18&&r.right>tailX-18);
 const tailTop=tailObstacles.length?Math.min(...tailObstacles.map(r=>r.top)):rect.top+30;
 const tailBottom=tailObstacles.length?Math.max(...tailObstacles.map(r=>r.bottom)):rect.bottom-30;
 const overlapTop=Math.max(0,Math.min(22,tailTop-rect.top-3,firstText-rect.top+19));
 const overlapBottom=Math.max(0,Math.min(22,rect.bottom-tailBottom-3,rect.bottom-lastText+19));
 const top=below?Math.min(innerHeight-height-10,rect.bottom-overlapBottom):rect.top-height+overlapTop;
 memoTooltip.classList.toggle('is-below',below);memoTooltip.style.left=left+'px';memoTooltip.style.top=Math.max(10,top)+'px';
 const tail=Math.round(Math.max(24,Math.min(width-44,rect.left+rect.width/2-left-10))),w=width-6,b=height-24;
 const path='M 12 2 H '+(w-12)+' V 6 H '+(w-4)+' V 10 H '+w+' V '+(b-8)+' H '+(w-4)+' V '+(b-4)+' H '+(w-12)+' V '+b+' H '+(tail+22)+' V '+(b+8)+' H '+(tail+16)+' V '+(b+14)+' H '+(tail+8)+' V '+(b+20)+' H '+tail+' V '+(b+10)+' H '+(tail+4)+' V '+b+' H 12 V '+(b-4)+' H 6 V '+(b-8)+' H 2 V 10 H 6 V 6 H 12 Z';
 const frame=memoTooltip.querySelector('svg');frame.setAttribute('viewBox','0 0 '+width+' '+height);
 for(const line of frame.querySelectorAll('path'))line.setAttribute('d',path);
 requestAnimationFrame(()=>{if(memoAnchor===target.anchor)memoTooltip.classList.add('is-visible');});
}
for(const region of [$('calendar'),$('month-agenda')]){
 region.addEventListener('pointerover',e=>{if(e.pointerType==='mouse')showMemoTooltip(e.target);});
 region.addEventListener('pointerout',e=>{if(memoAnchor&&!memoAnchor.contains(e.relatedTarget)&&!memoTooltip.contains(e.relatedTarget))hideMemoTooltip(true);});
 region.addEventListener('focusin',e=>showMemoTooltip(e.target.matches('.day')?e.target.querySelector('[data-fixture]')||e.target:e.target));
 region.addEventListener('focusout',e=>{if(!memoAnchor?.contains(e.relatedTarget))hideMemoTooltip(true);});
}
memoTooltip.addEventListener('pointerenter',()=>{clearTimeout(memoHideTimer);memoTooltip.classList.add('is-visible');});
memoTooltip.addEventListener('pointerleave',e=>{if(!memoAnchor?.contains(e.relatedTarget))hideMemoTooltip(true);});
document.addEventListener('keydown',e=>{if(e.key==='Escape')hideMemoTooltip();});
document.addEventListener('scroll',e=>{if(!memoTooltip.contains(e.target)&&!memoAnchor?.contains(e.target))hideMemoTooltip();},true);
window.addEventListener('resize',hideMemoTooltip);
