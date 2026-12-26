/**
 * Prepares TeamFlow on a new computer: database, backend/.env, tables and demo data. Safe to run again.
 * By default it creates a private database server from the installed PostgreSQL programs and needs no password.
 * "npm run setup -- --existing-server" uses the PostgreSQL server that already runs and asks for its password.
 */
import { execSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';
import pg from 'pg';
import { createLocalDatabase, findPrograms, startLocalDatabase } from './local-db.mjs';

const root = path.resolve(import.meta.dirname, '..');
const envFile = path.join(root, 'backend', '.env');
const run = (command) => execSync(command, { cwd: root, stdio: 'inherit' });

function askPassword(question) {
  if (process.env.PGPASSWORD !== undefined) return Promise.resolve(process.env.PGPASSWORD);
  // The typed characters are not shown.
  const silent = new Writable({ write: (_chunk, _encoding, done) => done() });
  const reader = createInterface({ input: process.stdin, output: silent, terminal: Boolean(process.stdin.isTTY) });
  process.stdout.write(question);
  return new Promise((resolve) => reader.question('', (answer) => { reader.close(); process.stdout.write('\n'); resolve(answer); }));
}

async function connect(server) {
  if (server.password) {
    const client = new pg.Client({ host: server.host, port: server.port, user: server.user, password: server.password, database: 'postgres' });
    await client.connect();
    return { client, password: server.password };
  }
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    const password = await askPassword(`Password of the PostgreSQL user "${server.user}" (nothing appears while you type): `);
    const client = new pg.Client({ ...server, password, database: 'postgres' });
    try {
      await client.connect();
      return { client, password };
    } catch (error) {
      if (error.code === 'ECONNREFUSED') throw new Error(`PostgreSQL is not running on ${server.host}:${server.port}. Start the PostgreSQL service and try again.`, { cause: error });
      if (error.code !== '28P01' || process.env.PGPASSWORD !== undefined) throw error;
      console.log('That password is not correct.');
    }
  }
  throw new Error('The password was wrong three times. Run the setup again when you have it.');
}

try {
  if (existsSync(envFile)) {
    console.log('backend/.env already exists, so it is kept.');
  } else {
    const existing = { host: process.env.PGHOST ?? 'localhost', port: Number(process.env.PGPORT ?? 5432), user: process.env.PGUSER ?? 'postgres' };
    const isRoot = process.getuid?.() === 0; // PostgreSQL refuses to run as root.
    const programs = process.argv.includes('--existing-server') || isRoot ? null : findPrograms();
    if (programs) console.log('Creating a private TeamFlow database. Other databases on this computer are not touched.');
    const server = programs ? await createLocalDatabase(programs) : existing;
    if (programs) startLocalDatabase();
    const { client, password } = await connect(server);
    for (const name of ['teamflow', 'teamflow_test']) {
      const { rowCount } = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [name]);
      if (!rowCount) await client.query(`CREATE DATABASE "${name}"`);
      console.log(rowCount ? `The database ${name} already exists.` : `Created the database ${name}.`);
    }
    await client.end();
    const url = (name) => `postgresql://${encodeURIComponent(server.user)}:${encodeURIComponent(password)}@${server.host}:${server.port}/${name}`;
    const values = { DATABASE_URL: url('teamflow'), TEST_DATABASE_URL: url('teamflow_test'), SESSION_SECRET: randomBytes(48).toString('base64url') };
    const lines = readFileSync(path.join(root, 'backend', '.env.example'), 'utf8').split(/\r?\n/);
    writeFileSync(envFile, lines.map((line) => { const key = line.split('=')[0]; return key in values ? `${key}=${values[key]}` : line; }).join('\n'), { mode: 0o600 });
    console.log('Created backend/.env. It holds your password and stays on this computer.');
  }
  startLocalDatabase();
  run('npm run db:migrate');
  run('npm run db:seed');
  console.log('\nTeamFlow is ready. Start it with: npm run dev\nThen open http://localhost:5173');
} catch (error) {
  console.error(`\nSetup stopped: ${error.message}`);
  process.exitCode = 1;
}
