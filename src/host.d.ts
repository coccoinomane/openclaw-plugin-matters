// Only the two public SDK functions the CLI uses. The host provides the module.
declare module 'openclaw/plugin-sdk/agent-runtime' {
  export function listAgentIds(config: unknown): string[];
  export function resolveAgentWorkspaceDir(config: unknown, agentId: string): string;
}
