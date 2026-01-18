/**
 * Script de Seed - Popular tabela usuarios
 *
 * Este script popula a tabela usuarios com dados de exemplo.
 * Execute: bun run seed
 */

import { createClient } from "./index";
import { config } from "dotenv";

// Carrega variáveis do .env
config();

const db = createClient(process.env.DATABASE_URL!);

// Dados de exemplo para seed
const usuariosExemplo = [
  {
    name: "João Silva",
    email: "joao.silva@example.com",
    active: true,
  },
  {
    name: "Maria Santos",
    email: "maria.santos@example.com",
    active: true,
  },
  {
    name: "Pedro Oliveira",
    email: "pedro.oliveira@example.com",
    active: true,
  },
  {
    name: "Ana Costa",
    email: "ana.costa@example.com",
    active: false,
  },
  {
    name: "Carlos Ferreira",
    email: "carlos.ferreira@example.com",
    active: true,
  },
  {
    name: "Juliana Almeida",
    email: "juliana.almeida@example.com",
    active: true,
  },
  {
    name: "Roberto Lima",
    email: "roberto.lima@example.com",
    active: false,
  },
  {
    name: "Patrícia Rodrigues",
    email: "patricia.rodrigues@example.com",
    active: true,
  },
  {
    name: "Fernando Martins",
    email: "fernando.martins@example.com",
    active: true,
  },
  {
    name: "Camila Souza",
    email: "camila.souza@example.com",
    active: true,
  },
];

async function seed() {
  try {
    console.log("🌱 Iniciando seed da tabela usuarios...\n");

    // Limpa a tabela antes de popular (cuidado em produção!)
    console.log("🗑️  Limpando tabela usuarios...");
    const { error: deleteError } = await db.from("usuarios").delete();

    if (deleteError) {
      console.error("❌ Erro ao limpar tabela:", deleteError);
      process.exit(1);
    }
    console.log("✅ Tabela limpa!\n");

    // Insere os usuários em massa (bulk insert)
    console.log(`📝 Inserindo ${usuariosExemplo.length} usuários...`);
    const { data, error } = await db.from("usuarios").insert(usuariosExemplo);

    if (error) {
      console.error("❌ Erro ao inserir usuários:", error);
      process.exit(1);
    }

    console.log(
      `✅ ${usuariosExemplo.length} usuários inseridos com sucesso!\n`,
    );

    // Verifica os dados inseridos
    console.log("🔍 Verificando dados inseridos...");
    const { data: usuarios, error: selectError } = await db
      .from("usuarios")
      .select("id, name, email, active")
      .order("id", { ascending: true });

    if (selectError) {
      console.error("❌ Erro ao verificar dados:", selectError);
      process.exit(1);
    }

    console.log("\n📊 Usuários na tabela:");
    console.table(usuarios);

    // Estatísticas
    const ativos = usuarios?.filter((u: any) => u.active).length || 0;
    const inativos = usuarios?.filter((u: any) => !u.active).length || 0;

    console.log("\n📈 Estatísticas:");
    console.log(`   Total: ${usuarios?.length || 0} usuários`);
    console.log(`   Ativos: ${ativos} usuários`);
    console.log(`   Inativos: ${inativos} usuários`);

    console.log("\n✨ Seed concluído com sucesso!");
    process.exit(0);
  } catch (error) {
    console.error("\n💥 Erro inesperado:", error);
    process.exit(1);
  }
}

// Executa o seed
seed();
