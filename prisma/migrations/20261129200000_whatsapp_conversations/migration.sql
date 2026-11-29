-- CreateEnum
CREATE TYPE "WhatsAppSender" AS ENUM ('CONTACT', 'BOT');

-- CreateTable
CREATE TABLE "whatsapp_contact" (
    "waId" TEXT NOT NULL,
    "name" TEXT,
    "optedOutAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "whatsapp_contact_pkey" PRIMARY KEY ("waId")
);

-- CreateTable
CREATE TABLE "whatsapp_message" (
    "id" TEXT NOT NULL,
    "waId" TEXT NOT NULL,
    "sender" "WhatsAppSender" NOT NULL,
    "body" TEXT NOT NULL,
    "wamid" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "whatsapp_message_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "whatsapp_message_wamid_key" ON "whatsapp_message"("wamid");

-- CreateIndex
CREATE INDEX "whatsapp_message_waId_createdAt_idx" ON "whatsapp_message"("waId", "createdAt");

-- AddForeignKey
ALTER TABLE "whatsapp_message" ADD CONSTRAINT "whatsapp_message_waId_fkey" FOREIGN KEY ("waId") REFERENCES "whatsapp_contact"("waId") ON DELETE CASCADE ON UPDATE CASCADE;
