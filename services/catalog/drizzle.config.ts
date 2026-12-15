import { defineConfig } from 'drizzle-kit';

// Sem dbCredentials: o `generate` só compara o schema com o último snapshot, sem conectar.
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/infrastructure/database/schema.ts',
  out: './drizzle',
});
