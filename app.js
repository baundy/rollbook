// Data: subjects {id:{name,u,del,marks:{'YYYY-MM-DD':{v:'P'|'A'|'',u}}}}
const KEY='rollbook';
const load=()=>{try{return JSON.parse(localStorage.getItem(KEY))}catch{return null}};
let S=load()||{subjects:{}};
let prefs={accent:'teal',dark:false,target:85};
try{Object.assign(prefs,JSON.parse(localStorage.getItem(KEY+':prefs')))}catch{}
let view={page:'home'},all=false,push=null,user=null,syncMsg='';
const $=s=>document.querySelector(s),app=$('#app'),dlg=$('#dlg');
const esc=s=>String(s).replace(/[&<>"']/g,c=>`&#${c.charCodeAt(0)};`);
const iso=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;

// Newest edit wins, per subject name and per marked day
function merge(a,b){
  const out={subjects:{}};
  for(const id of new Set([...Object.keys(a.subjects||{}),...Object.keys(b.subjects||{})])){
    const x=a.subjects?.[id],y=b.subjects?.[id];
    const base={...(!x?y:!y?x:y.u>x.u?y:x)};
    const marks={...x?.marks};
    for(const[d,m]of Object.entries(y?.marks||{}))if(!marks[d]||m.u>marks[d].u)marks[d]=m;
    base.marks=marks;out.subjects[id]=base;
  }
  return out;
}
function save(){localStorage.setItem(KEY,JSON.stringify(S));push?.();render()}
function savePrefs(){localStorage.setItem(KEY+':prefs',JSON.stringify(prefs));render()}
const live=()=>Object.entries(S.subjects).filter(([,s])=>!s.del).sort((a,b)=>a[1].name.localeCompare(b[1].name));
function count(marks,month){
  let p=0,a=0;
  for(const[d,m]of Object.entries(marks||{})){if(month&&!d.startsWith(month))continue;if(m.v==='P')p++;else if(m.v==='A')a++}
  return{p,a,t:p+a,pc:p+a?Math.round(p*100/(p+a)):0};
}
function advice({p,t}){
  const g=prefs.target;
  if(!t)return'No classes marked yet';
  if(p*100>=g*t){const n=Math.floor(p*100/g-t);return n>0?`Can miss ${n} more`:"Can't miss the next one"}
  if(g>=100)return'100% is out of reach now';
  return`Attend next ${Math.ceil((g*t-100*p)/(100-g))} to reach ${g}%`;
}
const gauge=c=>`<svg class="gauge" viewBox="0 0 200 110" role="img" aria-label="${c.pc}%">
<path d="M20 100A80 80 0 0 1 180 100" fill="none" stroke="var(--card)" stroke-width="18" stroke-linecap="round"/>
${c.pc?`<path d="M20 100A80 80 0 0 1 180 100" fill="none" stroke="var(--p)" stroke-width="18" stroke-linecap="round" pathLength="100" stroke-dasharray="${c.pc} 200"/>`:''}
<text x="100" y="98" text-anchor="middle">${c.pc}%</text></svg>
<div class="chips"><span class="chip">Present: ${c.p}</span><span class="chip">Absent: ${c.a}</span><span class="chip">Total: ${c.t}</span></div>`;
const head=(title,back=true)=>`<header>${back?'<button class="ib" data-go="home" aria-label="Back">←</button>':''}<h1>${title}</h1>${back?'':'<button class="ib" data-go="settings" aria-label="Settings">⚙</button>'}</header>`;

function render(){
  const r=document.documentElement;
  r.dataset.accent=prefs.accent;r.toggleAttribute('data-dark',prefs.dark);
  if(view.page==='subject'&&(!S.subjects[view.id]||S.subjects[view.id].del))view={page:'home'};
  if(view.page==='home'){
    const list=live(),sum={p:0,a:0,t:0};
    list.forEach(([,s])=>{const c=count(s.marks);sum.p+=c.p;sum.a+=c.a;sum.t+=c.t});
    sum.pc=sum.t?Math.round(sum.p*100/sum.t):0;
    app.innerHTML=head('Rollbook',false)+gauge(sum)+(list.map(([id,s])=>{const c=count(s.marks);
      return`<button class="row" data-sub="${esc(id)}"><span>${esc(s.name)}<small>${advice(c)}</small></span><b class="${c.t&&c.p*100<prefs.target*c.t?'low':''}">${c.pc}%</b></button>`}).join('')||'<p style="text-align:center">Tap + to add your first subject.</p>')+'<button class="fab" data-act="add" aria-label="Add subject">+</button>';
  }else if(view.page==='subject'){
    const s=S.subjects[view.id],m=view.month,y=m.getFullYear(),mo=m.getMonth(),today=iso(new Date());
    let cells=['S','M','T','W','T','F','S'].map(d=>`<small>${d}</small>`).join('')+'<span></span>'.repeat(new Date(y,mo,1).getDay());
    for(let d=1;d<=new Date(y,mo+1,0).getDate();d++){const k=iso(new Date(y,mo,d)),v=s.marks[k]?.v||'';
      cells+=`<button class="${v} ${k===today?'t':''}" data-day="${k}" ${k>today?'disabled':''} aria-label="${k} ${v==='P'?'present':v==='A'?'absent':''}">${d}</button>`}
    const c=count(s.marks,all?null:iso(m).slice(0,7));
    app.innerHTML=head(esc(s.name))+`<div class="nav"><button class="ib" data-month="-1" aria-label="Previous month">‹</button><b>${m.toLocaleString('en',{month:'long',year:'numeric'})}</b><button class="ib" data-month="1" aria-label="Next month">›</button></div><div class="cal">${cells}</div>
    <div class="btns"><button class="b ${all?'':'f'}" data-act="month">This month</button><button class="b ${all?'f':''}" data-act="all">All months</button></div>${gauge(c)}
    <div class="btns"><button class="b" data-act="rename">Rename</button><button class="b d" data-act="delete">Delete subject</button></div>`;
  }else{
    app.innerHTML=head('Settings')+`<label>Colour<select data-pref="accent">${['teal','plum','indigo','amber'].map(a=>`<option ${a===prefs.accent?'selected':''}>${a}</option>`).join('')}</select></label>
    <button class="row" data-act="dark"><span>Dark theme</span><b>${prefs.dark?'On':'Off'}</b></button>
    <label>Minimum attendance %<input type="number" min="1" max="100" value="${prefs.target}" data-pref="target"></label>
    <button class="row" data-act="sync"><span>${user?'Sign out':'Sign in with Google to sync'}<small>${esc(syncMsg||(user?user.email:'Data is only on this device'))}</small></span></button>
    <button class="row" data-act="export"><span>Back up<small>Download your data as a file</small></span></button>
    <button class="row" data-act="import"><span>Restore<small>Merge a backup file</small></span></button>`;
  }
}
function ask(html,done){
  dlg.innerHTML=`<form method="dialog">${html}<div class="btns"><button class="b" value="">Cancel</button></div></form>`;
  dlg.returnValue='';
  dlg.onclose=()=>{if(dlg.returnValue)done(dlg.returnValue,dlg.querySelector('input')?.value.trim())};
  dlg.showModal();
}
function askName(title,val,done){
  ask(`<h3>${title}</h3><input required maxlength="60" placeholder="Enter subject name" value="${esc(val)}">`,(_,n)=>n&&done(n));
  const ok=document.createElement('button');ok.className='b f';ok.value='ok';ok.textContent='Save';
  dlg.querySelector('.btns').append(ok);
  // Enter key must save, not cancel
  dlg.querySelector('input').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();ok.click()}};
}
app.addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b)return;
  const{go,sub,day,month,act}=b.dataset,s=S.subjects[view.id];
  if(go){view={page:go};render()}
  else if(sub){view={page:'subject',id:sub,month:new Date(new Date().getFullYear(),new Date().getMonth(),1)};all=false;render()}
  else if(month){view.month=new Date(view.month.getFullYear(),view.month.getMonth()+ +month,1);render()}
  else if(day)ask(`<h3>${day}</h3><div class="btns"><button class="b f" value="P">✓ Present</button><button class="b d" value="A">✕ Absent</button><button class="b" value="X">− Clear</button></div>`,v=>{s.marks[day]={v:v==='X'?'':v,u:Date.now()};save()});
  else if(act==='add')askName('Add subject','',name=>{S.subjects[crypto.randomUUID()]={name,u:Date.now(),del:false,marks:{}};save()});
  else if(act==='rename')askName('Rename subject',s.name,name=>{s.name=name;s.u=Date.now();save()});
  else if(act==='delete'){if(confirm(`Delete ${s.name} and its attendance?`)){s.del=true;s.u=Date.now();view={page:'home'};save()}}
  else if(act==='all'||act==='month'){all=act==='all';render()}
  else if(act==='dark'){prefs.dark=!prefs.dark;savePrefs()}
  else if(act==='sync')toggleSync();
  else if(act==='export'){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(S)],{type:'application/json'}));a.download='rollbook-backup.json';a.click()}
  else if(act==='import')$('#file').click();
});
app.addEventListener('change',e=>{
  const k=e.target.dataset.pref;if(!k)return;
  prefs[k]=k==='target'?Math.min(100,Math.max(1,+e.target.value||85)):e.target.value;savePrefs();
});
$('#file').onchange=async e=>{
  try{const d=JSON.parse(await e.target.files[0].text());if(!d.subjects)throw 0;S=merge(S,d);save();alert('Backup restored')}
  catch{alert("That file isn't a Rollbook backup")}
  e.target.value='';
};

