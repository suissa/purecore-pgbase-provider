# Changelog

[Release] v1.0.3

### What's Changed

- ✨ **feat**: Criado arquivo [`example.ts`](./example.ts) com exemplos completos de uso do client
- 📝 **docs**: Atualizado [`README.md`](./README.md) com instruções de configuração usando `.env`
- 🔧 **chore**: Adicionada variável `DATABASE_URL` no `.env` para conexão direta com Postgres
- 📦 **deps**: Instalada dependência `dotenv` para carregar variáveis de ambiente

---

[Release] v1.0.2

### What's Changed

- 🐛 **fix**: Instalado `ts-jest` e `typescript` como devDependencies para resolver erro "Preset ts-jest not found".
- ✅ **test**: Jest agora inicializa corretamente com suporte ao preset ts-jest.
- 🔧 **chore**: Configuração do Jest mantida com `preset: 'ts-jest'` e `testEnvironment: 'node'`.

---

[Release] v1.0.1

### What's Changed

- 🔧 **chore**: Created `tsconfig.json` to properly type checking including `jest` and `bun-types`.
- 🐛 **fix**: Resolved "Cannot find name 'jest'" by installing missing type definitions.
- ✅ **test**: Updated `test.spec.ts` expectations to align with `SupalikeQueryBuilder` parameter order logic.
- 🔒 **security**: Created `.gitignore` to exclude sensitivity files.
