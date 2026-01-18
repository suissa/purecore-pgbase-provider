import { createClient } from "./index";
import { Pool } from "pg";

// --- MOCK DO POSTGRES ---
// Interceptamos o módulo 'pg' para não precisar de um BD real a correr
jest.mock("pg", () => {
  const mPool = {
    query: jest.fn(),
    connect: jest.fn(),
    on: jest.fn(),
    end: jest.fn(),
  };
  return { Pool: jest.fn(() => mPool) };
});

describe("Supalike Lib Tests", () => {
  let db: any;
  let pool: any;

  beforeEach(() => {
    // Limpa os mocks antes de cada teste
    jest.clearAllMocks();

    // Inicializa o cliente e captura a instância do pool mockado
    db = createClient("postgresql://teste:123@localhost:5432/db");
    // @ts-ignore - Acesso privado para testes
    pool = db.pool;
  });

  // --- 1. SELECT ---

  describe("Funcionalidade: SELECT", () => {
    test("Deve gerar query SELECT básica", async () => {
      pool.query.mockResolvedValueOnce({ rows: [], rowCount: 0 });

      await db.from("users").select("*");

      expect(pool.query).toHaveBeenCalledWith('SELECT * FROM "users" ', []);
    });

    test("Deve selecionar colunas específicas com alias implícito", async () => {
      pool.query.mockResolvedValueOnce({ rows: [], rowCount: 0 });

      await db.from("users").select("id, name");

      expect(pool.query).toHaveBeenCalledWith(
        'SELECT id, name FROM "users" ',
        [],
      );
    });
  });

  // --- 2. INSERT ---

  describe("Funcionalidade: INSERT", () => {
    test("Deve gerar query INSERT para um objeto único", async () => {
      pool.query.mockResolvedValueOnce({ rows: [], rowCount: 1 });

      await db.from("users").insert({ name: "João", age: 30 });

      expect(pool.query).toHaveBeenCalledWith(
        'INSERT INTO "users" ("name", "age") VALUES ($1, $2) RETURNING *',
        ["João", 30],
      );
    });

    test("Deve gerar query INSERT em massa (Bulk)", async () => {
      pool.query.mockResolvedValueOnce({ rows: [], rowCount: 2 });

      await db.from("users").insert([
        { name: "Ana", age: 25 },
        { name: "Bia", age: 28 },
      ]);

      expect(pool.query).toHaveBeenCalledWith(
        'INSERT INTO "users" ("name", "age") VALUES ($1, $2), ($3, $4) RETURNING *',
        ["Ana", 25, "Bia", 28],
      );
    });
  });

  // --- 3. UPDATE ---

  describe("Funcionalidade: UPDATE", () => {
    test("Deve gerar query UPDATE básica", async () => {
      pool.query.mockResolvedValueOnce({ rows: [], rowCount: 1 });

      await db.from("users").update({ status: "active" }).eq("id", 1);

      expect(pool.query).toHaveBeenCalledWith(
        'UPDATE "users" SET "status" = $2 WHERE "id" = $1 RETURNING *',
        [1, "active"],
      );
    });

    test("Deve gerar UPDATE com múltiplos campos", async () => {
      pool.query.mockResolvedValueOnce({ rows: [], rowCount: 1 });

      await db
        .from("products")
        .update({ price: 100, stock: 50 })
        .eq("sku", "ABC");

      expect(pool.query).toHaveBeenCalledWith(
        'UPDATE "products" SET "price" = $2, "stock" = $3 WHERE "sku" = $1 RETURNING *',
        ["ABC", 100, 50],
      );
    });
  });

  // --- 4. DELETE ---

  describe("Funcionalidade: DELETE", () => {
    test("Deve gerar query DELETE com filtro", async () => {
      pool.query.mockResolvedValueOnce({ rows: [], rowCount: 1 });

      await db.from("logs").delete().gt("created_at", "2023-01-01");

      expect(pool.query).toHaveBeenCalledWith(
        'DELETE FROM "logs" WHERE "created_at" > $1 RETURNING *',
        ["2023-01-01"],
      );
    });

    test("Deve retornar erro ou vazio se deletar sem where (segurança básica ou comportamento padrão)", async () => {
      pool.query.mockResolvedValueOnce({ rows: [], rowCount: 0 });

      // O comportamento da lib é permitir delete total se não houver filtro
      await db.from("temp").delete();

      expect(pool.query).toHaveBeenCalledWith(
        'DELETE FROM "temp"  RETURNING *',
        [],
      );
    });
  });

  // --- 5. UPSERT ---

  describe("Funcionalidade: UPSERT", () => {
    test("Deve gerar UPSERT com ON CONFLICT DO NOTHING (sem config explicita)", async () => {
      pool.query.mockResolvedValueOnce({ rows: [], rowCount: 1 });

      await db.from("tags").upsert({ id: 1, name: "news" });

      // Se onConflict não for passado, a implementação usa DO NOTHING por segurança no nosso mock
      expect(pool.query).toHaveBeenCalledWith(
        expect.stringContaining("ON CONFLICT DO NOTHING RETURNING *"),
        expect.arrayContaining([1, "news"]),
      );
    });

    test("Deve gerar UPSERT com ON CONFLICT DO UPDATE", async () => {
      pool.query.mockResolvedValueOnce({ rows: [], rowCount: 1 });

      await db
        .from("users")
        .upsert({ id: 1, name: "Updated Name" }, { onConflict: "id" });

      // Verifica se montou o SET "name" = EXCLUDED."name"
      expect(pool.query).toHaveBeenCalledWith(
        expect.stringContaining(
          'ON CONFLICT ("id") DO UPDATE SET "id" = EXCLUDED."id", "name" = EXCLUDED."name"',
        ),
        expect.anything(),
      );
    });
  });

  // --- 6. FILTROS ---

  describe("Funcionalidade: FILTROS", () => {
    test("Deve encadear múltiplos filtros (AND)", async () => {
      pool.query.mockResolvedValueOnce({ rows: [], rowCount: 0 });

      await db
        .from("items")
        .select("*")
        .eq("category", "books")
        .gte("price", 20)
        .is("active", true);

      // Ordem dos parâmetros deve ser mantida
      expect(pool.query).toHaveBeenCalledWith(
        expect.stringContaining(
          'WHERE "category" = $1 AND "price" >= $2 AND "active" IS $3',
        ),
        ["books", 20, true],
      );
    });

    test("Deve lidar com filtro IN (Array)", async () => {
      pool.query.mockResolvedValueOnce({ rows: [], rowCount: 0 });

      await db.from("users").select("*").in("status", ["active", "pending"]);

      // A implementação usa = ANY($x) para arrays no Postgres
      expect(pool.query).toHaveBeenCalledWith(
        expect.stringContaining('WHERE "status" = ANY($1)'),
        [["active", "pending"]],
      );
    });
  });

  // --- 7. MODIFICADORES (Order, Limit, Single) ---

  describe("Funcionalidade: MODIFICADORES", () => {
    test("Deve aplicar ORDER BY e LIMIT", async () => {
      pool.query.mockResolvedValueOnce({ rows: [], rowCount: 0 });

      await db
        .from("posts")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(10);

      expect(pool.query).toHaveBeenCalledWith(
        expect.stringContaining(
          'ORDER BY "created_at" DESC NULLS LAST LIMIT 10',
        ),
        [],
      );
    });

    test("Deve tratar .single() retornando objeto único ou erro se > 1", async () => {
      // Cenário: DB retorna 2 linhas quando pediu single()
      pool.query.mockResolvedValueOnce({
        rows: [{ a: 1 }, { a: 2 }],
        rowCount: 2,
      });

      const { data, error } = await db.from("config").select("*").single();

      expect(data).toBeNull();
      expect(error).not.toBeNull();
      expect(error?.code).toBe("PGRST116"); // Código de erro padrão do PostgREST
    });
  });

  // --- 8. RPC (Funções) ---

  describe("Funcionalidade: RPC", () => {
    test("Deve chamar função sem argumentos", async () => {
      pool.query.mockResolvedValueOnce({ rows: [], rowCount: 0 });

      await db.rpc("get_status");

      expect(pool.query).toHaveBeenCalledWith(
        'SELECT * FROM "get_status"()',
        [],
      );
    });

    test("Deve chamar função com argumentos", async () => {
      pool.query.mockResolvedValueOnce({ rows: [], rowCount: 0 });

      await db.rpc("add_numbers", { a: 10, b: 20 });

      // Verifica mapeamento de argumentos
      expect(pool.query).toHaveBeenCalledWith(
        'SELECT * FROM "add_numbers"($1, $2)',
        [10, 20],
      );
    });
  });

  // --- 9. CDC (Realtime) ---

  describe("Funcionalidade: CDC / Realtime", () => {
    test("Deve gerar SQL de Setup corretamente", () => {
      const sql = db.cdc.getSetupSQL(["users", "orders"]);

      expect(sql).toContain("CREATE TRIGGER notify_users");
      expect(sql).toContain("CREATE TRIGGER notify_orders");
      expect(sql).toContain("PERFORM pg_notify('supalike_cdc'");
    });

    test("Deve processar evento de notificação do Postgres", async () => {
      const mockClient = { query: jest.fn(), on: jest.fn() };
      pool.connect.mockResolvedValue(mockClient);

      // Inicia CDC
      await db.initializeCDC();

      // Pega o callback registrado no 'notification'
      const onNotification = mockClient.on.mock.calls.find(
        (call) => call[0] === "notification",
      )[1];

      // Simula um evento vindo do banco
      const payload = JSON.stringify({
        table: "users",
        eventType: "INSERT",
        new: { id: 1, name: "Teste" },
      });

      // Espião para ver se a lib emite o evento
      const spy = jest.fn();
      db.cdc.on("change", spy);

      // Dispara o evento mockado
      onNotification({ channel: "supalike_cdc", payload });

      expect(spy).toHaveBeenCalledWith(
        expect.objectContaining({
          table: "users",
          eventType: "INSERT",
          new: { id: 1, name: "Teste" },
        }),
      );
    });
  });
});
