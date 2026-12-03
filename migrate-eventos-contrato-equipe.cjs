// node migrate-eventos-contrato-equipe.cjs  (rodar da pasta raiz do projeto)
// Ver db/041_eventos_contrato_equipe.sql
const { PrismaClient } = require("./web/node_modules/@prisma/client");

const prisma = new PrismaClient();

async function main() {
  await prisma.$executeRawUnsafe(`
    ALTER TABLE eventos_contrato ADD COLUMN IF NOT EXISTS pizzaiolos TEXT[] NOT NULL DEFAULT '{}'
  `);
  console.log("✓ eventos_contrato.pizzaiolos criada");

  await prisma.$executeRawUnsafe(`
    ALTER TABLE eventos_contrato ADD COLUMN IF NOT EXISTS garcons TEXT[] NOT NULL DEFAULT '{}'
  `);
  console.log("✓ eventos_contrato.garcons criada");
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
