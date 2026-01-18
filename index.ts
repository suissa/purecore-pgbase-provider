/**
 * Supalike - Drop-in replacement do Supabase Client para conexão direta Postgres.
 * * * MELHORIAS VS SUPABASE ORIGINAL:
 * 1. Transações: db.transaction(async tx => { await tx.from('...').insert(...) })
 * 2. Paginação: await db.from('...').select('*').paginate(1, 10)
 * * * COMO USAR:
 * 1. Instale: npm install pg @types/pg
 * 2. Inicialização: createClient('postgresql://user:pass@host:5432/db')
 */

import { Pool, PoolConfig, QueryResult, PoolClient, Notification } from "pg";
import { EventEmitter } from "events";

// --- Tipos Compatíveis com Supabase ---

export type PostgrestResponse<T> = {
  data: T[] | null;
  error: PostgrestError | null;
  count: number | null;
  status: number;
  statusText: string;
};

export type PostgrestSingleResponse<T> = {
  data: T | null;
  error: PostgrestError | null;
  count: number | null;
  status: number;
  statusText: string;
};

export type PostgrestPaginatedResponse<T> = {
  data: T[] | null;
  error: PostgrestError | null;
  meta: {
    total: number;
    perPage: number;
    currentPage: number;
    lastPage: number;
  } | null;
  status: number;
  statusText: string;
};

export type PostgrestError = {
  message: string;
  details: string;
  hint: string;
  code: string;
};

// --- Tipos CDC & Realtime ---

type RealtimeEvent = "INSERT" | "UPDATE" | "DELETE" | "*";
type RealtimeChannelStatus =
  | "SUBSCRIBED"
  | "TIMED_OUT"
  | "CLOSED"
  | "CHANNEL_ERROR";

interface CDCEvent<T = any> {
  schema: string;
  table: string;
  commit_timestamp: string;
  eventType: RealtimeEvent;
  new: T;
  old: Partial<T>;
  errors: null | any[];
}

// --- Tipos Internos ---

type QueryType = "SELECT" | "INSERT" | "UPDATE" | "DELETE" | "UPSERT";

interface FilterState {
  column: string;
  operator: string;
  value: any;
  or?: boolean;
}

interface OrderState {
  column: string;
  ascending: boolean;
  nullsFirst: boolean;
}

// --- Builder Principal (Query Builder) ---

class SupalikeQueryBuilder<T = any> implements PromiseLike<
  PostgrestResponse<T> | PostgrestSingleResponse<T>
