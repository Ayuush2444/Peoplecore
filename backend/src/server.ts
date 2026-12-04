import { app } from './app.js';
import { pool, required } from './db.js';

const port = Number(required('API_PORT'));
const server = app.listen(port, process.env.API_HOST ?? '127.0.0.1', () => {
  console.log(JSON.stringify({ event: 'api_listening', port }));
});

function shutdown() {
  server.close(async (error) => {
    await pool.end();
    process.exitCode = error ? 1 : 0;
  });
  setTimeout(() => process.exit(1), 10000).unref();
}
process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);

