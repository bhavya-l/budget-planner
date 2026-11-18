// Keep local Expo configuration aligned with the running backend tunnel.
import { readFile, writeFile } from 'node:fs/promises';

const file = new URL('../.env.local', import.meta.url);
const keys = ['EXPO_PUBLIC_CLASSIFICATION_URL', 'EXPO_PUBLIC_CATEGORIES_URL'];
const recommendationKey = 'EXPO_PUBLIC_RECOMMENDATIONS_URL';
let source;
try {
  source = await readFile(file, 'utf8');
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
  console.log('No .env.local configured; skipping tunnel sync.');
  process.exit(0);
}
const values = keys.map(key => source.match(new RegExp(`^${key}=(.*)$`, 'm'))?.[1]?.trim().replace(/^['"]|['"]$/g, ''));
const isNgrok = value => {
  try { return /\.(ngrok-free\.app|ngrok\.app|ngrok\.io)$/.test(new URL(value).hostname); }
  catch { return false; }
};
if (!values.every(isNgrok)) {
  console.log('Keeping custom API configuration; automatic sync applies only to ngrok URLs.');
  process.exit(0);
}
try {
  const response = await fetch('http://127.0.0.1:4040/api/tunnels', { signal: AbortSignal.timeout(3000) });
  if (!response.ok) throw new Error('Cannot read ngrok tunnels.');
  const { tunnels } = await response.json();
  const matches = tunnels.filter(tunnel => {
    try {
      const address = new URL(tunnel.config.addr.includes('://') ? tunnel.config.addr : `http://${tunnel.config.addr}`);
      return tunnel.proto === 'https' && address.port === '8000' && ['localhost', '127.0.0.1', '[::1]'].includes(address.hostname);
    } catch { return false; }
  });
  if (matches.length !== 1) throw new Error('Expected one HTTPS ngrok tunnel to local port 8000.');
  const base = new URL(matches[0].public_url);
  if (base.protocol !== 'https:' || !isNgrok(base.href)) throw new Error('Unexpected tunnel URL.');
  keys.forEach((key, index) => {
    const path = index === 0 ? '/api/classify' : '/api/categories';
    source = source.replace(new RegExp(`^${key}=.*$`, 'm'), `${key}=${base.origin}${path}`);
  });
  const recommendationUrl = source.match(new RegExp(`^${recommendationKey}=(.*)$`, 'm'))?.[1]?.trim().replace(/^['"]|['"]$/g, '');
  if (isNgrok(recommendationUrl)) {
    source = source.replace(new RegExp(`^${recommendationKey}=.*$`, 'm'), `${recommendationKey}=${base.origin}/api/recommendations`);
  } else if (!recommendationUrl) {
    source = source.replace(new RegExp(`^${recommendationKey}=.*\\r?\\n?`, 'm'), '').trimEnd() + `\n${recommendationKey}=${base.origin}/api/recommendations\n`;
  }
  await writeFile(file, source);
  console.log(`Expo API URLs synced to ${base.origin}`);
} catch (error) {
  console.error(`API URL sync failed: ${error.message} Start the backend tunnel before Expo.`);
  process.exitCode = 1;
}
