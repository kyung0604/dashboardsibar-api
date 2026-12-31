<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\DashboardPeriod;
use App\Services\DashboardSatuSehat;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

final class DashboardSatuSehatController extends Controller
{
    public function summary(Request $request, DashboardSatuSehat $service): JsonResponse
    {
        $period = DashboardPeriod::fromRequest($request);

        return response()->json($period->meta() + $service->summary($period))
            ->header('Cache-Control', 'no-store');
    }

    public function bundles(Request $request, DashboardSatuSehat $service): JsonResponse
    {
        $period = DashboardPeriod::fromRequest($request);
        $input = $request->validate([
            'q' => ['nullable', 'string', 'max:60'],
            'status' => ['nullable', Rule::in(['semua', 'lengkap', 'gagal', 'antre'])],
            'page' => ['nullable', 'integer', 'min:1', 'max:10000'],
            'limit' => ['nullable', 'integer', 'min:1', 'max:100'],
        ]);

        $q = trim((string) ($input['q'] ?? ''));
        $status = (string) ($input['status'] ?? 'semua');
        $page = (int) ($input['page'] ?? 1);
        $limit = (int) ($input['limit'] ?? 25);

        return response()->json($period->meta() + $service->bundles($period, $q, $status, $page, $limit))
            ->header('Cache-Control', 'no-store');
    }

    public function bundleDetail(string $nopen, DashboardSatuSehat $service): JsonResponse
    {
        if (!preg_match('/^[A-Za-z0-9_-]{1,30}$/', $nopen)) {
            return response()->json(['message' => 'Format NOPEN tidak valid.'], 422)
                ->header('Cache-Control', 'no-store');
        }

        $detail = $service->bundleDetail($nopen);
        if ($detail === null) {
            return response()->json(['message' => 'Kunjungan dengan NOPEN tersebut tidak ditemukan.'], 404)
                ->header('Cache-Control', 'no-store');
        }

        return response()->json($detail)
            ->header('Cache-Control', 'no-store');
    }

    public function failures(Request $request, DashboardSatuSehat $service): JsonResponse
    {
        $period = DashboardPeriod::fromRequest($request);
        $input = $request->validate([
            'resource' => ['nullable', Rule::in(array_keys(DashboardSatuSehat::FAILURE_RESOURCES))],
            'status' => ['nullable', Rule::in(['gagal', 'antre', 'semua'])],
            'q' => ['nullable', 'string', 'max:60'],
            'page' => ['nullable', 'integer', 'min:1', 'max:10000'],
            'limit' => ['nullable', 'integer', 'min:1', 'max:500'],
        ]);

        $resource = (string) ($input['resource'] ?? 'encounter');
        $status = (string) ($input['status'] ?? 'gagal');
        $q = trim((string) ($input['q'] ?? ''));
        $page = (int) ($input['page'] ?? 1);
        $limit = (int) ($input['limit'] ?? 25);

        return response()->json($period->meta() + $service->failures($period, $resource, $status, $q, $page, $limit))
            ->header('Cache-Control', 'no-store');
    }
}
