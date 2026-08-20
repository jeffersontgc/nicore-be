import { DataSource } from 'typeorm';

import { openApp, log } from './context';
import { resetDemo } from './reset.seed';

/** Borra la tienda de demostración. Nada más. */
const run = async (): Promise<void> => {
  const app = await openApp();
  try {
    const removed = await resetDemo(app.get(DataSource));
    log(
      'listo',
      removed ? 'la tienda demo se borró' : 'no había nada que borrar',
    );
  } finally {
    await app.close();
  }
};

run().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`\nEl reinicio falló: ${message}`);
  process.exit(1);
});