> {
  private client: Pool | PoolClient; // Aceita Pool ou Cliente de Transação
  private tableName: string;
  private queryType: QueryType = "SELECT";
  private selectedColumns: string = "*";
  private body: any = null;
  private filters: FilterState[] = [];
  private orderState: OrderState[] = [];
  private limitValue: number | null = null;
  private offsetValue: number | null = null;
  private isSingle: boolean = false;
  private isMaybeSingle: boolean = false;
  private countType: "exact" | "planned" | "estimated" | null = null;
  private onConflictColumn: string | undefined;

  constructor(client: Pool | PoolClient, tableName: string) {
    this.client = client;
    this.tableName = tableName;
  }

  select(
    columns: string = "*",
    options?: { head?: boolean; count?: "exact" | "planned" | "estimated" },
  ): this {
    this.queryType = "SELECT";
    this.selectedColumns = columns;
    if (options?.count) this.countType = options.count;
    return this;
  }

  insert(
    values: Partial<T> | Partial<T>[],
    options?: {
      returning?: "minimal" | "representation";
      count?: "exact" | "planned" | "estimated";
    },
  ): this {
    this.queryType = "INSERT";
    this.body = values;
    return this;
  }

  upsert(
    values: Partial<T> | Partial<T>[],
    options?: {
      onConflict?: string;
      ignoreDuplicates?: boolean;
      count?: "exact" | "planned" | "estimated";
    },
  ): this {
    this.queryType = "UPSERT";
    this.body = values;
    this.onConflictColumn = options?.onConflict;
    return this;
  }

  update(
    values: Partial<T>,
    options?: { count?: "exact" | "planned" | "estimated" },
  ): this {
    this.queryType = "UPDATE";
    this.body = values;
    return this;
  }

  delete(options?: { count?: "exact" | "planned" | "estimated" }): this {
    this.queryType = "DELETE";
    return this;
  }

  // --- Filtros ---

  eq(column: string, value: any): this {
    this.filters.push({ column, operator: "=", value });
    return this;
  }
  neq(column: string, value: any): this {
    this.filters.push({ column, operator: "!=", value });
    return this;
  }
  gt(column: string, value: any): this {
    this.filters.push({ column, operator: ">", value });
    return this;
  }
  gte(column: string, value: any): this {
    this.filters.push({ column, operator: ">=", value });
    return this;
  }
  lt(column: string, value: any): this {
    this.filters.push({ column, operator: "<", value });
    return this;
  }
  lte(column: string, value: any): this {
    this.filters.push({ column, operator: "<=", value });
    return this;
  }
  like(column: string, pattern: string): this {
    this.filters.push({ column, operator: "LIKE", value: pattern });
    return this;
  }
  ilike(column: string, pattern: string): this {
    this.filters.push({ column, operator: "ILIKE", value: pattern });
    return this;
  }
  is(column: string, value: null | boolean): this {
    const op = value === null ? "IS" : "IS";
    this.filters.push({ column, operator: op, value });
    return this;
  }
  in(column: string, values: any[]): this {
    this.filters.push({ column, operator: "IN", value: values });
    return this;
  }
  contains(column: string, value: any): this {
    this.filters.push({ column, operator: "@>", value });
    return this;
  }
  containedBy(column: string, value: any): this {
    this.filters.push({ column, operator: "<@", value });
    return this;
  }

  order(
    column: string,
    options: {
      ascending?: boolean;
      nullsFirst?: boolean;
      foreignTable?: string;
    } = {},
  ): this {
    this.orderState.push({
      column,
      ascending: options.ascending ?? true,
      nullsFirst: options.nullsFirst ?? false,
    });
    return this;
  }

  limit(count: number): this {
    this.limitValue = count;
    return this;
  }
  range(from: number, to: number): this {
    this.offsetValue = from;
    this.limitValue = to - from + 1;
    return this;
  }
  single(): this {
    this.isSingle = true;
    this.limitValue = 1;
    return this;
  }
  maybeSingle(): this {
    this.isMaybeSingle = true;
    this.limitValue = 1;
    return this;
  }
  csv(): this {
    return this;
  }
  abortSignal(signal: AbortSignal): this {
    return this;
  }

  // --- Melhoria 2: Paginação Automática ---

  /**
   * Helper de paginação que retorna metadados úteis além dos dados.
   * Substitui a necessidade de calcular range() manualmente.
   */
  async paginate(
    page: number,
    perPage: number = 10,
  ): Promise<PostgrestPaginatedResponse<T>> {
    if (page < 1) page = 1;
    this.countType = "exact"; // Força count para calcular total de páginas
    this.range((page - 1) * perPage, page * perPage - 1);

    const response = await this.execute();

    const total = response.count || 0;
    const lastPage = Math.ceil(total / perPage);

    return {
      data: response.data,
      error: response.error,
      status: response.status,
      statusText: response.statusText,
      meta: {
        total,
        perPage,
        currentPage: page,
        lastPage: lastPage === 0 ? 1 : lastPage,
      },
    };
  }

  // --- Execução ---

  then<TResult1 = PostgrestResponse<T>, TResult2 = never>(
    onfulfilled?:
      | ((
          value: PostgrestResponse<T> | PostgrestSingleResponse<T>,
        ) => TResult1 | PromiseLike<TResult1>)
      | null,
    onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null,
  ): PromiseLike<TResult1 | TResult2> {
    return this.execute().then(onfulfilled, onrejected);
  }

  private async execute(): Promise<any> {
    const { sql, values } = this.buildSql();
    let count: number | null = null;

    try {
      if (this.countType === "exact") {
        const countRes = await this.client.query(
          `SELECT COUNT(*) as c FROM "${this.tableName}" ${this.buildWhere(values).sql}`,
          values,
        );
        if (countRes.rows[0]) count = parseInt(countRes.rows[0].c);
      }

      const result = await this.client.query(sql, values);
      if (
        this.countType &&
        this.countType !== "exact" &&
        result.rowCount !== null
      )
        count = result.rowCount;

      return this.formatResponse(result, count);
    } catch (err: any) {
      return {
        data: null,
        error: {
          message: err.message,
          code: err.code || "UNKNOWN",
          details: err.detail || "",
          hint: err.hint || "",
        },
        count: null,
        status: 500,
        statusText: "Internal Server Error",
      };
    }
  }

  private buildWhere(valuesAccumulator: any[]): { sql: string } {
    if (this.filters.length === 0) return { sql: "" };
    let paramCounter = valuesAccumulator.length + 1;
    const clauses = this.filters.map((f) => {
      if (f.operator === "IN") {
        valuesAccumulator.push(f.value);
        return `"${f.column}" = ANY($${paramCounter++})`;
      } else if (
        f.value === null &&
        (f.operator === "IS" || f.operator === "IS NOT")
      ) {
        return `"${f.column}" ${f.operator} NULL`;
      } else {
        valuesAccumulator.push(f.value);
        return `"${f.column}" ${f.operator} $${paramCounter++}`;
      }
    });
    return { sql: `WHERE ${clauses.join(" AND ")}` };
  }

  private buildSql(): { sql: string; values: any[] } {
    let sql = "";
    const values: any[] = [];
    let paramCounter = 1;
    const whereClause = this.buildWhere(values).sql;
    paramCounter = values.length + 1;

    if (this.queryType === "SELECT") {
      sql = `SELECT ${this.selectedColumns} FROM "${this.tableName}" ${whereClause}`;
    } else if (this.queryType === "INSERT" || this.queryType === "UPSERT") {
      const rows = Array.isArray(this.body) ? this.body : [this.body];
      if (!rows.length) throw new Error("No rows to insert");
      const keys = Object.keys(rows[0]);
      const columns = keys.map((k) => `"${k}"`).join(", ");
      const valuePlaceholders = rows.map((row: any) => {
        const rowParams = keys.map((key) => {
          values.push(row[key]);
          return `$${paramCounter++}`;
        });
        return `(${rowParams.join(", ")})`;
      });
      sql = `INSERT INTO "${this.tableName}" (${columns}) VALUES ${valuePlaceholders.join(", ")}`;
      if (this.queryType === "UPSERT") {
        const updateCols = keys
          .map((k) => `"${k}" = EXCLUDED."${k}"`)
          .join(", ");
        const conflictTarget = this.onConflictColumn
          ? `("${this.onConflictColumn}")`
          : "";
        sql += conflictTarget
          ? ` ON CONFLICT ${conflictTarget} DO UPDATE SET ${updateCols}`
          : ` ON CONFLICT DO NOTHING`;
      }
      sql += ` RETURNING ${this.selectedColumns}`;
    } else if (this.queryType === "UPDATE") {
      if (!this.body) throw new Error("No body for update");
      const updates = Object.entries(this.body).map(([key, value]) => {
        values.push(value);
        return `"${key}" = $${paramCounter++}`;
      });
      sql = `UPDATE "${this.tableName}" SET ${updates.join(", ")} ${whereClause} RETURNING ${this.selectedColumns}`;
    } else if (this.queryType === "DELETE") {
      sql = `DELETE FROM "${this.tableName}" ${whereClause} RETURNING ${this.selectedColumns}`;
    }

    if (this.orderState.length > 0) {
      const orders = this.orderState.map(
        (o) =>
          `"${o.column}" ${o.ascending ? "ASC" : "DESC"} ${o.nullsFirst ? "NULLS FIRST" : "NULLS LAST"}`,
      );
      sql += ` ORDER BY ${orders.join(", ")}`;
    }
    if (this.limitValue !== null) sql += ` LIMIT ${this.limitValue}`;
    if (this.offsetValue !== null) sql += ` OFFSET ${this.offsetValue}`;
    return { sql, values };
  }

  private formatResponse(result: QueryResult, count: number | null): any {
    let data: any = result.rows;
    let error: PostgrestError | null = null;
    if (this.isSingle) {
      if (result.rows.length === 0) {
        error = {
          message: "JSON object requested, multiple (or no) rows returned",
          code: "PGRST116",
          details: "The result contains 0 rows",
          hint: "",
        };
        data = null;
      } else if (result.rows.length > 1) {
        error = {
          message: "JSON object requested, multiple rows returned",
          code: "PGRST116",
          details: `The result contains ${result.rows.length} rows`,
          hint: "",
        };
        data = null;
      } else data = result.rows[0];
    } else if (this.isMaybeSingle) {
      if (result.rows.length > 1) {
        error = {
          message: "JSON object requested, multiple rows returned",
          code: "PGRST116",
          details: `The result contains ${result.rows.length} rows`,
          hint: "",
        };
        data = null;
      } else data = result.rows.length === 0 ? null : result.rows[0];
    }
    return { data, error, count, status: 200, statusText: "OK" };
  }
}

