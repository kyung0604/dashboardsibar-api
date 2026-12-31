/* Monitoring SATUSEHAT read-only view — serasi dengan gaya Pendapatan. */
const satusehatSummaryCache = new Map();
const satusehatBundlesCache = new Map();
const satusehatBundleDetailCache = new Map();
const satusehatFailuresCache = new Map();

const satusehatResources = [
  ['encounter', 'Encounter'],
  ['condition', 'Condition'],
  ['observation', 'Observation'],
  ['procedure', 'Procedure'],
  ['composition', 'Composition'],
  ['medication', 'Medication'],
  ['medication_request', 'Medication Request'],
  ['medication_dispanse', 'Medication Dispense'],
  ['service_request', 'Service Request'],
  ['specimen', 'Specimen'],
  ['diagnostic_report', 'Diagnostic Report'],
  ['allergy_intolerance', 'Allergy Intolerance'],
  ['patient', 'Patient'],
  ['practitioner', 'Practitioner'],
];

const satusehatState = {
  subTab: 'bundles', // 'bundles' | 'failures'
  bundleQ: '',
  bundleStatus: 'semua',
  bundlePage: 1,
  selectedNopen: null,
  failureResource: 'encounter',
  failureStatus: 'gagal',
  failureQ: '',
  failurePage: 1,
  exportingCsv: false,
  lastPeriodKey: null,
};

function satusehatPeriodKey() {
  const r = monitorRange();
  return r.start + ':' + r.end;
}

function satusehatBundlesKey() {
  return [
    satusehatPeriodKey(),
    satusehatState.bundleQ,
    satusehatState.bundleStatus,
    satusehatState.bundlePage,
  ].join('|');
}

function satusehatFailuresKey() {
  return [
    satusehatPeriodKey(),
    satusehatState.failureResource,
    satusehatState.failureStatus,
    satusehatState.failureQ,
    satusehatState.failurePage,
  ].join('|');
}

function satusehatHeader(page) {
  const entry = satusehatSummaryCache.get(satusehatPeriodKey());
  const stamp = entry?.payload?.generated_at;
  const menu = state.menu
    ? '<div class="menu export-menu">' +
      (state.role
        ? action('Master', 'master', 'settings') +
          action('Laporan', 'laporan', 'report') +
          action('Keluar', 'logout', 'login')
        : action('Login', 'login', 'login')) +
      action('Set auto interval', 'interval', 'timer') +
      '</div>'
    : '';

  return (
    '<header class="top"><a class="brand" href="#/kunjungan">' +
    logo() +
    '<div><b>RSUD Sidoarjo Barat</b><small>Dashboard</small></div></a><h1 class="headline">' +
    routes[page] +
    '</h1><div class="actions"><span class="stamp" id="satusehat-stamp">' +
    operationTime(stamp) +
    '</span>' +
    action('', 'menu', 'more', 'iconbtn', 'aria-label="Menu dashboard" aria-expanded="' + state.menu + '"') +
    '</div>' +
    menu +
    '</header>'
  );
}

function satusehatView() {
  const controls = monitorControls().replace(
    'Tampilkan total kunjungan pada periode pilihan.',
    'Pilih periode untuk pemantauan pengiriman SATUSEHAT.'
  );
  const body =
    '<div class="toolbar">' +
    views('satusehat') +
    controls +
    '</div><div id="satusehat-content" aria-live="polite">' +
    satusehatContent() +
    '</div>';

  return state.role
    ? bodyInternal('satusehat', '<div class="watch-main signed-watch operation-main satusehat-main">' + body + '</div>')
    : '<main class="wrapcc watch-main operation-main satusehat-main">' + body + '</main>';
}

function satusehatPct(value) {
  return new Intl.NumberFormat('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(Number(value || 0)) + '%';
}

function satusehatDateTime(raw) {
  if (!raw || raw === '-') return '-';
  const str = String(raw).trim();
  const m = str.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}:\d{2}))?/);
  if (!m) return escapeHtml(str);
  const d = new Date(m[1] + '-' + m[2] + '-' + m[3] + 'T00:00:00Z');
  const datePart = fmtDate(d, { day: '2-digit', month: 'short', year: 'numeric' });
  return m[4] ? datePart + ' ' + m[4] : datePart;
}

function satusehatMetricCard(label, value, caption, accentClass, scope) {
  const unavailable = value === null || value === undefined;
  return (
    '<article class="operation-metric ' +
    accentClass +
    (unavailable ? ' metric-unavailable' : '') +
    '"><div class="metric-top"><span class="metric-symbol">' +
    ico(accentClass === 'navy' ? 'hospital' : accentClass === 'purple' ? 'circle' : 'shield', true) +
    '</span><span class="metric-scope">' +
    escapeHtml(scope) +
    '</span></div><p>' +
    escapeHtml(label) +
    '</p><strong>' +
    (unavailable ? 'Memuat…' : escapeHtml(value)) +
    '</strong><small>' +
    escapeHtml(caption) +
    '</small></article>'
  );
}

