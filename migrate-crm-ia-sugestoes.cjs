// node migrate-crm-ia-sugestoes.cjs  (rodar da pasta raiz do projeto)
// Ver db/042_crm_lead_ia_sugestoes.sql
const { PrismaClient } = require("./web/node_modules/@prisma/client");

const prisma = new PrismaClient();

async function main() {
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS crm_lead_ia_sugestoes (
      id              SERIAL PRIMARY KEY,
      lead_id         TEXT NOT NULL,
      cliente_id      INT NOT NULL REFERENCES clientes(id),
      fase_atual      TEXT NOT NULL,
      fase_sugerida   TEXT NOT NULL,
      resumo          TEXT NOT NULL,
      motivo          TEXT NOT NULL,
      revisado        BOOLEAN NOT NULL DEFAULT false,
      correto         BOOLEAN,
      anotacao        TEXT,
      criado_em       TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);
  console.log("✓ tabela crm_lead_ia_sugestoes criada");

  await prisma.$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS idx_crm_lead_ia_sugestoes_cliente ON crm_lead_ia_sugestoes (cliente_id, criado_em)
  `);
  await prisma.$executeRawUnsafe(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_crm_lead_ia_sugestoes_lead ON crm_lead_ia_sugestoes (cliente_id, lead_id)
  `);
  console.log("✓ índices criados");

  await prisma.$executeRawUnsafe(`
    ALTER TABLE clientes ADD COLUMN IF NOT EXISTS crm_ia_ativo BOOLEAN NOT NULL DEFAULT false
  `);
  console.log("✓ clientes.crm_ia_ativo criada");
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
