// Argument parsing and the operator's confirmation, shared by the command line scripts.

const readline = require('readline');

const BARE_FLAGS = new Set(['--publish']);

function parseArgs(args) {
  const result = {};
  for (let i = 0; i < args.length; i++) {
    if (BARE_FLAGS.has(args[i])) continue;
    if (args[i].startsWith('--') && i + 1 < args.length) result[args[i].slice(2)] = args[++i];
  }
  return result;
}

function positionalArgs(args) {
  const result = [];
  for (let i = 0; i < args.length; i++) {
    if (BARE_FLAGS.has(args[i])) continue;
    if (args[i].startsWith('--')) { i++; continue; }
    result.push(args[i]);
  }
  return result;
}

async function confirmDestructive(what, expected) {
  if (!process.stdin.isTTY || !process.stderr.isTTY) {
    console.error(`Refusing to ${what}: removals need the operator at an interactive terminal.`);
    console.error('Ask the operator to run this command themselves. It asks them to type the slug to confirm.');
    process.exit(1);
  }
  const rl = readline.createInterface({ input: process.stdin, output: process.stderr });
  const answer = await new Promise(resolve => rl.question(`This will ${what}. It cannot be undone.\nType "${expected}" to confirm: `, resolve));
  rl.close();
  if (answer.trim() !== expected) {
    console.error('Not confirmed. Nothing was removed.');
    process.exit(1);
  }
}

module.exports = { parseArgs, positionalArgs, confirmDestructive };
