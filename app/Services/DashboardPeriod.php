<?php

namespace App\Services;

use Carbon\CarbonImmutable;
use Illuminate\Http\Request;

final class DashboardPeriod
{
    public function __construct(
        public readonly string $startDate,
        public readonly string $endDate,
        public readonly CarbonImmutable $start,
        public readonly CarbonImmutable $end,
        public readonly CarbonImmutable $snapshot,
    ) {}

    public static function fromRequest(Request $request): self
    {
        $now=CarbonImmutable::now('Asia/Jakarta'); $today=$now->toDateString();
        $input=$request->validate([
            'date'=>['sometimes','required','date_format:Y-m-d','after_or_equal:2000-01-01','before_or_equal:'.$today],
            'start_date'=>['required_with:end_date','date_format:Y-m-d','after_or_equal:2000-01-01','before_or_equal:'.$today],
            'end_date'=>['required_with:start_date','date_format:Y-m-d','after_or_equal:start_date','before_or_equal:'.$today],
        ]);
        $from=$input['start_date']??$input['date']??$today;
        $to=$input['end_date']??$input['date']??$today;
        $start=CarbonImmutable::createFromFormat('!Y-m-d',$from,'Asia/Jakarta');
        $end=CarbonImmutable::createFromFormat('!Y-m-d',$to,'Asia/Jakarta')->addDay();
        return new self($from,$to,$start,$end,$to===$today?$now:$end->subSecond());
    }

    public function meta(): array
    {
        return ['date'=>$this->endDate,'start_date'=>$this->startDate,'end_date'=>$this->endDate];
    }
}
