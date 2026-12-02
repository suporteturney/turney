-- CreateTable
CREATE TABLE "ResumoEncontro" (
    "id" TEXT NOT NULL,
    "mentoradaId" TEXT NOT NULL,
    "agenda" TEXT NOT NULL,
    "titulo" TEXT NOT NULL,
    "data" TIMESTAMP(3) NOT NULL,
    "tipo" TEXT NOT NULL,
    "documento" TEXT NOT NULL,
    "situacao" TEXT NOT NULL,
    "detalhe" TEXT,
    "tentativas" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ResumoEncontro_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ResumoEncontro_mentoradaId_idx" ON "ResumoEncontro"("mentoradaId");

-- CreateIndex
CREATE INDEX "ResumoEncontro_situacao_idx" ON "ResumoEncontro"("situacao");

-- AddForeignKey
ALTER TABLE "ResumoEncontro" ADD CONSTRAINT "ResumoEncontro_mentoradaId_fkey" FOREIGN KEY ("mentoradaId") REFERENCES "Mentorada"("id") ON DELETE CASCADE ON UPDATE CASCADE;

