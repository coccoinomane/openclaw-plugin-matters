import { Command } from 'commander';
import { readFileSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import JSON5 from 'json5';
import { registerCommands } from './cli.js';

type Agent = { workspace?: string; default?: boolean };
type Config = {
  agents?: {
    ownership?: string;
    defaults?: Agent & { userTimezone?: string };
    entries?: Record<string, Agent>;
  };
};

function context() {
  const env = process.env;
  const home = env.OPENCLAW_HOME || homedir();
  const expand = (path: string) => (path.startsWith('~/') ? join(home, path.slice(2)) : path);
  const profile = env.OPENCLAW_PROFILE?.trim();
  const suffix = profile && profile !== 'default' ? '-' + profile : '';
  const state = expand(env.OPENCLAW_STATE_DIR || join(home, '.openclaw' + suffix));
  const file = expand(env.OPENCLAW_CONFIG_PATH || join(state, 'openclaw.json'));
  let config: Config;
  try {
    if (!isAbsolute(file)) throw Error();
    config = JSON5.parse(readFileSync(file, 'utf8'));
  } catch {
    throw Error('Cannot read OpenClaw configuration. Check OPENCLAW_CONFIG_PATH.');
  }
  const workspace = realpathSync(process.cwd());
  const { defaults, entries = {} } = config.agents ?? {};
  const ids = Object.keys(entries);
  const marked = ids.filter((id) => entries[id].default === true);
  const owner =
    ids.length === 1
      ? ids[0]
      : config.agents?.ownership !== 'explicit' && marked.length === 1
        ? marked[0]
        : undefined;
  for (const id of ids) {
    const base = defaults?.workspace?.trim();
    const path =
      entries[id]?.workspace?.trim() ||
      (id === owner
        ? base || env.OPENCLAW_WORKSPACE_DIR || join(state, 'workspace')
        : base
          ? join(base, id)
          : join(state, 'workspace-' + id));
    if (typeof path !== 'string' || !isAbsolute(expand(path))) continue;
    try {
      if (realpathSync(expand(path)) === workspace)
        return { workspace, timeZone: defaults?.userTimezone };
    } catch {
      // Another agent's workspace may not exist yet.
    }
  }
  throw Error('Run Matters from the root of a configured agent workspace.');
}

const program = new Command().name('matters');
registerCommands(program, context);
void program.parseAsync(process.argv);
