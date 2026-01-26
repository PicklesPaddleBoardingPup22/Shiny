-- CreateEnum
CREATE TYPE "TaskOutputType" AS ENUM ('research', 'draft', 'analysis', 'other');

-- AlterTable
ALTER TABLE "tasks" ADD COLUMN     "executed_at" TIMESTAMP(3),
ADD COLUMN     "execution_notes" TEXT,
ADD COLUMN     "output_content" TEXT,
ADD COLUMN     "output_type" "TaskOutputType";
