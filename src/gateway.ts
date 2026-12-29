import { z } from 'zod';
import { id, mutate } from './model.js';
import { notebook } from './storage.js';

const scope = z.strictObject({ agentId: z.string().min(1).max(128) });
const change = scope.extend({
  op: z.enum(['add', 'update', 'note', 'close', 'reopen']),
  id: id.optional(),
  input: z.record(z.string(), z.unknown()),
});
type Request = {
  params: Record<string, unknown>;
  respond: (ok: boolean, data?: unknown, error?: { code: string; message: string }) => void;
  assertHandlerCurrent?: () => void;
};
export type Gateway = {
  registerGatewayMethod: (
    name: string,
    handler: (req: Request) => Promise<void>,
    opts: { scope: 'operator.read' | 'operator.write' },
  ) => void;
};
export function registerGateway(
  api: Gateway,
  resolve: (agent: string) => { workspace: string; timeZone?: string } | undefined,
) {
  for (const write of [false, true])
    api.registerGatewayMethod(
      write ? 'matters.change' : 'matters.list',
      async ({ params, respond, assertHandlerCurrent }) => {
        try {
          const request = write ? change.parse(params) : scope.parse(params);
          const agent = request.agentId;
          const ctx = resolve(agent);
          if (!ctx)
            return respond(false, undefined, {
              code: 'INVALID_REQUEST',
              message: 'Unknown workspace',
            });
          const book = notebook(ctx.workspace);
          const today = new Intl.DateTimeFormat('sv-SE', { timeZone: ctx.timeZone }).format(
            new Date(),
          );
          if (!('op' in request))
            return respond(true, { today, matters: (await book.load()).matters });
          const { op, id: key, input } = change.parse(request);
          if (
            (op === 'add') !== (key === undefined) ||
            JSON.stringify(input).length > 128000 ||
            'by' in input
          )
            return respond(false, undefined, {
              code: 'INVALID_REQUEST',
              message: 'Invalid change or payload too large',
            });
          const data = await book.change((r) => {
            assertHandlerCurrent?.();
            return mutate(
              r,
              op,
              key ?? '',
              { ...input, by: { source: 'control-ui', agent } },
              today,
            );
          });
          respond(true, data);
        } catch (error) {
          const message =
            error instanceof z.ZodError
              ? error.issues
                  .map((i) => i.path.join('.') + ': ' + i.message)
                  .join('; ')
                  .slice(0, 400)
              : error instanceof Error &&
                  /^(Revision conflict|Unknown matter|Already |Matter already exists|Registry intact|Registry missing|Refusing to overwrite)/.test(
                    error.message,
                  )
                ? error.message
                : 'Cannot access this notebook. Check the workspace and reload.';
          respond(false, undefined, { code: 'INVALID_REQUEST', message });
        }
      },
      { scope: write ? 'operator.write' : 'operator.read' },
    );
}
