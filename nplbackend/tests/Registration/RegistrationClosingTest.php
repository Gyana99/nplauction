<?php

namespace Tests\Registration;

use App\Support\Jwt;
use App\Support\Settings;
use Illuminate\Support\Facades\DB;
use Laravel\Lumen\Testing\DatabaseTransactions;
use Tests\TestCase;

/** Registration closes by itself at the closing time (Indian time). Rolled back after every test. */
class RegistrationClosingTest extends TestCase
{
    use DatabaseTransactions;

    protected function setUp(): void
    {
        parent::setUp();
        Settings::set('registration_open', '1');
    }

    protected function tearDown(): void
    {
        parent::tearDown();
        (new \ReflectionProperty(Settings::class, 'cache'))->setValue(null, null);
    }

    private function at(string $when): string
    {
        return (new \DateTimeImmutable($when, new \DateTimeZone('Asia/Kolkata')))->format('Y-m-d\\TH:i');
    }

    /** An empty form: 422 = registration is open and the form is checked, 403 = closed. */
    private function register(): int { return $this->call('POST', '/registration', [])->getStatusCode(); }

    private function public(): array { return $this->call('GET', '/public/settings')->getData(true)['data']; }

    public function test_close01_open_before_closed_after_and_without_a_time_open(): void
    {
        Settings::set('registration_closes_at', $this->at('+2 minutes'));
        $this->assertSame(422, $this->register());
        $this->assertTrue($this->public()['registration_open']);
        $this->assertEqualsWithDelta(90, $this->public()['registration_closes_in'], 32);

        Settings::set('registration_closes_at', $this->at('now'));
        $this->assertSame(403, $this->register());
        $this->assertFalse($this->public()['registration_open']);

        Settings::set('registration_closes_at', '');
        $this->assertSame(422, $this->register());
        Settings::set('registration_open', '0');
        $this->assertSame(403, $this->register());
    }

    public function test_close02_midnight_is_indian_midnight(): void
    {
        Settings::set('registration_closes_at', '2026-12-25T00:00');
        $this->assertSame(gmmktime(18, 30, 0, 12, 24, 2026), Settings::registrationClosesAt()->getTimestamp());
    }

    public function test_close03_organiser_can_change_the_time_but_not_to_nonsense(): void
    {
        $token = Jwt::issue((int) DB::table('admin')->where('rollid', 1)->value('id'), '1')['token'];
        $save = fn ($v) => $this->call('POST', '/updateSettings', ['registration_closes_at' => $v], [], [], ['HTTP_AUTHORIZATION' => "Bearer $token"])->getStatusCode();
        $this->assertSame(200, $save('2027-01-05T18:30'));
        $this->assertSame('2027-01-05T18:30', Settings::get('registration_closes_at'));
        foreach (['tomorrow', '2027-02-31T10:00', '5'] as $bad) $this->assertSame(422, $save($bad), $bad);
        $this->assertSame(200, $save(''));
        $this->assertSame('', Settings::get('registration_closes_at'));
    }
}
