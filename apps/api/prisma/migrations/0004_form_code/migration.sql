-- The digits read from the form's QR code when the photo arrives. The existing
-- trigger on "Photo" keeps them from being changed afterwards.
ALTER TABLE "Photo" ADD COLUMN "formCode" TEXT;