function satusehatTrendSvg(rows, loading, error) {
  if (!rows) {
    return '<div class="visual-placeholder">' + escapeHtml(error || (loading ? 'Memuat tren harian…' : 'Tren harian belum tersedia.')) + '</div>';
  }
  if (!rows.length) {
    return '<div class="visual-placeholder">Tidak ada kunjungan terdaftar pada periode ini.</div>';
  }

  const step = Math.max(1, Math.ceil(rows.length / 35));
  const buckets = [];
  for (let i = 0; i < rows.length; i += step) {
    const slice = rows.slice(i, i + step);
    buckets.push({
      tanggal: slice[0].tanggal,
      end: slice.at(-1).tanggal,
      berhasil: slice.reduce((s, r) => s + Number(r.berhasil || 0), 0),
      belum: slice.reduce((s, r) => s + Number(r.antre || 0) + Number(r.gagal || 0) + Number(r.belum_antre || 0), 0),
    });
  }

  const max = Math.max(1, ...buckets.map((b) => b.berhasil + b.belum));
  const top = Math.ceil(max * 1.1);
  const box = typeof document !== 'undefined' ? document.querySelector('.satusehat-trend') : null;
  const W = Math.max(300, Math.round((box?.clientWidth || 640) - 34));
  const H = 228;
  const L = 44;
  const R = 14;
  const T = 10;
  const B = 28;
  const pw = W - L - R;
  const ph = H - T - B;
  const y = (v) => T + ((top - v) / top) * ph;
  const slot = pw / Math.max(buckets.length, 1);
  const bar = Math.min(24, Math.max(5, slot * 0.64));

  const grid = [0, 0.33, 0.67, 1]
    .map((f) => {
      const val = Math.round(top * f);
      const yy = y(val);
      return (
        '<line x1="' +
        L +
        '" y1="' +
        yy +
        '" x2="' +
        (W - R) +
        '" y2="' +
        yy +
        '" stroke="#e5edf3"/><text x="' +
        (L - 8) +
        '" y="' +
        (yy + 4) +
        '" text-anchor="end">' +
        escapeHtml(num(val)) +
        '</text>'
      );
    })
    .join('');

  const bars = buckets
    .map((b, i) => {
      const x = L + i * slot + (slot - bar) / 2;
      const y0 = y(0);
      const y1 = y(b.berhasil);
      const y2 = y(b.berhasil + b.belum);
      const h1 = Math.max(0, y0 - y1);
      const h2 = Math.max(0, y1 - y2);
      const label = operationDate(b.tanggal) + (b.end !== b.tanggal ? ' – ' + operationDate(b.end) : '');
      const tick = buckets.length <= 12 || i % Math.ceil(buckets.length / 10) === 0 || i === buckets.length - 1;
      return (
        '<g><title>' +
        escapeHtml(label + ' | Berhasil: ' + num(b.berhasil) + ' | Antre/Gagal: ' + num(b.belum)) +
        '</title>' +
        (h1 > 0 ? '<rect x="' + x + '" y="' + y1 + '" width="' + bar + '" height="' + h1 + '" rx="2" fill="#087f79"/>' : '') +
        (h2 > 0 ? '<rect x="' + x + '" y="' + y2 + '" width="' + bar + '" height="' + h2 + '" rx="2" fill="#d9826c"/>' : '') +
        '<rect x="' +
        (L + i * slot) +
        '" y="' +
        T +
        '" width="' +
        slot +
        '" height="' +
        ph +
        '" fill="transparent"/>' +
        (tick ? '<text x="' + (x + bar / 2) + '" y="' + (H - 8) + '" text-anchor="middle">' + escapeHtml(b.tanggal.slice(8)) + '</text>' : '') +
        '</g>'
      );
    })
    .join('');

  return (
    '<div class="visual-legend"><span><i style="background:#087f79"></i>Berhasil (Encounter ID)</span><span><i style="background:#d9826c"></i>Antre / Gagal / Belum Terkirim</span><small>' +
    (step > 1 ? 'Dikelompokkan per ' + step + ' hari' : 'Per tanggal pendaftaran') +
    '</small></div>' +
    '<svg class="satusehat-trend-svg" viewBox="0 0 ' +
    W +
    ' ' +
    H +
    '" role="img" aria-label="Tren Pengiriman Harian Encounter SATUSEHAT">' +
    grid +
    '<line x1="' +
    L +
    '" y1="' +
    y(0) +
    '" x2="' +
    (W - R) +
    '" y2="' +
    y(0) +
    '" stroke="#cad9e3"/>' +
    bars +
    '</svg>'
  );
}

function satusehatModulesHtml(modules, loading, error) {
  if (!modules) {
    return '<div class="visual-placeholder">' + escapeHtml(error || (loading ? 'Memuat ringkasan 16 modul…' : 'Ringkasan modul belum tersedia.')) + '</div>';
  }
  return (
    '<div class="ss-modules-list">' +
    modules
      .map((m) => {
        const pct = Math.max(0, Math.min(100, Number(m.persen || 0)));
        const barColor = m.is_complete ? '#087f79' : pct >= 85 ? '#285499' : '#9671d6';
        const clickable = Boolean(m.filterable);
        const tag = m.is_master ? '<span class="ss-mod-scope">Master</span>' : '';
        const actionAttr = clickable
          ? ' role="button" tabindex="0" data-ss-module="' + escapeHtml(m.key) + '" title="Klik untuk melihat daftar gagal pada modul ' + escapeHtml(m.nama) + '"'
          : '';
        return (
          '<div class="ss-mod-row' +
          (clickable ? ' is-clickable' : '') +
          (m.is_complete ? ' is-complete' : '') +
          '"' +
          actionAttr +
          '>' +
          '<div class="ss-mod-name"><span>' +
          escapeHtml(m.nama) +
          '</span>' +
          tag +
          '</div>' +
          '<div class="ss-mod-track"><i style="width:' +
          pct.toFixed(1) +
          '%;background:' +
          barColor +
          '"></i></div>' +
          '<div class="ss-mod-val"><b>' +
          escapeHtml(satusehatPct(pct)) +
          '</b><small>' +
          num(m.berhasil) +
          '/' +
          num(m.total) +
          '</small></div>' +
          '</div>'
        );
      })
      .join('') +
    '</div>'
  );
}

