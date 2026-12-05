// npx tsx scripts/hello-world-2/trial-clear.ts   (env loaded: `set -a; . ./.env.local; set +a`)
// Empties the check experiment of the dog trial. It cannot touch the live one.
import { CHECK } from '../../src/lib/hello-world-2/trial';
import { clearExperiment, readTally } from '../../src/lib/hello-world-2/store';

async function main() {
  await clearExperiment(CHECK);
  console.log('check experiment now:', JSON.stringify(await readTally(CHECK)));
}
main();
