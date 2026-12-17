<?php

$codes = static fn (string $key): array => array_values(array_filter(
    array_map('trim', explode(',', (string) env($key, '')))
));

return [
    'igd' => [
        'label' => 'IGD',
        'units' => [['label' => 'IGD', 'codes' => $codes('DASHBOARD_IGD_CODES'), 'match' => ['IGD']]],
    ],
    'mne' => [
        'label' => 'MNE',
        'units' => [['label' => 'MNE', 'codes' => $codes('DASHBOARD_MNE_CODES'), 'match' => ['MNE']]],
    ],
    'peristi' => [
        'label' => 'Peristi Ibu Bayi',
        'units' => [
            ['label' => 'Peristi Ibu', 'codes' => ['102060402']],
            ['label' => 'Peristi Bayi', 'codes' => ['102060403']],
        ],
    ],
    'intensive' => [
        'label' => 'Intensive',
        'units' => array_merge([
            ['label' => 'HCU', 'codes' => ['102060602']],
            ['label' => 'ICU', 'codes' => ['102060601']],
            ['label' => 'NICU', 'codes' => ['102060604']],
            ['label' => 'PICU', 'codes' => ['102060603']],
        ], env('DASHBOARD_INCLUDE_ICCU', false)
            ? [['label' => 'ICCU', 'codes' => ['102060605']]]
            : []),
    ],
];