function satusehatStatusText(status, label) {
  const cls = status === 'lengkap' || status === 'berhasil' ? 'ok' : status === 'antre' ? 'queue' : 'fail';
  return '<span class="ss-dot-status ' + cls + '"><i></i>' + escapeHtml(label) + '</span>';
}

function satusehatBundleDetailHtml() {
  if (!satusehatState.selectedNopen) {
    return '<div class="ss-detail-empty"><b>Pilih kunjungan di sebelah kiri</b><p>Klik salah satu baris kunjungan untuk melihat rincian status pengiriman seluruh resource SATUSEHAT dan penyebabnya.</p></div>';
  }
  const entry = satusehatBundleDetailCache.get(satusehatState.selectedNopen);
  if (!entry || entry.pending) {
    return '<div class="ss-detail-empty"><b>Memuat rincian kunjungan ' + escapeHtml(satusehatState.selectedNopen) + '…</b><p>Mengambil seluruh resource SATUSEHAT untuk kunjungan ini.</p></div>';
  }
  if (entry.error) {
    return '<div class="ss-detail-empty"><b>Gagal memuat rincian</b><p>' + escapeHtml(entry.error) + '</p></div>';
  }
  const d = entry.payload;
  const h = d.header;
  const c = d.summary_counts;

  const headerHtml =
    '<div class="ss-bundle-head">' +
    '<div><h3>' +
    escapeHtml(h.nama) +
    '</h3><p>No. RM ' +
    escapeHtml(h.norm) +
    ' · NOPEN ' +
    escapeHtml(h.nopen) +
    ' · ' +
    satusehatDateTime(h.tgl_kunjungan) +
    '</p></div>' +
    '<div class="ss-bundle-counts">' +
    '<span><b>' +
    num(c.berhasil) +
    '</b> Terkirim</span>' +
    '<span><b>' +
    num(c.antre) +
    '</b> Antre</span>' +
    '<span><b>' +
    num(c.gagal) +
    '</b> Gagal</span>' +
    '</div></div>' +
    '<dl class="ss-bundle-meta">' +
    '<div><dt>Ruangan</dt><dd>' +
    escapeHtml(h.ruangan) +
    '</dd></div>' +
    '<div><dt>DPJP</dt><dd>' +
    escapeHtml(h.dpjp) +
    '</dd></div>' +
    '<div><dt>Status NIK Pasien</dt><dd>' +
    escapeHtml(h.patient_nik_status) +
    '</dd></div>' +
    '<div><dt>ID Encounter</dt><dd>' +
    escapeHtml(h.encounter_id || 'Belum terbentuk') +
    '</dd></div>' +
    '</dl>';

  const rowsHtml = d.resources
    .map(
      (r) =>
        '<tr>' +
        '<td>' +
        escapeHtml(r.resource_label) +
        '</td>' +
        '<td class="ss-wrap-cell">' +
        escapeHtml(r.detail_item) +
        '</td>' +
        '<td>' +
        satusehatStatusText(r.status, r.status_label) +
        '</td>' +
        '<td class="ss-wrap-cell">' +
        escapeHtml(r.penyebab_singkat) +
        '</td>' +
        '<td>' +
        escapeHtml(r.unit_pic) +
        '</td>' +
        '</tr>'
    )
    .join('');

  return (
    headerHtml +
    '<div class="operation-table ss-detail-table"><table><thead><tr><th>Resource</th><th>Item</th><th>Status</th><th>Keterangan / Penyebab</th><th>Unit PIC</th></tr></thead><tbody>' +
    rowsHtml +
    '</tbody></table></div>'
  );
}

