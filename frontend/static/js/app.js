/* Environmental Monitoring frontend (standalone: runs from sample data, no server needed). */
const $=id=>document.getElementById(id),app=h=>$('app').innerHTML=h;
const opts=(a,f)=>a.map(f).join('');
const TY={air:'Air & weather',water:'Water'};
const COL=['#16a37a','#3b82f6','#f59e0b','#8b5cf6','#ef4444','#06b6d4','#84cc16','#ec4899','#94a3b8'];
const IC={pin:'<path d="M12 21s-7-6.2-7-11a7 7 0 1 1 14 0c0 4.8-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>',flask:'<path d="M9 3h6M10 3v6L4.5 19a1.5 1.5 0 0 0 1.3 2.2h12.4a1.5 1.5 0 0 0 1.3-2.2L14 9V3"/>',db:'<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v6c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 11v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6"/>',alert:'<path d="M12 3 2 20h20L12 3zM12 10v4M12 17.5v.01"/>',sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',moon:'<path d="M21 13.5A9 9 0 1 1 10.5 3a7 7 0 0 0 10.5 10.5z"/>'};
const ico=n=>`<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${IC[n]}</svg>`;
const SE=[['Dry (Nov–Mar)',[10,11,0,1,2]],['Major wet (Apr–Jul)',[3,4,5,6]],['Minor wet (Aug–Oct)',[7,8,9]]];
let REG=[],ST=[],PA=[],data={},dates=[],N=0,START=0;const MO=[];
const S=id=>ST.find(s=>s.id==id),P=id=>PA.find(p=>p.id==id);
const iso=d=>d.toISOString().slice(0,10);

async function loadData(){
 const get=async path=>{
  const response=await fetch(path);
  const result=await response.json();
  if(!response.ok)throw new Error(result.error||`Request failed (${response.status})`);
  return result
 };
 const [stationResult,parameterResult]=await Promise.all([get('/api/stations'),get('/api/parameters')]);
 REG=[...new Set(stationResult.stations.map(s=>s.region))];
 ST=stationResult.stations.map(s=>({id:s.id,name:s.name,type:s.type==='water'?'water':'air',reg:REG.indexOf(s.region),lat:Number(s.latitude),lng:Number(s.longitude)}));
 PA=parameterResult.parameters.map(p=>{
  const limits=p.limits||[],max=limits.find(x=>x.type==='maximum'),min=limits.find(x=>x.type==='minimum'),primary=max||min;
  return{id:p.id,name:p.name,unit:p.unit||'',limit:primary?Number(primary.value):null,low:!max&&Boolean(min),limits:limits.map(x=>({type:x.type,value:Number(x.value)})),kind:p.category==='water'?'water':'air',category:p.category}
 });
 const requests=[];
 ST.forEach(s=>PA.filter(p=>p.kind===(s.type==='water'?'water':'air')).forEach(p=>{
  const query=new URLSearchParams({station_id:s.id,parameter_id:p.id});
  requests.push(()=>get(`/api/measurements?${query}`).then(result=>({station:s.id,parameter:p.id,points:result.points})))
 }));
 const results=[];
 for(let i=0;i<requests.length;i+=6)results.push(...await Promise.all(requests.slice(i,i+6).map(run=>run())));
 const allDays=new Set();
 results.forEach(result=>result.points.forEach(point=>allDays.add(point.date.slice(0,10))));
 if(!allDays.size)throw new Error('No measurement data is available in the connected database.');
 const first=new Date(`${[...allDays].sort()[0]}T00:00:00Z`),last=new Date(`${[...allDays].sort().at(-1)}T00:00:00Z`);
 START=first.getTime();N=Math.floor((last- first)/864e5)+1;
 dates=[...Array(N)].map((_,i)=>new Date(START+i*864e5));
 MO.length=0;
 dates.forEach((d,i)=>{const k=iso(d).slice(0,7);let g=MO[MO.length-1];if(!g||g.k!==k){g={k,label:d.toLocaleString('en',{month:'short',year:'2-digit',timeZone:'UTC'}),idx:[]};MO.push(g)}g.idx.push(i)});
 data={};
 ST.forEach(s=>{data[s.id]={};PA.filter(p=>p.kind===(s.type==='water'?'water':'air')).forEach(p=>{data[s.id][p.id]=Array(N).fill(null)})});
 results.forEach(result=>{
  const byDay=new Map();
  result.points.forEach(point=>{
   const day=point.date.slice(0,10),index=Math.round((Date.parse(`${day}T00:00:00Z`)-START)/864e5),value=Number(point.value);
   if(Number.isFinite(value)){const values=byDay.get(index)||[];values.push(value);byDay.set(index,values)}
  });
  byDay.forEach((values,index)=>{data[result.station][result.parameter][index]=values.reduce((sum,value)=>sum+value,0)/values.length})
 });
}

/* helpers */
const mean=a=>{const v=a.filter(x=>x!=null);return v.length?v.reduce((s,x)=>s+x,0)/v.length:null};
const sd=a=>{const m=mean(a),v=a.filter(x=>x!=null);return Math.sqrt(v.reduce((s,x)=>s+(x-m)**2,0)/v.length)};
const f=(x,p)=>x==null?'–':x.toFixed(p&&p.id==6?2:1);
const bad=(p,v)=>v!=null&&(p.limits?.length?p.limits.some(l=>l.type==='minimum'?v<l.value:v>l.value):p.limit!=null&&(p.low?v<p.limit:v>p.limit));
const pct=(a,p)=>{const v=a.filter(x=>x!=null);return v.length?100*v.filter(x=>bad(p,x)).length/v.length:null};
const lastv=a=>{for(let i=a.length-1;i>=0;i--)if(a[i]!=null)return a[i];return null};
function stat(p,v){if(v==null)return['No data',''];if(!p.limits?.length&&p.limit==null)return['No limit',''];const limits=p.limits?.length?p.limits:[{type:p.low?'minimum':'maximum',value:p.limit}];const r=Math.max(0,...limits.map(l=>l.type==='minimum'?l.value/Math.max(v,1e-9):v/l.value));return r<=1?['Within limit','ok']:r<=1.5?['Above limit','wa']:['Well above limit','bad']}
const badge=(p,v)=>{const s=stat(p,v);return`<span class="b ${s[1]}">${s[0]}</span>`};
const STC={ok:'#2e9e6b',wa:'#e0a31b',bad:'#d1453b','':'#8a948e'};
function trend(a){let n=0,sx=0,sy=0,sxy=0,sxx=0;a.forEach((y,x)=>{if(y!=null){n++;sx+=x;sy+=y;sxy+=x*y;sxx+=x*x}});const b=(n*sxy-sx*sy)/(n*sxx-sx*sx);return{b,a0:(sy-b*sx)/n}}
const ma=(a,k=7)=>a.map((_,i)=>mean(a.slice(Math.max(0,i-k+1),i+1)));
function corr(x,y){const p=x.map((v,i)=>[v,y[i]]).filter(q=>q[0]!=null&&q[1]!=null),n=p.length,mx=mean(p.map(q=>q[0])),my=mean(p.map(q=>q[1]));let a=0,b=0,c=0;p.forEach(q=>{a+=(q[0]-mx)*(q[1]-my);b+=(q[0]-mx)**2;c+=(q[1]-my)**2});return{r:a/Math.sqrt(b*c),n,p}}
const regSeries=(k,pid)=>dates.map((_,i)=>mean(ST.filter(s=>s.reg==k&&data[s.id][pid]).map(s=>data[s.id][pid][i])));
const monthly=(arr,idx)=>idx.map(g=>mean(g.map(i=>arr[i])));

/* charts */
let charts=[],map=null;
function clearCharts(){charts.forEach(c=>c.destroy());charts=[]}
function mk(id,cfg){const cs=getComputedStyle(document.documentElement);Chart.defaults.color=cs.getPropertyValue('--mu').trim();Chart.defaults.borderColor=cs.getPropertyValue('--bd').trim();Chart.defaults.font.family=getComputedStyle(document.body).fontFamily;Chart.defaults.plugins.legend.labels.usePointStyle=true;Chart.defaults.plugins.legend.labels.boxWidth=8;Chart.defaults.plugins.tooltip.backgroundColor=isDark()?'#0a0f0c':'#13201a';Chart.defaults.plugins.tooltip.padding=10;Chart.defaults.plugins.tooltip.cornerRadius=8;
 cfg.options=Object.assign({responsive:true,maintainAspectRatio:false,animation:false,interaction:{mode:'index',intersect:false}},cfg.options);
 const c=new Chart($(id),cfg);charts.push(c);return c}
const ds=(label,data,color,x)=>Object.assign({label,data,borderColor:color,backgroundColor:color,borderWidth:2,pointRadius:0,tension:.25},x);
const limitDs=(p,n)=>ds('Limit',Array(n).fill(p.limit),'#d1453b',{borderDash:[6,4],borderWidth:1.5});
const yAx=p=>({scales:{y:{title:{display:true,text:p.unit||p.name}},x:{ticks:{maxTicksLimit:8,maxRotation:0}}}});

/* DASHBOARD */
function vDash(){
 let tot=0,miss=0,above=0,chk=0;
 ST.forEach(s=>Object.entries(data[s.id]).forEach(([pid,a])=>{a.forEach(v=>v==null?miss++:tot++);const v=a[N-1];if(v!=null){chk++;if(bad(P(pid),v))above++}}));
 app(`<h2>Dashboard</h2>
 <div class="grid">
  <div class="card kpi"><span class="ki">${ico('pin')}</span><div class="num">${ST.length}</div><div class="mu">Stations in ${REG.length} regions</div></div>
  <div class="card kpi"><span class="ki">${ico('flask')}</span><div class="num">${PA.length}</div><div class="mu">Parameters measured</div></div>
  <div class="card kpi"><span class="ki">${ico('db')}</span><div class="num">${tot.toLocaleString()}</div><div class="mu">Readings (${miss} missing, not filled in)</div></div>
  <div class="card kpi warn"><span class="ki">${ico('alert')}</span><div class="num">${above}/${chk}</div><div class="mu">Latest readings beyond their limit (${iso(dates[N-1])})</div></div>
 </div>
 <div class="two">
  <div class="card"><h3>PM2.5 monthly average (µg/m³)</h3><div class="cv"><canvas id="c1"></canvas></div></div>
  <div class="card"><h3>Rainfall monthly average (mm/day)</h3><div class="cv"><canvas id="c2"></canvas></div></div>
 </div>
 <div class="card"><h3>Latest key reading per station</h3><div class="tw"><table><tr><th>Station<th>Region<th>Parameter<th>Latest<th>Limit<th>Status</tr>
 ${opts(ST,s=>{const p=P(s.type=='water'?7:1),v=lastv(data[s.id][p.id]);return`<tr><td><a href="#station-${s.id}">${s.name}</a><td>${REG[s.reg]}<td>${p.name}<td>${f(v,p)} ${p.unit}<td>${p.limit} ${p.unit}<td>${badge(p,v)}</tr>`})}</table></div></div>`);
 const lab=MO.map(g=>g.label),idx=MO.map(g=>g.idx);
 mk('c1',{type:'line',data:{labels:lab,datasets:[...REG.map((r,k)=>ds(r,monthly(regSeries(k,1),idx),COL[k],{pointRadius:3})),limitDs(P(1),lab.length)]},options:yAx(P(1))});
 mk('c2',{type:'bar',data:{labels:lab,datasets:REG.map((r,k)=>({label:r,data:monthly(regSeries(k,5),idx),backgroundColor:COL[k]}))},options:yAx(P(5))});
}

/* STATIONS */
function vStations(){
 app(`<h2>Stations</h2>${opts(REG,(r,k)=>`<h3>${r}</h3><div class="grid">${opts(ST.filter(s=>s.reg==k),s=>`<a class="card sc" href="#station-${s.id}"><b>${s.name}</b><div class="mu">${TY[s.type]} · ${Object.keys(data[s.id]).length} parameters</div><div class="mu">${s.lat}, ${s.lng}</div></a>`)}</div>`)}`);
}
function vStation(id){
 const s=S(id),ps=PA.filter(p=>data[id][p.id]);
 app(`<p><a href="#stations">← All stations</a></p><h2>${s.name}</h2><p class="mu">${REG[s.reg]} · ${TY[s.type]} station · ${s.lat}, ${s.lng}</p>
 <div class="card"><div class="tw"><table><tr><th>Parameter<th>Latest<th>Average<th>Limit<th>Readings beyond limit<th>Status</tr>
 ${opts(ps,p=>{const a=data[id][p.id],av=mean(a);return`<tr><td>${p.name}<td>${f(lastv(a),p)} ${p.unit}<td>${f(av,p)} ${p.unit}<td>${p.low?'min ':''}${p.limit} ${p.unit}<td>${f(pct(a,p))}%<td>${badge(p,av)}</tr>`})}</table></div></div>
 <div class="card"><div class="controls"><label>Chart<select id="sp">${opts(ps,p=>`<option value="${p.id}">${p.name}</option>`)}</select></label></div><div class="cv" style="margin-top:10px"><canvas id="c1"></canvas></div></div>`);
 const draw=()=>{clearCharts();const p=P(+$('sp').value),a=data[id][p.id];
  mk('c1',{type:'line',data:{labels:dates.map(iso),datasets:[ds('Daily reading',a,'#9fb3a8',{borderWidth:1}),ds('7-day average',ma(a),COL[0]),limitDs(p,N)]},options:yAx(p)})};
 $('sp').onchange=draw;draw();
}

/* MAP */
function vMap(){
 app(`<h2>Map</h2><div class="card"><div class="controls"><label>Colour stations by<select id="mp">${opts(PA,p=>`<option value="${p.id}">${p.name}</option>`)}</select></label>
 <span class="mu"><span class="dot" style="background:${STC.ok}"></span>within limit<span class="dot" style="background:${STC.wa}"></span>up to 50% beyond<span class="dot" style="background:${STC.bad}"></span>more than 50% beyond<span class="dot" style="background:${STC['']}"></span>not measured</span></div></div>
 <div class="card"><div id="map"></div><p class="mu">Marker colours use each station’s average over the 12 months. Base map: OpenStreetMap.</p></div>`);
 map=L.map('map');
 L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:18,attribution:'&copy; OpenStreetMap contributors'}).addTo(map);
 map.fitBounds(ST.map(s=>[s.lat,s.lng]),{padding:[40,40]});
 const lg=L.layerGroup().addTo(map);
 const draw=()=>{lg.clearLayers();const p=P(+$('mp').value);
  ST.forEach(s=>{const a=data[s.id][p.id],av=a&&mean(a),st=a?stat(p,av):['Not measured here',''];
   L.circleMarker([s.lat,s.lng],{radius:a?13:7,color:'#fff',weight:2,fillColor:STC[st[1]],fillOpacity:.95})
    .bindPopup(`<b>${s.name}</b><br>${REG[s.reg]} · ${TY[s.type]}<br>${a?`${p.name} average: <b>${f(av,p)} ${p.unit}</b><br>Limit: ${p.limit} ${p.unit}<br>${st[0]}`:`${p.name}: not measured here`}<br><a href="#station-${s.id}">Open station</a>`).addTo(lg)})};
 $('mp').onchange=draw;draw();
}

