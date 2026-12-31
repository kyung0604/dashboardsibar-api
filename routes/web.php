<?php

use Illuminate\Support\Facades\Route;
use App\Http\Controllers\Api\KunjunganPoliController;
use App\Http\Controllers\Api\HemodialisaController;
use App\Http\Controllers\Api\KamarOperasiController;
use App\Http\Controllers\Api\RawatInapController;

Route::get('/api/kunjungan-poli', [
    KunjunganPoliController::class,
    'index',
]);
Route::get('/', function () {
    return view('dashboard');
});
Route::get(
    '/api/hemodialisa',
    [HemodialisaController::class, 'index']
);
Route::get(
    '/api/kamar-operasi',
    [KamarOperasiController::class, 'index']
);
Route::get(
    '/api/rawat-inap',
    [RawatInapController::class, 'index']
);

require __DIR__ . '/dashboard-layanan.php';
require __DIR__.'/dashboard-penjaminan.php';
require __DIR__.'/dashboard-laporan.php';
require __DIR__.'/dashboard-operasional.php';
require __DIR__.'/dashboard-satusehat.php';