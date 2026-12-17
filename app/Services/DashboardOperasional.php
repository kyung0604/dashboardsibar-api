<?php

namespace App\Services;

use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use RuntimeException;
use Throwable;

final class DashboardOperasional
{
    private function section(callable $query): array
    {
        try {
            return ['status' => 'ready', 'data' => $query()];
        } catch (Throwable $e) {
            Log::warning('Dashboard operasional source unavailable', ['type' => get_class($e)]);
            $unmapped = str_starts_with($e->getMessage(), 'Canonical source not configured:');
            return ['status' => 'unavailable',
                'reason' => $unmapped ? 'mapping_required' : 'source_unavailable',
                'message' => $unmapped
                    ? 'Pemetaan sumber SIMRS untuk bagian ini belum diisi.'
                    : 'Sumber data belum dapat dibaca. Struktur atau akses database perlu diperiksa.'];
        }
    }

    private function view(string $key): string
    {
        $name = config('dashboard_operasional.views.'.$key);
        if (!is_string($name) || !preg_match('/^[a-zA-Z_][a-zA-Z0-9_]*\.[a-zA-Z_][a-zA-Z0-9_]*$/D', $name)) {
            throw new RuntimeException('Canonical source not configured: '.$key);
        }
        return implode('.', array_map(static fn ($part) => '`'.$part.'`', explode('.', $name)));
    }

    private function igdCodes(): array
    {
        $codes = config('dashboard_layanan.igd.units.0.codes', []);
        if (!$codes) {
            $codes = DB::table('master.ruangan')->where('JENIS', 5)->where('STATUS', 1)
                ->whereRaw('UPPER(TRIM(DESKRIPSI)) = ?', ['IGD'])->pluck('ID')->all();
            if (count($codes) !== 1) {
                throw new RuntimeException('IGD room mapping is ambiguous');
            }
        }
        if (array_filter($codes, static fn ($c) => !preg_match('/^\d{1,10}$/D', (string) $c))) {
            throw new RuntimeException('Invalid IGD room codes');
        }
        return $codes;
    }

    private function igdFilter(): array
    {
        $codes = $this->igdCodes();
        return [implode(',', array_fill(0, count($codes), '?')), $codes];
    }

