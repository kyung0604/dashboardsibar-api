<?php

use App\Http\Controllers\Api\DashboardOperasionalController;
use Illuminate\Support\Facades\Route;

Route::get('/api/pelayanan-bed', [DashboardOperasionalController::class, 'pelayanan']);
Route::get('/api/pendapatan', [DashboardOperasionalController::class, 'pendapatan']);
