-- WhatsApp consent lives on the contact (one row per number), set by forms, the member portal and START/STOP.
ALTER TABLE "whatsapp_contact" ADD COLUMN "optedInAt" TIMESTAMP(3);