function satusehatBundlesSubTabHtml() {
  const entry = satusehatBundlesCache.get(satusehatBundlesKey());
  const payload = entry?.payload;
  const rows = payload?.rows || [];
  const total = Number(payload?.total || 0);
  const page = Number(payload?.page || satusehatState.bundlePage);
  const totalPages = Number(payload?.total_pages || 1);

  const filterBar =
    '<form id="ss-bundle-filter" class="ss-filter-bar">' +
    '<div class="ss-search-group">' +
    '<input type="search" id="ss-bundle-q" name="q" maxlength="60" placeholder="Cari No. RM, NOPEN, atau Nama pasien…" value="' +
    escapeHtml(satusehatState.bundleQ) +
    '" aria-label="Cari No. RM, NOPEN, atau Nama pasien">' +
    '<button type="submit" class="primary ss-btn-sm">Cari</button>' +
    '</div>' +
    '<label class="ss-select-wrap"><span>Status kunjungan</span>' +
    '<select id="ss-bundle-status" aria-label="Filter status kunjungan">' +
    [
      ['semua', 'Semua'],
      ['lengkap', 'Lengkap'],
      ['gagal', 'Ada Gagal'],
      ['antre', 'Antre'],
    ]
      .map(([v, l]) => '<option value="' + v + '"' + (satusehatState.bundleStatus === v ? ' selected' : '') + '>' + l + '</option>')
      .join('') +
    '</select></label>' +
    '<span class="ss-result-meta">' +
    (entry?.pending ? 'Memuat daftar kunjungan…' : payload ? num(total) + ' kunjungan ditemukan' : '') +
    '</span>' +
    '</form>';

  let listContent = '';
  if (entry?.error) {
    listContent = '<div class="operation-empty">' + escapeHtml(entry.error) + '</div>';
  } else if (!payload && entry?.pending) {
    listContent = '<div class="operation-loading-body">Memuat daftar kunjungan SATUSEHAT…</div>';
  } else if (!rows.length) {
    listContent = '<p class="operation-empty">Tidak ada kunjungan yang cocok dengan filter pada periode ini.</p>';
  } else {
    const bodyRows = rows
      .map((r) => {
        const active = satusehatState.selectedNopen === r.nopen;
        return (
          '<tr class="ss-clickable-row' +
          (active ? ' is-selected' : '') +
          '" data-ss-nopen="' +
          escapeHtml(r.nopen) +
          '">' +
          '<td>' +
          satusehatDateTime(r.tgl_kunjungan) +
          '</td>' +
          '<td><b>' +
          escapeHtml(r.nopen) +
          '</b></td>' +
          '<td>' +
          escapeHtml(r.norm) +
          '</td>' +
          '<td class="ss-wrap-cell">' +
          escapeHtml(r.nama) +
          '</td>' +
          '<td class="ss-wrap-cell">' +
          escapeHtml(r.ruangan) +
          '</td>' +
          '<td class="operation-numeric">' +
          num(r.berhasil) +
          '/' +
          num(r.total) +
          '</td>' +
          '<td>' +
          satusehatStatusText(r.status, r.status_label) +
          '</td>' +
          '</tr>'
        );
      })
      .join('');

    listContent =
      '<div class="operation-table ss-bundles-table"><table><thead><tr><th>Tanggal</th><th>NOPEN</th><th>No. RM</th><th>Nama Pasien</th><th>Ruangan</th><th class="operation-numeric">Terkirim</th><th>Status</th></tr></thead><tbody>' +
      bodyRows +
      '</tbody></table></div>' +
      '<div class="ss-pagination">' +
      '<button type="button" class="btn ss-btn-sm" data-ss-bpage="' +
      (page - 1) +
      '"' +
      (page <= 1 ? ' disabled' : '') +
      '>‹ Sebelumnya</button>' +
      '<span>Halaman ' +
      num(page) +
      ' / ' +
      num(totalPages) +
      '</span>' +
      '<button type="button" class="btn ss-btn-sm" data-ss-bpage="' +
      (page + 1) +
      '"' +
      (page >= totalPages ? ' disabled' : '') +
      '>Berikutnya ›</button>' +
      '</div>';
  }

  return (
    filterBar +
    '<div class="ss-bundle-split">' +
    '<section class="ss-bundle-list">' +
    listContent +
    '</section>' +
    '<section class="ss-bundle-detail">' +
    satusehatBundleDetailHtml() +
    '</section>' +
    '</div>'
  );
}

function satusehatFailuresSubTabHtml() {
  const entry = satusehatFailuresCache.get(satusehatFailuresKey());
  const payload = entry?.payload;
  const rows = payload?.rows || [];
  const total = Number(payload?.total || 0);
  const page = Number(payload?.page || satusehatState.failurePage);
  const totalPages = Number(payload?.total_pages || 1);
  const startNo = (page - 1) * 25;

  const filterBar =
    '<form id="ss-failure-filter" class="ss-filter-bar">' +
    '<label class="ss-select-wrap"><span>Resource</span>' +
    '<select id="ss-failure-resource" aria-label="Pilih resource">' +
    satusehatResources
      .map(([v, l]) => '<option value="' + v + '"' + (satusehatState.failureResource === v ? ' selected' : '') + '>' + l + '</option>')
      .join('') +
    '</select></label>' +
    '<label class="ss-select-wrap"><span>Status</span>' +
    '<select id="ss-failure-status" aria-label="Pilih status pengiriman">' +
    [
      ['gagal', 'Gagal / Ditahan'],
      ['antre', 'Menunggu Antre'],
      ['semua', 'Semua Belum Terkirim'],
    ]
      .map(([v, l]) => '<option value="' + v + '"' + (satusehatState.failureStatus === v ? ' selected' : '') + '>' + l + '</option>')
      .join('') +
    '</select></label>' +
    '<div class="ss-search-group">' +
    '<input type="search" id="ss-failure-q" name="q" maxlength="60" placeholder="Cari NOPEN, No. RM, atau Nama…" value="' +
    escapeHtml(satusehatState.failureQ) +
    '" aria-label="Cari pasien atau NOPEN">' +
    '<button type="submit" class="primary ss-btn-sm">Cari</button>' +
    '</div>' +
    '<button type="button" class="btn ss-btn-sm ss-export-btn" data-action="ss-export-csv"' +
    (satusehatState.exportingCsv || !total ? ' disabled' : '') +
    '>' +
    ico('download', true) +
    (satusehatState.exportingCsv ? 'Menyiapkan CSV…' : 'Export CSV') +
    '</button>' +
    '<span class="ss-result-meta">' +
    (entry?.pending ? 'Memuat data gagal…' : payload ? num(total) + ' item ditemukan' : '') +
    '</span>' +
    '</form>';

  let tableHtml = '';
  if (entry?.error) {
    tableHtml = '<div class="operation-empty">' + escapeHtml(entry.error) + '</div>';
  } else if (!payload && entry?.pending) {
    tableHtml = '<div class="operation-loading-body">Memuat daftar pasien gagal per resource…</div>';
  } else if (!rows.length) {
    tableHtml = '<p class="operation-empty">Tidak ada item gagal/antre pada resource dan filter ini.</p>';
  } else {
    const bodyRows = rows
      .map((r, i) => {
        const hasNopen = r.nopen && r.nopen !== '-';
        const nopenCell = hasNopen
          ? '<button type="button" class="ss-link-nopen" data-ss-inspect-nopen="' + escapeHtml(r.nopen) + '" title="Lihat bundle kunjungan">' + escapeHtml(r.nopen) + '</button>'
          : '-';
        return (
          '<tr>' +
          '<td class="operation-numeric">' +
          num(startNo + i + 1) +
          '</td>' +
          '<td>' +
          satusehatDateTime(r.tgl_kunjungan) +
          '</td>' +
          '<td>' +
          nopenCell +
          '</td>' +
          '<td>' +
          escapeHtml(r.norm) +
          '</td>' +
          '<td class="ss-wrap-cell">' +
          escapeHtml(r.nama_pasien) +
          '</td>' +
          '<td class="ss-wrap-cell">' +
          escapeHtml(r.ruangan) +
          '</td>' +
          '<td class="ss-wrap-cell">' +
          escapeHtml(r.dpjp) +
          '</td>' +
          '<td class="ss-wrap-cell">' +
          escapeHtml(r.detail_item) +
          '</td>' +
          '<td>' +
          satusehatStatusText(r.status, r.status_label) +
          '</td>' +
          '<td class="ss-wrap-cell">' +
          escapeHtml(r.penyebab_singkat) +
          '</td>' +
          '<td>' +
          escapeHtml(r.unit_pic) +
          '</td>' +
          '</tr>'
        );
      })
      .join('');

    tableHtml =
      '<div class="operation-table ss-failures-table"><table><thead><tr>' +
      '<th class="operation-numeric">No</th><th>Tanggal</th><th>NOPEN</th><th>No. RM</th><th>Nama Pasien</th><th>Ruangan</th><th>DPJP</th><th>Detail</th><th>Status</th><th>Penyebab</th><th>Unit PIC</th>' +
      '</tr></thead><tbody>' +
      bodyRows +
      '</tbody></table></div>' +
      '<div class="ss-pagination">' +
      '<button type="button" class="btn ss-btn-sm" data-ss-fpage="' +
      (page - 1) +
      '"' +
      (page <= 1 ? ' disabled' : '') +
      '>‹ Sebelumnya</button>' +
      '<span>Halaman ' +
      num(page) +
      ' / ' +
      num(totalPages) +
      ' (' +
      num(total) +
      ' baris)</span>' +
      '<button type="button" class="btn ss-btn-sm" data-ss-fpage="' +
      (page + 1) +
      '"' +
      (page >= totalPages ? ' disabled' : '') +
      '>Berikutnya ›</button>' +
      '</div>';
  }

  return filterBar + tableHtml;
}