// --- CDC Manager & Realtime ---

type CDCQueueHandler = (event: CDCEvent) => Promise<void> | void;
type CDCWebSocketHandler = (event: CDCEvent) => void;

export class SupalikeCDC extends EventEmitter {
  private pool: Pool;
  private listenerClient: PoolClient | null = null;
  private listening: boolean = false;
  private queueProcessor: CDCQueueHandler | null = null;
  private wsBroadcaster: CDCWebSocketHandler | null = null;
  private eventQueue: CDCEvent[] = [];
  private isProcessingQueue: boolean = false;
  private readonly DEFAULT_TOPIC = "supalike_cdc";

  constructor(pool: Pool) {
    super();
    this.pool = pool;
  }

  async start() {
    if (this.listening) return;
    try {
      this.listenerClient = await this.pool.connect();
      this.listenerClient.on("notification", (msg) =>
        this.handleNotification(msg),
      );
      this.listenerClient.on("error", (err) => {
        console.error("CDC Listener Error:", err);
        this.listening = false;
        this.listenerClient = null;
        setTimeout(() => this.start(), 5000);
      });
      await this.listenerClient.query(`LISTEN "${this.DEFAULT_TOPIC}"`);
      this.listening = true;
      console.log(
        `[Supalike CDC] Listening on channel "${this.DEFAULT_TOPIC}"`,
      );
    } catch (error) {
      console.error("[Supalike CDC] Failed to connect:", error);
      throw error;
    }
  }

