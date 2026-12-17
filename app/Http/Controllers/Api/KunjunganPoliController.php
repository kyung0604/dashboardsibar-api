<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class KunjunganPoliController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        return \App\Services\DashboardResponseCache::respond($request, 'KunjunganPoli:pendaftaran-v10', fn () => $this->buildResponse($request));
    }

    private function buildResponse(Request $request): JsonResponse
    {
        $period = \App\Services\DashboardPeriod::fromRequest($request);
        $date = $period->endDate;
        $start = $period->start;
        $end = $period->end;
        $snapshot = $period->snapshot;

        $rows = DB::select(
            <<<'SQL'
                SELECT r.ID AS kode, r.DESKRIPSI AS label, COALESCE(a.jumlah,0) AS value
                FROM master.ruangan r
                LEFT JOIN (
                    SELECT t.RUANGAN, COUNT(*) AS jumlah
                    FROM pendaftaran.pendaftaran p
                    JOIN pendaftaran.tujuan_pasien t ON t.NOPEN=p.NOMOR
                    WHERE p.TANGGAL >= ? AND p.TANGGAL < ?
                      AND p.STATUS=1 AND t.STATUS IN (1,2)
                    GROUP BY t.RUANGAN
                ) a ON a.RUANGAN=r.ID
                WHERE r.JENIS=5 AND r.JENIS_KUNJUNGAN=1 AND r.STATUS=1
                ORDER BY r.ID
                SQL,
            [
                $start->format('Y-m-d H:i:s'),
                $end->format('Y-m-d H:i:s'),
            ]
        );

        $rows = array_map(
            static fn (object $row): array => [
                'kode' => $row->kode,
                'label' => $row->label,
                'value' => (int) $row->value,
            ],
            $rows
        );

        return response()->json($period->meta() + [
            'date' => $date,
            'basis' => 'pendaftaran_tujuan_awal',
            'total' => array_sum(array_column($rows, 'value')),
            'rows' => $rows,
        ]);
    }
}