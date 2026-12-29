import type { Command } from 'commander';
import { realpathSync } from 'node:fs';
import { listAgentIds, resolveAgentWorkspaceDir } from 'openclaw/plugin-sdk/agent-runtime';
import { registerGateway, type Gateway } from './gateway.js';
import { register } from './cli.js';

type Config = { agents?: { defaults?: { userTimezone?: string } } };
type Context = { program: Command; config: Config };
const descriptor = {
  name: 'matters',
  description: 'Manage matters in the current workspace',
  hasSubcommands: true,
  machineOutput: () => true,
};
function context(config: Config) {
  const workspace = realpathSync(process.cwd());
  for (const id of listAgentIds(config)) {
    const path = resolveAgentWorkspaceDir(config, id);
    let root: string;
    try {
      root = realpathSync(path);
    } catch {
      continue;
    }
    if (root === workspace) return { workspace, timeZone: config.agents?.defaults?.userTimezone };
  }
  throw Error('Run openclaw matters from the root of a configured agent workspace');
}
export default {
  id: 'matters',
  name: 'Matters',
  register(
    api: Gateway & {
      config: Config;
      registerCli: (
        fn: (ctx: Context) => void,
        options: { descriptors: (typeof descriptor)[] },
      ) => void;
    },
  ) {
    registerGateway(api, (agent) => {
      if (!listAgentIds(api.config).includes(agent)) return;
      return {
        workspace: realpathSync(resolveAgentWorkspaceDir(api.config, agent)),
        timeZone: api.config.agents?.defaults?.userTimezone,
      };
    });
    api.registerCli(({ program, config }) => register(program, () => context(config)), {
      descriptors: [descriptor],
    });
  },
};