  registerWebSocketBroadcaster(handler: CDCWebSocketHandler) {
    this.wsBroadcaster = handler;
  }
  registerQueueProcessor(handler: CDCQueueHandler) {
    this.queueProcessor = handler;
  }

  getSetupSQL(tables: string[]): string {
    const triggers = tables
      .map(
        (t) => `
DROP TRIGGER IF EXISTS notify_${t} ON "${t}";
CREATE TRIGGER notify_${t}
AFTER INSERT OR UPDATE OR DELETE ON "${t}"
FOR EACH ROW EXECUTE PROCEDURE supalike_notify_cdc();
    `,
      )
      .join("\n");

    return `
CREATE OR REPLACE FUNCTION supalike_notify_cdc() RETURNS TRIGGER AS $$
DECLARE
  payload json;
BEGIN
  payload = json_build_object(
    'schema', TG_TABLE_SCHEMA,
    'table', TG_TABLE_NAME,
    'event', TG_OP,
    'new', CASE WHEN TG_OP = 'DELETE' THEN NULL ELSE NEW END,
    'old', CASE WHEN TG_OP = 'INSERT' THEN NULL ELSE OLD END,
    'commit_timestamp', CURRENT_TIMESTAMP
  );
  IF octet_length(payload::text) < 8000 THEN
    PERFORM pg_notify('${this.DEFAULT_TOPIC}', payload::text);
  ELSE
    PERFORM pg_notify('${this.DEFAULT_TOPIC}', json_build_object('schema', TG_TABLE_SCHEMA, 'table', TG_TABLE_NAME, 'event', TG_OP, 'error', 'PAYLOAD_TOO_LARGE')::text);
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
${triggers}
    `.trim();
  }

  private handleNotification(msg: Notification) {
    if (msg.channel !== this.DEFAULT_TOPIC || !msg.payload) return;
    try {
      const event: CDCEvent = JSON.parse(msg.payload);
      this.emit("change", event);
      this.emit(`change:${event.table}`, event);
      if (this.wsBroadcaster)
        try {
          this.wsBroadcaster(event);
        } catch (e) {
          console.error("WS Error", e);
        }
      if (this.queueProcessor) {
        this.eventQueue.push(event);
        this.processQueue();
      }
    } catch (err) {
      console.error("CDC Parse Error", err);
    }
  }

  private async processQueue() {
    if (this.isProcessingQueue || this.eventQueue.length === 0) return;
    this.isProcessingQueue = true;
    while (this.eventQueue.length > 0) {
      const event = this.eventQueue[0];
      try {
        if (this.queueProcessor) await this.queueProcessor(event);
        this.eventQueue.shift();
      } catch (err) {
        await new Promise((r) => setTimeout(r, 1000));
      }
    }
    this.isProcessingQueue = false;
  }
}

