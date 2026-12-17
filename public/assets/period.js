function monitorRange(){
  const today=todayKey(),mode=state.monitorPreset||'today';
  if(mode==='week'){const [from]=rangeFor('week',today);return {start:dateKey(from),end:today};}
  if(mode==='month')return {start:today.slice(0,8)+'01',end:today};
  const end=state.monitorDate||today;
  return {start:state.monitorStart||end,end};
}
function monitorIsToday(){const r=monitorRange();return r.start===r.end&&r.end===todayKey();}
function monitorIsRange(){const r=monitorRange();return r.start!==r.end;}
function monitorControls(){
  const r=monitorRange(),custom=!!state.periodEditing;
  const mode=custom?'custom':state.monitorPreset||'today';
  const options={today:'Hari ini',week:'Minggu ini',month:'Bulan ini',custom:'Rentang tanggal'};
  const short=date=>fmtDate(new Date(date+'T00:00:00Z'),{day:'2-digit',month:'short',year:'numeric'});
  const summary=r.start===r.end?short(r.end):short(r.start)+' – '+short(r.end);
  return '<form id="period-form" data-today="'+todayKey()+'" class="monitor-period"><div class="period-bar"><div class="period-choice"><label class="sr-only" for="monitor-preset">Periode dashboard</label><select id="monitor-preset" aria-label="Periode dashboard">'+Object.entries(options).map(([key,label])=>'<option value="'+key+'"'+(mode===key?' selected':'')+'>'+label+'</option>').join('')+'</select>'+ico('expand',true)+'</div>'+
    '<button class="period-summary" type="button" data-action="period-edit" aria-label="Ubah rentang tanggal" aria-expanded="'+custom+'">'+ico('calendar',true)+'<span class="period-caption">'+escapeHtml(summary)+'</span></button></div>'+
    (custom?'<div class="period-popover" role="group" aria-label="Pilih rentang tanggal"><header><div><strong>Rentang tanggal</strong><p>Tampilkan total kunjungan pada periode pilihan.</p></div><button type="button" data-action="period-close" class="period-close" aria-label="Tutup pilihan tanggal">×</button></header><div class="period-fields"><label for="period-start">Tanggal mulai<input id="period-start" type="date" name="start_date" min="2000-01-01" max="'+todayKey()+'" value="'+r.start+'" required></label><label for="period-end">Tanggal selesai<input id="period-end" type="date" name="end_date" min="2000-01-01" max="'+todayKey()+'" value="'+r.end+'" required></label></div><p id="period-error" class="login-error" role="alert"></p><footer><span>Kedua tanggal termasuk</span><button class="primary" type="submit">Terapkan</button></footer></div>':'')+'</form>';
}
function chooseMonitorPreset(mode){
  if(mode==='custom'){state.periodEditing=true;render();return;}
  if(!['today','week','month'].includes(mode))return;
  state.monitorPreset=mode;state.monitorDate=null;state.monitorStart=null;state.periodEditing=false;render();
}
function applyMonitorRange(from,to){
  const valid=value=>/^\d{4}-\d{2}-\d{2}$/.test(value)&&!isNaN(+new Date(value+'T00:00:00Z'))&&dateKey(new Date(value+'T00:00:00Z'))===value;
  if(!valid(from)||!valid(to)||from<'2000-01-01'||to>todayKey()||from>to)throw new Error('Pilih tanggal awal dan akhir yang valid. Akhir tidak boleh sebelum awal atau melebihi hari ini.');
  state.monitorPreset='custom';state.monitorStart=from;state.monitorDate=to;state.periodEditing=false;render();
}
function assertApiPeriod(body,raw){
  const url=new URL(raw,location.href),from=url.searchParams.get('start_date'),to=url.searchParams.get('end_date');
  if(url.pathname.endsWith('/api/kunjungan-poli')&&body?.basis!=='pendaftaran_tujuan_awal')throw new Error('Pasang backend v10: Rawat Jalan harus memakai pendaftaran dan tujuan_pasien.');
  if(from&&(body?.start_date!==from||body?.end_date!==to||body?.date!==to))throw new Error('API belum mendukung rentang tanggal ini. Pasang backend v9 agar angka sesuai periode.');
}
