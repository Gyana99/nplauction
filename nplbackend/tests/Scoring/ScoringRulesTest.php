<?php

namespace Tests\Scoring;

use App\Support\Scoring\MatchInsights;
use App\Support\Scoring\MatchValidator as V;
use App\Support\Scoring\ScorecardBuilder;
use Tests\TestCase;

/** Server-side scoring validation, scorecard maths and public ball labels (no database). */
class ScoringRulesTest extends TestCase
{
    use ScoringTestHelpers;

    private static function err(array $deliveries): ?string
    {
        $ok = V::validState(self::state($deliveries));
        return $ok ? null : (V::$lastError ?? 'invalid');
    }

    /** SRV-01 an engine-made innings with every kind of ball is accepted */
    public function test_srv01_valid_state_is_accepted(): void
    {
        $this->assertNull(self::err([
            self::ball(), self::ball(['runs' => 4, 'boundary' => true]), self::ball(['extra' => 'wide', 'runs' => 2]),
            self::ball(['extra' => 'noball', 'runs' => 2, 'runsSource' => 'bye']), self::ball(['extra' => 'legbye', 'runs' => 1]),
            self::ball(['extra' => 'wide', 'wicket' => ['type' => 'stumped', 'playerOutId' => 'a0', 'fielderId' => 'b10']]),
        ]));
    }

    /** SRV-02 wide runs stored as byes / leg byes are refused */
    public function test_srv02_wide_runs_cannot_be_byes(): void
    {
        $this->assertSame('Runs off a wide are wides, not byes or leg byes.', self::err([self::ball(['extra' => 'wide', 'runs' => 2, 'runsSource' => 'legbye'])]));
        $this->assertSame('Only a no-ball can be combined with byes or leg byes.', self::err([self::ball(['extra' => 'bye', 'runs' => 1, 'runsSource' => 'legbye'])]));
    }

    /** SRV-03 boundaries: wide only 4, byes never 6, no-ball + 4 byes allowed */
    public function test_srv03_boundaries(): void
    {
        $this->assertSame('Invalid boundary.', self::err([self::ball(['extra' => 'wide', 'runs' => 6, 'boundary' => true])]));
        $this->assertSame('Invalid boundary.', self::err([self::ball(['extra' => 'bye', 'runs' => 6, 'boundary' => true])]));
        $this->assertSame('Invalid boundary.', self::err([self::ball(['runs' => 5, 'boundary' => true])]));
        $this->assertNull(self::err([self::ball(['extra' => 'noball', 'runs' => 4, 'boundary' => true, 'runsSource' => 'bye'])]));
        $this->assertNull(self::err([self::ball(['extra' => 'noball', 'runs' => 6, 'boundary' => true])]));
    }

    /** SRV-04 totals, negatives and ranges */
    public function test_srv04_numbers(): void
    {
        $this->assertSame('Total runs do not match.', self::err([self::ball(['extra' => 'wide', 'runs' => 2, 'totalRuns' => 2])]));
        $this->assertSame('Invalid runs.', self::err([self::ball(['runs' => -1, 'totalRuns' => 0])]));
        $this->assertSame('Invalid runs.', self::err([self::ball(['runs' => 8])]));
        $this->assertSame('Invalid total runs.', self::err([self::ball(['totalRuns' => -5])]));
        $this->assertSame('Invalid over number.', self::err([self::ball(['over' => -1])]));
    }

    /** SRV-05 wides / no-balls can never be legal balls */
    public function test_srv05_legality(): void
    {
        $this->assertSame('Wides and no-balls are not legal deliveries.', self::err([self::ball(['extra' => 'wide', 'legal' => true])]));
        $this->assertSame('Wides and no-balls are not legal deliveries.', self::err([self::ball(['extra' => 'none', 'legal' => false])]));
    }

    /** SRV-06 dismissals by kind of ball and free hit (Laws 21.18, 22.5) */
    public function test_srv06_dismissal_rules(): void
    {
        $w = fn (string $t, string $out = 'a0', ?string $f = null) => ['type' => $t, 'playerOutId' => $out, 'fielderId' => $f];
        $this->assertSame('bowled is not possible on this ball.', self::err([self::ball(['extra' => 'noball', 'wicket' => $w('bowled')])]));
        $this->assertSame('caught is not possible on this ball.', self::err([self::ball(['extra' => 'wide', 'wicket' => $w('caught', 'a0', 'b2')])]));
        $this->assertSame('bowled is not possible on this ball.', self::err([self::ball(['freeHit' => true, 'wicket' => $w('bowled')])]));
        $this->assertSame('stumped is not possible on this ball.', self::err([self::ball(['extra' => 'wide', 'freeHit' => true, 'wicket' => $w('stumped', 'a0', 'b10')])]));
        $this->assertNull(self::err([self::ball(['freeHit' => true, 'wicket' => $w('run out', 'a1', 'b3')])]));
        $this->assertNull(self::err([self::ball(['extra' => 'noball', 'wicket' => $w('hit the ball twice')])]));
        $this->assertNull(self::err([self::ball(['extra' => 'wide', 'wicket' => $w('hit wicket')])]));
    }

    /** SRV-07 striker-only dismissals */
    public function test_srv07_striker_only(): void
    {
        $this->assertSame('Only the striker can be out bowled, with no runs.', self::err([self::ball(['wicket' => ['type' => 'bowled', 'playerOutId' => 'a1']])]));
        $this->assertSame('Only the striker can be out caught, with no runs.', self::err([self::ball(['runs' => 1, 'wicket' => ['type' => 'caught', 'playerOutId' => 'a0', 'fielderId' => 'b1']])]));
    }