function satusehatContent() {
  const entry = satusehatSummaryCache.get(satusehatPeriodKey());
  const payload = entry?.payload;
  const loading = Boolean(entry?.pending && !payload);
  const kpi = payload?.kpi;
  const modules = payload?.modules;
  const trend = payload?.tren_harian;

  const statusText = entry?.error
    ? 'Data belum dapat dimuat'
    : loading
      ? 'Mengambil data SIMRS…'
      : 'Terhubung ke SIMRS';

  const summaryBar =
    '<div class="operation-summary">' +
    '<span class="operation-status ' +
    (entry?.error || loading ? '' : 'complete') +
    '"><i></i>' +
    escapeHtml(statusText) +
    '</span>' +
    '<span class="operation-summary-caption">Monitoring pengiriman resource SATUSEHAT (read-only) · Master Organization/Location/Patient/Practitioner bersifat kumulatif</span>' +
    action(entry?.pending ? 'Memperbarui…' : 'Perbarui', 'satusehat-retry', 'timer', 'btn', entry?.pending ? 'disabled' : '') +
    '</div>';

  const kpisHtml =
    '<section class="operation-kpis satusehat-kpis">' +
    satusehatMetricCard(
      'Capaian Pengiriman Resource',
      kpi ? satusehatPct(kpi.capaian_persen) : null,
      kpi ? num(kpi.total_berhasil) + ' dari ' + num(kpi.total_keseluruhan) + ' resource memiliki ID SATUSEHAT' : 'Menghitung total seluruh modul…',
      'teal',
      '16 modul'
    ) +
    satusehatMetricCard(
      'Capaian Encounter Kunjungan',
      kpi ? satusehatPct(kpi.encounter.persen) : null,
      kpi ? num(kpi.encounter.berhasil) + ' dari ' + num(kpi.encounter.total) + ' encounter terkirim · ' + num(kpi.encounter.gagal) + ' gagal' : 'Menghitung kunjungan periode…',
      'navy',
      'Periode pilihan'
    ) +
    satusehatMetricCard(
      'Gagal / Ditahan & Antrean',
      kpi ? num(kpi.total_gagal) : null,
      kpi ? num(kpi.total_gagal) + ' item tertahan (send=0) · ' + num(kpi.total_antre) + ' sedang antre (send=1)' : 'Menghitung antrean & kendala…',
      'purple',
      'Perlu tindak lanjut'
    ) +
    '</section>';

  const completeList = kpi?.modul_100_persen?.length ? kpi.modul_100_persen.join(', ') : 'Belum ada modul 100%';
  const infoStrip =
    '<div class="ss-info-strip">' +
    '<span><b>Modul 100% terkirim:</b> ' +
    escapeHtml(completeList) +
    '</span>' +
    '<span><b>Antrean berjalan:</b> ' +
    (kpi ? num(kpi.total_antre) + ' resource menunggu dikirim' : '—') +
    '</span>' +
    '</div>';

  const middleGrid =
    '<section class="satusehat-middle">' +
    '<article class="operation-card satusehat-trend">' +
    '<header class="operation-card-head"><h2>Tren Pengiriman Harian</h2></header>' +
    satusehatTrendSvg(trend, loading, entry?.error) +
    '</article>' +
    '<article class="operation-card satusehat-modules">' +
    '<header class="operation-card-head"><h2>Ringkasan 16 Modul</h2><span class="ss-card-hint">Klik modul untuk lihat gagal</span></header>' +
    satusehatModulesHtml(modules, loading, entry?.error) +
    '</article>' +
    '</section>';

  const subTabs =
    '<div class="ss-subtabs-head">' +
    '<div class="seg" role="tablist" aria-label="Rincian SATUSEHAT">' +
    '<button type="button" role="tab" aria-selected="' +
    (satusehatState.subTab === 'bundles') +
    '" class="' +
    (satusehatState.subTab === 'bundles' ? 'active' : '') +
    '" data-ss-subtab="bundles">Bundle per No. RM / NOPEN</button>' +
    '<button type="button" role="tab" aria-selected="' +
    (satusehatState.subTab === 'failures') +
    '" class="' +
    (satusehatState.subTab === 'failures' ? 'active' : '') +
    '" data-ss-subtab="failures">Pasien Gagal per Resource</button>' +
    '</div>' +
    '</div>';

  const bottomPanel =
    '<section class="operation-card satusehat-bottom">' +
    subTabs +
    '<div class="ss-subtab-body">' +
    (satusehatState.subTab === 'bundles' ? satusehatBundlesSubTabHtml() : satusehatFailuresSubTabHtml()) +
    '</div>' +
    '</section>';

  const footnote =
    '<p class="operation-footnote">Terhubung ke SIMRS · Data ditampilkan bersifat read-only dari `kemkes-ihs` sesuai rentang tanggal pendaftaran. Perbaikan data sumber dilakukan melalui unit terkait (Loket/RM, Farmasi, Coder, Yanmed, Lab/Rad, SDM, atau IT).</p>';

  return summaryBar + kpisHtml + infoStrip + middleGrid + bottomPanel + footnote;
}

