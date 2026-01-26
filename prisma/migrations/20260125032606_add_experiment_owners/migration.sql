-- CreateEnum
CREATE TYPE "OwnerRole" AS ENUM ('lead', 'contributor');

-- CreateTable
CREATE TABLE "experiment_owners" (
    "id" TEXT NOT NULL,
    "experiment_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "role" "OwnerRole" NOT NULL DEFAULT 'contributor',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "experiment_owners_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "experiment_owners_experiment_id_user_id_key" ON "experiment_owners"("experiment_id", "user_id");

-- AddForeignKey
ALTER TABLE "experiment_owners" ADD CONSTRAINT "experiment_owners_experiment_id_fkey" FOREIGN KEY ("experiment_id") REFERENCES "experiments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "experiment_owners" ADD CONSTRAINT "experiment_owners_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
