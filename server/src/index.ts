import { createServer } from './app.js';
import { getLanUrls } from './config.js';

async function main() {
  const { app, configStore, auth } = await createServer();
  const cfg = configStore.get();

  await app.listen({ port: cfg.port, host: cfg.host });

  const lanUrls = getLanUrls(cfg.port);
  console.log('\n======================================================');
  console.log('  MatrixHub — Local Stability Matrix Studio Bridge');
  console.log('======================================================');
  console.log(`  PC Local:   http://127.0.0.1:${cfg.port}`);
  if (lanUrls.length > 0) {
    console.log(`  Phone LAN:  ${lanUrls[0]}`);
  }
  console.log(`  Pair PIN:   ${auth.getPin()}`);
  console.log(`  SM Data:    ${cfg.stabilityMatrixDataDir || '(Auto-detecting / Demo Catalog)'}`);
  console.log('------------------------------------------------------');
  try {
    const asciiQr = await auth.getPairingTerminalQr();
    console.log('  Scan with Android camera to pair instantly:\n');
    console.log(asciiQr);
  } catch {
    // Skip QR if terminal cannot render
  }
  console.log('======================================================\n');
}

main().catch((err) => {
  console.error('Failed to start MatrixHub server:', err);
  process.exit(1);
});
