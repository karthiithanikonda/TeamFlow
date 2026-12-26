/**
 * Runs a private PostgreSQL for TeamFlow with the PostgreSQL programs already installed on this computer.
 * The data lives in the folder .data, so other databases and their passwords are never touched.
 * Usage: node scripts/local-db.mjs start | stop
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const base = path.join(root, '.data');
const data = path.join(base, 'postgres');
const settings = path.join(base, 'server.json');
const suffix = process.platform === 'win32' ? '.exe' : '';

/** Folder with initdb and pg_ctl of the newest installed version, or null. */
export function findPrograms() {
  const parents = process.platform === 'win32'
    ? [path.join(process.env.ProgramFiles ?? 'C:\\Program Files', 'PostgreSQL')]
    : ['/usr/lib/postgresql', '/Library/PostgreSQL'];
  const candidates = parents.filter(existsSync).flatMap((parent) =>
    readdirSync(parent).filter((name) => Number(name) >= 15).sort((a, b) => Number(b) - Number(a)).map((name) => path.join(parent, name, 'bin')));
  for (const prefix of ['/opt/homebrew/bin', '/usr/local/bin']) candidates.push(prefix);
  return candidates.find((folder) => ['initdb', 'pg_ctl'].every((name) => existsSync(path.join(folder, name + suffix)))) ?? null;
}

const program = (folder, name) => path.join(folder, name + suffix);
export const hasLocalDatabase = () => existsSync(settings);

const isFree = (port) => new Promise((resolve) => {
  const server = createServer().once('error', () => resolve(false)).once('listening', () => server.close(() => resolve(true)));
  server.listen(port, '127.0.0.1');
});

/** Creates the private server once and returns how to reach it. */
export async function createLocalDatabase(programs) {
  if (hasLocalDatabase()) return JSON.parse(readFileSync(settings, 'utf8'));
  if (existsSync(data)) throw new Error(`The folder ${data} is incomplete. Rename or delete it and try again.`);
  let port = 5433;
  while (!(await isFree(port))) port += 1;
  const password = randomBytes(24).toString('hex');
  mkdirSync(base, { recursive: true });
  const passwordFile = path.join(base, 'password.tmp');
  writeFileSync(passwordFile, password, { mode: 0o600 });
  try {
    execFileSync(program(programs, 'initdb'), ['-D', data, '-U', 'teamflow', '-E', 'UTF8', '--locale=C', '-A', 'scram-sha-256', `--pwfile=${passwordFile}`], { stdio: ['ignore', 'ignore', 'inherit'] });
  } finally {
    rmSync(passwordFile);
  }
  const server = { programs, host: 'localhost', port, user: 'teamflow', password };
  writeFileSync(settings, JSON.stringify(server, null, 2), { mode: 0o600 });
  return server;
}

const control = (server, ...args) => spawnSync(program(server.programs, 'pg_ctl'), ['-D', data, ...args], { stdio: 'ignore' }).status;

export function startLocalDatabase() {
  if (!hasLocalDatabase()) return;
  const server = JSON.parse(readFileSync(settings, 'utf8'));
  if (control(server, 'status') === 0) return;
  const options = `-p ${server.port} -c listen_addresses=localhost${process.platform === 'win32' ? '' : ` -k ""`}`;
  const log = path.join(base, 'postgres.log');
  if (control(server, '-l', log, '-w', '-t', '60', '-o', options, 'start') !== 0) throw new Error(`The TeamFlow database did not start. See ${log}`);
  console.log(`The TeamFlow database runs on port ${server.port}.`);
}

function stopLocalDatabase() {
  if (hasLocalDatabase()) control(JSON.parse(readFileSync(settings, 'utf8')), '-m', 'fast', '-w', 'stop');
  console.log('The TeamFlow database is stopped.');
}

if (process.argv[1] === import.meta.filename) {
  try {
    if (process.argv[2] === 'stop') stopLocalDatabase();
    else startLocalDatabase();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
