import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from './config.js';
import { createApp } from './http/app.js';
import { buildRouter } from './http/routes.js';

const { port } = loadConfig();
const publicDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');

const server = createApp({ router: buildRouter(), publicDir });
server.listen(port, () => {
  console.log(`Server running at http://localhost:${port}`);
});