// Sync through the user's own Firebase project
let fb;
async function startSync(){
  if(!window.FIREBASE_CONFIG)return;
  const base='https://www.gstatic.com/firebasejs/10.12.2/firebase-';
  try{
    const[A,U,F]=await Promise.all(['app','auth','firestore'].map(n=>import(base+n+'.js')));
    const fa=A.initializeApp(window.FIREBASE_CONFIG),auth=U.getAuth(fa),db=F.getFirestore(fa);
    fb={U,auth};let stop;
    U.onAuthStateChanged(auth,u=>{
      stop?.();push=null;user=u;syncMsg='';render();
      if(!u)return;
      const ref=F.doc(db,'users',u.uid);
      // Transaction so two devices never overwrite each other
      const up=()=>F.runTransaction(db,async t=>{const snap=await t.get(ref);S=merge(snap.data()||{},S);t.set(ref,S)})
        .then(()=>{localStorage.setItem(KEY,JSON.stringify(S));syncMsg='Synced '+u.email;render()})
        .catch(err=>{syncMsg='Not synced yet: '+err.code;render()});
      push=up;
      stop=F.onSnapshot(ref,snap=>{if(snap.exists()){S=merge(S,snap.data());localStorage.setItem(KEY,JSON.stringify(S));if(!dlg.open)render()}});
      up();window.ononline=up;
    });
  }catch{syncMsg='Sync unavailable (offline)'}
}
function toggleSync(){
  if(!window.FIREBASE_CONFIG)return alert('Sync is not set up yet. Follow step 2 in README.md.');
  if(!fb)return alert('Sync could not load. Check your internet and reopen the app.');
  user?fb.U.signOut(fb.auth):fb.U.signInWithPopup(fb.auth,new fb.U.GoogleAuthProvider()).catch(e=>alert(e.code));
}
if('serviceWorker'in navigator)navigator.serviceWorker.register('sw.js');
render();startSync();
