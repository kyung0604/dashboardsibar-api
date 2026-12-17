// Additive monitoring pages; visit and payer panels keep their existing configuration.
const operationalPages=['pelayanan','pendapatan'];
const operationalCache=new Map();
let operationIsLoading=false;
function operationLoadingPayload(page,error=null){const keys=page==='pendapatan'?['penerimaan']:['alur','krs','igd','spri','bed','rujukan','reservasi'];return {sections:Object.fromEntries(keys.map(key=>[key,{status:'unavailable',message:error||'Mengambil data SIMRS…'}]))};}
const operationTime=value=>value?escapeHtml(value)+' WIB':'Belum diperbarui';
function operationalKey(page){const p=monitorRange();return page+':'+p.start+':'+p.end;}
function operationalCurrent(page){return operationalCache.get(operationalKey(page));}
function operationalHeader(page){
  const entry=operationalCurrent(page),stamp=entry?.payload?.generated_at;
  const menu=state.menu?'<div class="menu export-menu">'+(state.role?action('Master','master','settings')+action('Laporan','laporan','report')+action('Keluar','logout','login'):action('Login','login','login'))+action('Set auto interval','interval','timer')+'</div>':'';
  return '<header class="top"><a class="brand" href="#/kunjungan">'+logo()+'<div><b>RSUD Sidoarjo Barat</b><small>Dashboard</small></div></a><h1 class="headline">'+routes[page]+'</h1><div class="actions"><span class="stamp" id="operation-stamp">'+operationTime(stamp)+'</span>'+action('','menu','more','iconbtn','aria-label="Menu dashboard" aria-expanded="'+state.menu+'"')+'</div>'+menu+'</header>';
}
function operationalView(page){
  const controls=monitorControls().replace('Tampilkan total kunjungan pada periode pilihan.','Pilih periode untuk total transaksi dan alur pasien.');
  const body='<div class="toolbar">'+views(page)+controls+'</div><div id="operation-content" aria-live="polite">'+operationalContent(page)+'</div>';
  return state.role?bodyInternal(page,'<div class="watch-main signed-watch operation-main">'+body+'</div>'):'<main class="wrapcc watch-main operation-main">'+body+'</main>';
}

