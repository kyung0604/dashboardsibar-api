<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\DashboardOperasional;
use App\Services\DashboardPeriod;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class DashboardOperasionalController extends Controller
{
    public function pelayanan(Request $request, DashboardOperasional $service): JsonResponse
    {
        $period = DashboardPeriod::fromRequest($request);
        return response()->json($period->meta() + $service->pelayanan($period))
            ->header('Cache-Control', 'no-store');
    }

    public function pendapatan(Request $request, DashboardOperasional $service): JsonResponse
    {
        $period = DashboardPeriod::fromRequest($request);
        return response()->json($period->meta() + $service->pendapatan($period))
            ->header('Cache-Control', 'no-store');
    }
}
