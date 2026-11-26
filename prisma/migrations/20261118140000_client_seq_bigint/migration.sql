-- The exam client sends Date.now()-based sequence numbers (≈1.8e12), which overflow INTEGER.
ALTER TABLE "UserAnswer" ALTER COLUMN "clientSeq" SET DATA TYPE BIGINT;
