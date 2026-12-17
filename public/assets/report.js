
const jakarta = 'Asia/Jakarta';
const fmtDate = (date, options = {dateStyle:'long'}) => new Intl.DateTimeFormat('id-ID', {timeZone:jakarta, ...options}).format(date);
const todayKey = () => {
  const parts = new Intl.DateTimeFormat('en-CA', {timeZone:jakarta, year:'numeric', month:'2-digit', day:'2-digit'}).formatToParts(new Date());
  const get = key => parts.find(p => p.type === key).value;
  return [get('year'),get('month'),get('day')].join('-');
};
const dayMs = 86_400_000;
const dateKey = d => d.toISOString().slice(0,10);
const addDays = (date,count) => new Date(+date + count * dayMs);
const fmtRange = (start,end) => dateKey(start) === dateKey(end) ? fmtDate(start) : fmtDate(start)+' – '+fmtDate(end);
const periodLabels = {day:'Harian',week:'Mingguan',month:'Bulanan',year:'Tahunan'};
const reportUnits = [
  ['Kunjungan IGD / MNE',colors[0]],['Pendaftaran Rawat Jalan',colors[1]],
  ['Masuk Rawat Inap',colors[6]],['Hemodialisa',colors[2]]
];

function rangeFor(mode,key){
  const d = new Date(key+'T00:00:00Z');
  const year = d.getUTCFullYear(), month = d.getUTCMonth();
  if(mode === 'day') return [d,d];
  if(mode === 'week'){
    const start = addDays(d,-(d.getUTCDay()+6)%7);
    return [start,addDays(start,6)];
  }
  if(mode === 'month') return [new Date(Date.UTC(year,month,1)),new Date(Date.UTC(year,month+1,0))];
  return [new Date(Date.UTC(year,0,1)),new Date(Date.UTC(year,11,31))];
}

function dailyFactor(date){
  return 0.79 + ((Math.floor(+date/dayMs)*17)%19)/50;
}

function sumsFor(values,start,end){
  const result = values.map(()=>0);
  for(let day = start; day <= end; day = addDays(day,1)){
    const rate = dailyFactor(day);
    values.forEach((n,i)=>{ result[i] += Math.round(n*rate); });
  }
  return result;
}

function reportData(mode,key,sort){ return liveReportData(mode,key,sort); }

const headerText = [
  'PEMERINTAH KABUPATEN SIDOARJO','RUMAH SAKIT UMUM DAERAH SIDOARJO BARAT',
  'Jalan Bibis Bunder, Tambak Kemerakan, Krian, Sidoarjo',
  'Jawa Timur 61262 · Telepon (031) 8991119',
  'rsudsidoarjobarat.sidoarjokab.go.id'
];
function paperPreview(report,prepared){
  const rows = reportUnits.map(([label],i)=>[label,report.summary[i]]);
  const smallTable = (title,items) => '<table><tbody><tr><td>'+title+'</td><td>Jumlah</td></tr>'+items.map(([label,n])=>'<tr><td>'+escapeHtml(label)+'</td><td>'+num(n)+'</td></tr>').join('')+'</tbody></table>';
  const markers = prepared ? '<div class="sign-placeholders"><span>$qrcode</span><span class="eb-number">$nomor</span></div>' : '';
  return '<div class="paper"><div class="letter"><img src="'+dashboardAssetUrl('pemkab.png')+'" alt="Lambang Kabupaten Sidoarjo"><div><span>'+headerText[0]+'</span><b>'+headerText[1]+'</b>'+headerText.slice(2).map(s=>'<span>'+s+'</span>').join('')+'</div>'+logo('paper-logo')+
    '</div><h4>DASHBOARD RSUD SIDOARJO BARAT</h4><p>'+escapeHtml(report.label)+' · Data SIMRS</p>'+smallTable('Ringkasan layanan',rows)+smallTable('Poli',report.poli.slice(0,8))+
    '<div class="sign-box eb-sign"><strong>Direktur RSUD Sidoarjo Barat</strong><div class="sign-room">'+markers+'</div><strong>'+directorName+'</strong></div><div class="pfoot"><span>Data SIMRS</span><span>Pratinjau ringkas</span></div></div>';
}

function downloadFile(resource,name){
  const url = URL.createObjectURL(resource);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),2000);
}

