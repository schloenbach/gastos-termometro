import Fastify from "fastify";
import fastifyStatic from "@fastify/static";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export function buildServer() {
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

  return app;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const app = buildServer();
  app.listen({ port: 3000 }, (err) => {
    if (err) {
      app.log.error(err);
      process.exit(1);
    }
    console.log("Servidor rodando em http://localhost:3000");
  });
}
