const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');
require('dotenv').config();

const pool = new Pool({
  host: process.env.DB_HOST,
  port: process.env.DB_PORT,
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
});

async function runMigrations() {
  const client = await pool.connect();
  try {
    console.log(' Migration boshlanmoqda...');

    // 001 — asosiy jadvallar
    const sql1 = fs.readFileSync(path.join(__dirname, '001_init.sql'), 'utf-8');
    await client.query(sql1);
    console.log(' 001_init.sql bajarildi');

    // 002 — telegram ustunlari
    const sql2 = fs.readFileSync(path.join(__dirname, '002_add_telegram.sql'), 'utf-8');
    await client.query(sql2);
    console.log(' 002_add_telegram.sql bajarildi');

    // 003 — pending_users jadvali
    const sql3 = fs.readFileSync(path.join(__dirname, '003_add_pending_users.sql'), 'utf-8');
    await client.query(sql3);
    console.log(' 003_add_pending_users.sql bajarildi');

    console.log(' Barcha migrationlar muvaffaqiyatli!');
  } catch (err) {
    console.error(' Migration xatosi:', err.message);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

runMigrations();
