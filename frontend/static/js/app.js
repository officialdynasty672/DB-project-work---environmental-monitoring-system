/* The frontend asks Flask for data and displays the results it returns. */
const $=id=>document.getElementById(id);
const opts=(items,make)=>items.map(make).join('');
const CATEGORY_NAMES={air:'Air quality',water:'Water quality',temperature:'Temperature',rainfall:'Rainfall'};
const CATEGORY_ORDER=['air','water','temperature','rainfall'];
const COLORS=['#16a37a','#3b82f6','#f59e0b','#8b5cf6','#ef4444','#06b6d4','#84cc16','#ec4899','#94a3b8'];
const STATUS_COLORS={within_limit:'#2e9e6b',above_limit:'#e0a31b',well_above_limit:'#d1453b',no_limit:'#3b82f6',no_data:'#8a948e'};
const ICONS={pin:'<path d="M12 21s-7-6.2-7-11a7 7 0 1 1 14 0c0 4.8-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>',flask:'<path d="M9 3h6M10 3v6L4.5 19a1.5 1.5 0 0 0 1.3 2.2h12.4a1.5 1.5 0 0 0 1.3-2.2L14 9V3"/>',db:'<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v6c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 11v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6"/>',alert:'<path d="M12 3 2 20h20L12 3zM12 10v4M12 17.5v.01"/>',sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2"/>',moon:'<path d="M21 13.5A9 9 0 1 1 10.5 3a7 7 0 0 0 10.5 10.5z"/>'};
const ico=name=>`<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[name]}</svg>`;
let REG=[],ST=[],PA=[],charts=[],map=null;
const P=id=>PA.find(parameter=>parameter.id===Number(id));
const number=(value,places=1)=>value==null?'—':Number(value).toFixed(places);
const dateOnly=value=>String(value).slice(0,10);

async function getJSON(path){
 const response=await fetch(path);
 const result=await response.json();
 if(!response.ok)throw new Error(result.error||`Request failed (${response.status})`);
 return result;
}

function parameterOptions(list){
 return CATEGORY_ORDER.map(category=>{
  const group=list.filter(parameter=>parameter.category===category);
  return group.length?`<optgroup label="${CATEGORY_NAMES[category]}">${opts(group,parameter=>`<option value="${parameter.id}">${parameter.name}</option>`)}</optgroup>`:'';
 }).join('');
}

function limitText(parameter){
 const limits=parameter?.limits||[];
 const minimum=limits.find(limit=>limit.type==='minimum');
 const maximum=limits.find(limit=>limit.type==='maximum');
 if(minimum&&maximum)return`${number(minimum.value)}–${number(maximum.value)}`;
 if(maximum)return`≤ ${number(maximum.value)}`;
 if(minimum)return`≥ ${number(minimum.value)}`;
 return'No limit';
}

function badge(status){
 const labels={within_limit:'Within limit',above_limit:'Above limit',well_above_limit:'Well above limit',no_limit:'No limit',no_data:'No data'};
 const label=labels[status]||'No data';
 return`<span class="b ${status==='within_limit'?'ok':status==='above_limit'?'wa':status==='well_above_limit'?'bad':'neutral'}">${label}</span>`;
}

function clearCharts(){charts.forEach(chart=>chart.destroy());charts=[];}
function clearChart(id){
 const chart=charts.find(item=>item.canvas===$(id));
 if(chart){chart.destroy();charts=charts.filter(item=>item!==chart);}
}
function makeChart(id,config){
 const style=getComputedStyle(document.documentElement);
 Chart.defaults.color=style.getPropertyValue('--mu').trim();
 Chart.defaults.borderColor=style.getPropertyValue('--bd').trim();
 Chart.defaults.font.family=getComputedStyle(document.body).fontFamily;
 Chart.defaults.plugins.legend.labels.usePointStyle=true;
 Chart.defaults.plugins.legend.labels.boxWidth=8;
 Chart.defaults.plugins.tooltip.backgroundColor=isDark()?'#0a0f0c':'#13201a';
 config.options=Object.assign({responsive:true,maintainAspectRatio:false,animation:false,interaction:{mode:'index',intersect:false}},config.options);
 const chart=new Chart($(id),config);charts.push(chart);return chart;
}
const lineDataset=(label,values,color,extra={})=>Object.assign({label,data:values,borderColor:color,backgroundColor:color,borderWidth:2,pointRadius:0,tension:.25},extra);
function guidelineDatasets(parameter,count){
 return(parameter?.limits||[]).map(limit=>lineDataset(`${limit.type==='minimum'?'Minimum':'Maximum'} limit`,Array(count).fill(Number(limit.value)),'#d1453b',{borderDash:[6,4],borderWidth:1.5,pointRadius:0}));
}
const axisOptions=parameter=>({scales:{y:{title:{display:true,text:parameter.unit||parameter.name}},x:{ticks:{maxTicksLimit:8,maxRotation:0}}}});

async function loadData(){
 const [stationResult,parameterResult]=await Promise.all([getJSON('/api/stations'),getJSON('/api/parameters')]);
 REG=[...new Set(stationResult.stations.map(station=>station.region))];
 ST=stationResult.stations.map(station=>({...station,id:Number(station.id),latitude:Number(station.latitude),longitude:Number(station.longitude)}));
 PA=parameterResult.parameters.map(parameter=>({...parameter,id:Number(parameter.id),limits:parameter.limits||[],unit:parameter.unit||''}));
}

function vStations(){
 $('station-groups').innerHTML=opts(REG,(region,index)=>`<h3>${region}</h3><div class="grid">${opts(ST.filter(station=>station.region===region),station=>`<a class="card sc" href="/stations/${station.id}"><b>${station.name}</b><div class="mu">${station.type==='water'?'Water':'Air & weather'} station</div><div class="mu">${station.latitude}, ${station.longitude}</div></a>`)}</div>`);
}

async function vDash(){
 const result=await getJSON('/api/dashboard');
 const counts=result.counts;
 $('dashboard-kpis').innerHTML=`
  <div class="card kpi"><span class="ki">${ico('pin')}</span><div class="num">${counts.stations}</div><div class="mu">Stations in ${counts.regions} regions</div></div>
  <div class="card kpi"><span class="ki">${ico('flask')}</span><div class="num">${counts.parameters}</div><div class="mu">Parameters measured</div></div>
  <div class="card kpi"><span class="ki">${ico('db')}</span><div class="num">${Number(counts.readings).toLocaleString()}</div><div class="mu">Readings in the database</div></div>
  <div class="card kpi warn"><span class="ki">${ico('alert')}</span><div class="num">${result.latest_beyond_count??'—'}</div><div class="mu">Latest readings beyond limits (${result.latest_date||'no readings'})</div></div>`;
 const latest=result.latest_readings||[];
 $('latest-rows').innerHTML=opts(ST,station=>{
  const parameter=PA.find(item=>item.category===(station.type==='water'?'water':'air'));
  const reading=latest.find(row=>row.station_id===station.id&&row.parameter_id===parameter?.id);
  return`<tr><td><a href="/stations/${station.id}">${station.name}</a></td><td>${station.region}</td><td>${parameter?.name||'—'}</td><td>${reading?`${number(reading.value)} ${parameter.unit}`:'—'}</td><td>${parameter?limitText(parameter):'—'}</td><td>${reading?badge(reading.status):'—'}</td></tr>`;
 });
 const monthly=result.monthly_averages||[];
 const months=[...new Set(monthly.map(row=>row.month))].sort();
 const drawMonthly=(canvasId,parameterId)=>{
  const rows=monthly.filter(row=>Number(row.parameter_id)===parameterId),regions=[...new Set(rows.map(row=>row.region))];
  const parameter=P(parameterId);
  const datasets=regions.map((region,index)=>lineDataset(region,months.map(month=>{
   const row=rows.find(item=>item.region===region&&item.month===month);return row?Number(row.average_value):null;
  }),COLORS[index%COLORS.length],{pointRadius:3}));
  makeChart(canvasId,{type:'line',data:{labels:months,datasets:[...datasets,...guidelineDatasets(parameter,months.length)]},options:axisOptions(parameter)});
 };
 drawMonthly('c1',1);drawMonthly('c2',5);
}

async function vStation(id){
 const result=await getJSON(`/api/stations/${id}/summary`),station=result.station,parameters=result.parameters;
 $('station-name').textContent=station.name;
 $('station-meta').textContent=`${station.region} - ${station.type==='water'?'Water':'Air & weather'} station - ${station.latitude}, ${station.longitude}`;
 $('parameter-rows').innerHTML=opts(parameters,summary=>{
  const parameter=P(summary.id);
  const beyond=parameter?.limits.length?`${number(summary.beyond_percent)}%`:'—';
  return`<tr><td>${summary.name}</td><td>${number(summary.latest)} ${summary.unit}</td><td>${number(summary.average)} ${summary.unit}</td><td>${limitText(parameter)} ${summary.unit}</td><td>${beyond}</td><td>${badge(summary.status)}</td></tr>`;
 });
 $('sp').innerHTML=parameterOptions(parameters.map(item=>P(item.id)));
 const draw=async()=>{
  clearCharts();const parameter=P($('sp').value);
  const series=await getJSON(`/api/measurements?station_id=${station.id}&parameter_id=${parameter.id}&resolution=daily`);
  const rows=series.points||[],labels=rows.map(row=>dateOnly(row.date)),values=rows.map(row=>Number(row.value));
  makeChart('c1',{type:'line',data:{labels,datasets:[lineDataset('Daily average',values,COLORS[0]),...guidelineDatasets(parameter,labels.length)]},options:axisOptions(parameter)});
 };
 $('sp').onchange=()=>draw().catch(showPageError);await draw();
}

async function vMap(){
 $('mp').innerHTML=parameterOptions(PA);
 map=L.map('map');
 L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:18,attribution:'&copy; OpenStreetMap contributors'}).addTo(map);
 const layer=L.layerGroup().addTo(map);
 const draw=async()=>{
  layer.clearLayers();const parameter=P($('mp').value);
  const result=await getJSON(`/api/map/stations?parameter_id=${parameter.id}`);
  result.stations.forEach(station=>{
   const status=station.status;
   const value=station.value==null?null:Number(station.value);
   L.circleMarker([Number(station.latitude),Number(station.longitude)],{radius:value==null?7:13,color:'#fff',weight:2,fillColor:STATUS_COLORS[status],fillOpacity:.95})
    .bindPopup(`<b>${station.name}</b><br>${station.region}<br>${value==null?`${parameter.name}: no readings`:`${parameter.name} average: <b>${number(value)} ${parameter.unit}</b><br>Limit: ${limitText(parameter)}<br>${status.replaceAll('_',' ')}`}<br><a href="/stations/${station.id}">Open station</a>`).addTo(layer);
  });
 };
 $('mp').onchange=()=>draw().catch(showPageError);await draw();
}

