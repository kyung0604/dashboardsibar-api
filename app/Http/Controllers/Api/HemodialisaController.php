<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class HemodialisaController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        return \App\Services\DashboardResponseCache::respond($request, 'Hemodialisa', fn () => $this->buildResponse($request));
    }

    private function buildResponse(Request $request): JsonResponse
    {
        $period = \App\Services\DashboardPeriod::fromRequest($request);
        $date = $period->endDate;
        $start = $period->start;
        $end = $period->end;
        $snapshot = $period->snapshot;

        $result = DB::selectOne(
            <<<'SQL'
                SELECT COUNT(*) AS jumlah
                FROM pendaftaran.kunjungan
                WHERE RUANGAN = ?
                  AND MASUK >= ?
                  AND MASUK < ?
                  AND STATUS IN (1, 2)
                SQL,
            [
                '102210101',
                $start->format('Y-m-d H:i:s'),
                $end->format('Y-m-d H:i:s'),
            ]
        );

        $total = (int) $result->jumlah;

        return response()->json($period->meta() + [
            'date' => $date,
            'total' => $total,
            'rows' => [
                [
                    'kode' => '102210101',
                    'label' => 'Kunjungan Hemodialisa',
                    'value' => $total,
                ],
            ],
        ]);
    }
}