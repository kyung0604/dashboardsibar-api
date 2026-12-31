<?php

namespace App\Services;

use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

final class DashboardSatuSehat
{
    /**
     * Ordered list of 16 modules returned by `kemkes-ihs.dashboardPengiriman`.
     *
     * @var array<string, array{key: string, label: string, is_master: bool, filterable: bool}>
     */
    private const MODULES = [
        'Organization' => ['key' => 'organization', 'label' => 'Organization', 'is_master' => true, 'filterable' => false],
        'Location' => ['key' => 'location', 'label' => 'Location', 'is_master' => true, 'filterable' => false],
        'Patient' => ['key' => 'patient', 'label' => 'Patient', 'is_master' => true, 'filterable' => true],
        'Practitioner' => ['key' => 'practitioner', 'label' => 'Practitioner', 'is_master' => true, 'filterable' => true],
        'Encounter' => ['key' => 'encounter', 'label' => 'Encounter', 'is_master' => false, 'filterable' => true],
        'Condition' => ['key' => 'condition', 'label' => 'Condition', 'is_master' => false, 'filterable' => true],
        'Observation' => ['key' => 'observation', 'label' => 'Observation', 'is_master' => false, 'filterable' => true],
        'Procedure' => ['key' => 'procedure', 'label' => 'Procedure', 'is_master' => false, 'filterable' => true],
        'Composition' => ['key' => 'composition', 'label' => 'Composition', 'is_master' => false, 'filterable' => true],
        'Medication' => ['key' => 'medication', 'label' => 'Medication', 'is_master' => false, 'filterable' => true],
        'Medication Request' => ['key' => 'medication_request', 'label' => 'Medication Request', 'is_master' => false, 'filterable' => true],
        'Medication Dispance' => ['key' => 'medication_dispanse', 'label' => 'Medication Dispense', 'is_master' => false, 'filterable' => true],
        'Service Request' => ['key' => 'service_request', 'label' => 'Service Request', 'is_master' => false, 'filterable' => true],
        'Specimen' => ['key' => 'specimen', 'label' => 'Specimen', 'is_master' => false, 'filterable' => true],
        'Diagnostic Report' => ['key' => 'diagnostic_report', 'label' => 'Diagnostic Report', 'is_master' => false, 'filterable' => true],
        'Allergy Intolerance' => ['key' => 'allergy_intolerance', 'label' => 'Allergy Intolerance', 'is_master' => false, 'filterable' => true],
    ];

    /**
     * NOPEN-scoped clinical child tables in `kemkes-ihs`.
     *
     * @var array<string, string>
     */
    private const CHILD_TABLES = [
        'condition' => 'Condition',
        'observation' => 'Observation',
        'procedure' => 'Procedure',
        'composition' => 'Composition',
        'medication' => 'Medication',
        'medication_request' => 'Medication Request',
        'medication_dispanse' => 'Medication Dispense',
        'service_request' => 'Service Request',
        'specimen' => 'Specimen',
        'diagnostic_report' => 'Diagnostic Report',
        'allergy_intolerance' => 'Allergy Intolerance',
    ];

    /**
     * Supported filterable resources for the failures endpoint.
     *
     * @var array<string, string>
     */
    public const FAILURE_RESOURCES = [
        'encounter' => 'Encounter',
        'condition' => 'Condition',
        'observation' => 'Observation',
        'procedure' => 'Procedure',
        'composition' => 'Composition',
        'medication' => 'Medication',
        'medication_request' => 'Medication Request',
        'medication_dispanse' => 'Medication Dispense',
        'service_request' => 'Service Request',
        'specimen' => 'Specimen',
        'diagnostic_report' => 'Diagnostic Report',
        'allergy_intolerance' => 'Allergy Intolerance',
        'patient' => 'Patient',
        'practitioner' => 'Practitioner',
    ];

