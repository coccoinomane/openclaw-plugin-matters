import { z } from 'zod';
import { add, id, matter, operations, status } from './model.js';

const count = z.int().nonnegative();
const tag = z.string().min(1);
const noInput = z.strictObject({});
const filters = z.strictObject({ status: status.optional() });
const brief = z.strictObject({ id, title: matter.shape.title, status });
const reads = {
  list: {
    input: filters.extend({
      tag: tag.optional(),
      due: z.boolean().optional(),
      review: z.boolean().optional(),
    }),
    output: z.strictObject({ count, matters: z.array(matter) }),
  },
  tags: {
    input: filters,
    output: z.strictObject({
      tags: z.array(z.strictObject({ tag, count, matters: z.array(brief) })),
    }),
  },
  show: { input: noInput, output: matter },
  validate: {
    input: noInput,
    output: z.strictObject({ valid: z.literal(true), open: count, closed: count }),
  },
  export: {
    input: noInput,
    output: z.strictObject({ count, path: z.literal('memory/matters.md') }),
  },
};
const writes = { add, ...operations };
export const schemaHelp = 'Print input and output JSON Schemas without running the command';
export function commandSchema(name: string) {
  const write = Object.hasOwn(writes, name);
  if (!write && !Object.hasOwn(reads, name)) throw Error('Unknown command');
  const { input, output } = write
    ? { input: writes[name as keyof typeof writes], output: matter }
    : reads[name as keyof typeof reads];
  const positional = name === 'show' || (write && name !== 'add');
  return {
    command: name,
    arguments: z.toJSONSchema(positional ? z.strictObject({ id }) : noInput),
    inputSource: write ? 'stdin' : input === noInput ? 'none' : 'flags',
    input: z.toJSONSchema(input, { io: 'input' }),
    output: z.toJSONSchema(output),
    error: z.toJSONSchema(z.strictObject({ error: z.string() })),
  };
}
