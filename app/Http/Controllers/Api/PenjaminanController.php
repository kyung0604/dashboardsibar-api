<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;

class PenjaminanController extends Controller
{
    private const LABELS = [
        'igd_mne' => 'IGD / MNE',
        'poli' => 'Poli Rawat Jalan',
        'rawat_inap' => 'Kamar Rawat Inap',
        'hemodialisa' => 'Hemodialisa',
    ];

    public function index(Request $request): JsonResponse
    {
        $today = CarbonImmutable::now('Asia/Jakarta')->toDateString();
        $period = \App\Services\DashboardPeriod::fromRequest($request);
        $date = $period->endDate;
        $settings = config('dashboard_penjaminan');
        abort_unless(is_array($settings), 500, 'Konfigurasi penjaminan belum tersedia.');
        $connection = (string) config('database.default');
        $scope = [config('database.connections.' . $connection . '.host'),
                  config('database.connections.' . $connection . '.port'),
                  config('database.connections.' . $connection . '.database'),
                  config('database.connections.' . $connection . '.username'), $settings];
        $key = 'dashboard-penjaminan:v10:' . hash('sha256', json_encode([$scope, $period->startDate, $period->endDate]));
        $data = Cache::store('file')->remember($key, $date === $today ? 30 : 300,
            fn () => $this->build($date, $settings, $period));

        return response()->json($period->meta() + $data)->header('Cache-Control', 'no-store');
    }

    private function build(string $date, array $settings, \App\Services\DashboardPeriod $period): array
    {
        $start = $period->start;
        $igd = array_values($settings['rooms']['igd_mne'] ?? []);
        $ward = array_values($settings['rooms']['rawat_inap'] ?? []);
        $hd = array_values($settings['rooms']['hemodialisa'] ?? []);
        $all = array_merge($igd, $ward, $hd);
        if (!$igd || !$ward || !$hd || count(array_unique($all)) !== count($all)
            || array_filter($all, static fn ($v) => !is_string($v) || !preg_match('/^\d{1,10}$/', $v))) {
            throw new \RuntimeException('Konfigurasi ruangan penjaminan tidak valid atau tumpang tindih.');
        }
        $marks = static fn (array $codes): string => implode(',', array_fill(0, count($codes), '?'));
        $i = $marks($igd); $w = $marks($ward); $h = $marks($hd); $a = $marks($all);
        $sql = <<<SQL
            WITH cohort AS (
                SELECT k.NOMOR, k.NOPEN,
                    CASE WHEN k.RUANGAN IN ($i) THEN 'igd_mne'
                         WHEN k.RUANGAN IN ($w) THEN 'rawat_inap'
                         WHEN k.RUANGAN IN ($h) THEN 'hemodialisa' END AS service_key
                FROM pendaftaran.kunjungan k
                WHERE k.MASUK >= ? AND k.MASUK < ? AND k.STATUS IN (1,2)
                  AND k.RUANGAN IN ($a)
                UNION ALL
                SELECT p.NOMOR, p.NOMOR AS NOPEN, 'poli' AS service_key
                FROM pendaftaran.pendaftaran p
                JOIN pendaftaran.tujuan_pasien t ON t.NOPEN=p.NOMOR
                JOIN master.ruangan r ON r.ID=t.RUANGAN
                WHERE p.TANGGAL >= ? AND p.TANGGAL < ?
                  AND p.STATUS=1 AND t.STATUS IN (1,2)
                  AND r.JENIS=5 AND r.JENIS_KUNJUNGAN=1 AND r.STATUS=1
            ), target_nopen AS (
                SELECT DISTINCT NOPEN FROM cohort
            ), penjamin_per_nopen AS (
                SELECT pj.NOPEN,
                    CASE WHEN COUNT(DISTINCT pj.JENIS) = 1
                               AND COUNT(pj.JENIS) = COUNT(pj.ID)
                         THEN MIN(pj.JENIS) ELSE NULL END AS jenis
                FROM pendaftaran.penjamin pj
                JOIN target_nopen t ON t.NOPEN = pj.NOPEN
                GROUP BY pj.NOPEN
            ), reference_map AS (
                SELECT ID,
                    CASE WHEN COUNT(DISTINCT NULLIF(TRIM(DESKRIPSI), '')) = 1
                         THEN MIN(NULLIF(TRIM(DESKRIPSI), '')) ELSE NULL END AS label
                FROM master.referensi
                WHERE JENIS = ?
                GROUP BY ID
            ), classified AS (
                SELECT c.NOMOR, c.service_key,
                    CASE WHEN ref.label IS NOT NULL THEN CAST(pj.jenis AS CHAR)
                         ELSE 'unmapped' END AS kode,
                    COALESCE(ref.label, 'Belum terpetakan') AS label
                FROM cohort c
                LEFT JOIN penjamin_per_nopen pj ON pj.NOPEN = c.NOPEN
                LEFT JOIN reference_map ref ON ref.ID = pj.jenis
            ), aggregated AS (
                SELECT service_key, kode, label, COUNT(*) AS value
                FROM classified GROUP BY service_key, kode, label
            ), service_list AS (
                SELECT 'igd_mne' AS service_key, 1 AS urutan
                UNION ALL SELECT 'poli', 2
                UNION ALL SELECT 'rawat_inap', 3
                UNION ALL SELECT 'hemodialisa', 4
            ), baseline AS (
                SELECT s.service_key, s.urutan, COUNT(c.NOMOR) AS expected_total
                FROM service_list s LEFT JOIN cohort c ON c.service_key = s.service_key
                GROUP BY s.service_key, s.urutan
            )
            SELECT b.service_key, b.expected_total, a.kode, a.label,
                COALESCE(a.value,0) AS value,
                COALESCE(SUM(a.value) OVER (PARTITION BY b.service_key),0) AS grouped_total
            FROM baseline b LEFT JOIN aggregated a ON a.service_key = b.service_key
            ORDER BY b.urutan, a.kode
            SQL;

        // Outpatient = active initial registrations; other services = incoming visits.
        // Both counts and payer reconciliation use this same combined cohort.
        $records = DB::select($sql, [...$igd, ...$ward, ...$hd,
            $start->format('Y-m-d H:i:s'), $period->end->format('Y-m-d H:i:s'),
            ...$all, $start->format('Y-m-d H:i:s'), $period->end->format('Y-m-d H:i:s'),
            (int) ($settings['reference_jenis'] ?? 10)]);
        return $this->format($date, $records);
    }

