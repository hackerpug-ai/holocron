"""Manual offline suite: python3 -B -m unittest discover -s packages/monitor/tests -p test_release_guard.py -v.

The suite remains unconnected to configured checks until release integration.
All writes take place in disposable Git repositories and SQLite files.
"""

from contextlib import closing, contextmanager
import hashlib
import os
import json
from pathlib import Path
import shutil
import sqlite3
import subprocess
import sys
import tempfile
import textwrap
import unittest

PACKAGE = Path(__file__).resolve().parents[1]
ROOT = PACKAGE.parents[1]
sys.path.insert(0, str(PACKAGE / 'scripts'))

from release_guard import Refused, pinned_migrations, validate_local_ledger


def fixture_environment():
    # Git hooks export repository and index selectors. Never let a fixture
    # command inherit them, even when invoked from a linked worktree hook.
    env = {name: value for name, value in os.environ.items() if not name.startswith('GIT_')}
    env.update(GIT_NO_REPLACE_OBJECTS='1', GIT_NO_LAZY_FETCH='1', GIT_OPTIONAL_LOCKS='0',
               GIT_TERMINAL_PROMPT='0', GIT_CONFIG_NOSYSTEM='1', GIT_CONFIG_GLOBAL=os.devnull,
               GIT_AUTHOR_NAME='Fixture', GIT_AUTHOR_EMAIL='fixture@example.invalid',
               GIT_COMMITTER_NAME='Fixture', GIT_COMMITTER_EMAIL='fixture@example.invalid',
               PYTHONDONTWRITEBYTECODE='1')
    return env


def fixture_git(repo, *args, **kwargs):
    return subprocess.check_output(['git', '-C', str(repo), *args], env=fixture_environment(),
                                   **kwargs).decode().strip()


def caller_snapshot(repo):
    index = Path(fixture_git(repo, 'rev-parse', '--path-format=absolute', '--git-path', 'index'))
    return {
        'head': fixture_git(repo, 'rev-parse', 'HEAD'),
        'refs': fixture_git(repo, 'for-each-ref', '--format=%(refname) %(objectname)'),
        'index_sha256': hashlib.sha256(index.read_bytes()).hexdigest(),
        'index_entries': fixture_git(repo, 'ls-files', '--stage'),
        'worktree_diff': fixture_git(repo, 'diff', '--binary', 'HEAD'),
        'status': fixture_git(repo, 'status', '--porcelain=v1'),
        'marker_sha256': hashlib.sha256((repo / 'marker.txt').read_bytes()).hexdigest(),
    }


@contextmanager
def inherited_git_environment(**variables):
    original = {name: os.environ.get(name) for name in variables}
    os.environ.update(variables)
    try:
        yield
    finally:
        for name, value in original.items():
            if value is None:
                os.environ.pop(name, None)
            else:
                os.environ[name] = value


