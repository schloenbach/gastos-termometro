import Fastify from "fastify";
import fastifyStatic from "@fastify/static";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { PrismaClient } from "@prisma/client";
import { prisma as defaultPrisma } from "./domain/prisma";
import { registerMetaRoutes } from "./routes/metas";
import { registerGastoRoutes } from "./routes/gastos";
import { registerTermometroRoutes } from "./routes/termometro";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * `referenceDate` representa a data/hora atual do servidor, usada pela rota
 * de termômetro (US03). É uma função (não um `Date` fixo) para sempre
 * refletir o "agora" real em produção, mas pode ser injetada em testes para
 * tornar determinísticos os cálculos que dependem do dia/mês corrente.
 */
export function buildServer(
  prisma: PrismaClient = defaultPrisma,
  referenceDate: () => Date = () => new Date()
) {
  const app = Fastify({ logger: true });

  app.register(fastifyStatic, {
    root: path.join(__dirname, "..", "public"),
    prefix: "/",
  });

  app.get("/api/health", async () => ({ status: "ok" }));

  // NOTA PARA O AGENTE DEV:
  // As rotas de negócio (meta, gastos, termômetro) devem ser implementadas aqui,
  // seguindo o BDD correspondente em docs/bdd/. Mantenha a lógica de domínio em
  // arquivos separados dentro de src/domain/, para permitir teste unitário sem
  // precisar do servidor HTTP rodando.
  registerMetaRoutes(app, prisma);
  registerGastoRoutes(app, prisma, referenceDate);
  registerTermometroRoutes(app, prisma, referenceDate);

  return app;
}

// NOTA (correção de infraestrutura, fora do escopo de qualquer BDD): a
// comparação original (`import.meta.url === "file://" + process.argv[1]`)
// nunca é verdadeira no Windows, pois `process.argv[1]` usa `\` e não tem o
// prefixo `file://`, então o servidor HTTP nunca era iniciado ao rodar
// `npm run dev`/`tsx src/server.ts` diretamente nesse SO. Usar
// `fileURLToPath` para normalizar ambos os lados antes de comparar resolve
// isso em qualquer plataforma, sem alterar nenhum comportamento de negócio.
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const app = buildServer();
  app.listen({ port: 3000 }, (err) => {
    if (err) {
      app.log.error(err);
      process.exit(1);
    }
    console.log("Servidor rodando em http://localhost:3000");
  });
}
