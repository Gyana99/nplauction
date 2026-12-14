<?php

namespace App\Console\Commands;

use App\Support\Scoring\MatchStore;
use App\Support\Scoring\ScorecardBuilder;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;

/**
 * php artisan npl:rebuild-scorecards [--match=<public id>]
 * Rebuilds score_innings / score_batting / score_bowling from each match's stored deliveries.
 * Needed once after importing Run Count matches; safe to run any time.
 */
class RebuildScorecards extends Command
{
    protected $signature = 'npl:rebuild-scorecards {--match= : Only this match (public id)}';
    protected $description = 'Rebuild derived scorecards (for stats, points table, NRR) from stored match states';

    public function handle(): int
    {
        $q = DB::table('score_matches')->orderBy('id');
        if ($m = $this->option('match')) {
            $q->where('public_id', $m);
        }
        $n = 0;
        foreach ($q->get(['id', 'public_id', 'team_a_id', 'team_b_id', 'state_json']) as $row) {
            DB::transaction(function () use ($row) {
                ScorecardBuilder::rebuild((int) $row->id, json_decode($row->state_json), MatchStore::teamIdsOf($row));
            });
            $this->line("Rebuilt {$row->public_id}");
            $n++;
        }
        $this->info("{$n} match(es) rebuilt.");
        return 0;
    }
}