    /** SRV-08 players must belong to this match and the right side */
    public function test_srv08_player_ids(): void
    {
        $this->assertSame('A batter or the bowler is not in this match.', self::err([self::ball(['striker' => 'x9'])]));
        $this->assertSame('A batter or the bowler is not in this match.', self::err([self::ball(['bowler' => 'a5'])]));
        $this->assertSame('The fielder is not in the fielding side.', self::err([self::ball(['wicket' => ['type' => 'caught', 'playerOutId' => 'a0', 'fielderId' => 'a3']])]));
        $this->assertSame('The dismissed batter is not in the batting side.', self::err([self::ball(['wicket' => ['type' => 'run out', 'playerOutId' => 'b3', 'fielderId' => 'b1']])]));
    }

    /** SRV-09 batting / bowling sides */
    public function test_srv09_sides(): void
    {
        $this->assertFalse(V::validState(self::state([], ['bowlingTeam' => 0])));
        $this->assertSame('Invalid batting / bowling side.', V::$lastError);
    }

    /** SRV-10 events: retirements and timed out only */
    public function test_srv10_events(): void
    {
        $ev = fn (array $w) => self::ball(['kind' => 'event', 'legal' => false, 'striker' => '', 'nonStriker' => '', 'bowler' => '', 'wicket' => $w]);
        $this->assertNull(self::err([$ev(['type' => 'retired hurt', 'playerOutId' => 'a0'])]));
        $this->assertNull(self::err([$ev(['type' => 'timed out', 'playerOutId' => 'a2'])]));
        $this->assertSame('Invalid dismissal.', self::err([$ev(['type' => 'bowled', 'playerOutId' => 'a0'])]));
    }

    /** SC-01 scorecard: wides to the bowler only, no-ball + byes, byes not the bowler, fours, maiden, wicket credit */
    public function test_sc01_scorecard_maths(): void
    {
        $ds = [
            // over 1 (b0): maiden with byes / leg byes
            self::ball(), self::ball(), self::ball(), self::ball(), self::ball(['extra' => 'bye', 'runs' => 1]), self::ball(['extra' => 'legbye', 'runs' => 1, 'striker' => 'a1', 'nonStriker' => 'a0']),
            // over 2 (b1)
            self::ball(['over' => 1, 'bowler' => 'b1', 'extra' => 'wide', 'runs' => 4, 'boundary' => true]),
            self::ball(['over' => 1, 'bowler' => 'b1', 'extra' => 'noball', 'runs' => 2, 'runsSource' => 'bye']),
            self::ball(['over' => 1, 'bowler' => 'b1', 'runs' => 4, 'boundary' => true]),
            self::ball(['over' => 1, 'bowler' => 'b1', 'wicket' => ['type' => 'bowled', 'playerOutId' => 'a0']]),
        ];
        $s = self::state($ds, ["striker" => null]); // a0 is out: no longer at the crease
        $names = [];
        foreach ($s->setup->teams as $t) foreach ($t->players as $p) $names[$p->id] = $p->name;
        $c = ScorecardBuilder::innings($s, $s->innings[0], $names);
        $i = $c['innings'];
        $this->assertSame(14, $i['runs']);          // 1 + 1 + 5 + 3 + 4 + 0
        $this->assertSame(1, $i['wickets']);
        $this->assertSame(8, $i['legal_balls']);
        $this->assertSame([5, 1, 3, 1], [$i['extras_wides'], $i['extras_noballs'], $i['extras_byes'], $i['extras_legbyes']]);
        $bowl = array_column($c['bowling'], null, 'engine_player_id');
        $this->assertEquals(['balls' => 6, 'runs' => 0, 'maidens' => 1, 'wickets' => 0], array_intersect_key($bowl['b0'], array_flip(['balls', 'runs', 'maidens', 'wickets'])));
        $this->assertEquals(['balls' => 2, 'runs' => 10, 'maidens' => 0, 'wickets' => 1, 'wides' => 1, 'noballs' => 1], array_intersect_key($bowl['b1'], array_flip(['balls', 'runs', 'maidens', 'wickets', 'wides', 'noballs'])));
        $bat = array_column($c['batting'], null, 'engine_player_id');
        $this->assertSame(4, $bat['a0']['runs']);
        $this->assertSame(1, $bat['a0']['fours']);
        $this->assertSame(8, $bat['a0']['balls']); // 5 in over 1 + no-ball + four + bowled (the wide is not a ball faced)
        $this->assertSame('b B2', $bat['a0']['how_out']);
    }

    /** LBL-01 public ball labels and chip colours */
    public function test_lbl01_ball_labels(): void
    {
        $l = fn (array $a) => MatchInsights::ballLabel(self::ball($a));
        $this->assertSame('1WD', $l(['extra' => 'wide']));
        $this->assertSame('5WD', $l(['extra' => 'wide', 'runs' => 4, 'boundary' => true]));
        $this->assertSame('W+1', $l(['runs' => 1, 'wicket' => ['type' => 'run out', 'playerOutId' => 'a0']]));
        $this->assertSame('W+1WD', $l(['extra' => 'wide', 'wicket' => ['type' => 'stumped', 'playerOutId' => 'a0']]));
        $this->assertSame('4b', $l(['extra' => 'bye', 'runs' => 4, 'boundary' => true]));
        $this->assertSame('2nb', $l(['extra' => 'noball', 'runs' => 2]));
        $live = MatchInsights::live(self::state([self::ball(['extra' => 'bye', 'runs' => 4, 'boundary' => true]), self::ball(['runs' => 4, 'boundary' => true])]), []);
        $this->assertFalse($live['recentBalls'][0]['boundary']); // 4 byes: an extra, not a batter's four
        $this->assertTrue($live['recentBalls'][1]['boundary']);
    }
}