async function vTrends(){
 $('tp').innerHTML=parameterOptions(PA);
 const dashboard=await getJSON('/api/dashboard');
 $('tf').value=dashboard.first_date||'';$('tf').min=dashboard.first_date||'';$('tf').max=dashboard.latest_date||'';
 $('tt').value=dashboard.latest_date||'';$('tt').min=dashboard.first_date||'';$('tt').max=dashboard.latest_date||'';
 const updateStations=()=>{
  const parameter=P($('tp').value),eligible=ST.filter(station=>station.type==='water'?parameter.category==='water':parameter.category!=='water');
  $('ts').innerHTML=opts(eligible,(station,index)=>`<label class="chk"><input type="checkbox" value="${station.id}" ${index<3?'checked':''}>${station.name}</label>`);
 };
 const draw=async()=>{
  clearCharts();const parameter=P($('tp').value),ids=[...document.querySelectorAll('#ts input:checked')].map(input=>input.value);
  if(!ids.length){$('tr').textContent='Select at least one station.';return;}
  const query=new URLSearchParams({parameter_id:parameter.id,station_id:ids.join(','),from:$('tf').value,to:$('tt').value,resolution:$('tv').value==='m'?'monthly':'daily'});
  const result=await getJSON(`/api/analysis/trend?${query}`),datasets=[],notes=[];
  result.series.forEach((series,index)=>{
   const color=COLORS[index%COLORS.length],points=series.points;
   datasets.push(lineDataset(`${series.station} average`,points.map(point=>{
    const value=$('tv').value==='m'?point.value:point.moving_average;return value==null?null:Number(value);
   }),color,{pointRadius:$('tv').value==='m'?3:0}));
   datasets.push(lineDataset(`${series.station} trend`,points.map(point=>Number(point.trend_line)),color,{borderDash:[2,4],borderWidth:1.5}));
   notes.push(`<span class="b" style="background:${color}">${series.station}: ${series.slope_per_year>=0?'+':''}${number(series.slope_per_year,2)} ${parameter.unit||'units'} / year</span>`);
  });
  const labels=result.series[0]?.points.map(point=>dateOnly(point.date))||[];
  datasets.push(...guidelineDatasets(parameter,labels.length));$('tr').innerHTML=notes.join('');
  makeChart('c1',{type:'line',data:{labels,datasets},options:Object.assign(axisOptions(parameter),{plugins:{legend:{labels:{filter:item=>!item.text.endsWith('trend')}}}})});
 };
 $('tp').onchange=()=>{updateStations();draw().catch(showPageError)};
 ['tf','tt','tv'].forEach(id=>$(id).onchange=()=>draw().catch(showPageError));
 $('ts').onchange=()=>draw().catch(showPageError);updateStations();await draw();
}

