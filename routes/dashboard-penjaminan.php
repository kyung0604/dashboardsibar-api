<?php

use App\Http\Controllers\Api\PenjaminanController;
use Illuminate\Support\Facades\Route;

Route::get('/api/penjaminan', [PenjaminanController::class, 'index']);
