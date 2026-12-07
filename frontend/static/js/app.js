/* The frontend gets station, parameter and reading data from the Flask API. */
const $=id=>document.getElementById(id),app=h=>$('app').innerHTML=h;
const opts=(a,f)=>a.map(f).join('');
const TY={air:'Air & weather',water:'Water'};
const CATEGORY_NAMES={air:'Air quality',water:'Water quality',temperature:'Temperature',rainfall:'Rainfall'};
const CATEGORY_ORDER=['air','water','temperature','rainfall'];
const COL=['#16a37a','#3b82f6','#f59e0b','#8b5cf6','#ef4444','#06b6d4','#84cc16','#ec4899','#94a3b8'];
const IC={pin:'<path d="M12 21s-7-6.2-7-11a7 7 0 1 1 14 0c0 4.8-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>',flask:'<path d="M9 3h6M10 3v6L4.5 19a1.5 1.5 0 0 0 1.3 2.2h12.4a1.5 1.5 0 0 0 1.3-2.2L14 9V3"/>',db:'<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v6c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 11v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6"/>',alert:'<path d="M12 3 2 20h20L12 3zM12 10v4M12 17.5v.01"/>',sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',moon:'<path d="M21 13.5A9 9 0 1 1 10.5 3a7 7 0 0 0 10.5 10.5z"/>'};
const ico=n=>`<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${IC[n]}</svg>`;
const SE=[['Dry (Nov–Mar)',[10,11,0,1,2]],['Major wet (Apr–Jul)',[3,4,5,6]],['Minor wet (Aug–Oct)',[7,8,9]]];
let REG=[],ST=[],PA=[],data={},dates=[],N=0,START=0;const MO=[];
const S=id=>ST.find(s=>s.id==id),P=id=>PA.find(p=>p.id==id);
const iso=d=>d.toISOString().slice(0,10);
const parameterOptions=list=>CATEGORY_ORDER.map(category=>{
 const items=list.filter(parameter=>parameter.category===category);
 return items.length?`<optgroup label="${CATEGORY_NAMES[category]}">${opts(items,parameter=>`<option value="${parameter.id}">${parameter.name}</option>`)}</optgroup>`:''
}).join('');

async function loadData(){
 const get=async path=>{
  const response=await fetch(path);
  const result=await response.json();
  if(!response.ok)throw new Error(result.error||`Request failed (${response.status})`);
  return result
 };
 const [stationResult,parameterResult,readingResult]=await Promise.all([
  get('/api/stations'),get('/api/parameters'),get('/api/measurements/all')
 ]);
 REG=[...new Set(stationResult.stations.map(s=>s.region))];
 ST=stationResult.stations.map(s=>({id:s.id,name:s.name,type:s.type==='water'?'water':'air',reg:REG.indexOf(s.region),lat:Number(s.latitude),lng:Number(s.longitude)}));
 PA=parameterResult.parameters.map(p=>{
  const limits=p.limits||[],max=limits.find(x=>x.type==='maximum'),min=limits.find(x=>x.type==='minimum'),primary=max||min;
  return{id:p.id,name:p.name,unit:p.unit||'',limit:primary?Number(primary.value):null,low:!max&&Boolean(min),limits:limits.map(x=>({type:x.type,value:Number(x.value)})),category:p.category}
 });
 const readings=readingResult.measurements;
 const allDays=new Set(readings.map(reading=>reading.date.slice(0,10)));
 if(!allDays.size)throw new Error('No measurement data is available in the connected database.');
 const first=new Date(`${[...allDays].sort()[0]}T00:00:00Z`),last=new Date(`${[...allDays].sort().at(-1)}T00:00:00Z`);
 START=first.getTime();N=Math.floor((last- first)/864e5)+1;
 dates=[...Array(N)].map((_,i)=>new Date(START+i*864e5));
 MO.length=0;
 dates.forEach((d,i)=>{const k=iso(d).slice(0,7);let g=MO[MO.length-1];if(!g||g.k!==k){g={k,label:d.toLocaleString('en',{month:'short',year:'2-digit',timeZone:'UTC'}),idx:[]};MO.push(g)}g.idx.push(i)});
 data={};
 ST.forEach(s=>{data[s.id]={};PA.filter(p=>s.type==='water'?p.category==='water':p.category!=='water').forEach(p=>{data[s.id][p.id]=Array(N).fill(null)})});
 const dailyValues=new Map();
 readings.forEach(reading=>{
  const values=data[reading.station_id]?.[reading.parameter_id];
  if(!values)return;
  const day=reading.date.slice(0,10),index=Math.round((Date.parse(`${day}T00:00:00Z`)-START)/864e5),value=Number(reading.value);
  if(!Number.isFinite(value))return;
  const key=`${reading.station_id}:${reading.parameter_id}:${index}`,group=dailyValues.get(key)||[];
  group.push(value);dailyValues.set(key,group);
 });
 dailyValues.forEach((values,key)=>{
  const [station,parameter,index]=key.split(':').map(Number);
  data[station][parameter][index]=values.reduce((sum,value)=>sum+value,0)/values.length;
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
 $('dashboard-kpis').innerHTML=`
  <div class="card kpi"><span class="ki">${ico('pin')}</span><div class="num">${ST.length}</div><div class="mu">Stations in ${REG.length} regions</div></div>
  <div class="card kpi"><span class="ki">${ico('flask')}</span><div class="num">${PA.length}</div><div class="mu">Parameters measured</div></div>
  <div class="card kpi"><span class="ki">${ico('db')}</span><div class="num">${tot.toLocaleString()}</div><div class="mu">Readings (${miss} missing, not filled in)</div></div>
  <div class="card kpi warn"><span class="ki">${ico('alert')}</span><div class="num">${above}/${chk}</div><div class="mu">Latest readings beyond their limit (${iso(dates[N-1])})</div></div>`;
 $('latest-rows').innerHTML=opts(ST,s=>{const p=P(s.type==='water'?7:1),v=lastv(data[s.id][p.id]);return`<tr><td><a href="/stations/${s.id}">${s.name}</a></td><td>${REG[s.reg]}</td><td>${p.name}</td><td>${f(v,p)} ${p.unit}</td><td>${p.limit} ${p.unit}</td><td>${badge(p,v)}</td></tr>`});
 const labels=MO.map(g=>g.label),indexes=MO.map(g=>g.idx);
 mk('c1',{type:'line',data:{labels,datasets:[...REG.map((region,k)=>ds(region,monthly(regSeries(k,1),indexes),COL[k],{pointRadius:3})),limitDs(P(1),labels.length)]},options:yAx(P(1))});
 mk('c2',{type:'bar',data:{labels,datasets:REG.map((region,k)=>({label:region,data:monthly(regSeries(k,5),indexes),backgroundColor:COL[k]}))},options:yAx(P(5))});
}

/* STATIONS */
function vStations(){
 $('station-groups').innerHTML=opts(REG,(region,index)=>`<h3>${region}</h3><div class="grid">${opts(ST.filter(s=>s.reg===index),s=>`<a class="card sc" href="/stations/${s.id}"><b>${s.name}</b><div class="mu">${TY[s.type]} ? ${Object.keys(data[s.id]).length} parameters</div><div class="mu">${s.lat}, ${s.lng}</div></a>`)}</div>`);
}
function vStation(id){
 const s=S(id);
 if(!s)throw new Error('Station not found.');
 const ps=PA.filter(p=>data[id][p.id]);
 $('station-name').textContent=s.name;
 $('station-meta').textContent=`${REG[s.reg]} ? ${TY[s.type]} station ? ${s.lat}, ${s.lng}`;
 $('parameter-rows').innerHTML=opts(ps,p=>{const values=data[id][p.id],average=mean(values);return`<tr><td>${p.name}</td><td>${f(lastv(values),p)} ${p.unit}</td><td>${f(average,p)} ${p.unit}</td><td>${p.low?'min ':''}${p.limit} ${p.unit}</td><td>${f(pct(values,p))}%</td><td>${badge(p,average)}</td></tr>`});
 $('sp').innerHTML=parameterOptions(ps);
 const draw=()=>{clearCharts();const p=P(+$('sp').value),values=data[id][p.id];
  mk('c1',{type:'line',data:{labels:dates.map(iso),datasets:[ds('Daily reading',values,'#9fb3a8',{borderWidth:1}),ds('7-day average',ma(values),COL[0]),limitDs(p,N)]},options:yAx(p)})};
 $('sp').onchange=draw;draw();
}

/* MAP */
function vMap(){
 $('mp').innerHTML=parameterOptions(PA);
 map=L.map('map');
 L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:18,attribution:'&copy; OpenStreetMap contributors'}).addTo(map);
 map.fitBounds(ST.map(s=>[s.lat,s.lng]),{padding:[40,40]});
 const layer=L.layerGroup().addTo(map);
 const draw=()=>{layer.clearLayers();const p=P(+$('mp').value);
  ST.forEach(s=>{const values=data[s.id][p.id],average=values&&mean(values),status=values?stat(p,average):['Not measured here',''];
   L.circleMarker([s.lat,s.lng],{radius:values?13:7,color:'#fff',weight:2,fillColor:STC[status[1]],fillOpacity:.95})
    .bindPopup(`<b>${s.name}</b><br>${REG[s.reg]} ? ${TY[s.type]}<br>${values?`${p.name} average: <b>${f(average,p)} ${p.unit}</b><br>Limit: ${p.limit} ${p.unit}<br>${status[0]}`:`${p.name}: not measured here`}<br><a href="/stations/${s.id}">Open station</a>`).addTo(layer)});
 };
 $('mp').onchange=draw;draw();
}

/* TRENDS */
function vTrends(){
 $('tp').innerHTML=parameterOptions(PA);
 $('tf').min=iso(dates[0]);$('tf').max=iso(dates[N-1]);$('tf').value=iso(dates[0]);
 $('tt').min=iso(dates[0]);$('tt').max=iso(dates[N-1]);$('tt').value=iso(dates[N-1]);
 const indexOfDay=value=>Math.max(0,Math.min(N-1,Math.round((Date.parse(value)-START)/864e5)));
 const updateStations=()=>{const p=P(+$('tp').value);$('ts').innerHTML=opts(ST.filter(s=>data[s.id][p.id]),(s,index)=>`<label class="chk"><input type="checkbox" value="${s.id}" ${index<3?'checked':''}>${s.name}</label>`)};
 const draw=()=>{clearCharts();const p=P(+$('tp').value),low=indexOfDay($('tf').value),high=indexOfDay($('tt').value),monthlyView=$('tv').value==='m',ids=[...document.querySelectorAll('#ts input:checked')].map(input=>+input.value);
  if(high<=low||!ids.length){$('tr').textContent='Pick an end date after the start date and at least one station.';return}
  const groups=MO.map(group=>group.idx.filter(index=>index>=low&&index<=high)).filter(group=>group.length);
  const labels=monthlyView?groups.map(group=>MO.find(month=>month.idx.includes(group[0])).label):dates.slice(low,high+1).map(iso);
  const datasets=[],notes=[];
  ids.forEach((id,index)=>{const raw=data[id][p.id],color=COL[index%COL.length],base=monthlyView?monthly(raw,groups):raw.slice(low,high+1),series=monthlyView?base:ma(raw).slice(low,high+1),fit=trend(base),line=base.map((_,i)=>fit.a0+fit.b*i),change=(line[line.length-1]-line[0])/line[0]*100;
   datasets.push(ds(S(id).name,series,color,{pointRadius:monthlyView?3:0}),ds(S(id).name+' trend',line,color,{borderDash:[2,4],borderWidth:1.5}));
   notes.push(`<span class="b" style="background:${color}">${S(id).name}: ${isFinite(change)?(change>=0?'+':'')+change.toFixed(1)+'%':'n/a'} trend</span>`)});
  datasets.push(limitDs(p,labels.length));$('tr').innerHTML=notes.join('');
  mk('c1',{type:'line',data:{labels,datasets},options:Object.assign(yAx(p),{plugins:{legend:{labels:{filter:item=>!item.text.includes('trend')}}}})});
 };
 $('tp').onchange=()=>{updateStations();draw()};['tf','tt','tv'].forEach(id=>$(id).onchange=draw);$('ts').onchange=draw;
 updateStations();draw();
}

/* COMPARE */
function vCompare(){
 const options=parameterOptions(PA);
 $('cp').innerHTML=options;$('ra').innerHTML=options;$('rb').innerHTML=options;$('rb').value='7';
 $('rg').innerHTML=opts(REG,(region,index)=>`<option value="${index}">${region}</option>`);
 const draw=()=>{clearCharts();const p=P(+$('cp').value),mode=$('cm').value,available=ST.filter(s=>data[s.id][p.id]);
  const pool=(ids,months)=>{const values=[];ids.forEach(id=>data[id][p.id].forEach((value,index)=>{if(value!=null&&(!months||months.includes(dates[index].getUTCMonth())))values.push(value)}));return values};
  let labels,datasets,rows=[];
  if(mode==='q'){labels=SE.map(item=>item[0]);datasets=REG.map((region,index)=>{const ids=available.filter(s=>s.reg===index).map(s=>s.id);SE.forEach(item=>rows.push([`${region} ? ${item[0]}`,pool(ids,item[1])]));return{label:region,backgroundColor:COL[index],data:SE.map(item=>mean(pool(ids,item[1])))}}).filter(dataset=>dataset.data[0]!=null)}
  else{const groups=mode==='s'?available.map(s=>[s.name,pool([s.id])]):REG.map((region,index)=>[region,pool(available.filter(s=>s.reg===index).map(s=>s.id))]).filter(group=>group[1].length);rows=groups;labels=groups.map(group=>group[0]);datasets=[{label:p.name+' average',data:groups.map(group=>mean(group[1])),backgroundColor:groups.map(group=>STC[stat(p,mean(group[1]))[1]])}]}
  datasets.push(ds('Limit',labels.map(()=>p.limit),'#d1453b',{type:'line',borderDash:[6,4],borderWidth:1.5}));
  mk('c1',{type:'bar',data:{labels,datasets},options:yAx(p)});
  $('ct').innerHTML=`<table><tr><th>Group</th><th>Average</th><th>Limit</th><th>Readings beyond limit</th><th>Status</th></tr>${opts(rows,row=>{const average=mean(row[1]);return`<tr><td>${row[0]}</td><td>${f(average,p)} ${p.unit}</td><td>${p.limit} ${p.unit}</td><td>${f(pct(row[1],p))}%</td><td>${badge(p,average)}</td></tr>`})}</table>`;
  const missing=available.reduce((count,s)=>count+data[s.id][p.id].filter(value=>value==null).length,0);
  $('cn').textContent=`${missing} missing ${p.name} readings are left out of these averages, not filled in. Only stations that measure ${p.name} are included.`;
  const unusual=[];available.forEach(s=>{const values=data[s.id][p.id],average=mean(values),deviation=sd(values);values.forEach((value,index)=>{if(value!=null){const z=(value-average)/deviation;if(Math.abs(z)>2.8)unusual.push([s,index,value,z])}})});
  unusual.sort((a,b)=>Math.abs(b[3])-Math.abs(a[3]));
  $('cu').innerHTML=unusual.length?`<table><tr><th>Date</th><th>Station</th><th>Value</th><th>Distance from average</th></tr>${opts(unusual.slice(0,8),item=>`<tr><td>${iso(dates[item[1]])}</td><td>${item[0].name}</td><td>${f(item[2],p)} ${p.unit}</td><td>${item[3].toFixed(1)} SD</td></tr>`)}</table>`:'<p class="mu">No unusual readings found.</p>';
 };
 const relate=()=>{const a=P(+$('ra').value),b=P(+$('rb').value),region=+$('rg').value,x=regSeries(region,a.id),y=regSeries(region,b.id),result=corr(x,y);
  if(charts[1]){charts[1].destroy();charts.splice(1,1)}
  if(a.id===b.id||result.n<10||isNaN(result.r)){$('cr').textContent=`Pick two different parameters that are both measured in ${REG[region]}.`;return}
  const r=result.r,strength=Math.abs(r)<.2?'very weak':Math.abs(r)<.4?'weak':Math.abs(r)<.6?'moderate':Math.abs(r)<.8?'strong':'very strong';
  $('cr').innerHTML=`<b>r = ${r.toFixed(2)}</b> (${result.n} days with both readings): a ${strength} ${r>=0?'positive':'negative'} relationship in ${REG[region]}. Correlation does not prove one causes the other.`;
  mk('c2',{type:'scatter',data:{datasets:[{label:'Daily average',data:result.p.map(point=>({x:point[0],y:point[1]})),backgroundColor:COL[1]+'99',pointRadius:3}]},options:{interaction:{mode:'nearest'},plugins:{legend:{display:false}},scales:{x:{title:{display:true,text:`${a.name} (${a.unit||'no unit'})`}},y:{title:{display:true,text:`${b.name} (${b.unit||'no unit'})`}}}}})};
 $('cm').onchange=draw;$('cp').onchange=draw;['ra','rb','rg'].forEach(id=>$(id).onchange=relate);
 draw();relate();
}

/* Each URL has its own Flask template; this selects the matching page view. */
function route(){
 clearCharts();
 if(map){map.remove();map=null}
 const page=document.body.dataset.page||'dashboard';
 const stationPage=page==='station_detail';
 $('loading-state').hidden=true;
 $('page-content').hidden=false;
 try{
  if(stationPage)vStation(Number(document.body.dataset.stationId));
  else ({dashboard:vDash,stations:vStations,map:vMap,trends:vTrends,compare:vCompare}[page]||vDash)();
 }catch(error){app('<div class="card">Something went wrong drawing this page.</div>');console.error(error)}
}
/* THEME: light / dark, remembered in the browser */
const isDark=()=>document.documentElement.dataset.theme=='dark';
function paintToggle(){const b=$('theme'),t=isDark()?'Switch to light mode':'Switch to dark mode';b.innerHTML=ico(isDark()?'sun':'moon');b.title=t;b.setAttribute('aria-label',t)}
function redraw(){const y=scrollY;route();scrollTo(0,y)}
function setTheme(t,save){document.documentElement.dataset.theme=t;if(save){try{localStorage.setItem('theme',t)}catch(e){}}paintToggle();if(ST.length)redraw()}
$('theme').onclick=()=>setTheme(isDark()?'light':'dark',true);
matchMedia('(prefers-color-scheme:dark)').addEventListener('change',e=>{let s=null;try{s=localStorage.getItem('theme')}catch(x){}if(!s)setTheme(e.matches?'dark':'light',false)});
paintToggle();
loadData().then(route).catch(error=>{
 const state=$('loading-state');
 state.textContent=`Could not load readings: ${error.message}`;
 state.classList.add('load-error');
});
