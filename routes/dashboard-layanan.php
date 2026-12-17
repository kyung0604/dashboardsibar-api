<?php

use App\Http\Controllers\Api\DashboardLayananController;
use Illuminate\Support\Facades\Route;

foreach (['igd', 'mne', 'peristi', 'intensive'] as $layanan) {
    Route::get('/api/' . $layanan, [DashboardLayananController::class, 'index'])
        ->defaults('layanan', $layanan);
}
