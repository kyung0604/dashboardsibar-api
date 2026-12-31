<?php

use App\Http\Controllers\Api\DashboardSatuSehatController;
use Illuminate\Support\Facades\Route;

Route::get('/api/satusehat/summary', [DashboardSatuSehatController::class, 'summary']);
Route::get('/api/satusehat/bundles', [DashboardSatuSehatController::class, 'bundles']);
Route::get('/api/satusehat/bundles/{nopen}', [DashboardSatuSehatController::class, 'bundleDetail'])
    ->where('nopen', '[A-Za-z0-9_-]{1,30}');
Route::get('/api/satusehat/failures', [DashboardSatuSehatController::class, 'failures']);