function paintSatuSehat() {
  if (route() !== 'satusehat') return;
  const target = document.getElementById('satusehat-content');
  if (target) {
    const scrollers = ['.ss-modules-list', '.ss-bundles-table', '.ss-detail-table', '.ss-failures-table'];
    const offsets = scrollers.map((sel) => {
      const el = target.querySelector(sel);
      return [sel, el?.scrollTop || 0, el?.scrollLeft || 0];
    });
    const fresh = document.createElement('div');
    fresh.id = 'satusehat-content';
    fresh.setAttribute('aria-live', 'polite');
    fresh.innerHTML = satusehatContent();
    patchDashboardNode(target, fresh);
    for (const [sel, top, left] of offsets) {
      const el = target.querySelector(sel);
      if (el) {
        el.scrollTop = top;
        el.scrollLeft = left;
      }
    }
  }
  const stamp = document.getElementById('satusehat-stamp');
  if (stamp) {
    const entry = satusehatSummaryCache.get(satusehatPeriodKey());
    stamp.textContent = operationTime(entry?.payload?.generated_at);
  }
}

async function fetchSatuSehatSummary(force = false) {
  const key = satusehatPeriodKey();
  const existing = satusehatSummaryCache.get(key);
  if (existing?.pending || (!force && existing?.loadedAt && Date.now() - existing.loadedAt < 30000)) return;
  const entry = { ...existing, pending: true, error: null };
  satusehatSummaryCache.set(key, entry);
  paintSatuSehat();

  const period = monitorRange();
  try {
    const url = new URL(dashboardApiUrl('satusehat/summary'));
    url.searchParams.set('start_date', period.start);
    url.searchParams.set('end_date', period.end);
    const res = await fetch(url.href, { cache: 'no-store', headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(25000) });
    if (!res.ok) throw new Error('API SATUSEHAT summary gagal dimuat (HTTP ' + res.status + ').');
    const payload = await res.json();
    satusehatSummaryCache.set(key, { payload, loadedAt: Date.now(), pending: false, error: null });
  } catch (err) {
    satusehatSummaryCache.set(key, {
      ...existing,
      pending: false,
      error: err.name === 'TimeoutError' ? 'Permintaan melewati batas waktu.' : err.message,
    });
  }
  paintSatuSehat();
}

async function fetchSatuSehatBundles(force = false) {
  const key = satusehatBundlesKey();
  const existing = satusehatBundlesCache.get(key);
  if (existing?.pending || (!force && existing?.loadedAt && Date.now() - existing.loadedAt < 30000)) return;
  satusehatBundlesCache.set(key, { ...existing, pending: true, error: null });
  paintSatuSehat();

  const period = monitorRange();
  try {
    const url = new URL(dashboardApiUrl('satusehat/bundles'));
    url.searchParams.set('start_date', period.start);
    url.searchParams.set('end_date', period.end);
    if (satusehatState.bundleQ) url.searchParams.set('q', satusehatState.bundleQ);
    url.searchParams.set('status', satusehatState.bundleStatus);
    url.searchParams.set('page', String(satusehatState.bundlePage));
    url.searchParams.set('limit', '25');

    const res = await fetch(url.href, { cache: 'no-store', headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(25000) });
    if (!res.ok) throw new Error('Daftar kunjungan gagal dimuat (HTTP ' + res.status + ').');
    const payload = await res.json();
    satusehatBundlesCache.set(key, { payload, loadedAt: Date.now(), pending: false, error: null });

    if (payload.rows?.length && (!satusehatState.selectedNopen || !payload.rows.some((r) => r.nopen === satusehatState.selectedNopen))) {
      satusehatState.selectedNopen = payload.rows[0].nopen;
      void fetchSatuSehatBundleDetail(satusehatState.selectedNopen, force);
    } else if (!payload.rows?.length) {
      satusehatState.selectedNopen = null;
    }
  } catch (err) {
    satusehatBundlesCache.set(key, {
      ...existing,
      pending: false,
      error: err.name === 'TimeoutError' ? 'Permintaan melewati batas waktu.' : err.message,
    });
  }
  paintSatuSehat();
}