async function vCompare(){
 $('cp').innerHTML=parameterOptions(PA);
 $('ra').innerHTML=parameterOptions(PA);$('rb').innerHTML=parameterOptions(PA);
 const airParameters=PA.filter(parameter=>parameter.category==='air');
 if(airParameters.length>1){$('ra').value=airParameters[0].id;$('rb').value=airParameters[1].id;}
 const regions=[...new Map(ST.map(station=>[station.region_id,station.region])).entries()];
 $('rg').innerHTML=opts(regions,([id,name])=>`<option value="${id}">${name}</option>`);

 const drawComparison=async()=>{
  clearChart('c1');const parameter=P($('cp').value),mode=$('cm').value;
  const groupBy=mode==='s'?'station':mode==='r'?'region':'season';
  const query=new URLSearchParams({parameter_id:parameter.id,group_by:groupBy,by_region:mode==='q'?'1':'0'});
  const result=await getJSON(`/api/analysis/compare?${query}`);
  const groups=result.groups||[];let labels,datasets;
  if(mode==='q'){
   labels=result.seasons;
   const regions=[...new Set(groups.map(group=>group.region))];
   datasets=regions.map((region,index)=>({label:region,backgroundColor:COLORS[index%COLORS.length],data:labels.map(season=>{
    const value=groups.find(group=>group.region===region&&group.season===season)?.average;return value==null?null:Number(value);
   })}));
  }else{
   labels=groups.map(group=>group.group);
   datasets=[{label:`${parameter.name} average`,data:groups.map(group=>Number(group.average)),backgroundColor:groups.map(group=>STATUS_COLORS[group.status])}];
  }
  const limits=guidelineDatasets(parameter,labels.length).map(dataset=>Object.assign(dataset,{type:'line',order:0}));
  makeChart('c1',{type:'bar',data:{labels,datasets:[...datasets,...limits]},options:axisOptions(parameter)});
  const tableRows=groups.map(group=>`<tr><td>${group.group}</td><td>${number(group.average)} ${parameter.unit}</td><td>${limitText(parameter)} ${parameter.unit}</td><td>${parameter.limits.length?`${number(group.beyond_percent)}%`:'—'}</td><td>${badge(group.status)}</td></tr>`).join('');
  $('ct').innerHTML=`<table><thead><tr><th>Group</th><th>Average</th><th>Limit</th><th>Readings beyond limit</th><th>Status</th></tr></thead><tbody>${tableRows}</tbody></table>`;
  $('cn').textContent='Averages and limit exceedances are calculated from the readings in the database.';
 };

 const drawUnusual=async()=>{
  const parameter=P($('cp').value);
  const result=await getJSON(`/api/analysis/statistics?parameter_id=${parameter.id}`);
  const readings=result.unusual_readings||[];
  $('cu-note').textContent=`Readings more than 2.8 standard deviations from their station's average for ${parameter.name}.`;
  $('cu').innerHTML=readings.length?`<table><thead><tr><th>Date</th><th>Station</th><th>Reading</th><th>Distance from average</th></tr></thead><tbody>${opts(readings.slice(0,8),reading=>`<tr><td>${dateOnly(reading.date)}</td><td>${reading.station}</td><td>${number(reading.value)} ${parameter.unit}</td><td>${Number(reading.z_score)>0?'+':''}${number(reading.z_score,2)} SD</td></tr>`)}</tbody></table>`:'<p class="mu">No unusual readings were found for this parameter.</p>';
 };

 const drawRelationship=async()=>{
  clearChart('c2');const first=P($('ra').value),second=P($('rb').value),regionId=$('rg').value;
  if(first.id===second.id){$('cr').textContent='Choose two different parameters to compare.';return;}
  const query=new URLSearchParams({first_parameter_id:first.id,second_parameter_id:second.id,region_id:regionId});
  const result=await getJSON(`/api/analysis/correlation?${query}`);
  if(result.correlation==null){$('cr').textContent=`Not enough paired readings for ${first.name} and ${second.name} in this region.`;return;}
  const strength=Math.abs(result.correlation)<.2?'very weak':Math.abs(result.correlation)<.4?'weak':Math.abs(result.correlation)<.6?'moderate':Math.abs(result.correlation)<.8?'strong':'very strong';
  $('cr').textContent=`r = ${number(result.correlation,2)} across ${result.paired_days} paired days: a ${strength} relationship. Correlation does not prove cause and effect.`;
  makeChart('c2',{type:'scatter',data:{datasets:[{label:'Daily averages',data:result.points.map(point=>({x:Number(point.x),y:Number(point.y)})),backgroundColor:COLORS[1]+'99',pointRadius:4}]},options:{interaction:{mode:'nearest'},plugins:{legend:{display:false}},scales:{x:{title:{display:true,text:`${first.name} (${first.unit||'no unit'})`}},y:{title:{display:true,text:`${second.name} (${second.unit||'no unit'})`}}}}});
 };

 $('cm').onchange=()=>drawComparison().catch(showPageError);
 $('cp').onchange=()=>{drawComparison().catch(showPageError);drawUnusual().catch(showPageError);};
 ['ra','rb','rg'].forEach(id=>$(id).onchange=()=>drawRelationship().catch(showPageError));
 await Promise.all([drawComparison(),drawUnusual(),drawRelationship()]);
}

