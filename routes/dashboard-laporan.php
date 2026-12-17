<?php

use App\Http\Controllers\Api\LaporanController;
use Illuminate\Support\Facades\Route;

Route::get('/api/laporan', [LaporanController::class, 'index']);