async function fetchSatuSehatBundleDetail(nopen, force = false) {
  if (!nopen) return;
  const existing = satusehatBundleDetailCache.get(nopen);
  if (existing?.pending || (!force && existing?.loadedAt && Date.now() - existing.loadedAt < 30000)) return;
  satusehatBundleDetailCache.set(nopen, { ...existing, pending: true, error: null });
  paintSatuSehat();

  try {
    const url = new URL(dashboardApiUrl('satusehat/bundles/' + encodeURIComponent(nopen)));
    const res = await fetch(url.href, { cache: 'no-store', headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(25000) });
    if (!res.ok) throw new Error('Rincian bundle gagal dimuat (HTTP ' + res.status + ').');
    const payload = await res.json();
    satusehatBundleDetailCache.set(nopen, { payload, loadedAt: Date.now(), pending: false, error: null });
  } catch (err) {
    satusehatBundleDetailCache.set(nopen, {
      ...existing,
      pending: false,
      error: err.name === 'TimeoutError' ? 'Permintaan melewati batas waktu.' : err.message,
    });
  }
  paintSatuSehat();
}

async function fetchSatuSehatFailures(force = false) {
  const key = satusehatFailuresKey();
  const existing = satusehatFailuresCache.get(key);
  if (existing?.pending || (!force && existing?.loadedAt && Date.now() - existing.loadedAt < 30000)) return;
  satusehatFailuresCache.set(key, { ...existing, pending: true, error: null });
  paintSatuSehat();

  const period = monitorRange();
  try {
    const url = new URL(dashboardApiUrl('satusehat/failures'));
    url.searchParams.set('start_date', period.start);
    url.searchParams.set('end_date', period.end);
    url.searchParams.set('resource', satusehatState.failureResource);
    url.searchParams.set('status', satusehatState.failureStatus);
    if (satusehatState.failureQ) url.searchParams.set('q', satusehatState.failureQ);
    url.searchParams.set('page', String(satusehatState.failurePage));
    url.searchParams.set('limit', '25');

    const res = await fetch(url.href, { cache: 'no-store', headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(25000) });
    if (!res.ok) throw new Error('Daftar pasien gagal dimuat (HTTP ' + res.status + ').');
    const payload = await res.json();
    satusehatFailuresCache.set(key, { payload, loadedAt: Date.now(), pending: false, error: null });
  } catch (err) {
    satusehatFailuresCache.set(key, {
      ...existing,
      pending: false,
      error: err.name === 'TimeoutError' ? 'Permintaan melewati batas waktu.' : err.message,
    });
  }
  paintSatuSehat();
}

async function refreshSatuSehat(force = false) {
  if (route() !== 'satusehat') return;
  const pk = satusehatPeriodKey();
  if (satusehatState.lastPeriodKey && satusehatState.lastPeriodKey !== pk) {
    satusehatState.bundlePage = 1;
    satusehatState.failurePage = 1;
    satusehatState.selectedNopen = null;
  }
  satusehatState.lastPeriodKey = pk;
  const tasks = [fetchSatuSehatSummary(force)];
  if (satusehatState.subTab === 'bundles') {
    tasks.push(fetchSatuSehatBundles(force));
    if (force && satusehatState.selectedNopen) {
      tasks.push(fetchSatuSehatBundleDetail(satusehatState.selectedNopen, true));
    }
  } else {
    tasks.push(fetchSatuSehatFailures(force));
  }
  await Promise.all(tasks);
}