    public function summary(DashboardPeriod $period): array
    {
        $from = $period->startDate.' 00:00:00';
        $to = $period->endDate.' 23:59:59';
        $generatedAt = CarbonImmutable::now('Asia/Jakarta')->format('Y-m-d H:i:s');

        $spRows = DB::select('CALL `kemkes-ihs`.dashboardPengiriman(?, ?)', [$from, $to]);

        $modules = [];
        $totalBerhasil = 0;
        $totalKeseluruhan = 0;
        $totalGagal = 0;
        $totalAntre = 0;
        $completeModules = [];
        $encounter = ['berhasil' => 0, 'total' => 0, 'persen' => 0.0, 'gagal' => 0, 'antre' => 0];

        foreach ($spRows as $row) {
            $rawName = (string) ($row->NAMA ?? '');
            $meta = self::MODULES[$rawName] ?? [
                'key' => strtolower(str_replace(' ', '_', $rawName)),
                'label' => $rawName,
                'is_master' => false,
                'filterable' => false,
            ];

            $berhasil = (int) ($row->MEMILIKI_ID ?? 0);
            $belum = (int) ($row->TDK_MEMILIKI_ID ?? 0);
            $antre = (int) ($row->MENUNGGU_DIKIRIM ?? 0);
            $gagal = (int) ($row->GAGAL_DITAHAN ?? 0);
            $total = (int) ($row->TOTAL ?? 0);
            $persen = $total > 0 ? round($berhasil * 100 / $total, 1) : 100.0;
            $isComplete = $total > 0 && $berhasil === $total;

            $totalBerhasil += $berhasil;
            $totalKeseluruhan += $total;
            $totalGagal += $gagal;
            $totalAntre += $antre;

            if ($isComplete) {
                $completeModules[] = $meta['label'];
            }

            if ($meta['key'] === 'encounter') {
                $encounter = [
                    'berhasil' => $berhasil,
                    'total' => $total,
                    'persen' => $persen,
                    'gagal' => $gagal,
                    'antre' => $antre,
                ];
            }

            $modules[] = [
                'key' => $meta['key'],
                'nama' => $meta['label'],
                'nama_sp' => $rawName,
                'berhasil' => $berhasil,
                'belum' => $belum,
                'antre' => $antre,
                'gagal' => $gagal,
                'total' => $total,
                'persen' => $persen,
                'is_master' => $meta['is_master'],
                'is_complete' => $isComplete,
                'filterable' => $meta['filterable'],
            ];
        }

        $trendRows = DB::select("
            SELECT DATE(p.TANGGAL) AS tanggal,
                COUNT(*) AS total_kunjungan,
                SUM(CASE WHEN e.id IS NOT NULL THEN 1 ELSE 0 END) AS berhasil,
                SUM(CASE WHEN e.id IS NULL AND e.send = 1 THEN 1 ELSE 0 END) AS antre,
                SUM(CASE WHEN e.id IS NULL AND e.send = 0 THEN 1 ELSE 0 END) AS gagal,
                SUM(CASE WHEN e.refId IS NULL THEN 1 ELSE 0 END) AS belum_antre
            FROM pendaftaran.pendaftaran p
            LEFT JOIN `kemkes-ihs`.encounter e ON e.refId = p.NOMOR
            WHERE p.TANGGAL BETWEEN ? AND ? AND p.STATUS != 0
            GROUP BY DATE(p.TANGGAL)
            ORDER BY tanggal ASC
        ", [$from, $to]);

        $trenHarian = array_map(static fn (object $r): array => [
            'tanggal' => (string) $r->tanggal,
            'total_kunjungan' => (int) $r->total_kunjungan,
            'berhasil' => (int) $r->berhasil,
            'antre' => (int) $r->antre,
            'gagal' => (int) $r->gagal,
            'belum_antre' => (int) $r->belum_antre,
        ], $trendRows);

        return [
            'basis' => 'satusehat_v1',
            'generated_at' => $generatedAt,
            'kpi' => [
                'total_berhasil' => $totalBerhasil,
                'total_keseluruhan' => $totalKeseluruhan,
                'capaian_persen' => $totalKeseluruhan > 0 ? round($totalBerhasil * 100 / $totalKeseluruhan, 1) : 0.0,
                'total_gagal' => $totalGagal,
                'total_antre' => $totalAntre,
                'encounter' => $encounter,
                'modul_100_persen' => $completeModules,
            ],
            'modules' => $modules,
            'tren_harian' => $trenHarian,
        ];
    }

    public function bundles(DashboardPeriod $period, string $q, string $status, int $page, int $limit): array
    {
        $from = $period->startDate.' 00:00:00';
        $to = $period->endDate.' 23:59:59';
        $offset = ($page - 1) * $limit;

        $where = ['p.TANGGAL BETWEEN ? AND ?', 'p.STATUS != 0'];
        $bindings = [$from, $to];

        if ($q !== '') {
            if (ctype_digit($q)) {
                $where[] = '(p.NOMOR = ? OR p.NOMOR LIKE ? OR p.NORM = ? OR pas.NAMA LIKE ?)';
                $bindings[] = $q;
                $bindings[] = $q.'%';
                $bindings[] = (int) $q;
                $bindings[] = '%'.$q.'%';
            } else {
                $where[] = '(p.NOMOR LIKE ? OR pas.NAMA LIKE ?)';
                $bindings[] = $q.'%';
                $bindings[] = '%'.$q.'%';
            }
        }

        if ($status === 'gagal') {
            $childFails = array_map(
                static fn (string $tbl): string => "EXISTS (SELECT 1 FROM `kemkes-ihs`.`{$tbl}` t WHERE t.nopen = p.NOMOR AND t.id IS NULL AND t.send = 0)",
                array_keys(self::CHILD_TABLES),
            );
            $where[] = '(pat.refId IS NULL OR (pat.id IS NULL AND pat.statusRequest = 0) OR e.refId IS NULL OR (e.id IS NULL AND e.send = 0) OR '.implode(' OR ', $childFails).')';
        } elseif ($status === 'antre') {
            $childQueues = array_map(
                static fn (string $tbl): string => "EXISTS (SELECT 1 FROM `kemkes-ihs`.`{$tbl}` t WHERE t.nopen = p.NOMOR AND t.id IS NULL AND t.send = 1)",
                array_keys(self::CHILD_TABLES),
            );
            $where[] = '((pat.id IS NULL AND pat.statusRequest = 1) OR (e.id IS NULL AND e.send = 1) OR '.implode(' OR ', $childQueues).')';
        } elseif ($status === 'lengkap') {
            $childNoIncomplete = array_map(
                static fn (string $tbl): string => "NOT EXISTS (SELECT 1 FROM `kemkes-ihs`.`{$tbl}` t WHERE t.nopen = p.NOMOR AND t.id IS NULL)",
                array_keys(self::CHILD_TABLES),
            );
            $where[] = '(pat.id IS NOT NULL AND e.id IS NOT NULL AND '.implode(' AND ', $childNoIncomplete).')';
        }

        $whereSql = implode(' AND ', $where);

        $countRow = DB::selectOne("
            SELECT COUNT(*) AS total
            FROM pendaftaran.pendaftaran p
            JOIN master.pasien pas ON pas.NORM = p.NORM
            LEFT JOIN `kemkes-ihs`.patient pat ON pat.refId = p.NORM
            LEFT JOIN `kemkes-ihs`.encounter e ON e.refId = p.NOMOR
            WHERE {$whereSql}
        ", $bindings);

        $total = (int) ($countRow->total ?? 0);

        $visitRows = DB::select("
            SELECT p.NOMOR AS nopen, p.NORM AS norm, pas.NAMA AS nama, p.TANGGAL AS tgl_kunjungan,
                COALESCE(NULLIF(TRIM(r.DESKRIPSI), ''), '-') AS ruangan,
                COALESCE(NULLIF(TRIM(CONCAT_WS(' ', NULLIF(TRIM(peg.GELAR_DEPAN), ''), TRIM(peg.NAMA), NULLIF(TRIM(peg.GELAR_BELAKANG), ''))), ''), '-') AS dpjp,
                pat.refId AS pat_ref_id, pat.id AS patient_id, pat.statusRequest AS patient_status_request, pat.nik AS patient_nik,
                e.refId AS enc_ref_id, e.id AS encounter_id, e.send AS encounter_send
            FROM pendaftaran.pendaftaran p
            JOIN master.pasien pas ON pas.NORM = p.NORM
            LEFT JOIN `kemkes-ihs`.patient pat ON pat.refId = p.NORM
            LEFT JOIN `kemkes-ihs`.encounter e ON e.refId = p.NOMOR
            LEFT JOIN pendaftaran.tujuan_pasien tp ON tp.NOPEN = p.NOMOR
            LEFT JOIN master.ruangan r ON r.ID = tp.RUANGAN
            LEFT JOIN master.dokter dok ON dok.ID = tp.DOKTER
            LEFT JOIN master.pegawai peg ON peg.NIP = dok.NIP
            WHERE {$whereSql}
            ORDER BY p.TANGGAL DESC, p.NOMOR DESC
            LIMIT ? OFFSET ?
        ", [...$bindings, $limit, $offset]);

        $nopens = array_values(array_unique(array_map(static fn (object $r): string => (string) $r->nopen, $visitRows)));
        $childAgg = $this->aggregateChildResourcesForNopens($nopens);

        $items = [];
        foreach ($visitRows as $row) {
            $nopen = (string) $row->nopen;
            $berhasil = 0;
            $antre = 0;
            $gagal = 0;

            if ($row->patient_id !== null && $row->patient_id !== '') {
                $berhasil++;
            } elseif ($row->pat_ref_id !== null && (int) $row->patient_status_request === 1) {
                $antre++;
            } else {
                $gagal++;
            }

            if ($row->encounter_id !== null && $row->encounter_id !== '') {
                $berhasil++;
            } elseif ($row->enc_ref_id !== null && (int) $row->encounter_send === 1) {
                $antre++;
            } else {
                $gagal++;
            }

            $resourceSummary = $childAgg[$nopen] ?? [];
            foreach ($resourceSummary as $counts) {
                $berhasil += $counts['berhasil'];
                $antre += $counts['antre'];
                $gagal += $counts['gagal'];
            }

            $overallStatus = $gagal > 0 ? 'gagal' : ($antre > 0 ? 'antre' : 'lengkap');

            $items[] = [
                'nopen' => $nopen,
                'norm' => (int) $row->norm,
                'nama' => trim((string) $row->nama),
                'tgl_kunjungan' => (string) $row->tgl_kunjungan,
                'ruangan' => trim((string) $row->ruangan),
                'dpjp' => trim((string) $row->dpjp),
                'patient_id' => $row->patient_id,
                'encounter_id' => $row->encounter_id,
                'berhasil' => $berhasil,
                'antre' => $antre,
                'gagal' => $gagal,
                'total' => $berhasil + $antre + $gagal,
                'status' => $overallStatus,
                'status_label' => $overallStatus === 'lengkap' ? 'Lengkap' : ($overallStatus === 'antre' ? 'Antre' : 'Ada Gagal'),
                'resources' => $resourceSummary,
            ];
        }

        return [
            'basis' => 'satusehat_bundles_v1',
            'page' => $page,
            'limit' => $limit,
            'total' => $total,
            'total_pages' => max(1, (int) ceil($total / $limit)),
            'rows' => $items,
        ];
    }

    public function bundleDetail(string $nopen): ?array
    {
        $headerRow = DB::selectOne("
            SELECT p.NOMOR AS nopen, p.NORM AS norm, pas.NAMA AS nama, p.TANGGAL AS tgl_kunjungan, p.STATUS AS status_pendaftaran,
                COALESCE(NULLIF(TRIM(r.DESKRIPSI), ''), '-') AS ruangan,
                COALESCE(NULLIF(TRIM(CONCAT_WS(' ', NULLIF(TRIM(peg.GELAR_DEPAN), ''), TRIM(peg.NAMA), NULLIF(TRIM(peg.GELAR_BELAKANG), ''))), ''), '-') AS dpjp,
                kip.NOMOR AS master_nik,
                pat.refId AS pat_ref_id, pat.id AS patient_id, pat.nik AS patient_nik, pat.statusRequest AS patient_status_request, pat.getDate AS patient_get_date,
                e.refId AS enc_ref_id, e.id AS encounter_id, e.send AS encounter_send, e.subject AS enc_subject, e.participant AS enc_participant,
                e.location AS enc_location, e.period AS enc_period, e.status AS enc_status, e.sendDate AS enc_send_date
            FROM pendaftaran.pendaftaran p
            JOIN master.pasien pas ON pas.NORM = p.NORM
            LEFT JOIN master.kartu_identitas_pasien kip ON kip.NORM = p.NORM AND kip.JENIS = 1
            LEFT JOIN `kemkes-ihs`.patient pat ON pat.refId = p.NORM
            LEFT JOIN `kemkes-ihs`.encounter e ON e.refId = p.NOMOR
            LEFT JOIN pendaftaran.tujuan_pasien tp ON tp.NOPEN = p.NOMOR
            LEFT JOIN master.ruangan r ON r.ID = tp.RUANGAN
            LEFT JOIN master.dokter dok ON dok.ID = tp.DOKTER
            LEFT JOIN master.pegawai peg ON peg.NIP = dok.NIP
            WHERE p.NOMOR = ?
            LIMIT 1
        ", [$nopen]);

        if (!$headerRow) {
            return null;
        }

        $nik = trim((string) ($headerRow->patient_nik ?: $headerRow->master_nik ?: ''));
        $patientNikStatus = $this->patientNikStatus($headerRow->pat_ref_id !== null, $headerRow->patient_id, (int) ($headerRow->patient_status_request ?? 0), $nik);

        $resources = [];

        // 1. Patient
        [$patStatus, $patReason, $patPic] = $this->diagnosePatient(
            $headerRow->pat_ref_id !== null,
            $headerRow->patient_id,
            (int) ($headerRow->patient_status_request ?? 0),
            $nik
        );
        $resources[] = [
            'resource' => 'patient',
            'resource_label' => 'Patient',
            'ref_id' => (string) $headerRow->norm,
            'satusehat_id' => $headerRow->patient_id,
            'status' => $patStatus,
            'status_label' => $this->statusLabel($patStatus),
            'detail_item' => $nik !== '' ? 'No. RM '.$headerRow->norm.' · NIK '.$this->maskNik($nik) : 'No. RM '.$headerRow->norm.' (NIK kosong)',
            'penyebab_singkat' => $patReason,
            'unit_pic' => $patPic,
            'send_date' => $headerRow->patient_get_date,
        ];

        // 2. Encounter
        if ($headerRow->enc_ref_id === null) {
            $resources[] = [
                'resource' => 'encounter',
                'resource_label' => 'Encounter',
                'ref_id' => $nopen,
                'satusehat_id' => null,
                'status' => 'gagal',
                'status_label' => 'Gagal',
                'detail_item' => 'Kunjungan '.$headerRow->ruangan,
                'penyebab_singkat' => 'Kunjungan belum terbentuk di antrean SATUSEHAT (belum selesai / belum consent)',
                'unit_pic' => 'Yanmed',
                'send_date' => null,
            ];
        } else {
            [$encStatus, $encReason, $encPic] = $this->diagnoseEncounter($headerRow);
            $resources[] = [
                'resource' => 'encounter',
                'resource_label' => 'Encounter',
                'ref_id' => $nopen,
                'satusehat_id' => $headerRow->encounter_id,
                'status' => $encStatus,
                'status_label' => $this->statusLabel($encStatus),
                'detail_item' => 'Kunjungan '.$headerRow->ruangan.($headerRow->enc_status ? ' ('.$headerRow->enc_status.')' : ''),
                'penyebab_singkat' => $encReason,
                'unit_pic' => $encPic,
                'send_date' => $headerRow->enc_send_date,
            ];
        }

        // 3..13 Child resources by NOPEN
        foreach (self::CHILD_TABLES as $table => $label) {
            $rows = $this->fetchChildRowsForNopen($table, $nopen);
            $successProcCodes = [];
            if ($table === 'procedure') {
                foreach ($rows as $r) {
                    if ($r->id !== null && $r->id !== '') {
                        $c = $this->firstCodingCode($r->code ?? null);
                        if ($c !== null) {
                            $successProcCodes[$c] = true;
                        }
                    }
                }
            }

            foreach ($rows as $r) {
                $hasDuplicateProc = false;
                if ($table === 'procedure' && ($r->id === null || $r->id === '')) {
                    $c = $this->firstCodingCode($r->code ?? null);
                    $hasDuplicateProc = $c !== null && isset($successProcCodes[$c]);
                }

                [$st, $reason, $pic] = $this->diagnoseChildResource($table, $r, $hasDuplicateProc);
                $resources[] = [
                    'resource' => $table,
                    'resource_label' => $label,
                    'ref_id' => (string) ($r->refId ?? ''),
                    'satusehat_id' => $r->id,
                    'status' => $st,
                    'status_label' => $this->statusLabel($st),
                    'detail_item' => $this->extractDetailItem($table, $r),
                    'penyebab_singkat' => $reason,
                    'unit_pic' => $pic,
                    'send_date' => $r->sendDate ?? null,
                ];
            }
        }

        $counts = ['berhasil' => 0, 'antre' => 0, 'gagal' => 0, 'total' => count($resources)];
        foreach ($resources as $item) {
            $counts[$item['status']]++;
        }

        return [
            'basis' => 'satusehat_bundle_detail_v1',
            'header' => [
                'nopen' => (string) $headerRow->nopen,
                'norm' => (int) $headerRow->norm,
                'nama' => trim((string) $headerRow->nama),
                'tgl_kunjungan' => (string) $headerRow->tgl_kunjungan,
                'ruangan' => trim((string) $headerRow->ruangan),
                'dpjp' => trim((string) $headerRow->dpjp),
                'patient_id' => $headerRow->patient_id,
                'patient_nik_status' => $patientNikStatus,
                'encounter_id' => $headerRow->encounter_id,
            ],
            'summary_counts' => $counts,
            'resources' => $resources,
        ];
    }

    public function failures(DashboardPeriod $period, string $resource, string $status, string $q, int $page, int $limit): array
    {
        $from = $period->startDate.' 00:00:00';
        $to = $period->endDate.' 23:59:59';
        $offset = ($page - 1) * $limit;

        if ($resource === 'patient') {
            return $this->patientFailures($from, $to, $status, $q, $page, $limit, $offset);
        }

        if ($resource === 'practitioner') {
            return $this->practitionerFailures($from, $to, $status, $q, $page, $limit, $offset);
        }

        return $this->visitResourceFailures($resource, $from, $to, $status, $q, $page, $limit, $offset);
    }

    private function aggregateChildResourcesForNopens(array $nopens): array
    {
        if (!$nopens) {
            return [];
        }

        $placeholders = implode(',', array_fill(0, count($nopens), '?'));
        $result = [];
        foreach ($nopens as $nopen) {
            $result[$nopen] = [];
        }

        foreach (array_keys(self::CHILD_TABLES) as $table) {
            $rows = DB::select("
                SELECT nopen,
                    SUM(CASE WHEN id IS NOT NULL THEN 1 ELSE 0 END) AS berhasil,
                    SUM(CASE WHEN id IS NULL AND send = 1 THEN 1 ELSE 0 END) AS antre,
                    SUM(CASE WHEN id IS NULL AND send = 0 THEN 1 ELSE 0 END) AS gagal
                FROM `kemkes-ihs`.`{$table}`
                WHERE nopen IN ({$placeholders})
                GROUP BY nopen
            ", $nopens);

            foreach ($rows as $r) {
                $nopen = (string) $r->nopen;
                $result[$nopen][$table] = [
                    'berhasil' => (int) $r->berhasil,
                    'antre' => (int) $r->antre,
                    'gagal' => (int) $r->gagal,
                ];
            }
        }

        return $result;
    }

    private function fetchChildRowsForNopen(string $table, string $nopen): array
    {
        $cols = $this->diagnosticSelectColumns($table, 't');

        return DB::select("SELECT {$cols} FROM `kemkes-ihs`.`{$table}` t WHERE t.nopen = ? ORDER BY t.refId ASC", [$nopen]);
    }

    private function patientFailures(string $from, string $to, string $status, string $q, int $page, int $limit, int $offset): array
    {
        $where = ['p.TANGGAL BETWEEN ? AND ?', 'p.STATUS != 0'];
        $bindings = [$from, $to];

        if ($status === 'gagal') {
            $where[] = '(pat.refId IS NULL OR (pat.id IS NULL AND pat.statusRequest = 0))';
        } elseif ($status === 'antre') {
            $where[] = '(pat.id IS NULL AND pat.statusRequest = 1)';
        } else {
            $where[] = '(pat.refId IS NULL OR pat.id IS NULL)';
        }

        if ($q !== '') {
            if (ctype_digit($q)) {
                $where[] = '(p.NOMOR = ? OR p.NOMOR LIKE ? OR p.NORM = ? OR pas.NAMA LIKE ?)';
                $bindings[] = $q;
                $bindings[] = $q.'%';
                $bindings[] = (int) $q;
                $bindings[] = '%'.$q.'%';
            } else {
                $where[] = '(p.NOMOR LIKE ? OR pas.NAMA LIKE ?)';
                $bindings[] = $q.'%';
                $bindings[] = '%'.$q.'%';
            }
        }

        $whereSql = implode(' AND ', $where);

        $countRow = DB::selectOne("
            SELECT COUNT(DISTINCT p.NORM) AS total
            FROM pendaftaran.pendaftaran p
            JOIN master.pasien pas ON pas.NORM = p.NORM
            LEFT JOIN `kemkes-ihs`.patient pat ON pat.refId = p.NORM
            WHERE {$whereSql}
        ", $bindings);

        $total = (int) ($countRow->total ?? 0);

        $rows = DB::select("
            SELECT
                MAX(p.TANGGAL) AS tgl_kunjungan,
                SUBSTRING_INDEX(GROUP_CONCAT(p.NOMOR ORDER BY p.TANGGAL DESC, p.NOMOR DESC), ',', 1) AS nopen,
                p.NORM AS norm,
                pas.NAMA AS nama_pasien,
                SUBSTRING_INDEX(GROUP_CONCAT(COALESCE(NULLIF(TRIM(r.DESKRIPSI), ''), '-') ORDER BY p.TANGGAL DESC SEPARATOR '||'), '||', 1) AS ruangan,
                SUBSTRING_INDEX(GROUP_CONCAT(COALESCE(NULLIF(TRIM(CONCAT_WS(' ', NULLIF(TRIM(peg.GELAR_DEPAN), ''), TRIM(peg.NAMA), NULLIF(TRIM(peg.GELAR_BELAKANG), ''))), ''), '-') ORDER BY p.TANGGAL DESC SEPARATOR '||'), '||', 1) AS dpjp,
                pat.refId AS pat_ref_id,
                pat.id AS pat_id,
                pat.nik AS pat_nik,
                pat.statusRequest AS pat_status_request,
                MAX(kip.NOMOR) AS master_nik
            FROM pendaftaran.pendaftaran p
            JOIN master.pasien pas ON pas.NORM = p.NORM
            LEFT JOIN master.kartu_identitas_pasien kip ON kip.NORM = p.NORM AND kip.JENIS = 1
            LEFT JOIN `kemkes-ihs`.patient pat ON pat.refId = p.NORM
            LEFT JOIN pendaftaran.tujuan_pasien tp ON tp.NOPEN = p.NOMOR
            LEFT JOIN master.ruangan r ON r.ID = tp.RUANGAN
            LEFT JOIN master.dokter dok ON dok.ID = tp.DOKTER
            LEFT JOIN master.pegawai peg ON peg.NIP = dok.NIP
            WHERE {$whereSql}
            GROUP BY p.NORM, pas.NAMA, pat.refId, pat.id, pat.nik, pat.statusRequest
            ORDER BY tgl_kunjungan DESC
            LIMIT ? OFFSET ?
        ", [...$bindings, $limit, $offset]);

        $items = [];
        foreach ($rows as $r) {
            $nik = trim((string) ($r->pat_nik ?: $r->master_nik ?: ''));
            [$st, $reason, $pic] = $this->diagnosePatient($r->pat_ref_id !== null, $r->pat_id, (int) ($r->pat_status_request ?? 0), $nik);
            $items[] = [
                'tgl_kunjungan' => (string) $r->tgl_kunjungan,
                'nopen' => (string) $r->nopen,
                'norm' => (int) $r->norm,
                'nama_pasien' => trim((string) $r->nama_pasien),
                'ruangan' => trim((string) $r->ruangan),
                'dpjp' => trim((string) $r->dpjp),
                'detail_item' => $nik !== '' ? 'NIK '.$this->maskNik($nik) : 'NIK belum tercatat',
                'status' => $st,
                'status_label' => $this->statusLabel($st),
                'penyebab_singkat' => $reason,
                'unit_pic' => $pic,
            ];
        }

        return [
            'basis' => 'satusehat_failures_v1',
            'resource' => 'patient',
            'resource_label' => self::FAILURE_RESOURCES['patient'],
            'page' => $page,
            'limit' => $limit,
            'total' => $total,
            'total_pages' => max(1, (int) ceil($total / $limit)),
            'rows' => $items,
        ];
    }

    private function practitionerFailures(string $from, string $to, string $status, string $q, int $page, int $limit, int $offset): array
    {
        $where = ['prac.id IS NULL'];
        $bindings = [];

        if ($status === 'gagal') {
            $where[] = 'prac.`get` = 0';
        } elseif ($status === 'antre') {
            $where[] = 'prac.`get` = 1';
        }

        if ($q !== '') {
            $where[] = '(prac.refId LIKE ? OR peg.NAMA LIKE ?)';
            $bindings[] = '%'.$q.'%';
            $bindings[] = '%'.$q.'%';
        }

        $whereSql = implode(' AND ', $where);

        $countRow = DB::selectOne("
            SELECT COUNT(*) AS total
            FROM `kemkes-ihs`.practitioner prac
            LEFT JOIN master.pegawai peg ON peg.NIP = prac.refId
            WHERE {$whereSql}
        ", $bindings);

        $total = (int) ($countRow->total ?? 0);

        $rows = DB::select("
            SELECT
                prac.refId,
                prac.`get` AS get_flag,
                prac.getDate,
                prac.name,
                prac.identifier,
                COALESCE(NULLIF(TRIM(CONCAT_WS(' ', NULLIF(TRIM(peg.GELAR_DEPAN), ''), TRIM(peg.NAMA), NULLIF(TRIM(peg.GELAR_BELAKANG), ''))), ''), prac.refId) AS nama_pegawai,
                MAX(p.TANGGAL) AS tgl_kunjungan,
                SUBSTRING_INDEX(GROUP_CONCAT(p.NOMOR ORDER BY p.TANGGAL DESC SEPARATOR ','), ',', 1) AS nopen,
                SUBSTRING_INDEX(GROUP_CONCAT(COALESCE(NULLIF(TRIM(r.DESKRIPSI), ''), '-') ORDER BY p.TANGGAL DESC SEPARATOR '||'), '||', 1) AS ruangan
            FROM `kemkes-ihs`.practitioner prac
            LEFT JOIN master.pegawai peg ON peg.NIP = prac.refId
            LEFT JOIN master.dokter dok ON dok.NIP = peg.NIP
            LEFT JOIN pendaftaran.tujuan_pasien tp ON tp.DOKTER = dok.ID
            LEFT JOIN pendaftaran.pendaftaran p ON p.NOMOR = tp.NOPEN AND p.TANGGAL BETWEEN ? AND ? AND p.STATUS != 0
            LEFT JOIN master.ruangan r ON r.ID = tp.RUANGAN
            WHERE {$whereSql}
            GROUP BY prac.refId, prac.`get`, prac.getDate, prac.name, prac.identifier, peg.GELAR_DEPAN, peg.NAMA, peg.GELAR_BELAKANG
            ORDER BY prac.`get` ASC, prac.refId ASC
            LIMIT ? OFFSET ?
        ", [$from, $to, ...$bindings, $limit, $offset]);

        $items = [];
        foreach ($rows as $r) {
            $isQueue = (int) $r->get_flag === 1;
            $st = $isQueue ? 'antre' : 'gagal';
            $refId = (string) $r->refId;
            $reason = $isQueue
                ? 'Sedang antre pencarian ID Practitioner di SDMK SATUSEHAT'
                : (preg_match('/^\d{16}$/', $refId)
                    ? 'NIK/NIP pegawai belum terdaftar atau belum padan di SDMK SATUSEHAT'
                    : 'Format NIP/NIK ('.$refId.') bukan NIK 16 digit atau belum terdaftar di SDMK');

            $items[] = [
                'tgl_kunjungan' => $r->tgl_kunjungan ?: ($r->getDate ?: '-'),
                'nopen' => $r->nopen ?: '-',
                'norm' => '-',
                'nama_pasien' => '-',
                'ruangan' => $r->ruangan ?: '-',
                'dpjp' => trim((string) $r->nama_pegawai),
                'detail_item' => 'NIP/NIK '.$refId,
                'status' => $st,
                'status_label' => $this->statusLabel($st),
                'penyebab_singkat' => $reason,
                'unit_pic' => 'SDM',
            ];
        }

        return [
            'basis' => 'satusehat_failures_v1',
            'resource' => 'practitioner',
            'resource_label' => self::FAILURE_RESOURCES['practitioner'],
            'page' => $page,
            'limit' => $limit,
            'total' => $total,
            'total_pages' => max(1, (int) ceil($total / $limit)),
            'rows' => $items,
        ];
    }

    private function visitResourceFailures(string $resource, string $from, string $to, string $status, string $q, int $page, int $limit, int $offset): array
    {
        $joinCol = $resource === 'encounter' ? 'refId' : 'nopen';
        $where = ['p.TANGGAL BETWEEN ? AND ?', 'p.STATUS != 0', 't.id IS NULL'];
        $bindings = [$from, $to];

        if ($status === 'gagal') {
            $where[] = 't.send = 0';
        } elseif ($status === 'antre') {
            $where[] = 't.send = 1';
        }

        if ($q !== '') {
            if (ctype_digit($q)) {
                $where[] = '(p.NOMOR = ? OR p.NOMOR LIKE ? OR p.NORM = ? OR pas.NAMA LIKE ?)';
                $bindings[] = $q;
                $bindings[] = $q.'%';
                $bindings[] = (int) $q;
                $bindings[] = '%'.$q.'%';
            } else {
                $where[] = '(p.NOMOR LIKE ? OR pas.NAMA LIKE ?)';
                $bindings[] = $q.'%';
                $bindings[] = '%'.$q.'%';
            }
        }

        $whereSql = implode(' AND ', $where);

        $countRow = DB::selectOne("
            SELECT COUNT(*) AS total
            FROM `kemkes-ihs`.`{$resource}` t
            JOIN pendaftaran.pendaftaran p ON p.NOMOR = t.{$joinCol}
            JOIN master.pasien pas ON pas.NORM = p.NORM
            WHERE {$whereSql}
        ", $bindings);

        $total = (int) ($countRow->total ?? 0);

        $cols = $this->diagnosticSelectColumns($resource, 't');
        $dupExpr = $resource === 'procedure'
            ? ", EXISTS(SELECT 1 FROM `kemkes-ihs`.procedure p2 WHERE p2.nopen = t.nopen AND p2.id IS NOT NULL AND JSON_UNQUOTE(JSON_EXTRACT(p2.code, '$.coding[0].code')) = JSON_UNQUOTE(JSON_EXTRACT(t.code, '$.coding[0].code'))) AS has_dup"
            : '';

        $rows = DB::select("
            SELECT p.TANGGAL AS tgl_kunjungan, p.NOMOR AS nopen, p.NORM AS norm, pas.NAMA AS nama_pasien,
                COALESCE(NULLIF(TRIM(r.DESKRIPSI), ''), '-') AS ruangan,
                COALESCE(NULLIF(TRIM(CONCAT_WS(' ', NULLIF(TRIM(peg.GELAR_DEPAN), ''), TRIM(peg.NAMA), NULLIF(TRIM(peg.GELAR_BELAKANG), ''))), ''), '-') AS dpjp,
                {$cols}
                {$dupExpr}
            FROM `kemkes-ihs`.`{$resource}` t
            JOIN pendaftaran.pendaftaran p ON p.NOMOR = t.{$joinCol}
            JOIN master.pasien pas ON pas.NORM = p.NORM
            LEFT JOIN pendaftaran.tujuan_pasien tp ON tp.NOPEN = p.NOMOR
            LEFT JOIN master.ruangan r ON r.ID = tp.RUANGAN
            LEFT JOIN master.dokter dok ON dok.ID = tp.DOKTER
            LEFT JOIN master.pegawai peg ON peg.NIP = dok.NIP
            WHERE {$whereSql}
            ORDER BY p.TANGGAL DESC, p.NOMOR DESC
            LIMIT ? OFFSET ?
        ", [...$bindings, $limit, $offset]);

        $items = [];
        foreach ($rows as $r) {
            if ($resource === 'encounter') {
                $encProxy = (object) [
                    'encounter_id' => $r->id,
                    'encounter_send' => $r->send,
                    'enc_subject' => $r->subject ?? null,
                    'enc_participant' => $r->participant ?? null,
                    'enc_location' => $r->location ?? null,
                    'enc_period' => $r->period ?? null,
                ];
                [$st, $reason, $pic] = $this->diagnoseEncounter($encProxy);
                $detailItem = 'Kunjungan '.trim((string) $r->ruangan).(!empty($r->status) ? ' ('.$r->status.')' : '');
            } else {
                $hasDup = (bool) ($r->has_dup ?? false);
                [$st, $reason, $pic] = $this->diagnoseChildResource($resource, $r, $hasDup);
                $detailItem = $this->extractDetailItem($resource, $r);
            }

            $items[] = [
                'tgl_kunjungan' => (string) $r->tgl_kunjungan,
                'nopen' => (string) $r->nopen,
                'norm' => (int) $r->norm,
                'nama_pasien' => trim((string) $r->nama_pasien),
                'ruangan' => trim((string) $r->ruangan),
                'dpjp' => trim((string) $r->dpjp),
                'detail_item' => $detailItem,
                'status' => $st,
                'status_label' => $this->statusLabel($st),
                'penyebab_singkat' => $reason,
                'unit_pic' => $pic,
            ];
        }

        return [
            'basis' => 'satusehat_failures_v1',
            'resource' => $resource,
            'resource_label' => self::FAILURE_RESOURCES[$resource],
            'page' => $page,
            'limit' => $limit,
            'total' => $total,
            'total_pages' => max(1, (int) ceil($total / $limit)),
            'rows' => $items,
        ];
    }

    private function diagnosticSelectColumns(string $table, string $alias): string
    {
        return match ($table) {
            'encounter' => "{$alias}.id, {$alias}.send, {$alias}.refId, {$alias}.sendDate, {$alias}.status, {$alias}.subject, {$alias}.participant, {$alias}.location, {$alias}.period",
            'condition' => "{$alias}.id, {$alias}.send, {$alias}.refId, {$alias}.sendDate, {$alias}.subject, {$alias}.encounter, {$alias}.code",
            'observation' => "{$alias}.id, {$alias}.send, {$alias}.refId, {$alias}.jenis, {$alias}.sendDate, {$alias}.subject, {$alias}.encounter, {$alias}.performer, {$alias}.code",
            'procedure' => "{$alias}.id, {$alias}.send, {$alias}.refId, {$alias}.sendDate, {$alias}.subject, {$alias}.encounter, {$alias}.performer, {$alias}.code",
            'composition' => "{$alias}.id, {$alias}.send, {$alias}.refId, {$alias}.sendDate, {$alias}.subject, {$alias}.encounter, {$alias}.author, {$alias}.title",
            'medication' => "{$alias}.id, {$alias}.send, {$alias}.refId, {$alias}.barang, {$alias}.group_racikan, {$alias}.status_racikan, {$alias}.sendDate, {$alias}.code, {$alias}.form, {$alias}.ingredient",
            'medication_request' => "{$alias}.id, {$alias}.send, {$alias}.refId, {$alias}.barang, {$alias}.group_racikan, {$alias}.status_racikan, {$alias}.sendDate, {$alias}.subject, {$alias}.encounter, {$alias}.requester, {$alias}.medicationReference",
            'medication_dispanse' => "{$alias}.id, {$alias}.send, {$alias}.refId, {$alias}.barang, {$alias}.group_racikan, {$alias}.status_racikan, {$alias}.sendDate, {$alias}.subject, {$alias}.context, {$alias}.authorizingPrescription, {$alias}.whenPrepared, {$alias}.daysSupply, {$alias}.quantity, {$alias}.medicationReference",
            'service_request' => "{$alias}.id, {$alias}.send, {$alias}.refId, {$alias}.sendDate, {$alias}.subject, {$alias}.encounter, {$alias}.requester, {$alias}.code",
            'specimen' => "{$alias}.id, {$alias}.send, {$alias}.refId, {$alias}.sendDate, {$alias}.subject, {$alias}.request, {$alias}.type",
            'diagnostic_report' => "{$alias}.id, {$alias}.send, {$alias}.refId, {$alias}.sendDate, {$alias}.subject, {$alias}.encounter, {$alias}.performer, {$alias}.code",
            'allergy_intolerance' => "{$alias}.id, {$alias}.send, {$alias}.refId, {$alias}.sendDate, {$alias}.patient, {$alias}.encounter, {$alias}.code",
            default => "{$alias}.id, {$alias}.send, {$alias}.refId, {$alias}.sendDate",
        };
    }

    /**
     * @return array{0: string, 1: string, 2: string} [status, penyebab_singkat, unit_pic]
     */
    private function diagnosePatient(bool $inTable, ?string $id, int $statusRequest, string $nik): array
    {
        if ($id !== null && $id !== '') {
            return ['berhasil', 'Terkirim ke SATUSEHAT', '-'];
        }
        if (!$inTable) {
            if ($nik === '') {
                return ['gagal', 'Belum masuk tabel patient dan NIK pasien kosong di SIMRS', 'Loket/RM'];
            }
            if (!preg_match('/^\d{16}$/', $nik)) {
                return ['gagal', 'Belum masuk tabel patient; NIK bukan 16 digit ('.strlen($nik).' karakter)', 'Loket/RM'];
            }

            return ['gagal', 'Belum masuk antrean tabel patient SATUSEHAT', 'Loket/RM'];
        }
        if ($statusRequest === 1) {
            return ['antre', 'Sedang antre sinkronisasi Patient ke SATUSEHAT', 'Loket/RM'];
        }
        if ($nik === '') {
            return ['gagal', 'NIK pasien kosong di data master', 'Loket/RM'];
        }
        if (!preg_match('/^\d{16}$/', $nik)) {
            return ['gagal', 'NIK bukan 16 digit ('.strlen($nik).' karakter)', 'Loket/RM'];
        }

        return ['gagal', 'NIK belum padan / tidak ditemukan di Dukcapil SATUSEHAT', 'Loket/RM'];
    }

    private function patientNikStatus(bool $inTable, ?string $id, int $statusRequest, string $nik): string
    {
        if ($id !== null && $id !== '') {
            return 'Padan SATUSEHAT';
        }
        if (!$inTable) {
            return $nik === '' ? 'NIK kosong (belum di tabel patient)' : 'Belum masuk tabel patient';
        }
        if ($statusRequest === 1) {
            return 'Menunggu antrean sinkronisasi';
        }
        if ($nik === '' || !preg_match('/^\d{16}$/', $nik)) {
            return 'NIK kosong / bukan 16 digit';
        }

        return 'NIK belum padan Dukcapil';
    }

    /**
     * @return array{0: string, 1: string, 2: string}
     */
    private function diagnoseEncounter(object $row): array
    {
        if (!empty($row->encounter_id)) {
            return ['berhasil', 'Terkirim ke SATUSEHAT', '-'];
        }
        if ((int) ($row->encounter_send ?? 0) === 1) {
            return ['antre', 'Sedang antre pengiriman Encounter ke SATUSEHAT', 'Yanmed'];
        }
        if ($this->isJsonEmpty($row->enc_subject ?? null)) {
            return ['gagal', 'Pasien belum memiliki ID SATUSEHAT (NIK belum padan)', 'Loket/RM'];
        }
        if ($this->isJsonEmpty($row->enc_participant ?? null)) {
            return ['gagal', 'DPJP belum diisi atau belum memiliki ID Practitioner SDMK', 'SDM'];
        }
        if ($this->isJsonEmpty($row->enc_location ?? null)) {
            return ['gagal', 'Ruangan/Poli belum dipetakan ke Location SATUSEHAT', 'IT'];
        }
        if ($this->isJsonEmpty($row->enc_period ?? null)) {
            return ['gagal', 'Kunjungan belum selesai / periode waktu kunjungan kosong', 'Yanmed'];
        }

        return ['gagal', 'Gagal validasi data kunjungan (Encounter) saat pengiriman', 'Yanmed'];
    }

    /**
     * @return array{0: string, 1: string, 2: string}
     */
    private function diagnoseChildResource(string $table, object $row, bool $hasDuplicateProc = false): array
    {
        if (!empty($row->id)) {
            return ['berhasil', 'Terkirim ke SATUSEHAT', '-'];
        }
        if ((int) ($row->send ?? 0) === 1) {
            return ['antre', 'Sedang antre pengiriman ke SATUSEHAT', $this->defaultUnitPic($table)];
        }

        if ($table === 'procedure' && $hasDuplicateProc) {
            return ['gagal', 'Duplikat data historis pra-filter / tindakan terhapus', 'IT'];
        }

        if ($table === 'allergy_intolerance') {
            if ($this->isJsonEmpty($row->patient ?? null)) {
                return ['gagal', 'Pasien belum memiliki ID SATUSEHAT', 'Loket/RM'];
            }
            if ($this->isJsonEmpty($row->encounter ?? null)) {
                return ['gagal', 'Encounter induk belum terkirim', 'Yanmed'];
            }

            return ['gagal', 'Data alergi / kode SNOMED-KFA belum valid', 'Yanmed'];
        }

        if ($table === 'medication') {
            if ((int) ($row->status_racikan ?? 0) === 1) {
                return ['gagal', 'Modul obat racikan belum lengkap (kode racikan/BZA)', 'Farmasi'];
            }
            $code = (string) ($row->code ?? '');
            $form = (string) ($row->form ?? '');
            $ingredient = (string) ($row->ingredient ?? '');

            if ($code === '' || str_contains($code, '"display": null') || str_contains($code, '"display":null') || !str_contains($code, '"code":') || str_contains($form, '[null]')) {
                return ['gagal', 'Kode KFA (POA/POV) obat belum lengkap di master Farmasi', 'Farmasi'];
            }
            if ($form === '' || str_contains($form, '"system": ""') || str_contains($form, '"system":""')) {
                return ['gagal', 'Referensi bentuk sediaan obat belum lengkap', 'Farmasi'];
            }
            if ($ingredient === '' || str_contains($ingredient, '"value": 0') || str_contains($ingredient, '"value":0') || str_contains($ingredient, '"code": null') || str_contains($ingredient, '"code":null') || str_contains($ingredient, 'null')) {
                return ['gagal', 'Satuan/dosis zat aktif (BZA) obat belum lengkap', 'Farmasi'];
            }

            return ['gagal', 'Data master obat KFA/BZA gagal validasi SATUSEHAT', 'Farmasi'];
        }

        if ($table === 'medication_dispanse') {
            if ($this->isJsonEmpty($row->subject ?? null)) {
                return ['gagal', 'Patient belum ber-ID SATUSEHAT', 'Loket/RM'];
            }
            if ($this->isJsonEmpty($row->context ?? null)) {
                return ['gagal', 'Encounter belum terkirim', 'Yanmed'];
            }
            if ($this->isJsonEmpty($row->authorizingPrescription ?? null)) {
                return ['gagal', 'Resep penyerahan tidak bertaut ke order e-resep dokter (substitusi stok lama / tanpa order)', 'Farmasi'];
            }
            if ($this->isMissingQuantityOrDate($row)) {
                return ['gagal', 'Data hari/jumlah/waktu penyerahan farmasi belum lengkap', 'Farmasi'];
            }

            return ['gagal', 'Data penyerahan obat gagal validasi SATUSEHAT', 'Farmasi'];
        }

        if ($table === 'specimen') {
            if ($this->isJsonEmpty($row->subject ?? null)) {
                return ['gagal', 'Patient belum ber-ID SATUSEHAT', 'Loket/RM'];
            }
            $type = (string) ($row->type ?? '');
            if ($type === '' || str_contains($type, '[null]') || $this->isJsonEmpty($type)) {
                return ['gagal', 'Mapping jenis spesimen SNOMED/LOINC lab belum lengkap', 'Lab/Rad'];
            }
            if ($this->isJsonEmpty($row->request ?? null)) {
                return ['gagal', 'Order penunjang (ServiceRequest) induk belum terkirim', 'Lab/Rad'];
            }

            return ['gagal', 'Data spesimen laboratorium gagal validasi SATUSEHAT', 'Lab/Rad'];
        }

        // Standard clinical resources: condition, observation, procedure, composition, medication_request, service_request, diagnostic_report
        if ($this->isJsonEmpty($row->subject ?? null)) {
            return ['gagal', 'Pasien belum memiliki ID SATUSEHAT', 'Loket/RM'];
        }
        if ($this->isJsonEmpty($row->encounter ?? null)) {
            return ['gagal', 'Encounter induk belum terkirim', 'Yanmed'];
        }

        if (in_array($table, ['observation', 'procedure', 'diagnostic_report'], true) && $this->isJsonEmpty($row->performer ?? null)) {
            return ['gagal', 'Petugas/dokter pelaksana belum memiliki ID Practitioner SDMK', 'SDM'];
        }
        if ($table === 'composition' && $this->isJsonEmpty($row->author ?? null)) {
            return ['gagal', 'Dokter penulis resume medis belum memiliki ID Practitioner SDMK', 'SDM'];
        }
        if (in_array($table, ['medication_request', 'service_request'], true) && $this->isJsonEmpty($row->requester ?? null)) {
            return ['gagal', 'Dokter pengorder belum memiliki ID Practitioner SDMK', 'SDM'];
        }

        if ($table === 'medication_request') {
            return ['gagal', 'Order obat tanpa KFA atau gagal validasi', 'Farmasi'];
        }
        if ($table === 'condition') {
            return ['gagal', $this->isJsonEmpty($row->code ?? null) ? 'Kode diagnosa ICD-10 belum diisi' : 'Gagal validasi diagnosa (ICD-10)', 'Coder'];
        }
        if ($table === 'procedure') {
            return ['gagal', $this->isJsonEmpty($row->code ?? null) ? 'Kode tindakan ICD-9-CM belum diisi' : 'Gagal validasi tindakan (ICD-9-CM)', 'Coder'];
        }
        if (in_array($table, ['service_request', 'diagnostic_report'], true)) {
            return ['gagal', 'Mapping kode LOINC / order penunjang belum lengkap', 'Lab/Rad'];
        }

        return ['gagal', 'Data belum lengkap atau gagal validasi SATUSEHAT', $this->defaultUnitPic($table)];
    }

    private function extractDetailItem(string $table, object $row): string
    {
        return match ($table) {
            'composition' => trim((string) ($row->title ?? '')) ?: 'Resume Medis',
            'medication_request', 'medication_dispanse' => $this->jsonDisplay($row->medicationReference ?? null)
                ?: ($table === 'medication_dispanse' && (int) ($row->status_racikan ?? 0) === 1 ? 'Obat Racikan' : 'Item Obat #'.($row->barang ?? $row->refId ?? '')),
            'medication' => (int) ($row->status_racikan ?? 0) === 1
                ? 'Obat Racikan (Ref '.$row->refId.')'
                : ($this->jsonCodingDisplay($row->code ?? null) ?: 'Barang #'.($row->barang ?? $row->refId ?? '')),
            'specimen' => $this->jsonCodingDisplay($row->type ?? null) ?: 'Spesimen #'.($row->refId ?? ''),
            default => $this->jsonCodingDisplay($row->code ?? null) ?: (self::CHILD_TABLES[$table] ?? $table).' #'.($row->refId ?? ''),
        };
    }

    private function defaultUnitPic(string $table): string
    {
        return match ($table) {
            'patient' => 'Loket/RM',
            'practitioner' => 'SDM',
            'condition', 'procedure' => 'Coder',
            'medication', 'medication_request', 'medication_dispanse' => 'Farmasi',
            'service_request', 'specimen', 'diagnostic_report' => 'Lab/Rad',
            default => 'Yanmed',
        };
    }

    private function statusLabel(string $status): string
    {
        return match ($status) {
            'berhasil' => 'Terkirim',
            'antre' => 'Antre',
            default => 'Gagal',
        };
    }

    private function isJsonEmpty(?string $raw): bool
    {
        if ($raw === null) {
            return true;
        }
        $trimmed = trim($raw);
        if ($trimmed === '' || $trimmed === 'null' || $trimmed === '[]' || $trimmed === '{}' || $trimmed === '[null]') {
            return true;
        }
        $decoded = json_decode($trimmed, true);
        if ($decoded === null) {
            return true;
        }
        if (is_array($decoded)) {
            $nonNull = array_filter($decoded, static fn ($v): bool => $v !== null && $v !== '');

            return $nonNull === [];
        }

        return false;
    }

    private function isMissingQuantityOrDate(object $row): bool
    {
        if (empty($row->whenPrepared)) {
            return true;
        }
        foreach (['daysSupply', 'quantity'] as $field) {
            $raw = $row->{$field} ?? null;
            if ($this->isJsonEmpty($raw)) {
                return true;
            }
            $decoded = json_decode((string) $raw, true);
            if (!is_array($decoded) || !array_key_exists('value', $decoded) || $decoded['value'] === null || (float) $decoded['value'] <= 0) {
                return true;
            }
        }

        return false;
    }

    private function firstCodingCode(?string $raw): ?string
    {
        if ($raw === null || $raw === '') {
            return null;
        }
        $decoded = json_decode($raw, true);
        $code = $decoded['coding'][0]['code'] ?? null;

        return is_string($code) && $code !== '' ? $code : null;
    }

    private function jsonCodingDisplay(?string $raw): ?string
    {
        if ($raw === null || $raw === '') {
            return null;
        }
        $decoded = json_decode($raw, true);
        if (!is_array($decoded)) {
            return null;
        }
        $text = trim((string) ($decoded['text'] ?? ''));
        $code = trim((string) ($decoded['coding'][0]['code'] ?? ''));
        $display = trim((string) ($decoded['coding'][0]['display'] ?? ''));

        if ($code !== '' && $display !== '') {
            return $code.' · '.$display;
        }
        if ($display !== '') {
            return $display;
        }
        if ($text !== '') {
            return $text;
        }

        return $code !== '' ? $code : null;
    }

    private function jsonDisplay(?string $raw): ?string
    {
        if ($raw === null || $raw === '') {
            return null;
        }
        $decoded = json_decode($raw, true);
        if (!is_array($decoded)) {
            return null;
        }
        $display = trim((string) ($decoded['display'] ?? ''));

        return $display !== '' ? $display : null;
    }

    private function maskNik(string $nik): string
    {
        $len = strlen($nik);
        if ($len <= 8) {
            return $nik;
        }

        return substr($nik, 0, 6).str_repeat('*', $len - 10).substr($nik, -4);
    }
}
