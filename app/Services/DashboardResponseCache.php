<?php

namespace App\Services;

use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;

final class DashboardResponseCache
{
    public static function respond(Request $request, string $channel, callable $build): JsonResponse
    {
        $today = CarbonImmutable::now('Asia/Jakarta')->toDateString();
        $period = DashboardPeriod::fromRequest($request);
        $date = $period->endDate;
        $connection = (string) config('database.default');
        $scope = [
            config('database.connections.' . $connection . '.host'),
            config('database.connections.' . $connection . '.port'),
            config('database.connections.' . $connection . '.database'),
            config('database.connections.' . $connection . '.username'),
            config('dashboard_layanan'),
        ];
        $key = 'dashboard-response:v9:' . hash('sha256', json_encode([$scope, $channel, $period->startDate, $period->endDate]));
        $ttl = $date === $today ? 30 : 300;
        $data = Cache::store('file')->remember($key, $ttl, static function () use ($build): array {
            // A thrown query/configuration error never becomes cached chart data.
            $response = $build();
            if (!$response instanceof JsonResponse || $response->getStatusCode() !== 200) {
                throw new \RuntimeException('Respons dashboard tidak valid.');
            }
            return $response->getData(true);
        });

        return response()->json($data)->header('Cache-Control', 'no-store');
    }
}