// --- Cliente e Exportações ---

export class SupalikeClient {
  public auth = {
    getUser: async () => ({ data: { user: null }, error: null }),
    getSession: async () => ({ data: { session: null }, error: null }),
    signInWithPassword: async () => {
      throw new Error("Auth not supported in Supalike Direct Postgres");
    },
    signOut: async () => {
      /* noop */
    },
    onAuthStateChange: () => ({
      data: { subscription: { unsubscribe: () => {} } },
    }),
  };

  private pool: Pool;
  private transactionClient: PoolClient | null = null;
  public cdc: SupalikeCDC;

  // Aceita string ou uma instância de conexão existente (para transações internas)
  constructor(config: string | Pool | PoolClient, options?: any) {
    if (typeof config === "string") {
      this.pool = new Pool({ connectionString: config });
      this.cdc = new SupalikeCDC(this.pool);
    } else if ("connect" in config && !("release" in config)) {
      // É um Pool
      this.pool = config as Pool;
      this.cdc = new SupalikeCDC(this.pool);
    } else {
      // É um PoolClient (já conectado) - Modo Transação
      this.transactionClient = config as PoolClient;
      // Mock do pool para CDC não quebrar, mas CDC não deve ser usado dentro de transação isolada
      this.pool = {} as any;
      this.cdc = null as any;
    }
  }

  async initializeCDC() {
    if (this.cdc) await this.cdc.start();
  }

  from<T = any>(table: string): SupalikeQueryBuilder<T> {
    // Se estivermos num modo transação, usa o cliente da transação, senão o pool global
    const client = this.transactionClient || this.pool;
    return new SupalikeQueryBuilder<T>(client, table);
  }

  async rpc(fn: string, args: any = {}): Promise<PostgrestResponse<any>> {
    try {
      const client = this.transactionClient || this.pool;
      const keys = Object.keys(args);
      const params = keys.map((_, i) => `$${i + 1}`);
      const values = keys.map((k) => args[k]);
      const sql = `SELECT * FROM "${fn}"(${params.join(", ")})`;
      const result = await client.query(sql, values);
      return {
        data: result.rows,
        error: null,
        count: null,
        status: 200,
        statusText: "OK",
      };
    } catch (err: any) {
      return {
        data: null,
        error: {
          message: err.message,
          code: "RPC_ERROR",
          details: "",
          hint: "",
        },
        count: null,
        status: 500,
        statusText: "Error",
      };
    }
  }

  // --- Melhoria 1: Suporte a Transações ---

  /**
   * Executa uma função dentro de uma transação do banco de dados (BEGIN/COMMIT/ROLLBACK).
   * O callback recebe um novo cliente Supalike que está isolado dentro da transação.
   */
  async transaction<T>(
    callback: (tx: SupalikeClient) => Promise<T>,
  ): Promise<T> {
    if (this.transactionClient) {
      // Já estamos numa transação? (Suporte básico a Savepoints poderia ser adicionado aqui)
      // Por hora, apenas reutiliza o cliente, assumindo que o usuário sabe o que faz.
      return callback(this);
    }

    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const txScope = new SupalikeClient(client);
      const result = await callback(txScope);
      await client.query("COMMIT");
      return result;
    } catch (e) {
      await client.query("ROLLBACK");
      throw e;
    } finally {
      client.release();
    }
  }

  // --- Compatibilidade Legado ---

  channel(name: string): {
    on: Function;
    subscribe: Function;
    unsubscribe: Function;
  } {
    return {
      on: (type: string, filter: any, callback: Function) => {
        if (type === "postgres_changes" && this.cdc) {
          this.cdc.on("change", (event: CDCEvent) => {
            const matchesTable = !filter.table || event.table === filter.table;
            const matchesEvent =
              !filter.event ||
              filter.event === "*" ||
              event.eventType === filter.event;
            if (matchesTable && matchesEvent) callback(event);
          });
        }
        return this;
      },
      subscribe: async (cb?: Function) => {
        if (this.cdc && !this.cdc["listening"]) await this.cdc.start();
        if (cb) cb("SUBSCRIBED");
      },
      unsubscribe: () => {},
    };
  }
}

export const createClient = (url: string, key?: string, options?: any) => {
  return new SupalikeClient(url, options);
};
