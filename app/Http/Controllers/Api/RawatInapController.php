<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class RawatInapController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        return \App\Services\DashboardResponseCache::respond($request, 'RawatInap', fn () => $this->buildResponse($request));
    }

    private function buildResponse(Request $request): JsonResponse
    {
        $period = \App\Services\DashboardPeriod::fromRequest($request);
        $date = $period->endDate;
        $start = $period->start;
        $end = $period->end;
        $snapshot = $period->snapshot;

        $codes = [
            '102060101',
            '102060102',
            '102060103',
            '102060104',
            '102060105',
            '102060106',
            '102060107',
            '102060108',
        ];

        $placeholders = implode(',', array_fill(0, count($codes), '?'));

        $masuk = DB::select(
            "
                SELECT RUANGAN AS kode, COUNT(*) AS jumlah
                FROM pendaftaran.kunjungan
                WHERE RUANGAN IN ($placeholders)
                  AND MASUK >= ?
                  AND MASUK < ?
                  AND STATUS IN (1, 2)
                GROUP BY RUANGAN
            ",
            [
                ...$codes,
                $start->format('Y-m-d H:i:s'),
                $end->format('Y-m-d H:i:s'),
            ]
        );

        $dirawat = DB::select(
            "
                SELECT RUANGAN AS kode, COUNT(*) AS jumlah
                FROM pendaftaran.kunjungan
                WHERE RUANGAN IN ($placeholders)
                  AND MASUK <= ?
                  AND (KELUAR IS NULL OR KELUAR > ?)
                  AND STATUS IN (1, 2)
                GROUP BY RUANGAN
            ",
            [
                ...$codes,
                $snapshot->format('Y-m-d H:i:s'),
                $snapshot->format('Y-m-d H:i:s'),
            ]
        );

        $ruangan = DB::select(
            "
                SELECT ID AS kode, DESKRIPSI AS label
                FROM master.ruangan
                WHERE ID IN ($placeholders)
                ORDER BY ID
            ",
            $codes
        );

        $masukMap = array_column($masuk, 'jumlah', 'kode');
        $dirawatMap = array_column($dirawat, 'jumlah', 'kode');

        $rows = array_map(
            static fn (object $room): array => [
                'kode' => $room->kode,
                'label' => $room->label,
                'value' => (int) ($masukMap[$room->kode] ?? 0),
                'masih_dirawat' => (int) ($dirawatMap[$room->kode] ?? 0),
            ],
            $ruangan
        );

        return response()->json($period->meta() + [
            'date' => $date,
            'snapshot_at' => $snapshot->format('Y-m-d H:i:s'),
            'total' => array_sum(array_column($rows, 'value')),
            'masih_dirawat' => array_sum(
                array_column($rows, 'masih_dirawat')
            ),
            'rows' => $rows,
        ]);
    }
}