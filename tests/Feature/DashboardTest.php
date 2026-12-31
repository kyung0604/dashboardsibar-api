<?php

namespace Tests\Feature;

use Tests\TestCase;

class DashboardTest extends TestCase
{
    public function test_dashboard_homepage_renders_frontend_assets_and_api_meta(): void
    {
        $response = $this->get('/');

        $response->assertStatus(200);
        $response->assertSee('Dashboard RSUD Sidoarjo Barat');
        $response->assertSee('name="dashboard-asset-base"', false);
        $response->assertSee('name="dashboard-api-base"', false);
        $response->assertSee('assets/app.js?v=12.4', false);
        $response->assertSee('assets/satusehat.js?v=1.0', false);
        $response->assertSee('assets/satusehat.css?v=1.0', false);
        $response->assertSee('assets/widgets.js?v=10', false);
    }

    public function test_api_routes_are_registered(): void
    {
        $expectedPaths = [
            'api/kunjungan-poli',
            'api/hemodialisa',
            'api/kamar-operasi',
            'api/rawat-inap',
            'api/igd',
            'api/mne',
            'api/peristi',
            'api/intensive',
            'api/penjaminan',
            'api/laporan',
            'api/pelayanan-bed',
            'api/pendapatan',
            'api/satusehat/summary',
            'api/satusehat/bundles',
            'api/satusehat/bundles/{nopen}',
            'api/satusehat/failures',
        ];

        $registered = collect(\Illuminate\Support\Facades\Route::getRoutes())
            ->map(fn ($route) => $route->uri())
            ->all();

        foreach ($expectedPaths as $path) {
            $this->assertContains($path, $registered);
        }
    }
}
