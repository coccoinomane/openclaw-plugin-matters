import { Command } from 'commander';
import { registerCommands } from './cli.js';

const program = new Command().name('matters');
registerCommands(program, () => ({ workspace: process.cwd() }));
void program.parseAsync(process.argv);
