import { PrismaClient } from "@prisma/client";

/**
 * Cria uma nova instância do PrismaClient, opcionalmente apontando para uma
 * URL de datasource diferente da configurada em `.env` (útil em testes, que
 * podem querer isolar o estado do banco).
 */
export function createPrismaClient(datasourceUrl?: string): PrismaClient {
  if (!datasourceUrl) {
    return new PrismaClient();
  }

  return new PrismaClient({
    datasources: {
      db: { url: datasourceUrl },
    },
  });
}

// Instância única usada pela aplicação em execução normal (não em testes).
export const prisma = createPrismaClient();
