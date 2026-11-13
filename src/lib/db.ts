import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { env } from "./env";

const guardado = globalThis as typeof globalThis & { prismaSimpleFisio?: PrismaClient };

function criar(): PrismaClient {
  return new PrismaClient({ adapter: new PrismaPg({ connectionString: env.DATABASE_URL }) });
}

// Em desenvolvimento o Next recarrega os módulos a cada alteração; sem guardar a instância,
// cada recarga abriria um novo pool de conexões.
export const db: PrismaClient = guardado.prismaSimpleFisio ?? criar();

if (env.NODE_ENV !== "production") guardado.prismaSimpleFisio = db;

/** Cliente dentro de uma transação (`db.$transaction(async (tx) => …)`). */
export type Tx = Parameters<Parameters<PrismaClient["$transaction"]>[0]>[0];
