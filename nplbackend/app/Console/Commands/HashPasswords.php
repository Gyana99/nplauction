<?php

namespace App\Console\Commands;

use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;

/**
 * One-time migration: replace plain-text passwords in `admin` with bcrypt hashes.
 * Safe to run again — rows that already hold a hash are skipped.
 *   php artisan npl:hash-passwords
 */
class HashPasswords extends Command
{
    protected $signature = 'npl:hash-passwords';
    protected $description = 'Hash any plain-text staff passwords in the admin table';

    public function handle(): int
    {
        $hasher = app('hash');
        $done = 0;
        foreach (DB::table('admin')->get(['id', 'userId', 'password']) as $row) {
            if (password_get_info((string) $row->password)['algo'] !== null) {
                continue;
            }
            DB::table('admin')->where('id', $row->id)->update(['password' => $hasher->make((string) $row->password)]);
            $this->line("Hashed password for {$row->userId}");
            $done++;
        }
        $this->info($done ? "Done: {$done} password(s) hashed." : 'Nothing to do: all passwords are already hashed.');
        return 0;
    }
}