    private function format(string $date, array $records): array
    {
        $services = []; $payers = []; $validation = [];
        foreach (self::LABELS as $key => $label) {
            $services[$key] = ['key' => $key, 'label' => $label, 'total' => 0, 'rows' => []];
        }
        foreach ($records as $row) {
            $key = $row->service_key;
            if (!isset($services[$key])) throw new \RuntimeException('Layanan penjaminan tidak dikenal.');
            $expected = (int) $row->expected_total; $grouped = (int) $row->grouped_total;
            if ($expected !== $grouped) throw new \RuntimeException('Rekonsiliasi penjaminan tidak cocok: ' . $key);
            $validation[$key] = ['baseline' => $expected, 'grouped' => $grouped, 'selisih' => 0];
            $services[$key]['total'] = $expected;
            if ($row->kode === null) continue;
            $code = (string) $row->kode; $label = (string) $row->label; $value = (int) $row->value;
            if ($value < 0) throw new \RuntimeException('Jumlah penjaminan negatif.');
            $services[$key]['rows'][] = ['kode' => $code, 'label' => $label, 'value' => $value,
                'percentage' => $expected > 0 ? round($value * 100 / $expected, 1) : 0.0];
            $payers[$code] = $label;
        }
        if (count($validation) !== count(self::LABELS)) throw new \RuntimeException('Hasil layanan penjaminan tidak lengkap.');
        foreach ($services as $service) {
            if (array_sum(array_column($service['rows'], 'value')) !== $service['total']) {
                throw new \RuntimeException('Jumlah baris penjaminan tidak cocok dengan total layanan.');
            }
        }
        uksort($payers, static function ($a, $b): int {
            if ($a === $b) return 0;
            if ($a === 'unmapped') return 1;
            if ($b === 'unmapped') return -1;
            return (int) $a <=> (int) $b;
        });
        $matrix = []; $rows = [];
        foreach ($payers as $code => $label) {
            $values = [];
            foreach ($services as $key => $service) {
                $values[$key] = array_sum(array_map(static fn ($row) => $row['kode'] === (string) $code ? $row['value'] : 0, $service['rows']));
            }
            $matrix[] = ['kode' => (string) $code, 'label' => $label, 'values' => $values];
            $rows[] = ['kode' => (string) $code, 'label' => $label, 'value' => array_sum($values)];
        }
        return ['date' => $date, 'basis' => 'pendaftaran_poli_kunjungan_lain',
            'generated_at' => CarbonImmutable::now('Asia/Jakarta')->format('Y-m-d H:i:s'),
            'services' => array_values($services), 'matrix' => $matrix,
            'totals' => array_map(static fn ($service) => $service['total'], $services),
            'rows' => $rows, 'validation' => $validation];
    }
}
