-- CreateEnum
CREATE TYPE "JobStage" AS ENUM ('QUEUED', 'EXTRACTING', 'PARSING', 'SAVING', 'DONE');

-- AlterTable
ALTER TABLE "Question" ADD COLUMN     "flags" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "sourceIndex" INTEGER,
ADD COLUMN     "topicLabel" TEXT;

-- AlterTable
ALTER TABLE "PDFDocument" ADD COLUMN     "subjectMap" JSONB;

-- CreateTable
CREATE TABLE "PdfPageText" (
    "id" TEXT NOT NULL,
    "pdfDocumentId" TEXT NOT NULL,
    "page" INTEGER NOT NULL,
    "lines" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PdfPageText_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PdfPageText_pdfDocumentId_page_key" ON "PdfPageText"("pdfDocumentId", "page");

-- CreateIndex
CREATE UNIQUE INDEX "Question_pdfDocumentId_sourceIndex_key" ON "Question"("pdfDocumentId", "sourceIndex");

-- AddForeignKey
ALTER TABLE "PdfPageText" ADD CONSTRAINT "PdfPageText_pdfDocumentId_fkey" FOREIGN KEY ("pdfDocumentId") REFERENCES "PDFDocument"("id") ON DELETE CASCADE ON UPDATE CASCADE;
-- AlterTable
ALTER TABLE "PDFProcessingJob" ADD COLUMN     "stage" "JobStage" NOT NULL DEFAULT 'QUEUED';
