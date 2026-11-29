import pg from 'pg';

const { Pool } = pg;

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL || 'postgresql://asistente:asistente@localhost:5432/asistente',
});

// El indice ivfflat (100 listas) con una sola lista consultada pierde
// coincidencias en una base tan chica: se recorren todas.
pool.on('connect', client => {
  client.query('set ivfflat.probes = 100').catch(error => console.error(error));
});
