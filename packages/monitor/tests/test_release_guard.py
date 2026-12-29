"""Offline release safeguards against real Git trees and durable SQLite files."""

from contextlib import closing
import hashlib
import os
import json
from pathlib import Path
import shutil
import sqlite3
import subprocess
import sys
import tempfile
import unittest

PACKAGE = Path(__file__).resolve().parents[1]
ROOT = PACKAGE.parents[1]
sys.path.insert(0, str(PACKAGE / 'scripts'))

from release_guard import Refused, pinned_migrations, validate_local_ledger


class ReleaseGuardTest(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.repo = Path(temporary.name)
        self.package = self.repo / 'packages/monitor'
        self.package.mkdir(parents=True)
        shutil.copy(PACKAGE / 'wrangler.jsonc', self.package)
        shutil.copytree(PACKAGE / 'migrations', self.package / 'migrations')
        self.database = self.repo / 'ledger.sqlite'
        self.git('init', '-q')
        self.sha = self.commit_fixture()
        self.names = sorted(p.name for p in (self.package / 'migrations').iterdir())

    def git(self, *args, **kwargs):
        return subprocess.check_output(['git', '-C', str(self.repo), *args], **kwargs).decode().strip()

    def commit_fixture(self):
        self.git('add', 'packages/monitor')
        tree = self.git('write-tree')
        env = dict(os.environ, GIT_AUTHOR_NAME='Fixture', GIT_AUTHOR_EMAIL='fixture@example.invalid',
                   GIT_COMMITTER_NAME='Fixture', GIT_COMMITTER_EMAIL='fixture@example.invalid')
        # A synthetic, local commit object; no checkout, provider or project hook is needed.
        sha = self.git('commit-tree', tree, '-m', 'Local source fixture', env=env)
        self.git('update-ref', 'HEAD', sha)
        return sha

    def write_ledger(self, names):
        with closing(sqlite3.connect(self.database)) as db, db:
            db.execute('CREATE TABLE d1_migrations (id INTEGER PRIMARY KEY, name TEXT)')
            db.executemany('INSERT INTO d1_migrations (name) VALUES (?)', [(name,) for name in names])

    def check_ledger(self):
        before = hashlib.sha256(self.database.read_bytes()).digest()
        before_files = set(self.repo.iterdir())
        try:
            validate_local_ledger(self.database, pinned_migrations(self.repo, self.sha))
        finally:
            self.assertEqual(hashlib.sha256(self.database.read_bytes()).digest(), before)
            self.assertEqual(set(self.repo.iterdir()), before_files)

    def test_exact_pinned_source_and_complete_ledger(self):
        self.assertEqual(pinned_migrations(self.repo, self.sha), tuple(self.names))
        self.write_ledger(self.names)
        self.check_ledger()

    def test_wrong_sha_and_modified_migrations(self):
        with self.assertRaises(Refused):
            pinned_migrations(self.repo, '0' * 40)
        migration = self.package / 'migrations' / self.names[0]
        migration.write_bytes(migration.read_bytes() + b'\n-- changed\n')
        with self.assertRaises(Refused):
            pinned_migrations(self.repo, self.sha)

    def test_extra_or_missing_migration(self):
        extra = self.package / 'migrations/9999_extra.sql'
        extra.write_text('-- unknown migration\n')
        with self.assertRaises(Refused):
            pinned_migrations(self.repo, self.sha)
        extra.unlink()
        (self.package / 'migrations' / self.names[0]).unlink()
        with self.assertRaises(Refused):
            pinned_migrations(self.repo, self.sha)

    def test_symlinked_migration(self):
        migration = self.package / 'migrations' / self.names[0]
        external = self.repo / 'copy.sql'
        shutil.copy(migration, external)
        migration.unlink()
        migration.symlink_to(external)
        with self.assertRaises(Refused):
            pinned_migrations(self.repo, self.sha)

    def test_wrong_pinned_target(self):
        config = self.package / 'wrangler.jsonc'
        original = config.read_text()
        substitutions = (
            ('"name": "holocron-monitor"', '"name": "other-worker"'),
            ('"binding": "DB"', '"binding": "OTHER"'),
            ('"database_id": "1a02f7fe-268a-4476-910c-5576d571e486"', '"database_id": "different"'),
            ('"account_id": "d5110b1895ee190e145c0c8756f49879"', '"account_id": "different"'),
            ('"migrations_dir": "migrations"', '"migrations_dir": "other"'),
            ('"workers_dev": false', '"workers_dev": false, "env": {"preview": {}}'),
            ('"name": "holocron-monitor"', '"name": "other", "name": "holocron-monitor"'),
        )
        for old, new in substitutions:
            with self.subTest(new=new):
                self.assertIn(old, original)
                config.write_text(original.replace(old, new))
                sha = self.commit_fixture()
                with self.assertRaises(Refused):
                    pinned_migrations(self.repo, sha)

    def test_empty_missing_duplicate_unexpected_and_malformed_ledger(self):
        for names in ([], self.names[:-1], self.names * 2, self.names + ['9999_extra.sql'],
                      self.names + [None], self.names + [42]):
            with self.subTest(names=names):
                self.write_ledger(names)
                with self.assertRaises(Refused):
                    self.check_ledger()
                self.database.unlink()

    def test_unknown_database_state_is_read_only(self):
        with self.assertRaises(Refused):
            validate_local_ledger(self.database, tuple(self.names))
        self.assertFalse(self.database.exists())
        with closing(sqlite3.connect(self.database)) as db, db:
            db.execute('CREATE TABLE unrelated (value TEXT)')
        with self.assertRaises(Refused):
            self.check_ledger()
        self.database.write_bytes(b'not a SQLite database')
        with self.assertRaises(Refused):
            self.check_ledger()

    def test_locked_ledger_refuses(self):
        self.write_ledger(self.names)
        with closing(sqlite3.connect(self.database)) as db, db:
            db.execute('BEGIN EXCLUSIVE')
            with self.assertRaises(Refused):
                self.check_ledger()

    def test_guard_remains_unconnected_to_ordinary_deploy(self):
        workflow = (ROOT / '.github/workflows/release-monitor.yml').read_text()
        job = workflow.split('\n  deploy:\n', 1)[1]
        self.assertIn('needs: gate', job)
        self.assertIn('if: github.run_attempt == 1', job)
        self.assertIn('uses: ./.github/workflows/cloudflare-deploy.yml', job)
        self.assertIn('environment: monitor-production', job)
        self.assertIn('pnpm run deploy', job)
        self.assertNotIn('release_guard', workflow)
        manifest = json.loads((PACKAGE / 'package.json').read_text())
        self.assertEqual(manifest['scripts']['deploy'],
                         'wrangler d1 migrations apply DB --remote && wrangler deploy')

    def test_multiple_pinned_migrations_and_pending_ledger(self):
        second = self.package / 'migrations/0002_second.sql'
        second.write_text('-- local fixture only\n')
        self.sha = self.commit_fixture()
        pinned = pinned_migrations(self.repo, self.sha)
        self.assertEqual(pinned, tuple(sorted(self.names + [second.name])))
        self.write_ledger(self.names)
        with self.assertRaises(Refused):
            validate_local_ledger(self.database, pinned)
        with closing(sqlite3.connect(self.database)) as db, db:
            db.execute('INSERT INTO d1_migrations (name) VALUES (?)', (second.name,))
        self.check_ledger()



if __name__ == '__main__':
    unittest.main()
