/**
 * Exemplo de como criar um client do Supalike usando variáveis de ambiente
 *
 * IMPORTANTE: Você precisa instalar a biblioteca dotenv para carregar o .env
 * Execute: bun add dotenv
 */

import { createClient } from "./index";
import { config } from "dotenv";

// Carrega as variáveis do arquivo .env
config();

// ============================================
// OPÇÃO 1: Usando Supabase (via PostgREST)
// ============================================

/**
 * Se você está usando Supabase, NÃO USE ESTA LIB!
 * Use o @supabase/supabase-js oficial.
 *
 * Esta lib (Supalike) é para conexão DIRETA com Postgres,
 * ignorando o PostgREST do Supabase.
 */

// ============================================
// OPÇÃO 2: Conexão Direta com Postgres
// ============================================

/**
 * Para usar esta lib, você precisa de uma CONNECTION STRING do Postgres.
 * Você pode montar a string usando variáveis do .env:
 */

// Exemplo de como montar a connection string
const DATABASE_URL =
  process.env.DATABASE_URL ||
  `postgresql://${process.env.DB_USER}:${process.env.DB_PASSWORD}@${process.env.DB_HOST}:${process.env.DB_PORT}/${process.env.DB_NAME}`;

// Cria o client
const db = createClient(DATABASE_URL);

// ============================================
// EXEMPLO DE USO
// ============================================

async function exemplo() {
  try {
    // SELECT simples
    const { data: users, error } = await db
      .from("users")
      .select("*")
      .eq("active", true)
      .limit(10);

    if (error) {
      console.error("Erro ao buscar usuários:", error);
      return;
    }

    console.log("Usuários encontrados:", users);

    // INSERT
    const { data: newUser, error: insertError } = await db
      .from("users")
      .insert({
        name: "João Silva",
        email: "joao@example.com",
        active: true,
      })
      .single();

    if (insertError) {
      console.error("Erro ao inserir usuário:", insertError);
      return;
    }

    console.log("Novo usuário criado:", newUser);

    // UPDATE
    const { data: updatedUser, error: updateError } = await db
      .from("users")
      .update({ active: false })
      .eq("id", newUser.id)
      .single();

    if (updateError) {
      console.error("Erro ao atualizar usuário:", updateError);
      return;
    }

    console.log("Usuário atualizado:", updatedUser);

    // TRANSAÇÃO
    await db.transaction(async (tx) => {
      // Todas as operações aqui estão na mesma transação
      await tx.from("logs").insert({ message: "Início da transação" });
      await tx
        .from("users")
        .update({ last_updated: new Date() })
        .eq("id", newUser.id);
      await tx.from("logs").insert({ message: "Fim da transação" });
      // Se qualquer operação falhar, TUDO é revertido (ROLLBACK)
    });

    // PAGINAÇÃO
    const { data: page1, meta } = await db
      .from("products")
      .select("*")
      .paginate(1, 20); // Página 1, 20 itens por página

    console.log(`Página 1 de ${meta?.lastPage}:`, page1);
    console.log(`Total de itens: ${meta?.total}`);
  } catch (err) {
    console.error("Erro geral:", err);
  }
}

// ============================================
// CDC / REALTIME (Opcional)
// ============================================

async function exemploRealtime() {
  // Inicializa o CDC (Change Data Capture)
  await db.initializeCDC();

  // Escuta mudanças em uma tabela específica
  db.cdc.on("change:users", (event) => {
    console.log("Mudança detectada na tabela users:", {
      tipo: event.eventType, // INSERT, UPDATE, DELETE
      dados_novos: event.new,
      dados_antigos: event.old,
      timestamp: event.commit_timestamp,
    });
  });

  // Ou escuta TODAS as mudanças
  db.cdc.on("change", (event) => {
    console.log(`Mudança em ${event.table}:`, event);
  });

  console.log("Escutando mudanças em tempo real...");
}

// ============================================
// ADICIONE ESTAS VARIÁVEIS NO SEU .env
// ============================================

/**
 * # Database Configuration (Escolha uma das opções)
 *
 * # Opção 1: Connection String completa
 * DATABASE_URL=postgresql://usuario:senha@localhost:5432/nome_do_banco
 *
 * # Opção 2: Variáveis separadas
 * DB_USER=postgres
 * DB_PASSWORD=sua_senha_aqui
 * DB_HOST=localhost
 * DB_PORT=5432
 * DB_NAME=meu_banco
 *
 * # Se estiver usando Supabase com conexão direta (não recomendado)
 * # Você precisa usar o pooler de conexão do Supabase
 * # DATABASE_URL=postgresql://postgres.[SEU-PROJECT].supabase.co:5432/postgres?sslmode=require
 */

// Executa os exemplos
if (require.main === module) {
  exemplo()
    .then(() => console.log("Exemplo concluído!"))
    .catch(console.error);
}

export { db };
