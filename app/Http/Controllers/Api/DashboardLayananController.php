<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class DashboardLayananController extends Controller
{
    public function index(Request $request, string $layanan): JsonResponse
    {
        return \App\Services\DashboardResponseCache::respond($request, 'layanan-' . $layanan, fn () => $this->buildResponse($request, $layanan));
    }

    private function buildResponse(Request $request, string $layanan): JsonResponse
    {
        $definition = config('dashboard_layanan.' . $layanan);
        abort_unless(is_array($definition), 404);

        $period = \App\Services\DashboardPeriod::fromRequest($request);
        $date = $period->endDate;
        $start = $period->start;
        $end = $period->end;
        $snapshot = $period->snapshot;

        $units = $definition['units'];
        foreach ($units as &$unit) {
            if (empty($unit['codes'])) {
                // Accept only one exact active service-room match, never a wildcard.
                $matches = DB::table('master.ruangan')
                    ->where('JENIS', 5)->where('STATUS', 1)
                    ->whereIn(DB::raw('UPPER(TRIM(DESKRIPSI))'), $unit['match'] ?? [])
                    ->pluck('ID')->all();
                if (count($matches) !== 1) {
                    throw ValidationException::withMessages([
                        'ruangan' => 'Kode ' . $unit['label'] . ' belum dapat dipastikan. Isi DASHBOARD_'
                            . strtoupper($layanan) . '_CODES di .env dengan kode ruangan yang benar.',
                    ]);
                }
                $unit['codes'] = array_map('strval', $matches);
            }
        }
        unset($unit);

        $codes = array_values(array_unique(array_merge(...array_column($units, 'codes'))));
        if (!$codes || array_filter($codes, static fn ($code) => !preg_match('/^\d{1,10}$/', $code))) {
            throw ValidationException::withMessages(['ruangan' => 'Konfigurasi kode ruangan tidak valid.']);
        }
        $existing = DB::table('master.ruangan')->where('JENIS', 5)->whereIn('ID', $codes)->pluck('ID')->all();
        if (count($existing) !== count($codes)) {
            throw ValidationException::withMessages(['ruangan' => 'Ada kode ruangan yang tidak ditemukan sebagai ruangan pelayanan. Periksa konfigurasi.']);
        }

        $placeholders = implode(',', array_fill(0, count($codes), '?'));
        $masuk = DB::select(
            "SELECT RUANGAN AS kode, COUNT(*) AS jumlah
             FROM pendaftaran.kunjungan
             WHERE RUANGAN IN ($placeholders) AND STATUS IN (1, 2)
               AND MASUK >= ? AND MASUK < ? GROUP BY RUANGAN",
            [...$codes, $start->format('Y-m-d H:i:s'), $end->format('Y-m-d H:i:s')]
        );
        $dirawat = DB::select(
            "SELECT RUANGAN AS kode, COUNT(*) AS jumlah
             FROM pendaftaran.kunjungan
             WHERE RUANGAN IN ($placeholders) AND STATUS IN (1, 2)
               AND MASUK <= ? AND (KELUAR IS NULL OR KELUAR > ?) GROUP BY RUANGAN",
            [...$codes, $snapshot->format('Y-m-d H:i:s'), $snapshot->format('Y-m-d H:i:s')]
        );
        $masukMap = array_column($masuk, 'jumlah', 'kode');
        $dirawatMap = array_column($dirawat, 'jumlah', 'kode');
        $rows = array_map(static function (array $unit) use ($masukMap, $dirawatMap): array {
            return [
                'kode' => implode(',', $unit['codes']),
                'label' => $unit['label'],
                'value' => array_sum(array_map(static fn ($code) => (int) ($masukMap[$code] ?? 0), $unit['codes'])),
                'masih_dirawat' => array_sum(array_map(static fn ($code) => (int) ($dirawatMap[$code] ?? 0), $unit['codes'])),
            ];
        }, $units);

        return response()->json($period->meta() + [
            'date' => $date,
            'snapshot_at' => $snapshot->format('Y-m-d H:i:s'),
            'layanan' => $layanan,
            'total' => array_sum(array_column($rows, 'value')),
            'masih_dirawat' => array_sum(array_column($rows, 'masih_dirawat')),
            'rows' => $rows,
        ]);
    }
}