class ReleaseGuardTest(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.scratch = Path(temporary.name)
        self.repo = self.scratch / 'source'
        self.package = self.repo / 'packages/monitor'
        self.package.mkdir(parents=True)
        shutil.copy(PACKAGE / 'wrangler.jsonc', self.package)
        shutil.copytree(PACKAGE / 'migrations', self.package / 'migrations')
        self.database = self.repo / 'ledger.sqlite'
        self.git('init', '-q', '--template=')
        self.sha = self.commit_fixture()
        self.names = sorted(p.name for p in (self.package / 'migrations').iterdir())

    def git(self, *args, **kwargs):
        return fixture_git(self.repo, *args, **kwargs)

    def commit_fixture(self, *, update_head=True, message='Local source fixture'):
        self.git('add', 'packages/monitor')
        tree = self.git('write-tree')
        # A synthetic, local commit object; no checkout, provider or project hook is needed.
        sha = self.git('commit-tree', tree, '-m', message)
        if update_head:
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

    def test_real_non_head_commit(self):
        other = self.commit_fixture(update_head=False, message='Another real commit')
        self.assertNotEqual(other, self.sha)
        self.assertEqual(self.git('cat-file', '-t', other), 'commit')
        with self.assertRaises(Refused):
            pinned_migrations(self.repo, other)

    def test_replaced_blob_is_refused(self):
        migration = self.package / 'migrations' / self.names[0]
        relative = migration.relative_to(self.repo).as_posix()
        original = self.git('rev-parse', f'{self.sha}:{relative}')
        migration.write_bytes(migration.read_bytes() + b'\n-- different fixture content\n')
        replacement = self.git('hash-object', '-w', relative)
        self.git('replace', original, replacement)
        self.assertEqual(self.git('rev-parse', f'refs/replace/{original}'), replacement)
        with self.assertRaises(Refused):
            pinned_migrations(self.repo, self.sha)

    def test_replaced_commit_is_refused(self):
        extra = self.package / 'migrations/9999_extra.sql'
        extra.write_text('-- different fixture tree\n')
        replacement = self.commit_fixture(update_head=False, message='Replacement fixture tree')
        self.git('replace', self.sha, replacement)
        self.assertEqual(self.git('rev-parse', f'refs/replace/{self.sha}'), replacement)
        self.assertEqual(self.git('rev-parse', 'HEAD'), self.sha)
        with self.assertRaises(Refused):
            pinned_migrations(self.repo, self.sha)

    def test_inherited_git_repository_and_index_are_ignored(self):
        foreign = self.scratch / 'foreign'
        foreign.mkdir()
        fixture_git(foreign, 'init', '-q', '--template=')
        shutil.copytree(self.repo / 'packages', foreign / 'packages')
        fixture_git(foreign, 'add', 'packages')
        tree = fixture_git(foreign, 'write-tree')
        other = fixture_git(foreign, 'commit-tree', tree, '-m', 'Foreign fixture')
        fixture_git(foreign, 'update-ref', 'HEAD', other)
        self.assertNotEqual(other, self.sha)
        foreign_index = foreign / '.git/index'
        before = foreign_index.read_bytes()
        with inherited_git_environment(GIT_DIR=str(foreign / '.git'), GIT_WORK_TREE=str(self.repo),
                                       GIT_INDEX_FILE=str(foreign_index)):
            # Mutating fixture commands must also ignore inherited selectors.
            self.assertEqual(self.git('rev-parse', 'HEAD'), self.sha)
            self.assertEqual(pinned_migrations(self.repo, self.sha), tuple(self.names))
            with self.assertRaises(Refused):
                pinned_migrations(self.repo, other)
        self.assertEqual(fixture_git(foreign, 'rev-parse', 'HEAD'), other)
        self.assertEqual(foreign_index.read_bytes(), before)

    def test_disposable_linked_worktree_pre_commit_hook_keeps_caller_intact(self):
        caller = self.scratch / 'caller'
        caller.mkdir()
        fixture_git(caller, 'init', '-q', '--template=', '-b', 'caller-base')
        (caller / 'marker.txt').write_text('base fixture\n')
        fixture_git(caller, 'add', 'marker.txt')
        tree = fixture_git(caller, 'write-tree')
        base = fixture_git(caller, 'commit-tree', tree, '-m', 'Caller fixture')
        fixture_git(caller, 'update-ref', 'HEAD', base)
        linked = self.scratch / 'linked'
        fixture_git(caller, 'worktree', 'add', '-q', '-b', 'hook-child', str(linked))
        (linked / 'marker.txt').write_text('staged caller fixture\n')
        fixture_git(linked, 'add', 'marker.txt')
        hooks = self.scratch / 'hooks'
        hooks.mkdir()
        hook = hooks / 'pre-commit'
        # The child receives Git's real hook environment. Its fixture commands
        # may only affect their own disposable repository.
        hook.write_text(f'#!{sys.executable} -B\n' + textwrap.dedent(f'''\
            import json, os, subprocess, sys
            from pathlib import Path
            sys.path.insert(0, {str(Path(__file__).resolve().parent)!r})
            from test_release_guard import caller_snapshot
            assert 'GIT_DIR' in os.environ and 'GIT_INDEX_FILE' in os.environ
            before = caller_snapshot(Path.cwd())
            child = subprocess.run([sys.executable, '-B', {str(Path(__file__).resolve())!r},
                                    'ReleaseGuardTest.test_exact_pinned_source_and_complete_ledger', '-v'])
            after = caller_snapshot(Path.cwd())
            print('Disposable hook caller before:', json.dumps(before), flush=True)
            print('Disposable hook caller after:', json.dumps(after), flush=True)
            assert before == after, 'fixture suite changed its caller'
            raise SystemExit(child.returncode)
            '''))
        hook.chmod(0o700)
        result = subprocess.run(['git', '-C', str(linked), '-c', f'core.hooksPath={hooks}',
                                 'commit', '-m', 'Intentional disposable caller commit'],
                                env=fixture_environment(), capture_output=True, text=True, timeout=30)
        print(result.stdout, result.stderr, sep='', end='')
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn('Disposable hook caller after:', result.stderr + result.stdout)
        self.assertEqual(fixture_git(linked, 'rev-parse', 'HEAD^'), base)
        self.assertEqual(fixture_git(caller, 'rev-parse', 'HEAD'), base)
        self.assertEqual(fixture_git(linked, 'diff-tree', '--no-commit-id', '--name-only', '-r', 'HEAD'),
                         'marker.txt')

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

    def test_symlinked_migration_directory(self):
        directory = self.package / 'migrations'
        real_directory = self.scratch / 'migrations'
        directory.rename(real_directory)
        directory.symlink_to(real_directory, target_is_directory=True)
        with self.assertRaises(Refused):
            pinned_migrations(self.repo, self.sha)

    def test_pinned_symlink_is_refused_even_if_working_file_is_regular(self):
        migration = self.package / 'migrations' / self.names[0]
        migration.unlink()
        migration.symlink_to('different.sql')
        sha = self.commit_fixture()
        migration.unlink()
        migration.write_text('different.sql')
        with self.assertRaises(Refused):
            pinned_migrations(self.repo, sha)

    def test_pinned_nested_migration_and_wrong_repository_root(self):
        with self.assertRaises(Refused):
            pinned_migrations(self.package, self.sha)
        nested = self.package / 'migrations/nested'
        nested.mkdir()
        (nested / '9999_extra.sql').write_text('-- nested fixture\n')
        sha = self.commit_fixture()
        with self.assertRaises(Refused):
            pinned_migrations(self.repo, sha)

    def test_missing_git_blob_is_refused(self):
        path = f'packages/monitor/migrations/{self.names[0]}'
        blob = self.git('rev-parse', f'{self.sha}:{path}')
        loose_object = self.repo / '.git/objects' / blob[:2] / blob[2:]
        saved = self.scratch / 'saved-object'
        loose_object.rename(saved)
        try:
            with self.assertRaises(Refused):
                pinned_migrations(self.repo, self.sha)
            self.assertFalse(loose_object.exists())
        finally:
            saved.rename(loose_object)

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

    def test_view_is_not_a_migration_ledger(self):
        with closing(sqlite3.connect(self.database)) as db, db:
            db.execute('CREATE TABLE unrelated (name TEXT)')
            db.executemany('INSERT INTO unrelated VALUES (?)', [(name,) for name in self.names])
            db.execute('CREATE VIEW d1_migrations AS SELECT name FROM unrelated')
        with self.assertRaises(Refused):
            self.check_ledger()

    def test_hot_rollback_journal_refuses_uncommitted_ledger(self):
        self.write_ledger([])
        with closing(sqlite3.connect(self.database)) as db, db:
            db.execute('CREATE TABLE spill (payload BLOB)')
        before = hashlib.sha256(self.database.read_bytes()).digest()
        # Deliberate process exit with an uncommitted transaction in a real
        # disposable file. Cache spill exercises SQLite's rollback recovery.
        subprocess.run([sys.executable, '-B', '-c', textwrap.dedent('''\
            import os, sqlite3, sys
            db = sqlite3.connect(sys.argv[1])
            db.execute('PRAGMA journal_mode=DELETE')
            db.execute('PRAGMA synchronous=FULL')
            db.execute('PRAGMA cache_size=1')
            db.execute('PRAGMA cache_spill=1')
            db.execute('BEGIN IMMEDIATE')
            db.execute('INSERT INTO d1_migrations (name) VALUES (?)', (sys.argv[2],))
            for _ in range(256):
                db.execute('INSERT INTO spill VALUES (zeroblob(4096))')
            os._exit(0)
            '''), str(self.database), self.names[0]], env=fixture_environment(), check=True, timeout=10)
        journal = Path(str(self.database) + '-journal')
        journal_before = journal.read_bytes()
        self.assertGreater(len(journal_before), 512)
        self.assertNotEqual(hashlib.sha256(self.database.read_bytes()).digest(), before)
        with self.assertRaises(Refused):
            self.check_ledger()
        self.assertEqual(journal.read_bytes(), journal_before)
        # An ordinary writable open of the disposable fixture recovers the
        # transaction and establishes that the committed ledger is empty.
        with closing(sqlite3.connect(self.database)) as db:
            self.assertEqual(db.execute('SELECT name FROM d1_migrations').fetchall(), [])

    def test_wal_reads_committed_rows_and_may_create_sidecars(self):
        wal = Path(str(self.database) + '-wal')
        shm = Path(str(self.database) + '-shm')
        with closing(sqlite3.connect(self.database)) as db:
            self.assertEqual(db.execute('PRAGMA journal_mode=WAL').fetchone(), ('wal',))
            db.execute('PRAGMA wal_autocheckpoint=0')
            db.execute('CREATE TABLE d1_migrations (name TEXT)')
            db.commit()
            for complete in (False, True):
                with self.subTest(complete=complete):
                    if complete:
                        main_before_commit = self.database.read_bytes()
                        wal_before_commit = wal.read_bytes()
                        db.executemany('INSERT INTO d1_migrations VALUES (?)', [(name,) for name in self.names])
                        db.commit()
                        self.assertEqual(self.database.read_bytes(), main_before_commit)
                        self.assertNotEqual(wal.read_bytes(), wal_before_commit)
                    self.assertGreater(wal.stat().st_size, 0)
                    before = self.database.read_bytes(), wal.read_bytes()
                    if complete:
                        validate_local_ledger(self.database, tuple(self.names))
                    else:
                        with self.assertRaises(Refused):
                            validate_local_ledger(self.database, tuple(self.names))
                    self.assertEqual((self.database.read_bytes(), wal.read_bytes()), before)
        # A cleanly closed WAL database can acquire SQLite's own auxiliary
        # files during a read-only open, depending on the SQLite build.
        before = self.database.read_bytes()
        before_files = set(self.repo.iterdir())
        validate_local_ledger(self.database, tuple(self.names))
        self.assertEqual(self.database.read_bytes(), before)
        self.assertLessEqual(set(self.repo.iterdir()) - before_files, {wal, shm})

    def test_guard_remains_unconnected_to_ordinary_deploy(self):
        workflow = (ROOT / '.github/workflows/release-monitor.yml').read_text()
        shared = (ROOT / '.github/workflows/cloudflare-deploy.yml').read_text()
        job = workflow.split('\n  deploy:\n', 1)[1]
        self.assertIn('needs: gate', job)
        self.assertIn('if: github.run_attempt == 1', job)
        self.assertIn('uses: ./.github/workflows/cloudflare-deploy.yml', job)
        self.assertIn('environment: monitor-production', job)
        self.assertIn('pnpm run deploy', job)
        self.assertIn('if [[ "${SHA}" != "${verified}" ]]; then', workflow)
        self.assertIn('tag kb/verified-monitor is missing', workflow)
        self.assertIn('test "$(git rev-parse HEAD)" = "$RELEASE_SHA"', shared)
        self.assertNotIn('release_guard', workflow)
        self.assertNotIn('release_guard', shared)
        manifest = json.loads((PACKAGE / 'package.json').read_text())
        self.assertNotIn('release_guard', json.dumps(manifest['scripts']))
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