    public function pelayanan(DashboardPeriod $period): array
    {
        $now = CarbonImmutable::now('Asia/Jakarta')->format('Y-m-d H:i:s');
        [$from, $to] = [$period->start->format('Y-m-d H:i:s'), $period->end->format('Y-m-d H:i:s')];
        return [
            'basis' => 'operasional_v12', 'generated_at' => $now, 'live_snapshot_at' => $now,
            'bed_period' => ['status'=>$period->end->greaterThan(CarbonImmutable::parse($now,'Asia/Jakarta'))?'ready':'unavailable',
                'as_of'=>$period->end->greaterThan(CarbonImmutable::parse($now,'Asia/Jakarta'))?$now:null,
                'requested_end'=>$period->end->subSecond()->format('Y-m-d H:i:s'),
                'message'=>'Riwayat status bed pada akhir periode lampau tidak tersedia. Status master hanya menyimpan kondisi terakhir.'],
            'definition' => 'Stagnan: lebih dari 360 menit sejak SPRI pertama terbit, belum ada kunjungan rawat inap yang sah, dan belum keluar IGD.',
            'sections' => [
                'alur' => $this->section(function () use ($from, $to) {
                    // The first inpatient visit per registration avoids counting ward transfers as MRS.
                    $mrs = DB::selectOne("SELECT COUNT(*) AS jumlah FROM (
                        SELECT k.NOPEN, MIN(k.MASUK) AS pertama
                        FROM pendaftaran.kunjungan k JOIN master.ruangan r ON r.ID=k.RUANGAN
                        WHERE r.JENIS_KUNJUNGAN=3 AND r.JENIS=5 AND k.STATUS IN (1,2)
                        GROUP BY k.NOPEN
                    ) m WHERE m.pertama >= ? AND m.pertama < ?", [$from, $to]);
                    return ['mrs' => (int) $mrs->jumlah];
                }),
                'krs' => $this->section(function () use ($from, $to) {
                    $v = config('dashboard_operasional.views.krs_igd')
                        ? $this->view('krs_igd')
                        : '(SELECT KUNJUNGAN AS igd_kunjungan,TANGGAL AS keluar_at
                            FROM layanan.pasien_pulang WHERE STATUS=1 AND CARA IN (1,2,3,4,5,6,7))';
                    [$marks, $codes] = $this->igdFilter();
                    $r = DB::selectOne("SELECT COUNT(DISTINCT k.NOMOR) AS jumlah FROM $v d
                        JOIN pendaftaran.kunjungan k ON k.NOMOR=d.igd_kunjungan
                        WHERE k.RUANGAN IN ($marks) AND k.STATUS IN (1,2)
                        AND d.keluar_at >= ? AND d.keluar_at < ?
                        AND NOT EXISTS (SELECT 1 FROM pendaftaran.kunjungan ri
                            JOIN master.ruangan rr ON rr.ID=ri.RUANGAN
                            WHERE ri.NOPEN=k.NOPEN AND rr.JENIS_KUNJUNGAN=3 AND ri.STATUS IN (1,2))",
                        [...$codes, $from, $to]);
                    return ['krs_igd_non_ranap' => (int) $r->jumlah];
                }),
                'igd' => $this->section(function () use ($now) {
                    [$marks, $codes] = $this->igdFilter();
                    $r = DB::selectOne("SELECT COUNT(*) AS jumlah FROM pendaftaran.kunjungan k
                        WHERE k.RUANGAN IN ($marks) AND k.STATUS IN (1,2) AND k.MASUK <= ?
                        AND (k.KELUAR IS NULL OR k.KELUAR > ?)
                        AND NOT EXISTS (SELECT 1 FROM pendaftaran.kunjungan ri
                            JOIN master.ruangan rr ON rr.ID=ri.RUANGAN
                            WHERE ri.NOPEN=k.NOPEN AND rr.JENIS_KUNJUNGAN=3
                            AND ri.STATUS IN (1,2) AND ri.MASUK <= ?)
                        AND NOT EXISTS (SELECT 1 FROM layanan.pasien_pulang pp
                            WHERE pp.KUNJUNGAN=k.NOMOR AND pp.STATUS=1 AND pp.CARA IN (1,2,3,4,5,6,7)
                            AND pp.TANGGAL<=?)", [...$codes, $now, $now, $now, $now]);
                    return ['masih_di_igd' => (int) $r->jumlah];
                }),
                'spri' => $this->section(function () use ($now) {
                    // Native source confirmed from the user's installation: no created_at column.
                    $v = config('dashboard_operasional.views.spri')
                        ? $this->view('spri')
                        : '(SELECT KUNJUNGAN AS igd_kunjungan,DIBUAT_TANGGAL AS created_at
                            FROM medicalrecord.perencanaan_rawat_inap WHERE STATUS=1) spri_native';
                    [$marks, $codes] = $this->igdFilter();
                    // One valid earliest SPRI per IGD encounter. Reprints do not reset the clock.
                    $sql = "SELECT k.NOMOR,k.MASUK,k.KELUAR,s.terbit,
                        EXISTS (SELECT 1 FROM pendaftaran.kunjungan ri
                            JOIN master.ruangan rr ON rr.ID=ri.RUANGAN
                            WHERE ri.NOPEN=k.NOPEN AND rr.JENIS_KUNJUNGAN=3
                            AND ri.STATUS IN (1,2) AND ri.MASUK>=k.MASUK AND ri.MASUK<=?) AS sudah_ri
                        FROM pendaftaran.kunjungan k JOIN
                            (SELECT igd_kunjungan,MIN(created_at) AS terbit FROM $v GROUP BY igd_kunjungan) s
                            ON s.igd_kunjungan=k.NOMOR
                        WHERE k.RUANGAN IN ($marks) AND k.STATUS IN (1,2)
                        AND k.MASUK<=? AND s.terbit<=?
                        AND (k.KELUAR IS NULL OR k.KELUAR>?)
                        AND NOT EXISTS (SELECT 1 FROM layanan.pasien_pulang pp
                            WHERE pp.KUNJUNGAN=k.NOMOR AND pp.STATUS=1 AND pp.CARA IN (1,2,3,4,5,6,7)
                            AND pp.TANGGAL<=?)";
                    $rows = DB::select($sql, [$now, ...$codes, $now, $now, $now, $now]);
                    return self::summarizeSpri($rows, $now);
                }),
                'bed' => $this->section(fn () => $this->beds()),
                'reservasi' => $this->section(fn () => $this->reservations($from, $to, $now)),
                'rujukan' => $this->section(function () use ($from, $to) {
                    // Confirmed installation: TUJUAN -> master.ppk.ID; TUJUAN_RUANGAN -> REF70.
                    // Count one encounter-to-destination path, not duplicate/reprinted documents.
                    $rows = DB::select("WITH paths AS (
                        SELECT DISTINCT
                            CASE WHEN NULLIF(TRIM(rk.KUNJUNGAN),'') IS NOT NULL
                                THEN rk.KUNJUNGAN ELSE CONCAT('DOC:',rk.NOMOR) END AS encounter_key,
                            COALESCE(k.RUANGAN,'') AS asal_kode,
                            COALESCE(NULLIF(TRIM(r.DESKRIPSI),''),'Asal belum terbaca') AS asal,
                            rk.TUJUAN AS tujuan_kode,
                            COALESCE(NULLIF(TRIM(f.NAMA),''),'RS tujuan belum terbaca') AS tujuan,
                            rk.TUJUAN_RUANGAN AS tujuan_ruangan_kode,
                            COALESCE(NULLIF(TRIM(dest.DESKRIPSI),''),'Belum diisi / belum terpetakan') AS tujuan_ruangan
                        FROM pendaftaran.rujukan_keluar rk
                        LEFT JOIN pendaftaran.kunjungan k ON k.NOMOR=rk.KUNJUNGAN
                        LEFT JOIN master.ruangan r ON r.ID=k.RUANGAN
                        LEFT JOIN master.ppk f ON f.ID=rk.TUJUAN
                        LEFT JOIN (
                            SELECT ID,CASE WHEN COUNT(DISTINCT NULLIF(TRIM(DESKRIPSI),''))=1
                                THEN MIN(NULLIF(TRIM(DESKRIPSI),'')) ELSE NULL END AS DESKRIPSI
                            FROM master.referensi WHERE JENIS=70 GROUP BY ID
                        ) dest ON dest.ID=rk.TUJUAN_RUANGAN
                        WHERE rk.STATUS=1 AND rk.TANGGAL>=? AND rk.TANGGAL<?
                            AND (k.NOMOR IS NULL OR k.STATUS IN (1,2))
                    )
                    SELECT asal_kode,asal,tujuan_kode,tujuan,tujuan_ruangan_kode,tujuan_ruangan,
                        COUNT(*) AS jumlah FROM paths
                    GROUP BY asal_kode,asal,tujuan_kode,tujuan,tujuan_ruangan_kode,tujuan_ruangan
                    ORDER BY jumlah DESC,asal,tujuan,tujuan_ruangan", [$from, $to]);
                    return ['basis' => 'dokumen_rujukan_semua_layanan', 'unit' => 'kunjungan_tujuan',
                        'total' => array_sum(array_map(static fn ($r) => (int) $r->jumlah, $rows)), 'rows' => $rows];
                }),
            ],
        ];
    }

    public static function summarizeSpri(array $rows, string $now): array
    {
        $result = ['stagnan_aktif' => 0, 'spri_aktif' => 0, 'menunggu_sampai_6jam' => 0, 'waktu_tidak_valid' => 0];
        foreach ($rows as $row) {
            $arrival = CarbonImmutable::parse($row->MASUK, 'Asia/Jakarta');
            $issued = CarbonImmutable::parse($row->terbit, 'Asia/Jakarta');
            if ($issued->lessThan($arrival)) { $result['waktu_tidak_valid']++; continue; }
            $elapsed = CarbonImmutable::parse($now, 'Asia/Jakarta')->getTimestamp() - $issued->getTimestamp();
            if ($elapsed < 0) { $result['waktu_tidak_valid']++; continue; }
            $late = $elapsed > 21600;
            $active = !$row->sudah_ri && ($row->KELUAR === null || $row->KELUAR > $now);
            if ($active) {
                $result['spri_aktif']++;
                if ($late) $result['stagnan_aktif']++;
                else $result['menunggu_sampai_6jam']++;
            }
        }
        return $result;
    }

    private function beds(): array
    {
        // Fail closed if this installation uses different key or class columns.
        $columns = DB::select("SELECT TABLE_NAME,COLUMN_NAME FROM information_schema.COLUMNS
            WHERE TABLE_SCHEMA='master' AND TABLE_NAME IN ('ruangan','ruang_kamar','ruang_kamar_tidur')");
        $known = [];
        foreach ($columns as $column) $known[$column->TABLE_NAME][] = strtoupper($column->COLUMN_NAME);
        foreach (['ruangan' => ['ID','DESKRIPSI','JENIS_KUNJUNGAN'],
            'ruang_kamar' => ['ID','RUANGAN','KELAS','STATUS'],
            'ruang_kamar_tidur' => ['RUANG_KAMAR','STATUS','BAYANGAN']] as $table => $required) {
            if (array_diff($required, $known[$table] ?? [])) throw new RuntimeException('Bed schema needs mapping');
        }
        $rows = DB::select("SELECT r.ID AS kode,r.DESKRIPSI AS ruangan,rk.KELAS AS kelas,
            SUM(CASE WHEN b.STATUS=1 THEN 1 ELSE 0 END) AS kosong,
            SUM(CASE WHEN b.STATUS=2 THEN 1 ELSE 0 END) AS dipesan,
            SUM(CASE WHEN b.STATUS=3 THEN 1 ELSE 0 END) AS terisi,
            SUM(CASE WHEN b.STATUS NOT IN (1,2,3) THEN 1 ELSE 0 END) AS lainnya,
            COUNT(*) AS total FROM master.ruangan r
            JOIN master.ruang_kamar rk ON rk.RUANGAN=r.ID AND rk.STATUS=1
            JOIN master.ruang_kamar_tidur b ON b.RUANG_KAMAR=rk.ID AND b.STATUS<>0 AND b.BAYANGAN<>1
            WHERE r.JENIS_KUNJUNGAN=3 GROUP BY r.ID,r.DESKRIPSI,rk.KELAS ORDER BY r.DESKRIPSI,rk.KELAS");
        // Authoritative master labels; do not equate numeric IDs with class numbers.
        // Historical/inactive references can still label active rooms, so no STATUS filter here.
        $references = DB::select('SELECT ID,DESKRIPSI FROM master.referensi WHERE JENIS=19');
        $labels = [];
        foreach ($references as $reference) {
            if (trim((string) $reference->DESKRIPSI) !== '') {
                $labels[(string) $reference->ID] = trim((string) $reference->DESKRIPSI);
            }
        }
        foreach ($rows as $row) {
            $row->kelas_label = $labels[(string) $row->kelas]
                ?? config('dashboard_operasional.kelas', [])[(string) $row->kelas]
                ?? 'Kode kelas '.($row->kelas ?? 'belum tercatat');
        }
        return ['rows' => $rows, 'kosong' => array_sum(array_column($rows, 'kosong')),
            'dipesan' => array_sum(array_column($rows, 'dipesan')), 'terisi' => array_sum(array_column($rows, 'terisi'))];
    }


    private function reservations(string $from, string $to, string $now): array
    {
        // Count creation events, including requests subsequently cancelled/expired/used.
        // Historical requests must not be removed when a room/bed is disabled today.
        $rows = DB::select("SELECT r.ID AS kode,COALESCE(r.DESKRIPSI,'Ruangan belum terpetakan') AS ruangan,
            rk.ID AS kode_kamar,COALESCE(rk.KAMAR,'Kamar belum terpetakan') AS kamar,rk.KELAS AS kelas,
            b.ID AS kode_bed,COALESCE(b.TEMPAT_TIDUR,'Bed belum terpetakan') AS bed,COUNT(*) AS jumlah
            FROM pendaftaran.reservasi res
            LEFT JOIN master.ruang_kamar_tidur b ON b.ID=res.RUANG_KAMAR_TIDUR
            LEFT JOIN master.ruang_kamar rk ON rk.ID=b.RUANG_KAMAR
            LEFT JOIN master.ruangan r ON r.ID=rk.RUANGAN
            WHERE res.TANGGAL>=? AND res.TANGGAL<? AND res.TANGGAL<=?
                AND (b.ID IS NULL OR b.BAYANGAN<>1)
                AND (r.JENIS_KUNJUNGAN=3 OR r.ID IS NULL)
            GROUP BY r.ID,r.DESKRIPSI,rk.ID,rk.KAMAR,rk.KELAS,b.ID,b.TEMPAT_TIDUR
            ORDER BY jumlah DESC,r.DESKRIPSI,rk.KAMAR,b.TEMPAT_TIDUR", [$from, $to, $now]);
        $room = []; $chambers = []; $beds = []; $unmapped = 0;
        foreach ($rows as $row) {
            $count = (int) $row->jumlah;
            if ($row->kode === null) { $unmapped += $count; continue; }
            $key = (string) $row->kode;
            $room[$key] ??= ['kode'=>$key,'label'=>(string) $row->ruangan,'jumlah'=>0];
            $room[$key]['jumlah'] += $count;
            $key = (string) $row->kode_kamar;
            $chambers[$key] ??= ['kode'=>$key,'label'=>$row->ruangan.' / Kamar '.$row->kamar,'jumlah'=>0];
            $chambers[$key]['jumlah'] += $count;
            $beds[] = ['kode'=>(string) $row->kode_bed,'label'=>$row->ruangan.' / '.$row->kamar.' / Bed '.$row->bed,'jumlah'=>$count];
        }
        foreach ([$room, $chambers, $beds] as $i => $values) {
            $values = array_values($values);
            usort($values, static fn ($a,$b) => ($b['jumlah'] <=> $a['jumlah']) ?: strcmp($a['label'],$b['label']));
            if ($i===0) $room=$values; elseif ($i===1) $chambers=$values; else $beds=$values;
        }
        return ['basis'=>'reservasi_dibuat_semua_status','jumlah'=>array_sum(array_column($room,'jumlah')),
            'ruangan'=>$room,'kamar'=>$chambers,'bed'=>$beds,'belum_terpetakan'=>$unmapped];
    }

    public function pendapatan(DashboardPeriod $period): array
    {
        $from = $period->start->format('Y-m-d H:i:s'); $to = $period->end->format('Y-m-d H:i:s');
        return ['basis' => 'penerimaan_kasir_v11_9', 'generated_at' => CarbonImmutable::now('Asia/Jakarta')->format('Y-m-d H:i:s'),
            'sections' => ['penerimaan' => $this->section(fn () => $this->penerimaanPasien($from, $to))]];
    }

    private function penerimaanPasien(string $from, string $to): array
    {
        // Confirmed from this RS master: JENIS=10, ID=1 = Tanpa Asuransi / Umum.
        $references = DB::select('SELECT DISTINCT ID FROM master.referensi WHERE JENIS=10 AND ID IN (1,2)');
        if (count($references) !== 2) throw new RuntimeException('Umum / BPJS reference missing');
        // Receipt rules follow the supplied CetakSetoranKasir and NonTunai procedures.
        // Use one receipt row, not joins to bill details or multiple payer records.
        $base = "WITH all_receipts AS (
            SELECT pt.NOMOR,pt.TANGGAL,pt.JENIS AS jenis,tg.JENIS AS jenis_tagihan,
                CASE WHEN pt.JENIS IN (1,4) THEN ROUND(pt.TOTAL) ELSE pt.TOTAL END AS jumlah,
                CASE WHEN tg.JENIS=2 THEN pel.TAGIHAN_PIUTANG ELSE tg.ID END AS tagihan_asal
            FROM pembayaran.pembayaran_tagihan pt
            JOIN pembayaran.tagihan tg ON tg.ID=pt.TAGIHAN
            LEFT JOIN pembayaran.pelunasan_piutang_pasien pel ON tg.JENIS=2 AND pel.ID=tg.REF
            WHERE pt.TANGGAL<?
            AND (
                (tg.JENIS=1 AND pt.JENIS=1 AND pt.STATUS=2 AND pt.JENIS_LAYANAN_ID=1 AND pt.TOTAL>0
                    AND EXISTS (SELECT 1 FROM pembayaran.transaksi_kasir tk WHERE tk.NOMOR=pt.REF))
                OR (tg.JENIS=2 AND pt.JENIS IN (1,4) AND pt.STATUS=2 AND pt.JENIS_LAYANAN_ID=1 AND pt.TOTAL>0
                    AND EXISTS (SELECT 1 FROM pembayaran.transaksi_kasir tk WHERE tk.NOMOR=pt.REF))
                OR (tg.JENIS=1 AND pt.JENIS=2 AND pt.STATUS<>0
                    AND EXISTS (SELECT 1 FROM pembayaran.transaksi_kasir tk
                        WHERE tk.NOMOR=pt.TRANSAKSI_KASIR_NOMOR AND tk.STATUS IN (1,2)))
                OR (tg.JENIS=2 AND pt.JENIS=5 AND pt.STATUS<>0
                    AND EXISTS (SELECT 1 FROM pembayaran.transaksi_kasir tk
                        WHERE tk.NOMOR=pt.TRANSAKSI_KASIR_NOMOR AND tk.STATUS IN (1,2)))
            )
        ), receipts AS (
            SELECT * FROM all_receipts WHERE TANGGAL>=? AND TANGGAL<?
        ), registration AS (
            SELECT TAGIHAN,MIN(PENDAFTARAN) AS nopen
            FROM pembayaran.tagihan_pendaftaran WHERE STATUS=1 AND UTAMA=1
            GROUP BY TAGIHAN HAVING COUNT(DISTINCT PENDAFTARAN)=1
        )
        , upgrade_basis AS (
            SELECT ptj.TAGIHAN,ptj.KELAS,
                (CASE WHEN ptj.NAIK_KELAS=1 THEN ptj.TOTAL_NAIK_KELAS
                    WHEN ptj.NAIK_KELAS_VIP=1 THEN ptj.TARIF_INACBG_KELAS1 ELSE t.TOTAL END
                    + COALESCE(ptj.SELISIH_MINIMAL,0)) AS dasar_tagihan,
                pembayaran.getTotalPenjaminTagihan(t.ID) AS jaminan,
                pembayaran.getTotalDiskon(t.ID)+pembayaran.getTotalDiskonDokter(t.ID) AS diskon,
                pembayaran.getTotalSubsidiTagihan(t.ID) AS subsidi,t.PEMBULATAN,
                CASE WHEN EXISTS(SELECT 1 FROM pendaftaran.penjamin pj WHERE pj.NOPEN=reg.nopen AND pj.JENIS=2
                        AND pj.KELAS BETWEEN 1 AND 3 AND ptj.KELAS BETWEEN 1 AND 5 AND ptj.KELAS>pj.KELAS)
                    AND NOT EXISTS(SELECT 1 FROM pendaftaran.penjamin pj WHERE pj.NOPEN=reg.nopen
                        AND (pj.JENIS IS NULL OR pj.JENIS<>2 OR pj.KELAS IS NULL OR pj.KELAS NOT BETWEEN 1 AND 3))
                    AND (SELECT COUNT(DISTINCT pj.KELAS) FROM pendaftaran.penjamin pj WHERE pj.NOPEN=reg.nopen AND pj.JENIS=2)=1
                    THEN 1 ELSE 0 END AS kelas_valid
            FROM pembayaran.penjamin_tagihan ptj JOIN pembayaran.tagihan t ON t.ID=ptj.TAGIHAN
            JOIN registration reg ON reg.TAGIHAN=t.ID
            WHERE ptj.PENJAMIN=2 AND ptj.KE=1 AND t.STATUS IN (1,2)
                AND (ptj.NAIK_KELAS=1 OR ptj.NAIK_KELAS_VIP=1 OR ptj.NAIK_DIATAS_VIP=1)
                AND EXISTS(SELECT 1 FROM receipts chosen WHERE chosen.tagihan_asal=t.ID)
        ), upgrade_obligation AS (
            SELECT b.*,CASE WHEN dasar_tagihan-jaminan-diskon-subsidi>0
                THEN ROUND(dasar_tagihan-jaminan-diskon-subsidi)+COALESCE(ROUND(PEMBULATAN),0)
                ELSE 0 END AS kewajiban FROM upgrade_basis b
        ), all_paid AS (
            SELECT tagihan_asal,SUM(jumlah) AS dibayar FROM all_receipts r
            WHERE EXISTS(SELECT 1 FROM upgrade_basis b WHERE b.TAGIHAN=r.tagihan_asal) GROUP BY tagihan_asal
        ), upgrade_verified AS (
            SELECT b.*,a.dibayar,CASE WHEN b.kelas_valid=1 AND b.kewajiban>0
                AND ABS(a.dibayar-b.kewajiban)<=0.5 THEN 1 ELSE 0 END AS cocok
            FROM upgrade_obligation b LEFT JOIN all_paid a ON a.tagihan_asal=b.TAGIHAN
        ), classified AS (
            SELECT r.*,reg.nopen,CASE
                WHEN EXISTS (SELECT 1 FROM pendaftaran.penjamin pj WHERE pj.NOPEN=reg.nopen AND pj.JENIS=1)
                    AND NOT EXISTS (SELECT 1 FROM pendaftaran.penjamin pj WHERE pj.NOPEN=reg.nopen
                        AND (pj.JENIS IS NULL OR pj.JENIS<>1)) THEN 'umum'
                WHEN EXISTS (SELECT 1 FROM pendaftaran.penjamin pj WHERE pj.NOPEN=reg.nopen AND pj.JENIS=2)
                    AND EXISTS (SELECT 1 FROM pembayaran.penjamin_tagihan ptj WHERE ptj.TAGIHAN=r.tagihan_asal AND ptj.PENJAMIN=2
                        AND (COALESCE(ptj.NAIK_KELAS,0)>0 OR COALESCE(ptj.NAIK_KELAS_VIP,0)>0
                            OR COALESCE(ptj.NAIK_DIATAS_VIP,0)>0))
                    THEN CASE WHEN EXISTS(SELECT 1 FROM upgrade_verified v WHERE v.TAGIHAN=r.tagihan_asal AND v.cocok=1)
                        THEN 'bpjs_naik_kelas' ELSE 'bpjs_belum_verifikasi' END
                ELSE NULL END AS kelompok
            FROM receipts r JOIN registration reg ON reg.TAGIHAN=r.tagihan_asal
            JOIN pendaftaran.pendaftaran p ON p.NOMOR=reg.nopen
            WHERE (r.jenis<>5 OR r.jenis_tagihan<>2 OR p.STATUS<>0)
        )
        ";
        $bindings = [CarbonImmutable::now('Asia/Jakarta')->format('Y-m-d H:i:s'), $from, $to];
        $rows = DB::select($base . "SELECT DATE(TANGGAL) AS tanggal,SUM(CASE WHEN kelompok IN ('umum','bpjs_naik_kelas') THEN 1 ELSE 0 END) AS transaksi,
            SUM(CASE WHEN kelompok='bpjs_belum_verifikasi' THEN jumlah ELSE 0 END) AS perlu_verifikasi,
            SUM(CASE WHEN kelompok='bpjs_belum_verifikasi' THEN 1 ELSE 0 END) AS transaksi_perlu_verifikasi,
            SUM(CASE WHEN kelompok='umum' THEN 1 ELSE 0 END) AS transaksi_umum,
            SUM(CASE WHEN kelompok='bpjs_naik_kelas' THEN 1 ELSE 0 END) AS transaksi_naik_kelas,
            SUM(CASE WHEN kelompok='umum' THEN jumlah ELSE 0 END) AS umum,
            SUM(CASE WHEN kelompok='bpjs_naik_kelas' THEN jumlah ELSE 0 END) AS naik_kelas
        FROM classified WHERE kelompok IS NOT NULL GROUP BY DATE(TANGGAL) ORDER BY tanggal", $bindings);
        return ['umum' => array_sum(array_column($rows, 'umum')),
            'naik_kelas' => array_sum(array_column($rows, 'naik_kelas')),
            'naik_kelas_status' => 'reconciled_class_payment',
            'scope' => 'umum_dan_iur_naik_kelas_terverifikasi',
            'verification' => ['mode'=>'full_settlement_reconciliation','rounding_tolerance'=>0.5,
                'as_of'=>CarbonImmutable::now('Asia/Jakarta')->format('Y-m-d H:i:s')],
            'perlu_verifikasi' => array_sum(array_column($rows, 'perlu_verifikasi')),
            'transaksi_perlu_verifikasi' => array_sum(array_column($rows, 'transaksi_perlu_verifikasi')),
            'rincian' => $this->rincianPembayaran($base, $bindings),
            'transaksi' => array_sum(array_column($rows, 'transaksi')),
            'transaksi_umum' => array_sum(array_column($rows, 'transaksi_umum')),
            'transaksi_naik_kelas' => array_sum(array_column($rows, 'transaksi_naik_kelas')), 'rows' => $rows];
    }

    private function rincianPembayaran(string $base, array $bindings): array
    {
        // Optional detail failures must not suppress successfully calculated receipts.
        try {
            $paid = $base . ", paid_bills AS (
                SELECT DATE(TANGGAL) AS tanggal,tagihan_asal,nopen,SUM(jumlah) AS pembayaran
                FROM classified WHERE kelompok='bpjs_naik_kelas'
                GROUP BY DATE(TANGGAL),tagihan_asal,nopen
            )";
            $bills = DB::select($paid . ", rights AS (
                SELECT NOPEN,MIN(COALESCE(KELAS,0)) AS kelas_min,MAX(COALESCE(KELAS,0)) AS kelas_max
                FROM pendaftaran.penjamin WHERE JENIS=2 GROUP BY NOPEN
            ), destinations AS (
                SELECT TAGIHAN,MIN(COALESCE(KELAS,0)) AS kelas_min,MAX(COALESCE(KELAS,0)) AS kelas_max
                FROM pembayaran.penjamin_tagihan
                WHERE PENJAMIN=2 AND KE=1 AND (COALESCE(NAIK_KELAS,0)>0 OR COALESCE(NAIK_KELAS_VIP,0)>0
                    OR COALESCE(NAIK_DIATAS_VIP,0)>0 OR COALESCE(TOTAL_NAIK_KELAS,0)>0)
                GROUP BY TAGIHAN
            )
            SELECT b.tanggal,b.pembayaran,v.dasar_tagihan,v.jaminan,v.diskon,v.subsidi,v.kewajiban,h.kelas_min AS asal_min,h.kelas_max AS asal_max,
                d.kelas_min AS tujuan_min,d.kelas_max AS tujuan_max
            FROM paid_bills b JOIN upgrade_verified v ON v.TAGIHAN=b.tagihan_asal AND v.cocok=1 LEFT JOIN rights h ON h.NOPEN=b.nopen
            LEFT JOIN destinations d ON d.TAGIHAN=b.tagihan_asal", $bindings);
            $references = DB::select('SELECT DISTINCT ID,DESKRIPSI FROM master.referensi WHERE JENIS=19');
            $labels = [];
            foreach ($references as $r) $labels[(int) $r->ID][trim((string) $r->DESKRIPSI)] = true;
            $days = [];
            $rights = [1 => 'Kelas III', 2 => 'Kelas II', 3 => 'Kelas I'];
            foreach ($bills as $bill) {
                $day = (string) $bill->tanggal;
                $days[$day] ??= ['tanggal' => $day, 'kelas' => [], 'tindakan' => [], 'jumlah_tindakan' => 0];
                $origin = $bill->asal_min == $bill->asal_max ? (int) $bill->asal_min : 0;
                $target = $bill->tujuan_min == $bill->tujuan_max ? (int) $bill->tujuan_min : -1;
                $from = $rights[$origin] ?? 'Hak kelas belum pasti';
                $names = array_keys($labels[$target] ?? []);
                $to = count($names) === 1 && $names[0] !== '' ? $names[0]
                    : ($target < 0 ? 'Beberapa kelas tujuan' : 'Kelas tujuan belum terpetakan');
                // A level count only makes sense for the standard III, II, I, VIP, VVIP ladder.
                $normal = strtoupper(preg_replace('/\s+/', '', $to));
                $rank = ['KELASIII'=>1,'KELAS3'=>1,'KELASII'=>2,'KELAS2'=>2,'KELASI'=>3,'KELAS1'=>3,'VIP'=>4,'VVIP'=>5][$normal] ?? null;
                $levels = isset($rights[$origin]) && $rank !== null && $rank > $origin ? $rank - $origin : null;
                $key = $from . '|' . $to;
                $days[$day]['kelas'][$key] ??= ['asal'=>$from,'tujuan'=>$to,'tingkat'=>$levels,'jumlah_tagihan'=>0,'pembayaran'=>0,'dasar_tagihan'=>0,'jaminan'=>0,'diskon'=>0,'subsidi'=>0,'selisih_tagihan'=>0];
                $days[$day]['kelas'][$key]['jumlah_tagihan']++;
                $days[$day]['kelas'][$key]['pembayaran'] += (float) $bill->pembayaran;
                foreach (['dasar_tagihan','jaminan','diskon','subsidi'] as $field) $days[$day]['kelas'][$key][$field] += (float) $bill->$field;
                $days[$day]['kelas'][$key]['selisih_tagihan'] += (float) $bill->kewajiban;
            }
            $actions = DB::select($paid . "
                SELECT b.tanggal,COALESCE(NULLIF(t.NAMA,''),'Nama tindakan belum terpetakan') AS nama,
                    SUM(rt.TARIF * rt.JUMLAH) AS nilai,COUNT(DISTINCT b.tagihan_asal) AS jumlah_tagihan
                FROM paid_bills b JOIN pembayaran.rincian_tagihan rt ON rt.TAGIHAN=b.tagihan_asal
                LEFT JOIN master.tarif_tindakan tt ON tt.ID=rt.TARIF_ID
                LEFT JOIN master.tindakan t ON t.ID=tt.TINDAKAN
                WHERE rt.JENIS=3 AND rt.STATUS IN (1,2)
                GROUP BY b.tanggal,COALESCE(NULLIF(t.NAMA,''),'Nama tindakan belum terpetakan')
                ORDER BY b.tanggal,nilai DESC,nama", $bindings);
            foreach ($actions as $action) {
                $day = (string) $action->tanggal;
                if (!isset($days[$day])) continue;
                $days[$day]['jumlah_tindakan']++;
                if (count($days[$day]['tindakan']) < 5) $days[$day]['tindakan'][] = [
                    'nama'=>(string) $action->nama,'nilai'=>(float) $action->nilai,'jumlah_tagihan'=>(int) $action->jumlah_tagihan];
            }
            ksort($days);
            foreach ($days as &$day) $day['kelas'] = array_values($day['kelas']);
            unset($day);
            return ['status'=>'ready','rows'=>array_values($days)];
        } catch (Throwable $error) {
            report($error);
            return ['status'=>'unavailable','message'=>'Rincian kelas dan tindakan belum dapat dimuat. Nominal penerimaan tetap berasal dari transaksi kasir.','rows'=>[]];
        }
    }

}
