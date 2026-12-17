const operationDefinitions={
 pelayanan:[['krs','KRS dari IGD','Keluar rumah sakit tanpa rawat inap'],['mrs','MRS / masuk rawat inap','Masuk ranap pertama per pendaftaran'],['igd','Masih di IGD','Kondisi pasien IGD saat ini'],['stagnan','Stagnan aktif','Menunggu ranap lebih dari 360 menit sejak SPRI'],['bed','Bed & Reservasi Rawat Inap','Posisi bed akhir periode dan frekuensi reservasi ruangan, kamar, bed'],['spri','SPRI & Stagnan IGD','Antrean SPRI dan batas waktu menunggu'],['rujukan','Rujukan Keluar per Tujuan','Seluruh layanan: asal, RS tujuan, dan poli/ruangan tujuan']],
 pendapatan:[['umum','Pembayaran pasien umum','Nominal pembayaran yang diterima kasir'],['iur','Iur naik kelas terverifikasi','Pembayaran yang cocok dengan perhitungan selisih kelas SIMGOS'],['total','Total dua komponen','Pembayaran umum dan iur naik kelas terverifikasi'],['harian','Penerimaan per Hari','Jumlah transaksi dan nominal harian'],['tren','Tren Penerimaan','Grafik penerimaan menurut tanggal pembayaran'],['komposisi','Komposisi Penerimaan','Proporsi pembayaran umum dan iur naik kelas terverifikasi']]
};
const operationConfigKey='dashboardsibar:operational-panels:v1';
let operationRenderingPage='pelayanan',operationReportScope='global',operationReportSignedKey=null;
try{const saved=sessionStorage.getItem('dashboardsibar:report-scope');if(['global',...operationalPages].includes(saved))operationReportScope=saved;}catch{}
const operationReportCache=new Map();
const operationPageLabel=key=>({kunjungan:'Kunjungan',penjaminan:'Penjaminan',pelayanan:'Pelayanan & Bed',pendapatan:'Pendapatan',global:'Kunjungan & Penjaminan'}[key]||key);
const operationDate=value=>fmtDate(new Date(value+'T00:00:00Z'),{day:'2-digit',month:'short',year:'numeric'});
function operationSettings(page){
 let stored;try{stored=JSON.parse(localStorage.getItem(operationConfigKey)||'{}');}catch{stored={};}
 return operationDefinitions[page].map(([key,label,description])=>{
  const old=Array.isArray(stored?.[page])?stored[page].find(p=>p&&p.key===key):undefined;
  return {key,label:typeof old?.label==='string'&&old.label.trim()?((key==='rujukan'&&['Rujukan Keluar IGD','Rujukan Keluar RS'].includes(old.label)||key==='bed'&&old.label==='Ketersediaan Bed Rawat Inap'||key==='iur'&&['Iur naik kelas','Pembayaran pasien BPJS naik kelas'].includes(old.label))?label:old.label.slice(0,80)):label,active:old?.active!==false,description};
 });
}
function saveOperationSetting(page,key,patch){
 if(!operationalPages.includes(page))return;
 let all;try{all=JSON.parse(localStorage.getItem(operationConfigKey)||'{}');}catch{all={};}
 if(!all||typeof all!=='object'||Array.isArray(all))all={};
 all[page]=operationSettings(page).map(p=>p.key===key?{...p,...patch}:p);
 localStorage.setItem(operationConfigKey,JSON.stringify(all));
}
function operationConfiguredMetric(key,label,value,caption,color='teal',money=false){const p=operationSettings(operationRenderingPage).find(p=>p.key===key);return p?.active?operationMetric(p.label,value,caption,color,money,['igd','stagnan'].includes(key)?'Saat ini':'Periode pilihan'):'';}
function operationConfiguredCard(key,label,...args){const p=operationSettings(operationRenderingPage).find(p=>p.key===key);return p?.active?operationCard(p.label,...args):'';}
function operationMasterView(){
 const page=state.masterTab,panels=operationSettings(page);
 const tabs=[...monitorPages,...operationalPages].map(key=>action(operationPageLabel(key),'master-tab',null,key===page?'active':'','data-key="'+key+'"')).join('');
 const cards=panels.filter(p=>p.active).map(p=>'<article class="operation-setting-card"><div class="operation-setting-head"><span>'+ico(['bed','spri'].includes(p.key)?'bed':'chart',true)+'</span>'+action('Hapus','op-hide',null,'btn','data-key="'+p.key+'"')+'</div><label>Judul panel<input class="operation-setting-label" data-key="'+p.key+'" maxlength="80" value="'+escapeHtml(p.label)+'" aria-label="Judul '+escapeHtml(p.label)+'"></label><p>'+escapeHtml(p.description)+'</p><span class="tag">Aktif di dashboard</span></article>').join('');
 return bodyInternal('master','<div class="master-v3 operation-admin"><div class="in-head"><div><h1>Master Panel</h1><p>Atur panel '+escapeHtml(operationPageLabel(page))+'. Perubahan disimpan otomatis.</p></div><div class="in-actions">'+action('Pulihkan bawaan','op-reset',null,'btn')+action('+ Tambah Container','op-add',null,'primary',panels.every(p=>p.active)?'disabled':'')+'</div></div><div class="mbar"><div class="seg">'+tabs+'</div><b>'+panels.filter(p=>p.active).length+' dari '+panels.length+' panel aktif</b></div><div class="operation-settings-grid">'+(cards||'<p class="operation-state">Semua panel disembunyikan. Tambahkan container untuk menampilkannya kembali.</p>')+'</div></div>');
}
function operationReportTabs(){return '<nav class="operation-report-tabs seg" aria-label="Jenis laporan">'+['global',...operationalPages].map(key=>action(operationPageLabel(key),'op-report-tab',null,operationReportScope===key?'active':'','data-key="'+key+'" aria-pressed="'+(operationReportScope===key)+'"')).join('')+'</nav>';}
function operationReportPeriod(){const [a,b]=rangeFor(state.reportMode,state.reportDate);return {start:dateKey(a),end:dateKey(b)>todayKey()?todayKey():dateKey(b)};}
function operationReportKey(){const p=operationReportPeriod();return operationReportScope+':'+p.start+':'+p.end;}
function operationReportModel(){
 const period=operationReportPeriod(),entry=operationReportCache.get(operationReportKey()),payload=entry?.payload;
 const model={title:'Laporan '+operationPageLabel(operationReportScope),label:operationDate(period.start)+' - '+operationDate(period.end),period,sections:[],ready:false,error:entry?.error,payload};
 if(!payload)return model;
 const s=payload.sections,ok=key=>s[key]?.status==='ready',get=(key,field)=>ok(key)?num(s[key].data[field]):'—';
 model.ready=Object.values(s).some(x=>x.status==='ready');model.stamp=payload.generated_at;
 const add=(title,headers,rows,note='')=>model.sections.push({title,headers,rows,note});
 if(operationReportScope==='pendapatan'){
  if(!ok('penerimaan')){add('Penerimaan',['Komponen','Status'],[['Penerimaan kasir','Belum tersedia']]);return model;}
  const d=s.penerimaan.data,up=d.naik_kelas_status!=='mapping_required';
  model.partial=!up;
  const note=!up?'Komponen pembayaran belum tersedia. Tanda — bukan Rp0.':'Iur naik kelas: pembayaran kasir yang direkonsiliasi dengan dasar tagihan SIMGOS dikurangi jaminan, diskon dan subsidi. Pembayaran campuran, cicilan belum lunas, atau nominal yang tidak cocok dipisahkan untuk verifikasi dan tidak dimasukkan ke total.';
  add('Ringkasan Penerimaan',['Komponen','Nominal'],[['Pembayaran pasien umum',operationRupiah(d.umum)],['Iur naik kelas terverifikasi',up?operationRupiah(d.naik_kelas):'—'],['Total dua komponen',up?operationRupiah(Number(d.umum)+Number(d.naik_kelas)):'—']],note);
  add('Penerimaan per Hari',['Tanggal','Jumlah transaksi pembayaran','Nominal pembayaran umum','Iur naik kelas dibayar','Total dua komponen'],d.rows.map(r=>[operationDate(r.tanggal),num(r.transaksi),operationRupiah(r.umum),up?operationRupiah(r.naik_kelas):'—',up?operationRupiah(Number(r.umum)+Number(r.naik_kelas)):'—']).concat([['Total periode',num(d.transaksi),operationRupiah(d.umum),up?operationRupiah(d.naik_kelas):'—',up?operationRupiah(Number(d.umum)+Number(d.naik_kelas)):'—']]),'Jumlah transaksi mencakup kedua kelompok pembayaran, bukan pasien unik.');

  if(Number(d.transaksi_perlu_verifikasi)>0)add('Pembayaran Belum Terverifikasi sebagai Iur',['Tanggal','Transaksi','Nominal'],d.rows.filter(r=>Number(r.transaksi_perlu_verifikasi)>0).map(r=>[operationDate(r.tanggal),num(r.transaksi_perlu_verifikasi),operationRupiah(r.perlu_verifikasi)]),'Belum dimasukkan ke iur dan total dua komponen. Pembayaran ini masih memerlukan pemisahan atau rekonsiliasi.');
  if(d.rincian?.status==='ready'){
   add('Rincian Kelas BPJS Naik Kelas',['Tanggal','Hak kelas','Kelas tujuan','Tingkat','Tagihan','Pembayaran'],d.rincian.rows.flatMap(day=>day.kelas.map(k=>[operationDate(day.tanggal),k.asal,k.tujuan,k.tingkat===null?'-':num(k.tingkat),num(k.jumlah_tagihan),operationRupiah(k.pembayaran)])),'Hak kelas dari penjamin pendaftaran; kelas tujuan dari tagihan. Jumlah tingkat hanya untuk urutan Kelas III, II, I, VIP, VVIP.');
   add('Perhitungan Iur Naik Kelas',['Tanggal / kelas','Komponen','Nominal'],d.rincian.rows.flatMap(day=>day.kelas.flatMap(k=>[['Dasar tagihan','dasar_tagihan'],['Jaminan','jaminan'],['Diskon','diskon'],['Subsidi','subsidi'],['Selisih dibulatkan','selisih_tagihan'],['Iur diterima pada tanggal ini','pembayaran']].map(([label,key])=>[operationDate(day.tanggal)+' / '+k.asal+' ke '+k.tujuan,label,operationRupiah(k[key])]))),'Rekonsiliasi nominal menurut kondisi tagihan sekarang. Nilai kewajiban bisa tampil kembali sebagai konteks jika ada pembayaran tagihan yang sama pada beberapa tanggal; jangan menjumlahkan kembali kewajiban antarhari.');
   add('Tindakan Terbesar pada Tagihan BPJS Naik Kelas',['Tanggal','Tindakan','Tagihan','Nilai rincian'],d.rincian.rows.flatMap(day=>day.tindakan.map(t=>[operationDate(day.tanggal),t.nama,num(t.jumlah_tagihan),operationRupiah(t.nilai)])),'Maksimal lima tindakan terbesar per hari pada tagihan yang menerima pembayaran. Nilai tarif × jumlah sebelum diskon, bukan alokasi penerimaan pasien. Tagihan yang dibayar lagi pada hari lain dapat muncul lagi sebagai konteks. Tidak dijumlahkan ke total penerimaan.');
  }else{add('Rincian Kelas dan Tindakan',['Keterangan'],[[d.rincian?.message||'Rincian belum dapat dimuat.']], 'Nominal penerimaan kasir tetap mengikuti ringkasan.');}
 }else{
  add('Alur Pasien pada Periode Pilihan',['Indikator','Jumlah'],[['KRS IGD tanpa rawat inap',get('krs','krs_igd_non_ranap')],['MRS pertama per pendaftaran',get('alur','mrs')],['Rujukan keluar seluruh layanan',get('rujukan','total')]]);
  add('Kondisi Saat Ini',['Indikator','Jumlah'],[['Masih di IGD',get('igd','masih_di_igd')],['SPRI menunggu ranap',get('spri','spri_aktif')],['Stagnan aktif >360 menit',get('spri','stagnan_aktif')],['Menunggu sampai 360 menit',get('spri','menunggu_sampai_6jam')]],'Snapshot '+payload.live_snapshot_at+' WIB. Angka ini kondisi sekarang, bukan riwayat pada periode pilihan. Stagnan: lebih dari 360 menit sejak SPRI dan belum masuk ranap.');
  add('Posisi Bed Akhir Periode',['Ruangan','Kelas','Kosong','Dipesan','Terisi','Lainnya','Total'],payload.bed_period?.status==='ready'&&ok('bed')?s.bed.data.rows.map(r=>[r.ruangan,r.kelas_label,num(r.kosong),num(r.dipesan),num(r.terisi),num(r.lainnya),num(r.total)]):[['Riwayat akhir periode belum tersedia','-','-','-','-','-','-']],payload.bed_period?.status==='ready'?'Posisi akhir periode sementara: '+payload.bed_period.as_of+' WIB.':payload.bed_period?.message||'Riwayat status bed pada tanggal lampau belum tersedia.');
  for(const [level,label] of [['ruangan','Ruangan'],['kamar','Kamar'],['bed','Bed']])add('Frekuensi Reservasi per '+label,[label,'Permintaan'],ok('reservasi')?s.reservasi.data[level].map(r=>[r.label,num(r.jumlah)]):[['Belum tersedia','-']],'Jumlah dokumen reservasi yang dibuat pada periode pilihan, termasuk permintaan yang kemudian tidak dilanjutkan. Tidak memakai status bed saat ini.');
  add('Rujukan Keluar per Tujuan',['Asal','RS tujuan','Poli / ruangan tujuan','Jumlah'],ok('rujukan')?s.rujukan.data.rows.map(r=>[r.asal,r.tujuan,r.tujuan_ruangan,num(r.jumlah)]):[['Belum tersedia','—','—','—']],'Seluruh layanan berdasarkan tanggal dokumen rujuk keluar aktif. Dihitung per kunjungan dan tujuan; bukan pasien unik sepanjang periode.');
 }
 model.signKey=operationReportKey()+':'+JSON.stringify(payload);return model;
}
function operationReportSections(model){return model.sections.map(s=>'<section class="operation-report-section"><h2>'+escapeHtml(s.title)+'</h2>'+(s.note?'<p class="operation-report-note">'+escapeHtml(s.note)+'</p>':'')+operationTable(s.headers,s.rows.at(-1)?.[0]==='Total periode'?s.rows.slice(0,-1):s.rows,s.rows.at(-1)?.[0]==='Total periode'?s.rows.at(-1):null)+'</section>').join('');}
function operationReportsView(){
 const model=operationReportModel(),signed=state.role==='direktur'&&operationReportSignedKey===model.signKey;
 const filters=Object.entries(periodLabels).map(([key,label])=>action(label,'report-mode',null,state.reportMode===key?'active':'','data-key="'+key+'"')).join('');
 const content=model.payload?operationReportSections(model):'<div class="operation-state"><h2>'+(model.error?'Data belum tersedia':'Memuat laporan…')+'</h2><p>'+escapeHtml(model.error||'Mengambil data SIMRS sesuai periode laporan.')+'</p>'+action('Coba lagi','op-report-retry',null)+'</div>';
 const preview='<aside class="operation-report-preview"><h2>Pratinjau Laporan</h2><p>A4 portrait · Data yang sama dengan tabel laporan</p><div class="operation-paper"><div class="operation-paper-head">'+logo()+'<b>RSUD Sidoarjo Barat</b></div><h3>'+escapeHtml(model.title)+'</h3><p>'+escapeHtml(model.label)+'</p>'+(model.payload?operationReportSections(model):'<p>Menunggu data laporan.</p>')+'<div class="operation-signature"><b>Direktur RSUD Sidoarjo Barat</b><div>'+(signed?'$qrcode':'')+'</div>'+(signed?'<span class="operation-sign-number">$nomor</span>':'')+'<b>'+escapeHtml(directorName)+'</b></div></div>'+(state.role==='direktur'?action(signed?'Batalkan penanda':'Siapkan penanda eBuddy','op-report-sign','check','btn',model.ready?'':'disabled'):'')+'</aside>';
 return bodyInternal('laporan','<div class="report-v3 live-report operation-reports">'+operationReportTabs()+'<div class="in-head"><div><h1>'+escapeHtml(model.title)+'</h1><p>Rekap dari sumber data menu '+escapeHtml(operationPageLabel(operationReportScope))+'.</p></div>'+action('Unduh PDF','op-report-pdf','download','primary',model.ready?'':'disabled')+'</div><div class="gfilter card report-filter"><div class="seg">'+filters+'</div><label class="date-filter">'+ico('calendar',true)+'<span>'+escapeHtml(model.label)+'</span><input id="report-date" aria-label="Tanggal acuan laporan" type="date" min="2000-01-01" max="'+todayKey()+'" value="'+state.reportDate+'"></label>'+action('Perbarui','op-report-retry','timer','btn')+'</div><p class="operation-report-note">'+(model.payload?'Data SIMRS · Diperbarui '+escapeHtml(model.stamp)+' WIB':'')+'</p><div class="operation-report-layout"><div>'+content+'</div>'+preview+'</div></div>');
}
async function refreshOperationReport(force=false){
 if(route()!=='laporan'||!operationalPages.includes(operationReportScope))return;
 const key=operationReportKey(),scope=operationReportScope,period=operationReportPeriod(),old=operationReportCache.get(key);
 if(old?.pending||!force&&old?.loadedAt&&Date.now()-old.loadedAt<30000)return;
 operationReportCache.set(key,{...old,pending:true});
 try{
  const url=new URL(dashboardApiUrl(scope==='pendapatan'?'pendapatan':'pelayanan-bed'));url.searchParams.set('start_date',period.start);url.searchParams.set('end_date',period.end);
  const response=await fetch(url.href,{headers:{Accept:'application/json'},cache:'no-store',signal:AbortSignal.timeout(20000)});
  if(!response.ok)throw new Error('Laporan belum dapat dimuat (HTTP '+response.status+').');
  const payload=validateOperationalPayload(await response.json(),scope,period);
  operationReportCache.set(key,{payload,loadedAt:Date.now()});
 }catch(e){operationReportCache.set(key,{error:e.name==='TimeoutError'?'Permintaan laporan melewati batas waktu.':e.message,loadedAt:Date.now()});}
 if(operationReportCache.size>20)for(const k of operationReportCache.keys()){if(k!==key)operationReportCache.delete(k);if(operationReportCache.size<=20)break;}
 if(route()==='laporan'&&operationReportKey()===key)render();
}
async function saveOperationReport(model,signed){
 if(!model.ready)throw new Error('Data laporan belum tersedia.');
 const {PDFDocument,StandardFonts,PageSizes,rgb}=window.PDFLib;
 const pdf=await PDFDocument.create(),font=await pdf.embedFont(StandardFonts.Helvetica),bold=await pdf.embedFont(StandardFonts.HelveticaBold);
 pdf.setTitle(model.title+' - RSUD Sidoarjo Barat');
 const ink=rgb(.14,.24,.29),line=rgb(.8,.85,.87),wash=rgb(.94,.97,.97);
 const safe=value=>Array.from(String(value)).map(c=>{try{font.encodeText(c);return c;}catch{return '?';}}).join('');
 const write=(text,x,y,size=8,face=font)=>page.drawText(safe(text),{x,y,size,font:face,color:ink});
 const wrap=(text,width,size=8)=>{let current='';const lines=[];for(const c of safe(text)){if(c==='\n'||current&&font.widthOfTextAtSize(current+c,size)>width){lines.push(current);current=c==='\n'?'':c;}else current+=c;}lines.push(current);return lines;};
 const logos=await Promise.all(['pemkab.png','rsud.png'].map(name=>pdf.embedPng(reportLogos[name])));
 let page,y;
 const newPage=()=>{page=pdf.addPage(PageSizes.A4);y=786;logos.forEach((im,i)=>page.drawImage(im,{x:i?509:42,y:753,...im.scaleToFit(42,42)}));write('PEMERINTAH KABUPATEN SIDOARJO',112,y,9,bold);write('RSUD SIDOARJO BARAT',112,y-16,13,bold);write(model.title,42,726,13,bold);write(model.label+' - Data SIMRS',42,708,9);y=680;};
 newPage();
 for(const section of model.sections){
  const n=section.headers.length,widths=n===7?[135,101,55,55,55,55,55]:n===6?[80,90,100,45,56,140]:n===5?[85,90,116,110,110]:n===4?(section.title.startsWith('Tindakan Terbesar')?[85,240,56,130]:[130,170,151,60]):n===3?[180,91,240]:n===2?[390,121]:Array(n).fill(511/n);
  const heading=()=>{write(section.title,42,y,10,bold);y-=17;if(section.note){for(const note of wrap(section.note,511,8)){write(note,42,y,8);y-=11;}y-=5;}const headLines=section.headers.map((v,i)=>wrap(v,widths[i]-12));const height=Math.max(...headLines.map(v=>v.length))*10+10;page.drawRectangle({x:42,y:y-height,width:511,height,color:wash});let x=42;headLines.forEach((lines,i)=>{lines.forEach((v,j)=>write(v,i>0&&!/Kelas|Ruangan|Tujuan|Nama|Periode|Asal/i.test(section.headers[i])?x+widths[i]-6-bold.widthOfTextAtSize(safe(v),8):x+6,y-12-j*10,8,bold));x+=widths[i];});y-=height+4;};
  if(y<190)newPage();heading();
  const rows=section.rows.length?section.rows:[['Tidak ada data',...section.headers.slice(1).map(()=>'-')]];
  for(const row of rows){
   const lines=row.map((v,i)=>wrap(v,widths[i]-12)),height=Math.max(...lines.map(v=>v.length))*11+9;
   if(y-height<70){newPage();heading();}
   let x=42;lines.forEach((texts,i)=>{texts.forEach((text,j)=>write(text,i>0&&!/Kelas|Ruangan|Tujuan|Nama|Periode|Asal/i.test(section.headers[i])?x+widths[i]-6-font.widthOfTextAtSize(safe(text),8):x+6,y-11-j*11));x+=widths[i];});y-=height;page.drawLine({start:{x:42,y},end:{x:553,y},thickness:.5,color:line});
  }y-=26;
 }
 if(y<145)newPage();
 write('Direktur RSUD Sidoarjo Barat',310,y-15,9,bold);
 if(signed){write('$qrcode',377,y-40,10,bold);page.drawText('$nomor',{x:377,y:y-53,size:9,font,color:rgb(1,1,1)});}
 write(directorName,310,y-80,8,bold);
 pdf.getPages().forEach((p,i)=>p.drawText('Halaman '+(i+1)+' / '+pdf.getPageCount(),{x:467,y:32,size:8,font,color:ink}));
 const bytes=await pdf.save();downloadFile(new Blob([bytes],{type:'application/pdf'}),'laporan-'+operationReportScope+'-'+model.period.start+'-'+model.period.end+'.pdf');
}
document.addEventListener('click',async event=>{
 const button=event.target.closest('button[data-action^="op-"]');if(!button)return;
 event.preventDefault();event.stopImmediatePropagation();if(!state.role)return;state.menu=false;
 const key=button.dataset.action;
 try{
  if(key==='op-report-tab'){const scope=button.dataset.key;if(!['global',...operationalPages].includes(scope))return;operationReportScope=scope;sessionStorage.setItem('dashboardsibar:report-scope',scope);render();}
  if(key==='op-hide'){saveOperationSetting(state.masterTab,button.dataset.key,{active:false});render();}
  if(key==='op-reset'){for(const [id,label] of operationDefinitions[state.masterTab])saveOperationSetting(state.masterTab,id,{label,active:true});render();toast('Panel bawaan dipulihkan.');}
  if(key==='op-add'){
   const hidden=operationSettings(state.masterTab).filter(p=>!p.active);if(!hidden.length)return;
   dialog.innerHTML='<form id="operation-add-form"><header><h2>Tambah Container</h2>'+action('×','close',null,'dialog-close')+'</header><label>Pilih panel<select name="panel">'+hidden.map(p=>'<option value="'+p.key+'">'+escapeHtml(p.label)+'</option>').join('')+'</select></label><footer><button type="submit" class="primary">Tambahkan</button></footer></form>';dialog.showModal();
  }
  if(key==='op-report-retry')await refreshOperationReport(true);
  if(key==='op-report-sign'){const model=operationReportModel();if(state.role==='direktur'&&model.ready){operationReportSignedKey=operationReportSignedKey===model.signKey?null:model.signKey;render();}}
  if(key==='op-report-pdf'){button.disabled=true;try{const model=operationReportModel();await saveOperationReport(model,state.role==='direktur'&&operationReportSignedKey===model.signKey);}finally{button.disabled=false;}}
 }catch(e){toast(e.message||'Perubahan gagal.');}
});
document.addEventListener('change',event=>{if(!event.target.matches?.('.operation-setting-label')||!state.role)return;const value=event.target.value.trim();if(!value){event.target.value=operationSettings(state.masterTab).find(p=>p.key===event.target.dataset.key)?.label||'';return;}saveOperationSetting(state.masterTab,event.target.dataset.key,{label:value.slice(0,80)});toast('Judul panel disimpan.');});
document.addEventListener('submit',event=>{if(event.target.id!=='operation-add-form')return;event.preventDefault();event.stopImmediatePropagation();if(!state.role)return;const key=new FormData(event.target).get('panel');if(!operationSettings(state.masterTab).some(p=>p.key===key))return;saveOperationSetting(state.masterTab,key,{active:true});dialog.close();render();});
window.addEventListener('storage',event=>{if(event.key===operationConfigKey)render();});