function showPageError(error){
 const content=$('page-content');content.hidden=false;
 let box=$('page-error');if(!box){box=document.createElement('p');box.id='page-error';box.className='load-error';content.prepend(box);}
 box.textContent=`Could not load this page: ${error.message}`;
}

async function route(){
 clearCharts();if(map){map.remove();map=null;}
 $('loading-state').hidden=false;$('page-content').hidden=true;
 try{
  await loadData();
  const page=document.body.dataset.page||'dashboard';
  const stationPage=page==='station_detail';
  const render=stationPage?()=>vStation(document.body.dataset.stationId):({dashboard:vDash,stations:vStations,map:vMap,trends:vTrends,compare:vCompare}[page]||vDash);
   await render();$('loading-state').hidden=true;$('page-content').hidden=false;
   if(map)requestAnimationFrame(()=>{
    map.invalidateSize();
    map.fitBounds(ST.map(station=>[station.latitude,station.longitude]),{padding:[40,40]});
   });
 }catch(error){$('loading-state').textContent=`Could not load readings: ${error.message}`;$('loading-state').classList.add('load-error');}
}

/* Theme selection is stored in the browser. */
const isDark=()=>document.documentElement.dataset.theme==='dark';
function paintToggle(){const button=$('theme'),label=isDark()?'Switch to light mode':'Switch to dark mode';button.innerHTML=ico(isDark()?'sun':'moon');button.title=label;button.setAttribute('aria-label',label);}
function redraw(){const scroll=scrollY;route().then(()=>scrollTo(0,scroll));}
function setTheme(theme,save){
 document.documentElement.dataset.theme=theme;
 if(save){try{localStorage.setItem('theme',theme);}catch(error){}}
 paintToggle();if(ST.length)redraw();
}
$('theme').onclick=()=>setTheme(isDark()?'light':'dark',true);
matchMedia('(prefers-color-scheme:dark)').addEventListener('change',event=>{
 let saved=null;try{saved=localStorage.getItem('theme');}catch(error){}
 if(!saved)setTheme(event.matches?'dark':'light',false);
});
paintToggle();
route();
