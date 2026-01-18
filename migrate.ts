/**
 * Script para executar migrations SQL
 *
 * Este script lê e executa os arquivos SQL da pasta migrations/
 * Execute: bun run migrate
 */

import { Pool } from "pg";
import { config } from "dotenv";
import { readFileSync, readdirSync } from "fs";
import { join } from "path";

// Carrega variáveis do .env
config();

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

async function runMigrations() {
  try {
    console.log("🚀 Executando migrations...\n");

    const migrationsDir = join(__dirname, "migrations");

    // Lista todos os arquivos .sql na pasta migrations
    const files = readdirSync(migrationsDir)
      .filter((file) => file.endsWith(".sql"))
      .sort(); // Executa em ordem alfabética

    if (files.length === 0) {
      console.log("⚠️  Nenhuma migration encontrada na pasta migrations/");
      process.exit(0);
    }

    console.log(`📁 Encontradas ${files.length} migration(s):\n`);

    for (const file of files) {
      const filePath = join(migrationsDir, file);
      console.log(`📝 Executando: ${file}`);

      // Lê o conteúdo do arquivo SQL
      const sql = readFileSync(filePath, "utf-8");

      // Executa o SQL
      await pool.query(sql);

      console.log(`   ✅ ${file} executada com sucesso!\n`);
    }

    console.log("✨ Todas as migrations foram executadas com sucesso!");

    await pool.end();
    process.exit(0);
  } catch (error: any) {
    console.error("\n💥 Erro ao executar migration:", error.message);
    console.error(error);
    await pool.end();
    process.exit(1);
  }
}

// Executa as migrations
runMigrations();
