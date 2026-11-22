-- CreateEnum
CREATE TYPE "WatchKind" AS ENUM ('BOOKINGS_OPEN', 'DATE_OPEN', 'SEATS_AVAILABLE', 'NEW_AT_VENUE');

-- CreateEnum
CREATE TYPE "WatchState" AS ENUM ('ACTIVE', 'PAUSED', 'TRIGGERED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "AlertStatus" AS ENUM ('RINGING', 'ACKNOWLEDGED', 'EXHAUSTED', 'CANCELLED');

-- CreateTable
CREATE TABLE "Venue" (
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "regionSlug" TEXT NOT NULL,
    "address" TEXT,
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,
    "isFavorite" BOOLEAN NOT NULL DEFAULT false,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Venue_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "Contact" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "isDefault" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Contact_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Watch" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" "WatchKind" NOT NULL,
    "state" "WatchState" NOT NULL DEFAULT 'ACTIVE',
    "regionSlug" TEXT NOT NULL,
    "venueCode" TEXT,
    "movieTitle" TEXT,
    "movieSlug" TEXT,
    "movieGroupCode" TEXT,
    "eventCodes" TEXT[],
    "posterUrl" TEXT,
    "language" TEXT,
    "formats" TEXT[],
    "dates" TEXT[],
    "timeFrom" TEXT,
    "timeTo" TEXT,
    "seatCategories" TEXT[],
    "minShows" INTEGER NOT NULL DEFAULT 1,
    "checkEverySec" INTEGER NOT NULL DEFAULT 300,
    "repeatEverySec" INTEGER NOT NULL DEFAULT 120,
    "maxRepeats" INTEGER NOT NULL DEFAULT 0,
    "rearm" BOOLEAN NOT NULL DEFAULT false,
    "desktopAlarm" BOOLEAN NOT NULL DEFAULT false,
    "note" TEXT,
    "lastStatus" TEXT,
    "lastSummary" TEXT,
    "lastCheckedAt" TIMESTAMP(3),
    "nextCheckAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "failureStreak" INTEGER NOT NULL DEFAULT 0,
    "seenKeys" TEXT[],
    "baselineAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Watch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WatchRecipient" (
    "watchId" TEXT NOT NULL,
    "contactId" TEXT NOT NULL,

    CONSTRAINT "WatchRecipient_pkey" PRIMARY KEY ("watchId","contactId")
);

-- CreateTable
CREATE TABLE "CheckRun" (
    "id" TEXT NOT NULL,
    "watchId" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "details" JSONB,
    "fetches" INTEGER NOT NULL DEFAULT 0,
    "durationMs" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CheckRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Alert" (
    "id" TEXT NOT NULL,
    "watchId" TEXT NOT NULL,
    "status" "AlertStatus" NOT NULL DEFAULT 'RINGING',
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "bookingUrl" TEXT,
    "token" TEXT NOT NULL,
    "ackCode" TEXT NOT NULL,
    "repeatEverySec" INTEGER NOT NULL,
    "maxRepeats" INTEGER NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextSendAt" TIMESTAMP(3),
    "lastSentAt" TIMESTAMP(3),
    "acknowledgedAt" TIMESTAMP(3),
    "acknowledgedVia" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Alert_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AlertDelivery" (
    "id" TEXT NOT NULL,
    "alertId" TEXT NOT NULL,
    "contactId" TEXT,
    "phone" TEXT,
    "channel" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "attempt" INTEGER NOT NULL,
    "ok" BOOLEAN NOT NULL,
    "providerMessageId" TEXT,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AlertDelivery_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InboundMessage" (
    "id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "fromPhone" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "alertIds" TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InboundMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Setting" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Setting_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "BmsCache" (
    "key" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BmsCache_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE INDEX "Venue_regionSlug_idx" ON "Venue"("regionSlug");

-- CreateIndex
CREATE UNIQUE INDEX "Contact_phone_key" ON "Contact"("phone");

-- CreateIndex
CREATE INDEX "Watch_state_nextCheckAt_idx" ON "Watch"("state", "nextCheckAt");

-- CreateIndex
CREATE INDEX "CheckRun_watchId_createdAt_idx" ON "CheckRun"("watchId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Alert_token_key" ON "Alert"("token");

-- CreateIndex
CREATE INDEX "Alert_status_nextSendAt_idx" ON "Alert"("status", "nextSendAt");

-- CreateIndex
CREATE INDEX "AlertDelivery_alertId_createdAt_idx" ON "AlertDelivery"("alertId", "createdAt");

-- CreateIndex
CREATE INDEX "AlertDelivery_phone_createdAt_idx" ON "AlertDelivery"("phone", "createdAt");

-- AddForeignKey
ALTER TABLE "Watch" ADD CONSTRAINT "Watch_venueCode_fkey" FOREIGN KEY ("venueCode") REFERENCES "Venue"("code") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WatchRecipient" ADD CONSTRAINT "WatchRecipient_watchId_fkey" FOREIGN KEY ("watchId") REFERENCES "Watch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WatchRecipient" ADD CONSTRAINT "WatchRecipient_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "Contact"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CheckRun" ADD CONSTRAINT "CheckRun_watchId_fkey" FOREIGN KEY ("watchId") REFERENCES "Watch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Alert" ADD CONSTRAINT "Alert_watchId_fkey" FOREIGN KEY ("watchId") REFERENCES "Watch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AlertDelivery" ADD CONSTRAINT "AlertDelivery_alertId_fkey" FOREIGN KEY ("alertId") REFERENCES "Alert"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AlertDelivery" ADD CONSTRAINT "AlertDelivery_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "Contact"("id") ON DELETE SET NULL ON UPDATE CASCADE;