/* TRENDS */
function vTrends(){
 app(`<h2>Trends</h2><div class="card"><div class="controls">
  <label>Parameter<select id="tp">${opts(PA,p=>`<option value="${p.id}">${p.name}</option>`)}</select></label>
  <label>From<input type="date" id="tf" min="${iso(dates[0])}" max="${iso(dates[N-1])}" value="${iso(dates[0])}"></label>
  <label>To<input type="date" id="tt" min="${iso(dates[0])}" max="${iso(dates[N-1])}" value="${iso(dates[N-1])}"></label>
  <label>View<select id="tv"><option value="d">Daily (7-day average)</option><option value="m">Monthly average</option></select></label></div>
  <div class="chips" id="ts"></div></div>
 <div class="card"><div class="cv"><canvas id="c1"></canvas></div><div class="chips" id="tr"></div></div>`);
 const ix=v=>Math.max(0,Math.min(N-1,Math.round((Date.parse(v)-START)/864e5)));
 const checks=()=>{const p=P(+$('tp').value);$('ts').innerHTML=opts(ST.filter(s=>data[s.id][p.id]),(s,k)=>`<label class="chk"><input type="checkbox" value="${s.id}" ${k<3?'checked':''}>${s.name}</label>`)};
 const draw=()=>{clearCharts();const p=P(+$('tp').value),lo=ix($('tf').value),hi=ix($('tt').value),mon=$('tv').value=='m',ids=[...document.querySelectorAll('#ts input:checked')].map(x=>+x.value);
  if(hi<=lo||!ids.length){$('tr').textContent='Pick an end date after the start date and at least one station.';return}
  const gs=MO.map(g=>g.idx.filter(i=>i>=lo&&i<=hi)).filter(g=>g.length);
  const labels=mon?gs.map(g=>MO.find(m=>m.idx.includes(g[0])).label):dates.slice(lo,hi+1).map(iso);
  const sets=[],notes=[];
  ids.forEach((id,k)=>{const raw=data[id][p.id],c=COL[k%COL.length],base=mon?monthly(raw,gs):raw.slice(lo,hi+1),y=mon?base:ma(raw).slice(lo,hi+1),t=trend(base),tl=base.map((_,i)=>t.a0+t.b*i),ch=(tl[tl.length-1]-tl[0])/tl[0]*100;
   sets.push(ds(S(id).name,y,c,{pointRadius:mon?3:0}),ds(S(id).name+' trend',tl,c,{borderDash:[2,4],borderWidth:1.5}));
   notes.push(`<span class="b" style="background:${c}">${S(id).name}: ${isFinite(ch)?(ch>=0?'+':'')+ch.toFixed(1)+'%':'n/a'} trend</span>`)});
  sets.push(limitDs(p,labels.length));
  $('tr').innerHTML=notes.join('');
  mk('c1',{type:'line',data:{labels,datasets:sets},options:Object.assign(yAx(p),{plugins:{legend:{labels:{filter:i=>!i.text.includes('trend')}}}})})};
 $('tp').onchange=()=>{checks();draw()};['tf','tt','tv'].forEach(i=>$(i).onchange=draw);$('ts').onchange=draw;
 checks();draw();
}

