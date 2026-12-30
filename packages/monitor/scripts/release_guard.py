"""Offline Monitor source and local SQLite ledger validation primitives.

These primitives are intentionally unconnected to the existing release workflow.
A production read and independently trusted owner authorization are required
for any future scoped release entry point, along with a clean full source tree
and a single Wrangler configuration. Local validation establishes only a match
against the pinned Monitor config, migrations and a local SQLite file.

Run the offline suite manually from the repository root until integration:
    python3 -B -m unittest discover -s packages/monitor/tests -p test_release_guard.py -v
"""

import json
import os
from pathlib import Path
import re
import sqlite3
import stat
import subprocess
from contextlib import closing

PACKAGE = 'packages/monitor'
CONFIG = f'{PACKAGE}/wrangler.jsonc'
MIGRATIONS = f'{PACKAGE}/migrations'
TARGET = {
    'binding': 'DB',
    'database_name': 'holocron-monitor',
    'database_id': '1a02f7fe-268a-4476-910c-5576d571e486',
    'migrations_dir': 'migrations',
}
ACCOUNT = 'd5110b1895ee190e145c0c8756f49879'
MIGRATION_NAME = re.compile(r'[0-9]+_[a-zA-Z0-9_-]+\.sql')


class Refused(ValueError):
    """The source or migration ledger could not be established exactly."""


def unique_fields(pairs):
    result = dict(pairs)
    if len(result) != len(pairs):
        raise Refused('duplicate configuration key')
    return result


def validate_target(raw):
    # The pinned config uses JSON with line comments. Preserve quoted strings,
    # including URLs; reject other unsupported syntax instead of guessing.
    config = json.loads(re.sub(r'"(?:\\.|[^"\\])*"|//[^\r\n]*',
                               lambda token: '' if token[0].startswith('//') else token[0],
                               raw.decode('utf-8')), object_pairs_hook=unique_fields)
    if (not isinstance(config, dict) or config.get('name') != 'holocron-monitor'
            or config.get('account_id') != ACCOUNT or 'env' in config
            or config.get('d1_databases') != [TARGET]):
        raise Refused('configuration is not the pinned Monitor production target')


def git(repo, *args):
    # Use the supplied repository and original objects, even in a hook context.
    # A missing object in a partial clone must be a local refusal.
    env = {name: value for name, value in os.environ.items() if not name.startswith('GIT_')}
    env.update(GIT_NO_REPLACE_OBJECTS='1', GIT_NO_LAZY_FETCH='1', GIT_OPTIONAL_LOCKS='0',
               GIT_TERMINAL_PROMPT='0', GIT_CONFIG_NOSYSTEM='1', GIT_CONFIG_GLOBAL=os.devnull)
    return subprocess.run(['git', '-C', str(repo), *args], env=env, check=True,
                          stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=5).stdout


def migration_names(names):
    if (not names or any(not isinstance(name, str) or not MIGRATION_NAME.fullmatch(name) for name in names)
            or len(set(name.casefold() for name in names)) != len(names)):
        raise Refused('missing or ambiguous migration filenames')
    return tuple(sorted(names))


def pinned_migrations(repo: Path, sha: str) -> tuple[str, ...]:
    """Check HEAD and the pinned Monitor config and migration directory only."""
    try:
        if not isinstance(sha, str) or not re.fullmatch(r'[0-9a-f]{40}', sha):
            raise Refused('expected a full commit SHA')
        repo = repo.resolve(strict=True)
        if Path(os.fsdecode(git(repo, 'rev-parse', '--show-toplevel').rstrip(b'\n'))) != repo:
            raise Refused('expected the repository root')
        if git(repo, 'rev-parse', 'HEAD').decode().strip() != sha:
            raise Refused('checkout does not match the expected commit')
        for directory in ('packages', PACKAGE, MIGRATIONS):
            if not stat.S_ISDIR((repo / directory).lstat().st_mode):
                raise Refused('expected a real directory in the pinned source')
        entries = git(repo, 'ls-tree', '-r', '-z', '--full-tree', sha, '--', CONFIG, MIGRATIONS)
        files = {}
        for entry in entries.split(b'\0')[:-1]:
            metadata, path = entry.split(b'\t', 1)
            mode, kind, blob = metadata.decode().split()
            name = path.decode('utf-8')
            if mode not in ('100644', '100755') or kind != 'blob':
                raise Refused('pinned source contains a non-regular file')
            if name != CONFIG and Path(name).parent.as_posix() != MIGRATIONS:
                raise Refused('unexpected path in pinned migrations')
            file = repo / name
            if not stat.S_ISREG(file.lstat().st_mode):
                raise Refused('checkout contains a non-regular file')
            content = git(repo, 'cat-file', 'blob', blob)
            if file.read_bytes() != content:
                raise Refused('checkout file differs from the pinned commit')
            files[name] = content
        if CONFIG not in files:
            raise Refused('missing pinned Monitor configuration')
        validate_target(files.pop(CONFIG))
        names = migration_names([Path(name).name for name in files])
        actual = migration_names([entry.name for entry in (repo / MIGRATIONS).iterdir()])
        if actual != names or git(repo, 'rev-parse', 'HEAD').decode().strip() != sha:
            raise Refused('migration directory or checkout changed')
        return names
    except (OSError, subprocess.SubprocessError, UnicodeError, ValueError) as error:
        if isinstance(error, Refused):
            raise
        raise Refused('unable to read the exact pinned Monitor source') from error


def validate_ledger(expected, recorded):
    """Require an exact, nonempty set with each migration recorded once."""
    if migration_names(expected) != migration_names(recorded):
        raise Refused('migration ledger differs from the pinned directory')


def validate_local_ledger(database: Path, expected: tuple[str, ...]):
    """Read a local SQLite ledger with ordinary locking and a bounded SELECT.

    SQLite may create WAL/shared-memory sidecars even in read-only mode. Keep
    normal locking so committed rows still in the WAL participate in the read.
    """
    expected = migration_names(expected)
    try:
        uri = database.resolve(strict=True).as_uri() + '?mode=ro'
        with closing(sqlite3.connect(uri, uri=True, timeout=0.1)) as db:
            # Both reads use the same SQLite snapshot. No ledger initialization.
            db.execute('BEGIN')
            schema = db.execute("SELECT type FROM sqlite_schema WHERE name = 'd1_migrations'").fetchall()
            if schema != [('table',)]:
                raise Refused('migration ledger table is unavailable')
            # One extra row is sufficient to refuse an oversized ledger. With
            # fewer rows, SQLite has read the whole ledger in this snapshot.
            rows = db.execute('SELECT name FROM d1_migrations LIMIT ?', (len(expected) + 1,)).fetchall()
            validate_ledger(expected, [row[0] for row in rows])
    except (OSError, sqlite3.Error) as error:
        raise Refused('unable to read the local migration ledger') from error
