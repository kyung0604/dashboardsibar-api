<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;

class LaporanController extends Controller
{
    private const SERVICES = ['igd_mne', 'poli', 'rawat_inap', 'hemodialisa'];

    public function index(Request $request): JsonResponse
    {
        $today = CarbonImmutable::now('Asia/Jakarta')->startOfDay();
        $input = $request->validate([
            'date' => ['sometimes', 'required', 'date_format:Y-m-d', 'after_or_equal:2000-01-01', 'before_or_equal:'.$today->toDateString()],
            'mode' => ['sometimes', 'required', 'in:day,week,month,year'],
        ]);
        $date = $input['date'] ?? $today->toDateString();
        $mode = $input['mode'] ?? 'day';
        [$start, $end] = $this->range($mode, CarbonImmutable::parse($date, 'Asia/Jakarta'));
        [$previousStart, $previousEnd] = $this->range($mode, $start->subDay());
        $effectiveEnd = $end->min($today);
        $settings = config('dashboard_penjaminan');
        abort_unless(is_array($settings), 500, 'Konfigurasi penjaminan belum tersedia.');
        $connection = (string) config('database.default');
        $scope = array_intersect_key(config('database.connections.'.$connection, []), array_flip(['host','port','database','username']));
        $cacheKey = 'dashboard-laporan:v10:'.hash('sha256', json_encode([$scope, $settings, $date, $mode, $today->toDateString()]));
        $payload = Cache::store('file')->remember($cacheKey, $end->gte($today) ? 30 : 300,
            fn () => $this->build($date, $mode, $start, $end, $effectiveEnd, $previousStart, $previousEnd, $settings));
        return response()->json($payload)->header('Cache-Control', 'no-store');
    }

    private function range(string $mode, CarbonImmutable $date): array
    {
        $date = $date->startOfDay();
        return match ($mode) {
            'week' => [$date->startOfWeek(1), $date->startOfWeek(1)->addDays(6)],
            'month' => [$date->startOfMonth(), $date->endOfMonth()->startOfDay()],
            'year' => [$date->startOfYear(), $date->endOfYear()->startOfDay()],
            default => [$date, $date],
        };
    }

