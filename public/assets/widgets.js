
const chartKinds = {bar:'Bar horizontal',column:'Bar vertikal',line:'Garis',donut:'Doughnut',number:'Kartu angka',table:'Tabel'};
const builtinApiEndpoints=['kunjungan-poli','rawat-inap','igd','mne','peristi','intensive','hemodialisa','kamar-operasi','penjaminan','laporan','pelayanan-bed','pendapatan'];
function dashboardApiBase(){
  const meta=typeof document!=='undefined'?document.querySelector('meta[name="dashboard-api-base"]')?.getAttribute('content'):null;
  if(meta)return new URL(meta.endsWith('/')?meta:meta+'/',location.href);
  return new URL('api/',location.href);
}
function dashboardApiUrl(endpoint){
  return new URL(String(endpoint||'').replace(/^\/+/,''),dashboardApiBase()).href;
}
function isLegacySplitApiUrl(url){
  const match=url.pathname.match(/\/api\/([^/]+)\/?$/);
  if(!match||!builtinApiEndpoints.includes(match[1]))return false;
  const loopback=host=>['127.0.0.1','localhost','[::1]'].includes(host);
  return url.port==='8000'||(loopback(url.hostname)&&url.origin!==location.origin);
}
function resolveApiUrl(raw){
  const rawStr=String(raw||'').trim();
  if(/^\.?\/api\//i.test(rawStr)||/^api\//i.test(rawStr)){
    return new URL(rawStr.replace(/^\.?\/?api\//i,''),dashboardApiBase());
  }
  const url=new URL(rawStr,location.href);
  if(['http:','https:'].includes(location.protocol)&&isLegacySplitApiUrl(url)){
    const match=url.pathname.match(/\/api\/([^/]+)\/?$/);
    const target=new URL(dashboardApiUrl(match[1]));
    target.search=url.search;
    target.hash=url.hash;
    return target;
  }
  return url;
}
const visitApiPaths={igd:'igd',mne:'mne',poli:'kunjungan-poli',hd:'hemodialisa',peri:'peristi',intensive:'intensive',ward:'rawat-inap',op:'kamar-operasi'};
function visitPanelDefaults(key,label){
  return {key,label,type:'configured',builtinType:key,active:true,source:'api',endpoint:dashboardApiUrl(visitApiPaths[key]),
    chart:key==='poli'?'bar':'column',width:['poli','ward'].includes(key)?'wide':'compact',hideZero:true,color:defaultPanelColor(key)};
}
function migrateNetworkPanels(panels){
  let changed=false;
  panels.kunjungan=panels.kunjungan.map(item=>{
    if(visitApiPaths[item.key]&&item.type===item.key){
      changed=true;return {...item,...visitPanelDefaults(item.key,item.label),active:item.active!==false,
        ...(item.width?{width:item.width}:{}),...(validColor(item.color)?{color:item.color}:{})};
    }
    return item;
  });
  for(const list of Object.values(panels))for(const item of list){
    if(item.source!=='api'||!item.endpoint)continue;
    try{const endpoint=resolveApiUrl(item.endpoint).href;if(endpoint!==item.endpoint){item.endpoint=endpoint;changed=true;}}catch{}
  }
  return changed;
}
const demoSources = {
  poli:'Kunjungan per poli',ward:'Pasien masuk per ruang',payer:'Penjamin per layanan',
  total:'Total per layanan',trend:'Pendaftaran per jam'
};
const validColor=value=>typeof value==='string'&&/^#[0-9a-f]{6}$/i.test(value);
const defaultPanelColor=key=>({igd:'#4776f5',mne:'#a783ec',hd:'#f6ac4c',peri:'#cc30a3',intensive:'#2ebac6',ward:'#2ebac6',op:'#f06482'}[key]||'#08766d');
const widgetColor=(item,i)=>i===0&&validColor(item.color)?item.color:colors[i%colors.length];
function monitorKey(){ return typeof monitorRange==='function'?monitorRange().end:state.monitorDate || todayKey(); }
function monitorLabel(){return typeof monitorIsRange==='function'&&monitorIsRange()?'periode dipilih':monitorKey()===todayKey()?'hari ini':'tanggal dipilih';}
function monitorDay(){ return new Date(monitorKey()+'T00:00:00Z'); }
function monitorScale(number){
  const date=monitorDay();
  return monitorKey()===todayKey()?number:Math.round(number*dailyFactor(date));
}
function demoRows(key){
  if(key==='poli')return poli.map((name,i)=>[name,monitorScale(pp[i])]);
  if(key==='ward')return ranap.map((name,i)=>[name,monitorScale(rvalues[i])]);
  if(key==='payer')return payer.map((name,i)=>[name,tally(allShares.map(row=>monitorScale(row[i])))]);
  if(key==='trend')return [8,10,18,27,24,34].map((n,i)=>[String(i+8).padStart(2,'0')+'.00',monitorScale(n)]);
  return allTitles.map((name,i)=>[name,tally(allShares[i].map(monitorScale))]);
}
function validRows(rows){
  return Array.isArray(rows)&&rows.length<=50&&rows.every(row=>Array.isArray(row)&&typeof row[0]==='string'&&row[0].trim().length>0&&row[0].length<=100&&typeof row[1]==='number'&&Number.isFinite(row[1])&&row[1]>=0&&row[1]<=1e12&&(row[2]===undefined||(typeof row[2]==='number'&&Number.isFinite(row[2])&&row[2]>=0&&row[2]<=1e12)));
}
const hasOccupancy=rows=>rows.length>0&&rows.every(row=>typeof row[2]==='number');
const nonzeroRow=row=>row[1]>0||(row[2]||0)>0;
function parseRows(input){
  const rows=input.split(/\r?\n/).filter(s=>s.trim()).map(line=>{
    const i=line.lastIndexOf(';');
    const value=line.slice(i+1).trim();
    return [line.slice(0,i).trim(),i>0&&/^\d+(?:\.\d+)?$/.test(value)?Number(value):NaN];
  });
  if(!rows.length||!validRows(rows))throw new Error('Isi 1–50 baris dengan format Label; nilai, misalnya BPJS; 120.');
  return rows;
}
function endpointUrl(raw){
  const url=resolveApiUrl(raw);
  if(!['http:','https:'].includes(url.protocol)||url.username||url.password)throw new Error('Gunakan URL HTTP(S) atau path API relatif.');
  url.searchParams.delete('date');url.searchParams.delete('start_date');url.searchParams.delete('end_date');
  const period=typeof monitorRange==='function'?monitorRange():{start:monitorKey(),end:monitorKey()};
  if(period.start!==period.end){url.searchParams.set('start_date',period.start);url.searchParams.set('end_date',period.end);}
  else url.searchParams.set('date',period.end);
  return url;
}
const apiCache=new Map();
const apiTimeoutMs=30000, apiFreshMs=30000, apiRetryMs=10000;
function storedApiEntry(url){
  try{
    const saved=JSON.parse(sessionStorage.getItem('dashboardsibar:api:v10:'+url));
    if(saved&&Number.isFinite(saved.loadedAt)&&Date.now()-saved.loadedAt<600000){
      if(saved.coverage&&typeof parseCoveragePayload==='function')return {...parseCoveragePayload(saved.coverage,new URL(url).searchParams.get('date')||new URL(url).searchParams.get('end_date')),loadedAt:saved.loadedAt};
      if(validRows(saved.rows))return saved;
    }
  }catch{}
  return null;
}
const apiPanelMarkup=new WeakMap();
function patchDashboardNode(current,fresh){
  if(current.nodeType!==fresh.nodeType||current.nodeName!==fresh.nodeName){current.replaceWith(fresh.cloneNode(true));return;}
  if(current.nodeType===3){if(current.nodeValue!==fresh.nodeValue)current.nodeValue=fresh.nodeValue;return;}
  if(current.nodeType!==1)return;
  for(const attr of Array.from(current.attributes))if(!fresh.hasAttribute(attr.name))current.removeAttribute(attr.name);
  for(const attr of Array.from(fresh.attributes))if(current.getAttribute(attr.name)!==attr.value)current.setAttribute(attr.name,attr.value);
  while(current.childNodes.length>fresh.childNodes.length)current.lastChild.remove();
  Array.from(fresh.childNodes).forEach((child,i)=>{
    if(current.childNodes[i])patchDashboardNode(current.childNodes[i],child);
    else current.appendChild(child.cloneNode(true));
  });
}
function paintApiPanels(url){
  const page=route(),edit=page==='master';
  if(!monitorPages.includes(page)&&!edit)return;
  if(!document.createElement||!document.querySelectorAll){if(monitorPages.includes(page))paintMonitorCharts();return;}
  const items=edit?state.draft[state.masterTab]:state.panels[page];
  for(const item of items.filter(p=>p.source==='api'&&(edit||p.active))){
    let match;try{match=endpointUrl(item.endpoint).href===url;}catch{continue;}
    if(!match)continue;
    const current=Array.from(document.querySelectorAll('article[data-panel-key]')).find(node=>node.dataset.panelKey===item.key);
    if(!current)continue;
    const html=panelMarkup(item,edit);
    if(apiPanelMarkup.get(current)===html)continue;
    const template=document.createElement('template');template.innerHTML=html;
    const fresh=template.content.firstElementChild;if(!fresh)continue;
    const scrollNodes=[current,...current.querySelectorAll('*')].filter(node=>node.scrollTop||node.scrollLeft).map(node=>[node,node.scrollTop,node.scrollLeft]);
    patchDashboardNode(current,fresh);
    for(const [node,top,left] of scrollNodes)if(node.isConnected){node.scrollTop=top;node.scrollLeft=left;}
    apiPanelMarkup.set(current,html);
  }
}
const apiRequestJobs=[];
let activeApiRequests=0;
function apiUrlIsVisible(url){
  if(!state.panels)return true;
  const page=route(),items=page==='master'?state.draft?.[state.masterTab]:state.panels[page];
  if(!items)return false;
  return items.some(item=>{
    if(item.source!=='api'||page!=='master'&&!item.active)return false;
    try{return endpointUrl(item.endpoint).href===url;}catch{return false;}
  });
}
function queueApiRequest(work){
  return new Promise((resolve,reject)=>{
    apiRequestJobs.push({work,resolve,reject});
    drainApiRequests();
  });
}
function drainApiRequests(){
  while(activeApiRequests<2&&apiRequestJobs.length){
    const task=apiRequestJobs.shift();activeApiRequests++;
    task.work().then(task.resolve,task.reject).finally(()=>{activeApiRequests--;drainApiRequests();});
  }
}
function endpointRows(item){
  if(location.protocol==='file:')return {error:'Buka lewat server lokal untuk menggunakan API.'};
  let url;
  try{url=endpointUrl(item.endpoint).href;}catch(error){return {error:error.message};}
  if(!apiCache.has(url)){
    const saved=storedApiEntry(url);
    if(saved)apiCache.set(url,{...saved,refreshNeeded:true});
    else return {loading:true};
  }
  return apiCache.get(url);
}
async function refreshSources(items,force=false){
  if(location.protocol==='file:')return;
  const requests=new Set();
  for(const item of items.filter(p=>p.source==='api')){
    try{requests.add(endpointUrl(item.endpoint).href);}catch{}
  }
  if(apiCache.size>100){
    for(const [key,entry] of apiCache)if(!entry.pending&&!requests.has(key))apiCache.delete(key);
  }
  await Promise.all([...requests].map(async url=>{
    const prior=apiCache.get(url)||storedApiEntry(url);
    if(prior?.pending)return;
    if(!force&&prior&&!prior.refreshNeeded){
      if(prior.error&&Date.now()-(prior.failedAt||0)<apiRetryMs)return;
      if(!prior.error&&Date.now()-(prior.loadedAt||0)<apiFreshMs)return;
    }
    const entry={...(prior?.rows?{rows:prior.rows,loadedAt:prior.loadedAt,...(prior.coverage?{coverage:prior.coverage}:{})}:{loading:true}),pending:true};
    apiCache.set(url,entry);
    await queueApiRequest(async()=>{
    if(!apiUrlIsVisible(url)){
      if(apiCache.get(url)===entry)apiCache.delete(url);
      return;
    }
    try{
      const response=await fetch(url,{headers:{Accept:'application/json'},signal:AbortSignal.timeout(apiTimeoutMs)});
      if(!response.ok){
        let message='API HTTP '+response.status;
        if(response.status===422){try{const problem=await response.json();message=problem.errors?.ruangan?.[0]||problem.errors?.start_date?.[0]||problem.errors?.end_date?.[0]||problem.errors?.date?.[0]||problem.message||message;}catch{}}
        throw new Error(message);
      }
      const body=await response.json();
      if(typeof assertApiPeriod==='function')assertApiPeriod(body,url);
      const parsed=Array.isArray(body?.services)&&typeof parseCoveragePayload==='function'
        ?parseCoveragePayload(body,new URL(url).searchParams.get('date')||new URL(url).searchParams.get('end_date'))
        :{rows:body?.rows?.map(row=>row?.masih_dirawat===undefined?[row?.label,row?.value]:[row?.label,row?.value,row.masih_dirawat])};
      const {rows}=parsed;
      if(!parsed.coverage&&!validRows(rows))throw new Error('Format data API tidak sesuai.');
      if(apiCache.get(url)===entry){
        const changed=!prior?.rows||!!prior.error||JSON.stringify(prior.rows)!==JSON.stringify(rows)||JSON.stringify(prior?.coverage||null)!==JSON.stringify(parsed.coverage||null);
        const saved={...parsed,loadedAt:Date.now()};apiCache.set(url,saved);
        if(changed)paintApiPanels(url);
        state.update=new Date();
        const stamp=document.querySelector('#refresh-label');
        if(stamp&&typeof refreshedTime==='function'){
          const label='Diperbarui '+refreshedTime()+' WIB';if(stamp.textContent!==label)stamp.textContent=label;
        }
        try{sessionStorage.setItem('dashboardsibar:api:v10:'+url,JSON.stringify(saved));}catch{}
      }
    }catch(error){
      const timedOut=error.name==='TimeoutError'||error.name==='AbortError';
      const reason=timedOut?'API belum merespons dalam 30 detik.':error.message==='Failed to fetch'?'API tidak dapat dijangkau. Periksa alamat API dan izin CORS di Laravel.':error.message;
      const fallback={...(prior?.rows?{rows:prior.rows,loadedAt:prior.loadedAt,...(prior.coverage?{coverage:prior.coverage}:{})}:{}),failedAt:Date.now(),error:reason+(prior?.rows?' Menampilkan data terakhir untuk tanggal ini.':'')};
      if(apiCache.get(url)===entry){
        apiCache.set(url,fallback);
        if(!prior?.error||prior.error!==fallback.error||!prior.rows)paintApiPanels(url);
      }
    }
    });
  }));
}
const roomColors={
  'uranus selatan':'#4777EE','merkurius':'#A680EE','mars utara':'#F2A94F','jupiter':'#F3C941',
  'hcu':'#129F9B','icu':'#299A4F','nicu':'#EA8191','picu':'#EE8C2E','iccu':'#8468D6',
  'venus':'#EE687D','isolasi':'#DE65BA','uranus utara':'#39BCC5','mars selatan':'#6478C7'
};
function roomColor(label){
  const key=label.trim().toLowerCase().replace(/\s+/g,' ');
  if(roomColors[key])return roomColors[key];
  const hash=Array.from(key).reduce((n,c)=>(n*31+c.charCodeAt(0))>>>0,0);
  return Object.values(roomColors)[hash%Object.keys(roomColors).length];
}
function lighterRoomColor(hex){
  const parts=hex.slice(1).match(/../g).map(p=>Math.round(parseInt(p,16)*.52+255*.48));
  return '#'+parts.map(v=>v.toString(16).padStart(2,'0')).join('');
}
function occupancyChart(item,rows){
  const visible=rows.filter(nonzeroRow);
  if(!visible.length)return '<p class="widget-empty">Belum ada kunjungan pada periode ini.</p>';
  if(item.chart==='table')return '<div class="ward-api-table tablebox"><table class="table"><thead><tr><th>Ruangan</th><th>Masuk</th><th>Masih dirawat</th></tr></thead><tbody>'+visible.map(([label,masuk,dirawat])=>'<tr><td>'+escapeHtml(label)+'</td><td>'+num(masuk)+'</td><td>'+num(dirawat)+'</td></tr>').join('')+'</tbody></table></div>';
  const ceiling=Math.max(4,Math.ceil(Math.max(...visible.flatMap(row=>[row[1],row[2]]))/4)*4);
  const ticks=[4,3,2,1,0].map(i=>'<span>'+num(ceiling*i/4)+'</span>').join('');
  const bars=visible.map(([label,masuk,dirawat])=>{
    const base=roomColor(label),light=lighterRoomColor(base);
    const series=[{value:masuk,color:light,kind:'admitted',label:'Pasien masuk'},{value:dirawat,color:base,kind:'occupied',label:'Masih dirawat'}].filter(s=>s.value>0);
    return '<div class="ward-api-group" role="img" aria-label="'+escapeHtml(label)+': masuk '+num(masuk)+', masih dirawat '+num(dirawat)+'"><div class="ward-api-pair'+(series.length===1?' only-one':'')+'">'+series.map(s=>'<div class="ward-api-column '+s.kind+'" style="height:'+s.value/ceiling*100+'%" title="'+escapeHtml(label)+' - '+s.label+': '+num(s.value)+' Pasien'+'"><strong>'+num(s.value)+'</strong><div class="ward-api-fill" style="background:'+s.color+'"></div></div>').join('')+'</div><div class="ward-api-label">'+escapeHtml(label)+'</div></div>';
  }).join('');
  return '<div class="ward-api-legend"><span><i class="swatch" style="background:#c6d0da"></i>Warna muda: pasien masuk</span><span><i class="swatch" style="background:#667c93"></i>Warna utama: masih dirawat</span></div><div class="ward-api-chart"><div class="ward-api-axis">'+ticks+'</div><div class="ward-api-scroll"><div class="ward-api-groups" style="--rooms:'+visible.length+';min-width:'+visible.length*65+'px">'+bars+'</div></div></div>';
}
function serviceMetricPlot(entries,title,sharedCeiling=null){
  entries=entries.filter(row=>row.value>0);
  if(!entries.length)return '';
  const ceiling=sharedCeiling||Math.max(4,Math.ceil(Math.max(...entries.map(r=>r.value))/4)*4);
  return '<section class="service-metric"><h3>'+escapeHtml(title)+'</h3><div class="service-metric-bars">'+entries.map(row=>'<div class="service-metric-cell"><div class="service-metric-track"><div class="service-metric-column" style="height:'+row.value/ceiling*100+'%"><strong>'+num(row.value)+'</strong><div class="service-metric-fill" style="background:'+row.color+'" title="'+escapeHtml(row.label)+(title?' - '+escapeHtml(title):'')+': '+num(row.value)+' Pasien'+'"></div></div></div><div class="service-metric-label">'+escapeHtml(row.label)+'</div></div>').join('')+'</div></section>';
}
function serviceStatusChart(item,rows){
  const admitted=tally(rows.map(r=>r[1])),occupied=tally(rows.map(r=>r[2]));
  const palette=item.key==='mne'?['#e48ab5','#875ccf']:['#a680ee','#4777ee'];
  if(!admitted&&!occupied)return '<p class="widget-empty">Belum ada kunjungan pada periode ini.</p>';
  return '<div class="service-status-chart">'+serviceMetricPlot([
    {label:typeof monitorIsRange==='function'&&monitorIsRange()?'Pasien Masuk Periode':monitorKey()===todayKey()?'Pendaftaran Hari Ini':'Pendaftaran Tanggal Pilihan',value:admitted,color:palette[0]},
    {label:'Masih Dirawat',value:occupied,color:palette[1]}
  ],'')+'</div>';
}
function peristiApiChart(rows){
  const sorted=[...rows].sort((a,b)=>Number(/bayi/i.test(a[0]))-Number(/bayi/i.test(b[0])));
  const entries=index=>sorted.map(row=>({label:/bayi/i.test(row[0])?'Peristi Bayi':'Peristi Ibu',value:row[index],color:/bayi/i.test(row[0])?'#f3c941':'#cc30a3'}));
  const ceiling=Math.max(4,Math.ceil(Math.max(...sorted.flatMap(row=>[row[1],row[2]]))/4)*4);
  const plots=[serviceMetricPlot(entries(1),typeof monitorIsRange==='function'&&monitorIsRange()?'Pasien Masuk Periode':monitorKey()===todayKey()?'Pendaftaran Hari Ini':'Pendaftaran Tanggal Pilihan',ceiling),serviceMetricPlot(entries(2),'Masih Dirawat',ceiling)].filter(Boolean);
  if(!plots.length)return '<p class="widget-empty">Belum ada kunjungan pada periode ini.</p>';
  return '<div class="peristi-api-plots" style="--peristi-columns:'+plots.length+'">'+plots.join('')+'</div>';
}
function widgetChart(item,rows){
  if(hasOccupancy(rows)&&['column','bar'].includes(item.chart)){
    const serviceKey=['igd','mne'].includes(item.key)?item.key:rows.length===1&&/^(igd|mne)$/i.test(rows[0][0])?rows[0][0].toLowerCase():null;
    if(serviceKey)return serviceStatusChart({...item,key:serviceKey},rows);
    if(item.key==='peri'||rows.length===2&&rows.every(row=>/^Peristi (Ibu|Bayi)$/i.test(row[0])))return peristiApiChart(rows);
  }
  if(hasOccupancy(rows)&&['column','bar','table'].includes(item.chart))return occupancyChart(item,rows);
  const total=tally(rows.map(r=>r[1]));
  const hideZero=item.source==='api'||item.hideZero!==false;
  rows=hideZero?rows.filter(nonzeroRow):rows;
  if(!rows.length)return '<p class="widget-empty">Belum ada kunjungan pada periode ini.</p>';
  const max=Math.max(1,...rows.map(r=>r[1]));
  if(item.chart==='column'&&rows.length===1){
    const [label,value]=rows[0];
    const ceiling=Math.max(4,Math.ceil(value/4)*4),ticks=[4,3,2,1,0].map(i=>'<span>'+num(ceiling*i/4)+'</span>').join('');
    const caption=item.caption||(item.key==='hd'?'Kunjungan '+monitorLabel():label);
    const color=validColor(item.color)?item.color:defaultPanelColor(item.key);
    return '<div class="single-chart" role="img" aria-label="'+escapeHtml(label)+': '+num(value)+'"><div class="single-axis">'+ticks+'</div><div class="single-plot"><div class="single-column" title="'+escapeHtml(label)+': '+num(value)+' Pasien" style="height:'+value/ceiling*100+'%;--bar:'+color+'"><strong>'+num(value)+'</strong><div class="single-bar"></div></div></div><div class="single-caption">'+escapeHtml(caption)+'</div></div>';
  }
  if(item.chart==='number')return '<div class="widget-number"><strong>'+num(total)+'</strong><span>Total · '+rows.length+' kategori</span></div>';
  if(item.chart==='donut'){
    const segments=rows.slice(0,7);
    if(rows.length>7)segments.push(['Lainnya',tally(rows.slice(7).map(r=>r[1]))]);
    return '<div class="widget-donut">'+ringCC(segments.map(r=>r[1]),escapeHtml(item.label),segments.map((_,i)=>widgetColor(item,i)),segments.map(row=>row[0]))+'<div class="widget-rows">'+segments.map(([label,value],i)=>'<div class="cov-line"><i class="swatch" style="background:'+widgetColor(item,i)+'"></i><span>'+escapeHtml(label)+'</span><b>'+num(value)+'</b><em>'+percent(value,total)+'</em></div>').join('')+'</div></div>';
  }
  if(item.chart==='bar'||item.chart==='table'){
    const table=item.chart==='table';
    const wide=item.width==='wide'||item.width==='full'||item.key==='poli';
    const split=!table&&wide&&rows.length>8;
    const middle=Math.ceil(rows.length/2);
    const renderRows=(part,offset)=>'<div class="widget-rows">'+part.map(([label,value],j)=>{
      const i=offset+j;
      return '<div class="widget-row'+(table?' tabular':'')+'" title="'+escapeHtml(label)+': '+num(value)+' Pasien"><span>'+escapeHtml(label)+'</span>'+
      (table?'':'<div class="track"><div class="fill" style="--bar:'+widgetColor(item,i)+';width:'+value/max*100+'%"></div></div>')+
      '<strong>'+num(value)+'</strong></div>';
    }).join('')+'</div>';
    return split?'<div class="widget-columns">'+renderRows(rows.slice(0,middle),0)+renderRows(rows.slice(middle),middle)+'</div>':renderRows(rows,0);
  }
  const visible=rows.slice(0,12), W=440, baseline=181, span=(W-44)/visible.length;
  const points=visible.map((row,i)=>[22+(i+.5)*span,baseline-row[1]/max*138]);
  const line=item.chart==='line';
  const marks=visible.map(([label,value],i)=>{
    const [x,y]=points[i],title='<title>'+escapeHtml(label)+' · '+num(value)+' Pasien'+'</title>';
    const mark=line?'<circle class="chart-mark" tabindex="0" cx="'+x+'" cy="'+y+'" r="5" fill="#08766d">'+title+'</circle>':
      rectTop(x-Math.min(visible.length===1?48:20,span*.32),y,Math.min(visible.length===1?96:40,span*.64),baseline-y,validColor(item.color)?item.color:colors[i%colors.length]).replace('/>', '>'+title+'</path>');
    return mark+txt(x,y-8,num(value),{size:18,bold:true});
  }).join('');
  return '<svg class="current-chart widget-svg" viewBox="0 0 440 214" role="img" aria-label="'+escapeHtml(item.label)+'"><path d="M22 181H418" stroke="#d8e1e7"/>'+
    (line?'<polyline points="'+points.map(p=>p.join(',')).join(' ')+'" fill="none" stroke="'+(validColor(item.color)?item.color:'#08766d')+'" stroke-width="3"/>':'')+marks+'</svg><div class="widget-axis-labels" style="--labels:'+visible.length+'">'+visible.map(row=>'<span>'+escapeHtml(row[0])+'</span>').join('')+'</div>'+ 
    (rows.length>12?'<p class="scope">12 dari '+rows.length+' kategori · gunakan tabel untuk melihat semua.</p>':'');
}
function configuredCard(item){
  let result;
  if(item.source==='api')result=endpointRows(item);
  else if(item.source==='manual')result={rows:item.rows};
  else result={rows:demoRows(item.dataset)};
  const rows=result.rows;
  const occupancy=rows&&hasOccupancy(rows);
  const admitted=rows?tally(rows.map(row=>row[1])):0;
  const occupied=occupancy?tally(rows.map(row=>row[2])):0;
  const total=rows?totalsBadge(occupancy?occupied+admitted:admitted,'total<br>'+monitorLabel()):'';
  const summary=occupancy&&admitted>0?'<p class="ward-api-summary"><b>'+num(admitted)+'</b> pasien masuk '+monitorLabel()+'</p>':'';
  const message=result.error||(!rows?'Memuat data...':'');
  const retry=result.error?action('Coba lagi','retry-api',null,'btn api-retry','data-key="'+escapeHtml(item.key)+'"'):'';
  const status=message?'<div class="api-status"><p class="scope widget-message" role="status">'+escapeHtml(message)+'</p>'+retry+'</div>':'';
  const periodNote=occupancy&&typeof monitorIsRange==='function'&&monitorIsRange()?'<p class="scope period-note">Masih dirawat: posisi akhir periode.</p>':'';
  const body=periodNote+status+(rows?widgetChart(item,rows):'');
  const wide=item.width==='wide'||item.width==='full'||item.key==='poli';
  return panel(validColor(item.color)?item.color:defaultPanelColor(item.key),phead(escapeHtml(item.label),'chart',total),summary+body,wide);
}
