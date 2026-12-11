-- CreateEnum
CREATE TYPE "LookupStatus" AS ENUM ('PENDING', 'RUNNING', 'DONE', 'FAILED');

-- CreateTable
CREATE TABLE "Lookup" (
    "id" TEXT NOT NULL,
    "op" TEXT NOT NULL,
    "args" JSONB NOT NULL,
    "key" TEXT NOT NULL,
    "status" "LookupStatus" NOT NULL DEFAULT 'PENDING',
    "result" JSONB,
    "error" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "startedAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "Lookup_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Lookup_status_createdAt_idx" ON "Lookup"("status", "createdAt");

-- CreateIndex
CREATE INDEX "Lookup_key_createdAt_idx" ON "Lookup"("key", "createdAt");