    private function build(string $date, string $mode, CarbonImmutable $start, CarbonImmutable $end,
        CarbonImmutable $effectiveEnd, CarbonImmutable $previousStart, CarbonImmutable $previousEnd, array $settings): array
    {
        $igd = array_values($settings['rooms']['igd_mne'] ?? []);
        $ward = array_values($settings['rooms']['rawat_inap'] ?? []);
        $hd = array_values($settings['rooms']['hemodialisa'] ?? []);
        $all = array_merge($igd, $ward, $hd);
        if (!$igd || !$ward || !$hd || count($all) !== count(array_unique($all))
            || array_filter($all, static fn ($v) => !is_string($v) || !preg_match('/^\d{1,10}$/', $v))) {
            throw new \RuntimeException('Konfigurasi ruangan laporan tidak valid.');
        }
        $marks = static fn (array $a): string => implode(',', array_fill(0, count($a), '?'));
        $i=$marks($igd); $w=$marks($ward); $h=$marks($hd); $a=$marks($all);
        // Same validated cohort and payer mapping as /api/penjaminan. A single
        // statement groups both periods and all room/payer details, avoiding
        // totals from different snapshots or one request per calendar day.
        $sql = <<<SQL
            WITH cohort AS (
                SELECT k.NOMOR, k.NOPEN, k.RUANGAN,
                    COALESCE(NULLIF(TRIM(r.DESKRIPSI), ''), k.RUANGAN) AS room_label,
                    CASE WHEN k.MASUK >= ? THEN 'current' ELSE 'previous' END AS period_key,
                    CASE WHEN k.RUANGAN IN ($i) THEN 'igd_mne'
                         WHEN k.RUANGAN IN ($w) THEN 'rawat_inap'
                         WHEN k.RUANGAN IN ($h) THEN 'hemodialisa' END AS service_key
                FROM pendaftaran.kunjungan k
                LEFT JOIN master.ruangan r ON r.ID=k.RUANGAN
                WHERE k.MASUK >= ? AND k.MASUK < ? AND k.STATUS IN (1,2)
                  AND k.RUANGAN IN ($a)
                UNION ALL
                SELECT p.NOMOR, p.NOMOR AS NOPEN, t.RUANGAN, r.DESKRIPSI AS room_label,
                    CASE WHEN p.TANGGAL >= ? THEN 'current' ELSE 'previous' END AS period_key,
                    'poli' AS service_key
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
                    CASE WHEN COUNT(DISTINCT pj.JENIS)=1 AND COUNT(pj.JENIS)=COUNT(pj.ID)
                         THEN MIN(pj.JENIS) ELSE NULL END AS jenis
                FROM pendaftaran.penjamin pj JOIN target_nopen t ON t.NOPEN=pj.NOPEN
                GROUP BY pj.NOPEN
            ), reference_map AS (
                SELECT ID,
                    CASE WHEN COUNT(DISTINCT NULLIF(TRIM(DESKRIPSI), ''))=1
                         THEN MIN(NULLIF(TRIM(DESKRIPSI), '')) ELSE NULL END AS label
                FROM master.referensi WHERE JENIS=? GROUP BY ID
            ), classified AS (
                SELECT c.*,
                    CASE WHEN ref.label IS NOT NULL THEN CAST(pj.jenis AS CHAR) ELSE 'unmapped' END AS kode,
                    COALESCE(ref.label, 'Belum terpetakan') AS label
                FROM cohort c
                LEFT JOIN penjamin_per_nopen pj ON pj.NOPEN=c.NOPEN
                LEFT JOIN reference_map ref ON ref.ID=pj.jenis
            ), grouped AS (
                SELECT period_key, service_key, RUANGAN, room_label, kode, label, COUNT(*) AS value
                FROM classified GROUP BY period_key, service_key, RUANGAN, room_label, kode, label
            ), baseline AS (
                SELECT period_key, service_key, COUNT(*) AS baseline
                FROM cohort GROUP BY period_key, service_key
            )
            SELECT g.*, b.baseline
            FROM grouped g JOIN baseline b ON b.period_key=g.period_key AND b.service_key=g.service_key
            ORDER BY g.period_key, g.service_key, g.RUANGAN, g.kode
            SQL;
        $records = DB::select($sql, [$start->format('Y-m-d H:i:s'), ...$igd, ...$ward, ...$hd,
            $previousStart->format('Y-m-d H:i:s'), $effectiveEnd->addDay()->format('Y-m-d H:i:s'),
            ...$all, $start->format('Y-m-d H:i:s'),
            $previousStart->format('Y-m-d H:i:s'), $effectiveEnd->addDay()->format('Y-m-d H:i:s'),
            (int) ($settings['reference_jenis'] ?? 10)]);
        $totals = ['current'=>array_fill_keys(self::SERVICES, 0), 'previous'=>array_fill_keys(self::SERVICES, 0)];
        $baseline = $totals; $payers=[]; $rooms=['poli'=>[], 'rawat_inap'=>[]];
        foreach ($records as $row) {
            $period=$row->period_key; $service=$row->service_key; $n=(int)$row->value;
            if (!isset($totals[$period][$service]) || $n < 0) throw new \RuntimeException('Baris laporan tidak valid.');
            $totals[$period][$service]+=$n; $baseline[$period][$service]=(int)$row->baseline;
            if ($period !== 'current') continue;
            $code=(string)$row->kode;
            $payers[$code] ??= ['kode'=>$code, 'label'=>(string)$row->label, 'values'=>array_fill_keys(self::SERVICES,0)];
            $payers[$code]['values'][$service]+=$n;
            if (isset($rooms[$service])) {
                $room=(string)$row->RUANGAN;
                $rooms[$service][$room] ??= ['kode'=>$room, 'label'=>(string)$row->room_label, 'value'=>0];
                $rooms[$service][$room]['value']+=$n;
            }
        }
        foreach ($totals as $period=>$services) foreach ($services as $service=>$n) {
            if ($n !== $baseline[$period][$service]) throw new \RuntimeException('Rekonsiliasi laporan tidak cocok.');
        }
        uksort($payers, static fn($a,$b)=>$a===$b ? 0 : ($a==='unmapped' ? 1 : ($b==='unmapped' ? -1 : (int)$a<=>(int)$b)));
        $bounds = static fn($a,$b)=>['start'=>$a->toDateString(),'end'=>$b->toDateString()];
        return ['date'=>$date, 'mode'=>$mode, 'basis'=>'pendaftaran_poli_kunjungan_lain',
            'period'=>$bounds($start,$end), 'effective_end'=>$effectiveEnd->toDateString(),
            'previous_period'=>$bounds($previousStart,$previousEnd),
            'generated_at'=>CarbonImmutable::now('Asia/Jakarta')->format('Y-m-d H:i:s'),
            'summary'=>array_values($totals['current']), 'previous'=>array_values($totals['previous']),
            'poli'=>array_values($rooms['poli']), 'ward'=>array_values($rooms['rawat_inap']),
            'payer'=>array_values($payers), 'validation'=>['current'=>$baseline['current'],'previous'=>$baseline['previous']]];
    }
}