async function saveReport(report,prepared,key){
  if(!report.ready)throw new Error('Data laporan belum tersedia.');
  const {PDFDocument,StandardFonts,rgb,PageSizes}=window.PDFLib;
  const pdf=await PDFDocument.create();pdf.setTitle('Laporan RSUD Sidoarjo Barat');
  const font=await pdf.embedFont(StandardFonts.Helvetica),bold=await pdf.embedFont(StandardFonts.HelveticaBold);
  const logos=await Promise.all(['pemkab.png','rsud.png'].map(path=>pdf.embedPng(reportLogos[path])));
  const dark=rgb(.1,.16,.2),light=rgb(.91,.95,.95),border=rgb(.73,.79,.81);
  // Helvetica supports Indonesian Latin names. Replace control/unsupported
  // glyphs before measuring so one label cannot break the whole download.
  const printable=value=>Array.from(String(value).normalize('NFC')).map(c=>{try{font.encodeText(c);return c;}catch{return '?';}}).join('');
  const write=(page,value,x,y,size=9,face=font)=>page.drawText(printable(value),{x,y,size,font:face,color:dark});
  const center=(page,value,x,y,size=9,face=font)=>{const text=printable(value);write(page,text,x-face.widthOfTextAtSize(text,size)/2,y,size,face);};
  const rule=(page,y)=>page.drawLine({start:{x:42,y},end:{x:553,y},color:border,thickness:.6});
  const wrap=(value,width,size=9,face=font)=>{
    const text=printable(typeof value==='number'?num(value):value),lines=[];let line='';
    for(const char of text){if(char==='\n'){lines.push(line);line='';continue;}if(line&&face.widthOfTextAtSize(line+char,size)>width){lines.push(line.trimEnd());line='';}line+=char;}
    lines.push(line.trimEnd());return lines;
  };
  const first=pdf.addPage(PageSizes.A4);
  for(const [asset,x] of [[logos[0],42],[logos[1],493]]){const fit=asset.scaleToFit(60,59);first.drawImage(asset,{x,y:733,...fit});}
  headerText.forEach((text,i)=>center(first,text,297.5,786-i*12,i===1?10:8,i===1?bold:font));
  rule(first,723);center(first,'LAPORAN KUNJUNGAN DAN PENJAMINAN',297.5,697,13,bold);
  center(first,report.label+' - Data SIMRS',297.5,678,9);
  function fixedTable(page,y,title,rows){
    page.drawRectangle({x:42,y:y-16,width:511,height:20,color:light});write(page,title,48,y-9,9,bold);write(page,'Jumlah',473,y-9,9,bold);y-=22;
    for(const [label,value] of rows){write(page,label,48,y-7,9);write(page,num(value),473,y-7,9);rule(page,y-13);y-=21;}return y;
  }
  let y=fixedTable(first,650,'Ringkasan layanan',reportUnits.map(([label],i)=>[label,report.summary[i]]));
  y=fixedTable(first,y-17,'Poli (cuplikan; rincian lengkap pada halaman berikutnya)',report.poli.slice(0,8));
  const signY=Math.max(73,y-105);
  first.drawRectangle({x:292,y:signY,width:261,height:85,borderColor:border,borderWidth:.7});
  center(first,'Direktur RSUD Sidoarjo Barat',422.5,signY+67,10,bold);
  if(prepared){center(first,'$qrcode',422.5,signY+43,11,bold);first.drawText('$nomor',{x:404,y:signY+28,size:10,font,color:rgb(1,1,1)});}
  center(first,directorName,422.5,signY+10,8,bold);
  let page=null,cursor=0;
  function detailPage(){page=pdf.addPage(PageSizes.A4);write(page,'Rincian kunjungan dan penjaminan',42,787,13,bold);write(page,report.label+' - Data SIMRS',42,769,9);cursor=741;}
  function table(title,headers,rows,widths){
    const drawHead=()=>{write(page,title,42,cursor,11,bold);cursor-=20;page.drawRectangle({x:42,y:cursor-22,width:511,height:28,color:light});let x=42;headers.forEach((h,i)=>{wrap(h,widths[i]-12,8,bold).forEach((text,j)=>write(page,text,x+6,cursor-5-j*9,8,bold));x+=widths[i];});cursor-=35;};
    if(!page||cursor<125)detailPage();drawHead();
    const records=rows.length?rows:[['Belum ada kunjungan pada periode ini.',...headers.slice(1).map(()=>0)]];
    for(const row of records){
      const lines=row.map((v,i)=>wrap(v,widths[i]-12,8)),height=Math.max(19,...lines.map(a=>a.length*10+8));
      if(cursor-height<65){detailPage();drawHead();}
      let x=42;lines.forEach((a,i)=>{a.forEach((text,j)=>write(page,text,x+6,cursor-8-j*10,8));x+=widths[i];});cursor-=height;rule(page,cursor+1);
    }
    cursor-=20;
  }
  table('Pendaftaran per Poli',['Poli','Jumlah'],[...report.poli,['Total',report.summary[1]]],[421,90]);
  table('Masuk Rawat Inap',['Ruang','Jumlah'],[...report.ward,['Total',report.summary[2]]],[421,90]);
  table('Penjaminan per layanan',['Penjamin','IGD / MNE','Rawat jalan','Rawat inap','Hemodialisa'],[...report.payer,['Total',...report.summary]],[187,81,81,81,81]);
  const pages=pdf.getPages();pages.forEach((p,i)=>{rule(p,45);write(p,'Data SIMRS - Rajal: pendaftaran aktif; layanan lain: kunjungan masuk',42,33,8);write(p,'Halaman '+(i+1)+' / '+pages.length,480,33,8);});
  const bytes=await pdf.save();downloadFile(new Blob([bytes],{type:'application/pdf'}),'laporan-rsud-sidoarjo-barat-'+key+'.pdf');
}

