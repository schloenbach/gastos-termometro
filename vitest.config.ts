import { defineConfig } from "vitest/config";

// Os testes de integração (tests/unit e tests/qa) compartilham o mesmo
// arquivo SQLite configurado em DATABASE_URL (.env) e fazem `deleteMany()`
// no `beforeEach` de cada suíte para garantir isolamento de dados. Isso só é
// seguro se os arquivos de teste rodarem em sequência, não em paralelo — do
// contrário, uma suíte pode limpar a tabela enquanto outra está no meio de
// uma asserção, causando falhas intermitentes não relacionadas ao código de
// produção. Por isso desativamos o paralelismo entre arquivos de teste.
export default defineConfig({
  test: {
    fileParallelism: false,
  },
});
