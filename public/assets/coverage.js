const coverageKeys=['igd_mne','poli','rawat_inap','hemodialisa'];
const coverageLabels={igd_mne:'IGD / MNE',poli:'Poli Rawat Jalan',rawat_inap:'Kamar Rawat Inap',hemodialisa:'Hemodialisa'};
const coverageTones={igd_mne:'#4777ee',poli:'#a680ee',rawat_inap:'#39bcc5',hemodialisa:'#f2a94f'};
const coverageDefaultEndpoint=dashboardApiUrl('penjaminan');
function coveragePanelDefaults(key,label,endpoint=coverageDefaultEndpoint){
  const service=key==='matrix'?'matrix':coverageKeys[Number(key.split('-')[1])];
  return {key,label,type:'coverage',source:'api',chart:service==='matrix'?'table':'donut',coverageService:service,endpoint,active:true};
}
function inferredCoverageEndpoint(panels){
  const source=panels.kunjungan?.find(item=>item.source==='api'&&/\/api\/(kunjungan-poli|rawat-inap|igd|mne|peristi|intensive|hemodialisa|kamar-operasi)(?:\?|$)/.test(item.endpoint||''));
  if(source){try{const url=new URL(source.endpoint,location.href);url.pathname=url.pathname.replace(/\/api\/[^/]+$/,'/api/penjaminan');url.search='';url.hash='';return url.href;}catch{}}
  return coverageDefaultEndpoint;
}
function migrateCoveragePanels(panels){
  let changed=false;const endpoint=inferredCoverageEndpoint(panels);
  panels.penjaminan=panels.penjaminan.map(item=>{
    if(item.type===item.key&&(item.key==='matrix'||/^payer-[0-3]$/.test(item.key))){
      changed=true;return {...item,...coveragePanelDefaults(item.key,item.label,endpoint),active:item.active,width:item.width};
    }
    return item;
  });
  return changed;
}
function payerApiColor(code){
  const known={'1':'#4777ee','2':'#a680ee','3':'#f3c941','4':'#ee687d','5':'#39bcc5','15':'#de65ba','21':'#f2a94f',unmapped:'#8a9aa7'};
  if(known[code])return known[code];
  const hue=Array.from(code).reduce((n,c)=>(n*31+c.charCodeAt(0))>>>0,0)%360;
  return 'hsl('+hue+', 58%, 55%)';
}
function parseCoveragePayload(body,requestedDate){
  const fail=()=>{throw new Error('Data penjaminan tidak valid atau totalnya belum cocok.');};
  const number=value=>Number.isSafeInteger(value)&&value>=0&&value<=1e12;
  const code=value=>typeof value==='string'&&/^(?:-?\d{1,10}|unmapped)$/.test(value);
  const label=value=>typeof value==='string'&&value.trim().length>0&&value.length<=500;
  if(body?.basis!=='pendaftaran_poli_kunjungan_lain'||!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(body?.date||'')||requestedDate&&body.date!==requestedDate||!Array.isArray(body.services)||body.services.length!==4)fail();
  const found=new Set(),payers=new Map(),services=[];
  for(const key of coverageKeys){
    const service=body.services.find(s=>s?.key===key);
    if(!service||found.has(service.key)||!label(service.label)||!number(service.total)||!Array.isArray(service.rows)||service.rows.length>200)fail();
    found.add(key);const codes=new Set();
    const rows=service.rows.map(row=>{
      if(!code(row?.kode)||!label(row?.label)||!number(row?.value)||codes.has(row.kode))fail();
      codes.add(row.kode);
      if(payers.has(row.kode)&&payers.get(row.kode)!==row.label)fail();
      payers.set(row.kode,row.label);
      return {kode:row.kode,label:row.label,value:row.value};
    });
    if(tally(rows.map(row=>row.value))!==service.total||body.totals?.[key]!==service.total||body.validation?.[key]?.baseline!==service.total||body.validation[key].grouped!==service.total||body.validation[key].selisih!==0)fail();
    services.push({key,label:service.label,total:service.total,rows});
  }
  const entries=[...payers].sort((a,b)=>a[0]===b[0]?0:a[0]==='unmapped'?1:b[0]==='unmapped'?-1:Number(a[0])-Number(b[0]));
  const matrix=entries.map(([kode,label])=>({kode,label,values:Object.fromEntries(services.map(s=>[s.key,s.rows.find(row=>row.kode===kode)?.value||0]))}));
  if(!Array.isArray(body.matrix)||body.matrix.length!==matrix.length)fail();
  const matrixCodes=new Set();
  for(const row of matrix){
    const source=body.matrix.find(item=>item.kode===row.kode);
    if(!source||matrixCodes.has(source.kode)||source.label!==row.label||coverageKeys.some(key=>source.values?.[key]!==row.values[key]))fail();
    matrixCodes.add(source.kode);
  }
  const totals=Object.fromEntries(services.map(s=>[s.key,s.total]));
  const coverage={date:body.date,...(body.start_date?{start_date:body.start_date,end_date:body.end_date}:{}),basis:body.basis,services,matrix,totals,validation:body.validation};
  return {coverage,rows:matrix.map(row=>[row.label,tally(Object.values(row.values))])};
}
function coverageStatus(item,result){
  const message=result.error||(!result.coverage?(result.loading?'Memuat data...':'Respons penjaminan belum berisi data empat layanan.'):'');
  const retry=result.error||!result.loading&&!result.coverage?action('Coba lagi','retry-api',null,'btn api-retry','data-key="'+escapeHtml(item.key)+'"'):'';
  return message?'<div class="api-status"><p class="scope widget-message" role="status">'+escapeHtml(message)+'</p>'+retry+'</div>':'';
}
function coveragePanel(item){
  const result=endpointRows(item),data=result.coverage,status=coverageStatus(item,result);
  if(item.coverageService==='matrix'){
    const head=phead(escapeHtml(item.label),'shield','<span class="tag">Pendaftaran / kunjungan</span>');
    if(!data)return '<article class="card matrix">'+head+status+'</article>';
    const rows=data.matrix.filter(row=>tally(Object.values(row.values))>0);
    const body=rows.length?rows.map(row=>'<tr data-payer-key="'+escapeHtml(row.kode)+'"><td><span class="inline"><i class="swatch" style="background:'+payerApiColor(row.kode)+'"></i>'+escapeHtml(row.label)+'</span></td>'+coverageKeys.map(key=>'<td class="r">'+num(row.values[key])+'</td>').join('')+'</tr>').join(''):'<tr><td colspan="5" class="coverage-empty">Belum ada kunjungan pada periode ini.</td></tr>';
    return '<article class="card matrix">'+head+status+'<div class="tablebox"><table class="table"><thead><tr><th>Penjamin</th>'+coverageKeys.map(key=>'<th class="r">'+coverageLabels[key]+'</th>').join('')+'</tr></thead><tbody>'+body+'</tbody><tfoot><tr><td>Total per layanan</td>'+coverageKeys.map(key=>'<td class="r">'+num(data.totals[key])+'</td>').join('')+'</tr></tfoot></table></div></article>';
  }
  const service=data?.services.find(s=>s.key===item.coverageService),tone=validColor(item.color)?item.color:coverageTones[item.coverageService]||'#08766d';
  const head=phead(escapeHtml(item.label),'pie');
  if(!service)return '<article class="card cov" style="--t:'+tone+'">'+head+status+'</article>';
  const rows=service.rows.filter(row=>row.value>0);
  const legend=rows.map(row=>'<div class="cov-line" data-payer-key="'+escapeHtml(row.kode)+'"><i class="swatch" style="background:'+payerApiColor(row.kode)+'"></i><span>'+escapeHtml(row.label)+'</span><b>'+num(row.value)+'</b><em>'+percent(row.value,service.total)+'</em></div>').join('');
  const chart=ringCC(rows.map(row=>row.value),escapeHtml(item.label),rows.map(row=>payerApiColor(row.kode)),rows.map(row=>row.label),item.coverageService==='poli'?'Total pendaftaran':'Total kunjungan');
  return '<article class="card cov" style="--t:'+tone+'">'+head+'<p class="scope">'+(item.coverageService==='poli'?'Pendaftaran poli tujuan awal':'Kunjungan masuk')+' '+monitorLabel()+'</p>'+status+'<div class="cov-main">'+chart+'<div class="cov-leg">'+(legend||'<p class="coverage-empty">Belum ada kunjungan pada periode ini.</p>')+'</div></div></article>';
}
function coverageDialog(item){
  const options=item?.key==='matrix'?{matrix:'Tabel perbandingan'}:{...coverageLabels,...(!item?{matrix:'Tabel perbandingan'}:{})};
  const selected=item?.coverageService||'igd_mne';
  const choices=Object.entries(options).map(([key,label])=>'<option value="'+key+'"'+(selected===key?' selected':'')+'>'+label+'</option>').join('');
  showDialog(item?'Edit Penjaminan':'Tambah Penjaminan','<label class="dialog-label" for="coverage-label">Judul panel</label><input id="coverage-label" name="label" maxlength="80" value="'+escapeHtml(item?.label||'')+'" placeholder="Gunakan nama layanan">'+
    '<label class="dialog-label" for="coverage-service">Layanan</label><select id="coverage-service" name="service">'+choices+'</select>'+
    '<label class="dialog-label" for="coverage-endpoint">URL API Penjaminan</label><input id="coverage-endpoint" name="endpoint" value="'+escapeHtml(item?.endpoint||inferredCoverageEndpoint(state.draft||state.panels))+'" required>'+
    '<label class="dialog-label" for="coverage-width">Ukuran</label><select id="coverage-width" name="width">'+['compact','wide','full'].map((key,i)=>'<option value="'+key+'"'+((item?.width||'compact')===key?' selected':'')+'>'+['Normal','Lebar','Selebar halaman'][i]+'</option>').join('')+'</select>'+
    '<p class="dialog-hint">Empat layanan dan tabel memakai respons yang sama. Nama penjamin mengikuti database.</p><p id="coverage-error" class="login-error" role="alert"></p><footer>'+action('Batal','close',null)+'<button class="primary" value="coverage"'+(item?' data-edit="'+escapeHtml(item.key)+'"':'')+'>'+(item?'Terapkan':'Tambah')+'</button></footer>');
}