async function exportSatuSehatFailuresCsv() {
  satusehatState.exportingCsv = true;
  paintSatuSehat();
  const period = monitorRange();
  try {
    const allRows = [];
    let page = 1;
    let totalPages = 1;
    while (page <= totalPages && allRows.length < 2000) {
      const url = new URL(dashboardApiUrl('satusehat/failures'));
      url.searchParams.set('start_date', period.start);
      url.searchParams.set('end_date', period.end);
      url.searchParams.set('resource', satusehatState.failureResource);
      url.searchParams.set('status', satusehatState.failureStatus);
      if (satusehatState.failureQ) url.searchParams.set('q', satusehatState.failureQ);
      url.searchParams.set('page', String(page));
      url.searchParams.set('limit', '500');
      const res = await fetch(url.href, { cache: 'no-store', headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(30000) });
      if (!res.ok) throw new Error('Gagal mengunduh data CSV (HTTP ' + res.status + ').');
      const data = await res.json();
      allRows.push(...(data.rows || []));
      totalPages = Number(data.total_pages || 1);
      page++;
    }

    const csvEscape = (v) => '"' + String(v ?? '').replace(/"/g, '""') + '"';
    const headers = ['No', 'Tanggal', 'NOPEN', 'No. RM', 'Nama Pasien', 'Ruangan', 'DPJP', 'Detail', 'Status', 'Penyebab', 'Unit PIC'];
    const lines = [headers.map(csvEscape).join(',')];
    allRows.forEach((r, idx) => {
      lines.push(
        [
          idx + 1,
          r.tgl_kunjungan,
          r.nopen,
          r.norm,
          r.nama_pasien,
          r.ruangan,
          r.dpjp,
          r.detail_item,
          r.status_label,
          r.penyebab_singkat,
          r.unit_pic,
        ]
          .map(csvEscape)
          .join(',')
      );
    });

    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    downloadFile(blob, 'satusehat-' + satusehatState.failureResource + '-' + period.start + '-' + period.end + '.csv');
    toast('CSV berhasil diunduh (' + num(allRows.length) + ' baris).');
  } catch (err) {
    toast(err.message || 'Export CSV gagal.');
  } finally {
    satusehatState.exportingCsv = false;
    paintSatuSehat();
  }
}

document.addEventListener('click', (event) => {
  if (route() !== 'satusehat') return;

  const retryBtn = event.target.closest('button[data-action="satusehat-retry"]');
  if (retryBtn) {
    event.preventDefault();
    event.stopImmediatePropagation();
    void refreshSatuSehat(true);
    return;
  }

  const exportBtn = event.target.closest('button[data-action="ss-export-csv"]');
  if (exportBtn) {
    event.preventDefault();
    event.stopImmediatePropagation();
    void exportSatuSehatFailuresCsv();
    return;
  }

  const subTabBtn = event.target.closest('button[data-ss-subtab]');
  if (subTabBtn) {
    event.preventDefault();
    const tab = subTabBtn.dataset.ssSubtab;
    if (tab === 'bundles' || tab === 'failures') {
      satusehatState.subTab = tab;
      paintSatuSehat();
      if (tab === 'bundles') void fetchSatuSehatBundles();
      else void fetchSatuSehatFailures();
    }
    return;
  }

  const modRow = event.target.closest('[data-ss-module]');
  if (modRow) {
    const resKey = modRow.dataset.ssModule;
    if (satusehatResources.some(([k]) => k === resKey)) {
      satusehatState.subTab = 'failures';
      satusehatState.failureResource = resKey;
      satusehatState.failureStatus = 'gagal';
      satusehatState.failurePage = 1;
      paintSatuSehat();
      void fetchSatuSehatFailures();
      document.querySelector('.satusehat-bottom')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    return;
  }

  const bundleRow = event.target.closest('tr[data-ss-nopen]');
  if (bundleRow) {
    const nopen = bundleRow.dataset.ssNopen;
    if (nopen) {
      satusehatState.selectedNopen = nopen;
      paintSatuSehat();
      void fetchSatuSehatBundleDetail(nopen);
    }
    return;
  }

  const inspectBtn = event.target.closest('button[data-ss-inspect-nopen]');
  if (inspectBtn) {
    const nopen = inspectBtn.dataset.ssInspectNopen;
    if (nopen) {
      satusehatState.subTab = 'bundles';
      satusehatState.bundleQ = nopen;
      satusehatState.bundleStatus = 'semua';
      satusehatState.bundlePage = 1;
      satusehatState.selectedNopen = nopen;
      paintSatuSehat();
      void fetchSatuSehatBundles();
      void fetchSatuSehatBundleDetail(nopen);
    }
    return;
  }

  const bPageBtn = event.target.closest('button[data-ss-bpage]');
  if (bPageBtn && !bPageBtn.disabled) {
    satusehatState.bundlePage = Math.max(1, Number(bPageBtn.dataset.ssBpage || 1));
    paintSatuSehat();
    void fetchSatuSehatBundles();
    return;
  }

  const fPageBtn = event.target.closest('button[data-ss-fpage]');
  if (fPageBtn && !fPageBtn.disabled) {
    satusehatState.failurePage = Math.max(1, Number(fPageBtn.dataset.ssFpage || 1));
    paintSatuSehat();
    void fetchSatuSehatFailures();
  }
});

document.addEventListener('keydown', (event) => {
  if (route() !== 'satusehat') return;
  if (event.key === 'Enter' || event.key === ' ') {
    const modRow = event.target.closest('[data-ss-module]');
    if (modRow) {
      event.preventDefault();
      modRow.click();
    }
  }
});

document.addEventListener('submit', (event) => {
  if (route() !== 'satusehat') return;
  if (event.target.id === 'ss-bundle-filter') {
    event.preventDefault();
    event.stopImmediatePropagation();
    satusehatState.bundleQ = (document.getElementById('ss-bundle-q')?.value || '').trim();
    satusehatState.bundlePage = 1;
    paintSatuSehat();
    void fetchSatuSehatBundles();
    return;
  }
  if (event.target.id === 'ss-failure-filter') {
    event.preventDefault();
    event.stopImmediatePropagation();
    satusehatState.failureQ = (document.getElementById('ss-failure-q')?.value || '').trim();
    satusehatState.failurePage = 1;
    paintSatuSehat();
    void fetchSatuSehatFailures();
  }
});

document.addEventListener('change', (event) => {
  if (route() !== 'satusehat') return;
  const id = event.target.id;
  if (id === 'ss-bundle-status') {
    satusehatState.bundleStatus = event.target.value;
    satusehatState.bundlePage = 1;
    paintSatuSehat();
    void fetchSatuSehatBundles();
  } else if (id === 'ss-failure-resource') {
    satusehatState.failureResource = event.target.value;
    satusehatState.failurePage = 1;
    paintSatuSehat();
    void fetchSatuSehatFailures();
  } else if (id === 'ss-failure-status') {
    satusehatState.failureStatus = event.target.value;
    satusehatState.failurePage = 1;
    paintSatuSehat();
    void fetchSatuSehatFailures();
  }
});
