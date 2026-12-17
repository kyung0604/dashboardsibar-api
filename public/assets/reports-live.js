const reportCache=new Map();
function reportEndpoint(){
  const panel=state.panels.penjaminan.find(p=>p.type==='coverage'&&p.endpoint);
  const url=resolveApiUrl(panel?.endpoint||inferredCoverageEndpoint(state.panels));
  if(!['http:','https:'].includes(url.protocol)||url.username||url.password)throw new Error('URL laporan tidak valid.');
  url.pathname=url.pathname.replace(/\/api\/[^/]+\/?$/,'/api/laporan');
  if(!url.pathname.endsWith('/api/laporan'))throw new Error('Endpoint Penjaminan harus berakhir /api/penjaminan untuk menemukan API laporan.');
  url.search='';url.hash='';url.searchParams.set('date',state.reportDate);url.searchParams.set('mode',state.reportMode);
  return url.href;
}
function parseReportPayload(body,mode,date){
  const fail=()=>{throw new Error('Data laporan tidak valid atau totalnya belum cocok.');};
  const integer=n=>Number.isSafeInteger(n)&&n>=0&&n<=1e12;
  const text=s=>typeof s==='string'&&s.trim().length>0&&s.length<=500;
  const [start,end]=rangeFor(mode,date),previous=rangeFor(mode,dateKey(addDays(start,-1)));
  if(body?.basis!=='pendaftaran_poli_kunjungan_lain'||body.date!==date||body.mode!==mode||body.period?.start!==dateKey(start)||body.period?.end!==dateKey(end)||body.previous_period?.start!==dateKey(previous[0])||body.previous_period?.end!==dateKey(previous[1]))fail();
  const effective=dateKey(new Date(Math.min(+end,+new Date(todayKey()+'T00:00:00Z'))));
  if(body.effective_end!==effective)fail();
  if(![body.summary,body.previous].every(a=>Array.isArray(a)&&a.length===4&&a.every(integer)))fail();
  for(const [period,values] of [['current',body.summary],['previous',body.previous]]){
    if(coverageKeys.some((key,i)=>body.validation?.[period]?.[key]!==values[i]))fail();
  }
  const details=(rows,index)=>{
    if(!Array.isArray(rows)||rows.length>2000)fail();
    const codes=new Set();
    for(const row of rows){if(!text(row?.label)||typeof row.kode!=='string'||codes.has(row.kode)||!integer(row.value))fail();codes.add(row.kode);}
    if(tally(rows.map(row=>row.value))!==body.summary[index])fail();
    return rows.map(row=>[row.label,row.value]);
  };
  const poli=details(body.poli,1),ward=details(body.ward,2),codes=new Set();
  if(!Array.isArray(body.payer)||body.payer.length>200)fail();
  const payer=body.payer.map(row=>{
    if(!text(row?.label)||typeof row.kode!=='string'||!/^(?:-?\d{1,10}|unmapped)$/.test(row.kode)||codes.has(row.kode)||coverageKeys.some(key=>!integer(row.values?.[key])))fail();
    codes.add(row.kode);return [row.label,...coverageKeys.map(key=>row.values[key])];
  });
  if(coverageKeys.some((key,i)=>tally(payer.map(row=>row[i+1]))!==body.summary[i]))fail();
  return {label:fmtRange(start,end),previousLabel:fmtRange(...previous),summary:body.summary,previous:body.previous,poli,ward,payer,
    payerCodes:body.payer.map(row=>row.kode),effectiveEnd:effective,ready:true,source:'SIMRS'};
}
function liveReportData(mode,date,sort){
  const [start,end]=rangeFor(mode,date),previous=rangeFor(mode,dateKey(addDays(start,-1)));
  let entry;
  try{entry=reportCache.get(reportEndpoint());}catch(error){entry={error:error.message};}
  const data=entry?.data||{label:fmtRange(start,end),previousLabel:fmtRange(...previous),summary:[null,null,null,null],previous:[null,null,null,null],poli:[],ward:[],payer:[],ready:false};
  const sorted=(rows,order)=>[...rows].sort((a,b)=>!order?.field?0:(order.field==='name'?a[0].localeCompare(b[0],'id'):a[1]-b[1])*order.direction);
  return {...data,poli:sorted(data.poli,sort.poli),ward:sorted(data.ward,sort.ward),error:entry?.error};
}
async function refreshReport(force=false){
  if(route()!=='laporan'||location.protocol==='file:')return;
  let url;try{url=reportEndpoint();}catch{return;}
  const prior=reportCache.get(url),mode=state.reportMode,date=state.reportDate;
  if(prior?.pending||!force&&prior&&Date.now()-(prior.loadedAt||prior.failedAt||0)<(prior.error?10000:30000))return;
  const entry={...prior,pending:true};reportCache.set(url,entry);
  try{
    const response=await fetch(url,{headers:{Accept:'application/json'},signal:AbortSignal.timeout(30000)});
    if(!response.ok)throw new Error('Laporan belum dapat dimuat (HTTP '+response.status+'). Periksa rute API laporan.');
    const data=parseReportPayload(await response.json(),mode,date);
    const changed=JSON.stringify(prior?.data)!==JSON.stringify(data)||prior?.error;
    reportCache.set(url,{data,loadedAt:Date.now()});
    if(changed&&route()==='laporan'&&reportEndpoint()===url)paintReport();
  }catch(error){
    const reason=['TimeoutError','AbortError'].includes(error.name)?'API laporan belum merespons dalam 30 detik.':error.message;
    reportCache.set(url,{...prior,pending:false,error:reason+(prior?.data?' Menampilkan data terakhir untuk periode ini.':''),failedAt:Date.now()});
    if(route()==='laporan'&&reportEndpoint()===url)paintReport();
  }
  if(reportCache.size>30)for(const [key,value] of reportCache)if(key!==url&&!value.pending){reportCache.delete(key);if(reportCache.size<=30)break;}
}
function paintReport(){
  const current=document.querySelector('main');
  if(!current)return;
  const template=document.createElement('template');template.innerHTML=reportsView();
  const fresh=template.content.querySelector('main');if(fresh)patchDashboardNode(current,fresh);
}
function reportPayerTable(data){
  return '<article class="card report-payers">'+caption('Penjaminan per layanan','Rajal: pendaftaran aktif · Layanan lain: kunjungan masuk')+'<div class="tablebox"><table class="table"><thead><tr><th>Penjamin</th>'+coverageKeys.map(key=>'<th class="r">'+coverageLabels[key]+'</th>').join('')+'</tr></thead><tbody>'+data.payer.map((row,i)=>'<tr><td><span class="inline"><i class="swatch" style="background:'+payerApiColor(data.payerCodes[i])+'"></i>'+escapeHtml(row[0])+'</span></td>'+row.slice(1).map(n=>'<td class="r">'+num(n)+'</td>').join('')+'</tr>').join('')+'</tbody><tfoot><tr><td>Total</td>'+data.summary.map(n=>'<td class="r">'+num(n)+'</td>').join('')+'</tr></tfoot></table></div></article>';
}