function operationMetric(label,value,caption,color='teal',money=false,scope=null){
  const unavailable=value===null;
  return '<article class="operation-metric '+color+(unavailable?' metric-unavailable':'')+'"><div class="metric-top"><span class="metric-symbol">'+ico(money?'report':label.includes('rawat')?'bed':'hospital',true)+'</span><span class="metric-scope">'+(unavailable?(operationIsLoading?'Memuat data':'Sumber belum terhubung'):scope||(label.includes('aktif')||label==='Masih di IGD'?'Saat ini':'Periode pilihan'))+'</span></div><p>'+escapeHtml(label)+'</p><strong>'+(unavailable?(operationIsLoading?'Memuat…':'Belum tersedia'):money?operationRupiah(value):num(value))+'</strong><small>'+escapeHtml(caption)+'</small></article>';
}
function operationRupiah(value){return new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0}).format(Number(value));}
function operationMissing(section){return '<div class="operation-missing"><span class="source-icon">'+ico('settings',true)+'</span><div><b>'+(operationIsLoading?'Memuat data…':'Sumber data belum terhubung')+'</b><p>'+escapeHtml(section?.message||'Angka akan muncul setelah pemetaan SIMRS selesai.')+'</p></div></div>';}
function operationTable(headers,rows,footer=null){
  const cls=i=>i>0&&!/Kelas|Ruangan|Tujuan|Nama|Periode|Asal/i.test(headers[i])?' class="operation-numeric"':'';
  const cells=(row,tag)=>row.map((cell,i)=>'<'+tag+cls(i)+' title="'+escapeHtml(cell)+'">'+escapeHtml(cell)+'</'+tag+'>').join('');
  return '<div class="operation-table"><table><thead><tr>'+cells(headers,'th')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+cells(row,'td')+'</tr>').join('')+'</tbody>'+(footer?'<tfoot><tr>'+cells(footer,'td')+'</tr></tfoot>':'')+'</table>'+(rows.length?'':'<p class="operation-empty">Tidak ada data pada periode ini.</p>')+'</div>';
}
function operationCard(title,body,extra=''){return '<article class="operation-card '+extra+'"><header class="operation-card-head"><h2>'+escapeHtml(title)+'</h2></header>'+body+'</article>';}
function operationUpgradeRoute(row){return row.asal+' → '+row.tujuan+(row.tingkat===null?'':' · '+num(row.tingkat)+' tingkat');}
function operationRevenueTable(data){
  const detail=data.rincian,byDate=new Map((detail?.rows||[]).map(row=>[row.tanggal,row]));
  const cell=value=>'<td class="operation-numeric">'+escapeHtml(value)+'</td>';
  const upgrade=row=>{
    const day=byDate.get(row.tanggal);
    if(detail?.status!=='ready')return operationRupiah(row.naik_kelas)+'<p class="revenue-detail-hint">'+escapeHtml(detail?.message||'Rincian kelas dan tindakan belum dapat dimuat.')+'</p>';
    if(!day?.kelas.length)return operationRupiah(row.naik_kelas)+(Number(row.transaksi_perlu_verifikasi)>0?'<p class="revenue-detail-hint">Perlu verifikasi: '+escapeHtml(operationRupiah(row.perlu_verifikasi))+'</p>':'');
    const classes=day.kelas.map(k=>'<li><b>'+escapeHtml(operationUpgradeRoute(k))+'</b><span>'+num(k.jumlah_tagihan)+' tagihan · iur diterima '+escapeHtml(operationRupiah(k.pembayaran))+'</span><span>Dasar tagihan '+escapeHtml(operationRupiah(k.dasar_tagihan))+' − jaminan '+escapeHtml(operationRupiah(k.jaminan))+' − diskon '+escapeHtml(operationRupiah(k.diskon))+' − subsidi '+escapeHtml(operationRupiah(k.subsidi))+'</span><span>Selisih tagihan setelah pembulatan: '+escapeHtml(operationRupiah(k.selisih_tagihan))+'</span></li>').join('');
    const actions=day.tindakan.length?'<ol class="revenue-action-list">'+day.tindakan.map(t=>'<li><b>'+escapeHtml(t.nama)+'</b><span>'+escapeHtml(operationRupiah(t.nilai))+' · '+num(t.jumlah_tagihan)+' tagihan</span></li>').join('')+'</ol>':'<p class="revenue-detail-hint">Tidak ada rincian tarif jenis Tindakan pada tagihan ini.</p>';
    return '<b>'+escapeHtml(operationRupiah(row.naik_kelas))+'</b><p class="revenue-route-preview">'+escapeHtml(operationUpgradeRoute(day.kelas[0]))+(day.kelas.length>1?' + '+num(day.kelas.length-1)+' jalur lainnya':'')+'</p><details class="revenue-breakdown" data-revenue-date="'+escapeHtml(row.tanggal)+'"><summary>Lihat kelas & tindakan</summary><div class="revenue-breakdown-body"><h3>Hak kelas → kelas tujuan</h3><ul class="revenue-class-list">'+classes+'</ul><h3>'+Math.min(5,day.jumlah_tindakan)+' tindakan dengan nilai terbesar</h3>'+actions+'<p class="revenue-detail-hint">Tindakan pada tagihan BPJS naik kelas yang dibayar pada tanggal ini. Nilai rincian = tarif × jumlah, sebelum diskon; bukan alokasi uang yang dibayar pasien. Tagihan yang dibayar lagi pada hari lain dapat muncul lagi sebagai konteks.</p></div></details>';
  };
  const headers=['Tanggal','Jumlah transaksi pembayaran','Nominal pembayaran umum','Iur naik kelas dibayar / rincian','Total dua komponen'];
  return '<div class="operation-table"><table><thead><tr>'+headers.map(h=>'<th>'+escapeHtml(h)+'</th>').join('')+'</tr></thead><tbody>'+data.rows.map(r=>'<tr><td>'+escapeHtml(operationDate(r.tanggal))+'</td>'+cell(num(r.transaksi))+cell(operationRupiah(r.umum))+'<td class="revenue-upgrade-cell">'+upgrade(r)+'</td>'+cell(operationRupiah(Number(r.umum)+Number(r.naik_kelas)))+'</tr>').join('')+'</tbody><tfoot><tr><td>Total periode</td>'+cell(num(data.transaksi))+cell(operationRupiah(data.umum))+cell(operationRupiah(data.naik_kelas))+cell(operationRupiah(Number(data.umum)+Number(data.naik_kelas)))+'</tr></tfoot></table>'+(data.rows.length?'':'<p class="operation-empty">Tidak ada penerimaan pada periode ini.</p>')+'</div>';
}
function operationBedCards(data){
  const rooms=new Map();
  for(const r of data.rows){
    const key=String(r.kode??r.ruangan);
    if(!rooms.has(key))rooms.set(key,{name:r.ruangan,kosong:0,dipesan:0,terisi:0,total:0,rows:[]});
    const room=rooms.get(key);for(const field of ['kosong','dipesan','terisi','total'])room[field]+=Number(r[field]);room.rows.push(r);
  }
  const stat=(label,n,cls)=>'<span class="bed-stat '+cls+'"><b>'+num(n)+'</b>'+label+'</span>';
  return '<div class="bed-overview">'+stat('Bed tersedia',data.kosong,'free')+stat('Dipesan',data.dipesan,'booked')+stat('Terisi',data.terisi,'used')+'</div><div class="bed-room-grid">'+Array.from(rooms.values()).map(room=>{
    const ratio=room.total?Math.min(100,room.terisi/room.total*100):0;
    return '<article class="bed-room '+(room.kosong?'has-bed':'full-bed')+'"><div class="bed-room-top"><h3>'+escapeHtml(room.name)+'</h3><span class="bed-count">'+num(room.kosong)+'<small>kosong</small></span></div><div class="bed-capacity"><span>'+num(room.terisi)+' terisi dari '+num(room.total)+' bed</span><span>'+num(room.dipesan)+' dipesan</span></div><div class="bed-capacity-track"><i style="width:'+ratio.toFixed(2)+'%"></i></div><div class="bed-classes">'+room.rows.map(r=>'<span title="'+escapeHtml(r.kelas_label)+': '+num(r.kosong)+' kosong, '+num(r.dipesan)+' dipesan, '+num(r.terisi)+' terisi, '+num(r.lainnya)+' lainnya dari '+num(r.total)+' bed">'+escapeHtml(r.kelas_label)+'<b>'+num(r.kosong)+'</b></span>').join('')+'</div></article>';
  }).join('')+'</div><details class="bed-detail"><summary>Lihat rincian seluruh kelas</summary>'+operationTable(['Ruangan','Kelas','Kosong','Dipesan','Terisi','Lainnya','Total'],data.rows.map(r=>[r.ruangan,r.kelas_label,num(r.kosong),num(r.dipesan),num(r.terisi),num(r.lainnya),num(r.total)]))+'</details>';
}
function operationalContent(page){
  operationRenderingPage=page;
  const entry=operationalCurrent(page);operationIsLoading=!entry?.payload&&!entry?.error;
  const payload=entry?.payload||operationLoadingPayload(page,entry?.error);
  if(!payload)return '<div class="operation-state" role="status"><h2>'+(entry?.error?'Data belum tersedia':'Memuat data…')+'</h2><p>'+escapeHtml(entry?.error||'Mengambil data SIMRS sesuai periode yang dipilih.')+'</p>'+action('Muat ulang','operation-retry','timer')+'</div>';
  const s=payload.sections,ready=key=>s[key]?.status==='ready',get=(key,field)=>ready(key)?Number(s[key].data[field]):null;
  const upgradePending=page==='pendapatan'&&ready('penerimaan')&&s.penerimaan.data.naik_kelas_status==='mapping_required';
  const missing=Object.values(s).filter(x=>x.status!=='ready').length+(upgradePending?1:0);
  const summary='<div class="operation-summary"><span class="operation-status '+(missing?'partial':'complete')+'"><i></i>'+(entry?.error?'Data belum dapat dimuat':operationIsLoading?'Memuat data SIMRS…':upgradePending?'Pembayaran umum terhubung; iur belum terpetakan':missing?'Sebagian sumber belum terhubung':'Terhubung ke SIMRS')+'</span><span class="operation-summary-caption">'+(page==='pelayanan'?'Periode: KRS, MRS, rujukan, reservasi. IGD dan SPRI: saat ini.':'Penerimaan pembayaran pasien')+'</span>'+action(entry?.pending?'Memperbarui…':'Perbarui','operation-retry','timer','btn',entry?.pending?'disabled':'')+'</div>';
  if(page==='pendapatan'){
    const d=s.penerimaan?.data,upgradeReady=ready('penerimaan')&&!upgradePending;
    const main=ready('penerimaan')?operationConfiguredCard('harian','Penerimaan per Hari',operationRevenueTable(d),'revenue-detail'):operationIsLoading?operationConfiguredCard('harian','Penerimaan per Hari','<div class="operation-loading-body">Memuat penerimaan kasir…</div>','revenue-detail'):
      '<article class="revenue-connect"><div class="revenue-illustration">'+ico('report')+'</div><span class="eyebrow">PENERIMAAN KASIR</span><h2>Data penerimaan belum tersambung</h2><p>'+escapeHtml(s.penerimaan?.message||entry?.error||'Data penerimaan belum dapat dimuat. Periksa koneksi API dan muat ulang.')+'</p><div class="revenue-source-list"><span>'+ico('report',true)+'Pembayaran pasien umum</span><span>'+ico('bed',true)+'Iur naik kelas terverifikasi</span><span>'+ico('calendar',true)+'Tanggal pembayaran kasir</span></div><small>Data belum tersedia tidak berarti penerimaan Rp0.</small></article>';
    return summary+'<section class="operation-kpis revenue-kpis">'+operationConfiguredMetric('umum','Pembayaran pasien umum',get('penerimaan','umum'),'Pembayaran diterima kasir','teal',true)+operationConfiguredMetric('iur','Iur naik kelas terverifikasi',upgradeReady?get('penerimaan','naik_kelas'):null,'Pembayaran cocok dengan selisih tanggungan pasien','purple',true)+operationConfiguredMetric('total','Total dua komponen',upgradeReady?Number(d.umum)+Number(d.naik_kelas):null,'Pembayaran umum + iur naik kelas terverifikasi','blue',true)+'</section>'+(upgradePending?'<p class="revenue-partial-note">Pembayaran umum sudah tersambung. Iur naik kelas masih perlu dipisahkan dari komponen pembayaran lain; nilai tagihan tidak dianggap sebagai pembayaran.</p>':'')+(Number(d?.transaksi_perlu_verifikasi)>0?'<p class="revenue-partial-note">'+num(d.transaksi_perlu_verifikasi)+' transaksi senilai '+escapeHtml(operationRupiah(d.perlu_verifikasi))+' masih perlu verifikasi selisih kelas; tidak dimasukkan ke iur maupun total dua komponen.</p>':'')+'<section class="revenue-layout">'+operationRevenueVisuals(ready('penerimaan')?d:null)+main+'</section><p class="operation-footnote">Jumlah transaksi bukan pasien unik. Iur hanya memuat tagihan BPJS yang seluruh pembayaran tercatatnya cocok dengan selisih tanggungan pasien setelah jaminan, diskon dan subsidi. Cicilan belum lunas atau nominal tidak cocok belum dimasukkan. Verifikasi memakai kondisi tagihan saat ini.</p>';
  }
  const spri=ready('spri')?'<div class="operation-mini"><p>SPRI ada, masih di IGD <b>'+num(get('spri','spri_aktif'))+'</b></p><p>Stagnan aktif <b>'+num(get('spri','stagnan_aktif'))+'</b></p><p>Menunggu sampai 360 menit <b>'+num(get('spri','menunggu_sampai_6jam'))+'</b></p></div>'+(get('spri','waktu_tidak_valid')?'<p class="operation-warning">Ada waktu SPRI tidak valid; dikeluarkan dari perhitungan.</p>':''):operationMissing(s.spri);
  return summary+'<section class="operation-kpis">'+operationConfiguredMetric('krs','KRS dari IGD',get('krs','krs_igd_non_ranap'),'Keluar rumah sakit tanpa rawat inap','blue')+operationConfiguredMetric('mrs','MRS / masuk rawat inap',get('alur','mrs'),'Masuk ranap pertama per pendaftaran','purple')+operationConfiguredMetric('igd','Masih di IGD',get('igd','masih_di_igd'),'Belum masuk ranap dan belum keluar IGD','teal')+operationConfiguredMetric('stagnan','Stagnan aktif',get('spri','stagnan_aktif'),'Lebih dari 360 menit sejak SPRI, belum masuk ranap','orange')+'</section><section class="operation-grid">'+operationConfiguredCard('bed','Ketersediaan Bed Rawat Inap',operationBedPanel(payload),'operation-bed')+'<div class="operation-side">'+operationConfiguredCard('spri','SPRI & Stagnan IGD','<div class="operation-panel-body">'+spri+operationSpriBar(ready('spri')?s.spri.data:null)+'<p class="definition-note">Stagnan: &gt;360 menit sejak SPRI, belum masuk ranap dan belum keluar IGD. Tepat 360 menit belum stagnan.</p></div>','operation-spri')+operationConfiguredCard('rujukan','Rujukan Keluar per Tujuan',ready('rujukan')?'<div class="referral-total"><strong>'+num(s.rujukan.data.total)+'</strong><span>rujukan tercatat<br>seluruh layanan</span></div>'+'<p class="operation-caption referral-basis">Asal → RS tujuan → poli/ruangan tujuan. Mengikuti tanggal dokumen rujukan.</p>'+operationTable(['Asal','RS tujuan','Poli / ruangan tujuan','Jumlah'],s.rujukan.data.rows.map(r=>[r.asal,r.tujuan,r.tujuan_ruangan,num(r.jumlah)])):operationMissing(s.rujukan),'operation-referrals')+'</div></section>';
}
function validateOperationalPayload(payload,page,period){
  const keys=page==='pendapatan'?['penerimaan']:['alur','krs','igd','spri','bed','rujukan','reservasi'];
  const expected=page==='pendapatan'?'penerimaan_kasir_v11_9':'operasional_v12';
  if(payload?.basis!==expected||payload.start_date!==period.start||payload.end_date!==period.end||!payload.generated_at||!payload.sections)throw new Error('Respons API tidak cocok. Pastikan backend v12 sudah dipasang dan periode sesuai.');
  const numbers=(data,fields)=>fields.every(k=>data[k]!==null&&data[k]!==undefined&&data[k]!==''&&Number.isFinite(Number(data[k])));
  const fields={alur:['mrs'],krs:['krs_igd_non_ranap'],igd:['masih_di_igd'],spri:['stagnan_aktif','spri_aktif','menunggu_sampai_6jam','waktu_tidak_valid'],bed:['kosong','dipesan','terisi'],rujukan:['total'],reservasi:['jumlah','belum_terpetakan'],penerimaan:['umum','naik_kelas','transaksi','perlu_verifikasi','transaksi_perlu_verifikasi']};
  for(const key of keys){
    const section=payload.sections[key];
    if(!section||!['ready','unavailable'].includes(section.status))throw new Error('Status sumber data tidak valid.');
    if(section.status==='unavailable')continue;
    const partialUpgrade=key==='penerimaan'&&section.data?.naik_kelas_status==='mapping_required';
    if(!section.data||partialUpgrade&&section.data.naik_kelas!==null||!numbers(section.data,partialUpgrade?fields[key].filter(f=>f!=='naik_kelas'):fields[key]))throw new Error('Nilai sumber data tidak valid.');
    if(key==='reservasi'){
      if(section.data.basis!=='reservasi_dibuat_semua_status'||!['ruangan','kamar','bed'].every(level=>Array.isArray(section.data[level])&&section.data[level].every(r=>typeof r.label==='string'&&numbers(r,['jumlah'])&&Number(r.jumlah)>=0)))throw new Error('Rincian reservasi tidak valid.');
      if(['ruangan','kamar','bed'].some(level=>section.data[level].reduce((n,r)=>n+Number(r.jumlah),0)!==Number(section.data.jumlah)))throw new Error('Total reservasi tidak cocok.');
    }
    if(['bed','rujukan','penerimaan'].includes(key)){
      if(!Array.isArray(section.data.rows))throw new Error('Rincian data tidak valid.');
      for(const row of section.data.rows){
        const nums=key==='bed'?['kosong','dipesan','terisi','lainnya','total']:key==='rujukan'?['jumlah']:['umum','naik_kelas','transaksi','perlu_verifikasi','transaksi_perlu_verifikasi'];
        if(!row||partialUpgrade&&row.naik_kelas!==null||!numbers(row,partialUpgrade?nums.filter(f=>f!=='naik_kelas'):nums))throw new Error('Rincian nilai tidak valid.');
        if(key==='rujukan'&&(!['asal','tujuan','tujuan_ruangan'].every(f=>typeof row[f]==='string')||section.data.basis!=='dokumen_rujukan_semua_layanan'))throw new Error('Pasang backend v11.6 untuk rincian asal dan tujuan rujukan.');
      }
      if(key==='penerimaan'){
        const d=section.data.rincian,dates=new Map(section.data.rows.map(r=>[r.tanggal,r]));
        const valid=d&&['ready','unavailable'].includes(d.status)&&Array.isArray(d.rows)&&(d.status!=='ready'||d.rows.every(day=>
          dates.has(day.tanggal)&&Array.isArray(day.kelas)&&Array.isArray(day.tindakan)&&day.tindakan.length<=5&&numbers(day,['jumlah_tindakan'])&&
          day.kelas.every(k=>typeof k.asal==='string'&&typeof k.tujuan==='string'&&numbers(k,['jumlah_tagihan','pembayaran','dasar_tagihan','jaminan','diskon','subsidi','selisih_tagihan'])&&(k.tingkat===null||Number.isInteger(k.tingkat)&&k.tingkat>0&&k.tingkat<=4))&&
          day.tindakan.every(t=>typeof t.nama==='string'&&numbers(t,['nilai','jumlah_tagihan']))&&
          Math.abs(day.kelas.reduce((sum,k)=>sum+Number(k.pembayaran),0)-Number(dates.get(day.tanggal).naik_kelas))<.01));
        if(!valid)section.data.rincian={status:'unavailable',rows:[],message:'Rincian kelas dan tindakan tidak valid; muat ulang atau periksa API. Nominal kasir tetap tersedia.'};
      }
    }
  }
  if(page==='pelayanan'&&(!payload.bed_period||!['ready','unavailable'].includes(payload.bed_period.status)||payload.bed_period.status==='ready'&&!payload.bed_period.as_of))throw new Error('Posisi waktu bed tidak valid.');
  return payload;
}
async function refreshOperational(force=false){
  const page=route();if(!operationalPages.includes(page))return;
  const key=operationalKey(page),existing=operationalCache.get(key);
  if(existing?.pending||!force&&existing?.loadedAt&&Date.now()-existing.loadedAt<10000)return;
  const period=monitorRange(),entry={...existing,pending:true,error:null};operationalCache.set(key,entry);
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),20000);
  try{
    const url=new URL(dashboardApiUrl(page==='pelayanan'?'pelayanan-bed':'pendapatan'));
    url.searchParams.set('start_date',period.start);url.searchParams.set('end_date',period.end);
    const response=await fetch(url.href,{signal:controller.signal,cache:'no-store',headers:{Accept:'application/json'}});
    if(!response.ok)throw new Error('API belum dapat dimuat (HTTP '+response.status+').');
    const payload=validateOperationalPayload(await response.json(),page,period);
    Object.assign(entry,{payload,loadedAt:Date.now()});
  }catch(error){entry.payload=null;entry.error=error.name==='AbortError'?'Permintaan melewati batas waktu. Coba muat ulang.':error.message;}
  finally{
    clearTimeout(timer);entry.pending=false;
    if(route()===page&&operationalKey(page)===key){
      const target=document.getElementById('operation-content');
      if(target){
        const selectors=['.bed-room-grid','.bed-position-list','.bed-reservation-list','.bed-detail .operation-table','.operation-referrals .operation-table','.operation-spri .operation-panel-body','.revenue-detail .operation-table'];
        const offsets=selectors.map(selector=>{const el=target.querySelector(selector);return [selector,el?.scrollTop||0,el?.scrollLeft||0];});
        const bedDetail=target.querySelector('details.bed-detail');if(bedDetail)operationRememberBedDetail(bedDetail.open);
        const fresh=document.createElement('div');fresh.id='operation-content';fresh.setAttribute('aria-live','polite');fresh.innerHTML=operationalContent(page);
        const openDays=new Map(Array.from(target.querySelectorAll('.revenue-breakdown[open]')).map(el=>[el.dataset.revenueDate,el.querySelector('.revenue-breakdown-body')?.scrollTop||0]));
        for(const el of fresh.querySelectorAll('.revenue-breakdown'))if(openDays.has(el.dataset.revenueDate))el.open=true;
        patchDashboardNode(target,fresh);
        for(const el of target.querySelectorAll('.revenue-breakdown[open]'))if(openDays.has(el.dataset.revenueDate)){const body=el.querySelector('.revenue-breakdown-body');if(body)body.scrollTop=openDays.get(el.dataset.revenueDate);}
        for(const [selector,top,left] of offsets){const el=target.querySelector(selector);if(el){el.scrollTop=top;el.scrollLeft=left;}}
      }
      const stamp=document.getElementById('operation-stamp');if(stamp)stamp.textContent=entry.payload?.generated_at?entry.payload.generated_at+' WIB':'Belum diperbarui';
    }
  }
}