/* COMPARE */
function vCompare(){
 app(`<h2>Compare</h2><div class="card controls"><label>Compare<select id="cm"><option value="s">Stations</option><option value="r">Regions</option><option value="q">Seasons by region</option></select></label>
  <label>Parameter<select id="cp">${opts(PA,p=>`<option value="${p.id}">${p.name}</option>`)}</select></label></div>
 <div class="card"><div class="cv"><canvas id="c1"></canvas></div></div>
 <div class="card"><div class="tw" id="ct"></div><p class="mu" id="cn"></p></div>
 <div class="card"><h3>Unusual readings</h3><p class="mu">Values far from that station’s own average (more than 2.8 standard deviations).</p><div class="tw" id="cu"></div></div>
 <div class="card"><h3>Are two parameters related?</h3><div class="controls">
  <label>X<select id="ra">${opts(PA,p=>`<option value="${p.id}" ${p.id==5?'selected':''}>${p.name}</option>`)}</select></label>
  <label>Y<select id="rb">${opts(PA,p=>`<option value="${p.id}" ${p.id==7?'selected':''}>${p.name}</option>`)}</select></label>
  <label>Region<select id="rg">${opts(REG,(r,k)=>`<option value="${k}">${r}</option>`)}</select></label></div>
  <div class="cv" style="margin-top:10px"><canvas id="c2"></canvas></div><p id="cr"></p></div>`);
 const draw=()=>{clearCharts();const p=P(+$('cp').value),m=$('cm').value,have=ST.filter(s=>data[s.id][p.id]);
  const pool=(ids,mm)=>{const v=[];ids.forEach(id=>data[id][p.id].forEach((x,i)=>{if(x!=null&&(!mm||mm.includes(dates[i].getUTCMonth())))v.push(x)}));return v};
  let labels,sets,rows=[];
  if(m=='q'){labels=SE.map(x=>x[0]);sets=REG.map((r,k)=>{const ids=have.filter(s=>s.reg==k).map(s=>s.id);
    SE.forEach(x=>rows.push([`${r} · ${x[0]}`,pool(ids,x[1])]));
    return{label:r,backgroundColor:COL[k],data:SE.map(x=>mean(pool(ids,x[1])))}}).filter(d=>d.data[0]!=null)}
  else{const g=m=='s'?have.map(s=>[s.name,pool([s.id])]):REG.map((r,k)=>[r,pool(have.filter(s=>s.reg==k).map(s=>s.id))]).filter(x=>x[1].length);
   rows=g;labels=g.map(x=>x[0]);sets=[{label:p.name+' average',data:g.map(x=>mean(x[1])),backgroundColor:g.map(x=>STC[stat(p,mean(x[1]))[1]])}]}
  sets.push(ds('Limit',labels.map(()=>p.limit),'#d1453b',{type:'line',borderDash:[6,4],borderWidth:1.5}));
  mk('c1',{type:'bar',data:{labels,datasets:sets},options:yAx(p)});
  $('ct').innerHTML=`<table><tr><th>Group<th>Average<th>Limit<th>Readings beyond limit<th>Status</tr>${opts(rows,x=>{const av=mean(x[1]);return`<tr><td>${x[0]}<td>${f(av,p)} ${p.unit}<td>${p.limit} ${p.unit}<td>${f(pct(x[1],p))}%<td>${badge(p,av)}</tr>`})}</table>`;
  const miss=have.reduce((n,s)=>n+data[s.id][p.id].filter(v=>v==null).length,0);
  $('cn').textContent=`${miss} missing ${p.name} readings are left out of these averages, not filled in. Only stations that measure ${p.name} are included.`;
  const un=[];have.forEach(s=>{const a=data[s.id][p.id],mu=mean(a),sg=sd(a);a.forEach((v,i)=>{if(v!=null){const z=(v-mu)/sg;if(Math.abs(z)>2.8)un.push([s,i,v,z])}})});
  un.sort((a,b)=>Math.abs(b[3])-Math.abs(a[3]));
  $('cu').innerHTML=un.length?`<table><tr><th>Date<th>Station<th>Value<th>Distance from average</tr>${opts(un.slice(0,8),u=>`<tr><td>${iso(dates[u[1]])}<td>${u[0].name}<td>${f(u[2],p)} ${p.unit}<td>${u[3].toFixed(1)} SD</tr>`)}</table>`:'<p class="mu">No unusual readings found.</p>'};
 const rel=()=>{const a=P(+$('ra').value),b=P(+$('rb').value),k=+$('rg').value,x=regSeries(k,a.id),y=regSeries(k,b.id),c=corr(x,y);
  if(charts[1]){charts[1].destroy();charts.splice(1,1)}
  if(a.id==b.id||c.n<10||isNaN(c.r)){$('cr').textContent=`Pick two different parameters that are both measured in ${REG[k]}.`;return}
  const r=c.r,w=Math.abs(r)<.2?'very weak':Math.abs(r)<.4?'weak':Math.abs(r)<.6?'moderate':Math.abs(r)<.8?'strong':'very strong';
  $('cr').innerHTML=`<b>r = ${r.toFixed(2)}</b> (${c.n} days with both readings): a ${w} ${r>=0?'positive':'negative'} relationship in ${REG[k]}. Correlation does not prove one causes the other.`;
  mk('c2',{type:'scatter',data:{datasets:[{label:'Daily average',data:c.p.map(q=>({x:q[0],y:q[1]})),backgroundColor:COL[1]+'99',pointRadius:3}]},options:{interaction:{mode:'nearest'},plugins:{legend:{display:false}},scales:{x:{title:{display:true,text:`${a.name} (${a.unit||'no unit'})`}},y:{title:{display:true,text:`${b.name} (${b.unit||'no unit'})`}}}}})};
 $('cm').onchange=draw;$('cp').onchange=draw;['ra','rb','rg'].forEach(i=>$(i).onchange=rel);
 draw();rel();
}

