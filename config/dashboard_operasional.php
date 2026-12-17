<?php

return [
    // Optional canonical views, created only after the SIMRS source has been verified.
    // No assumptions about discharge codes, payer codes, or cashier receipt columns.
    'views' => [
        'krs_igd' => env('DASHBOARD_VIEW_KRS_IGD'),
        'spri' => env('DASHBOARD_VIEW_SPRI'),
        'rujukan' => env('DASHBOARD_VIEW_RUJUKAN_IGD'),
        'penerimaan' => env('DASHBOARD_VIEW_PENERIMAAN'),
    ],
    // Fill with the actual master class IDs. Unmapped IDs remain visible as codes.
    'kelas' => [],
];
