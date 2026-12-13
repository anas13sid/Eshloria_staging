
import dotenv from "dotenv";
import pg from "pg";

dotenv.config();

const { Client } = pg;

const client = new Client({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT),
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
});

async function testConnection() {
  try {
    await client.connect();

    console.log("✅ PostgreSQL connected successfully!");

    const result = await client.query(
      "SELECT NOW() AS current_time, current_database() AS database"
    );

    console.log(result.rows[0]);
  } catch (error) {
    console.error("❌ PostgreSQL connection failed:");
    console.error(error.message);
  } finally {
    await client.end().catch(() => {});
  }
}

testConnection();