/* ROUTER */
const NAV=[['dashboard','Dashboard'],['stations','Stations'],['map','Map'],['trends','Trends'],['compare','Compare']];
function route(){clearCharts();if(map){map.remove();map=null}
 const h=location.hash.slice(1)||'dashboard',m=h.match(/^station-(\d+)$/);
 $('nav').innerHTML=NAV.map(n=>`<a href="#${n[0]}" class="${n[0]==h||(m&&n[0]=='stations')?'on':''}">${n[1]}</a>`).join('');
 try{m&&S(+m[1])?vStation(+m[1]):({dashboard:vDash,stations:vStations,map:vMap,trends:vTrends,compare:vCompare}[h]||vDash)()}catch(e){app('<div class="card">Something went wrong drawing this page.</div>');console.error(e)}
 window.scrollTo(0,0)}
if(!location.hash){
 const stationPath=location.pathname.match(/^\/stations\/(\d+)\/?$/);
 const initialRoute=stationPath?`station-${stationPath[1]}`:({ '/stations':'stations','/map':'map','/trends':'trends','/compare':'compare'}[location.pathname.replace(/\/$/,'')]||'dashboard');
 if(initialRoute!=='dashboard')location.hash=initialRoute;
}
addEventListener('hashchange',route);
/* THEME: light / dark, remembered in the browser */
const isDark=()=>document.documentElement.dataset.theme=='dark';
function paintToggle(){const b=$('theme'),t=isDark()?'Switch to light mode':'Switch to dark mode';b.innerHTML=ico(isDark()?'sun':'moon');b.title=t;b.setAttribute('aria-label',t)}
function redraw(){const y=scrollY;route();scrollTo(0,y)}
function setTheme(t,save){document.documentElement.dataset.theme=t;if(save){try{localStorage.setItem('theme',t)}catch(e){}}paintToggle();if(ST.length)redraw()}
$('theme').onclick=()=>setTheme(isDark()?'light':'dark',true);
matchMedia('(prefers-color-scheme:dark)').addEventListener('change',e=>{let s=null;try{s=localStorage.getItem('theme')}catch(x){}if(!s)setTheme(e.matches?'dark':'light',false)});
paintToggle();
loadData().then(route).catch(e=>{app('<div class="card"><b>Could not load data.</b><br><span id="load-error"></span></div>');$('load-error').textContent=e.message});
