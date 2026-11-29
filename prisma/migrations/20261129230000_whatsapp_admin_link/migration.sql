-- Admins link their WhatsApp number to ask data questions there (read-only). Links expire.
-- AlterTable
ALTER TABLE "whatsapp_contact" ADD COLUMN     "linkedAt" TIMESTAMP(3),
ADD COLUMN     "userId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "whatsapp_contact_userId_key" ON "whatsapp_contact"("userId");

-- AddForeignKey
ALTER TABLE "whatsapp_contact" ADD CONSTRAINT "whatsapp_contact_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

