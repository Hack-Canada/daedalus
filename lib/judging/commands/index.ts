import type { Command } from "../command";
import { projectCommands } from "./projects";
import { resultCommands } from "./results";
import { scheduleCommands } from "./schedule";
import { scoringCommands } from "./scoring";
import { setupCommands } from "./setup";
import { sponsorCommands } from "./sponsor";
import { visitCommands } from "./visits";

export const commands = {
  ...projectCommands,
  ...scheduleCommands,
  ...visitCommands,
  ...sponsorCommands,
  ...scoringCommands,
  ...resultCommands,
  ...setupCommands,
} satisfies Record<string, Command>;

export type CommandName = keyof typeof commands;

export function findCommand(name: string): Command | null {
  return Object.hasOwn(commands, name) ? commands[name as CommandName] : null;
}
