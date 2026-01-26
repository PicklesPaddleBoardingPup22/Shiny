-- CreateEnum
CREATE TYPE "ExperimentStatus" AS ENUM ('draft', 'active', 'completed');

-- CreateEnum
CREATE TYPE "TaskType" AS ENUM ('agent', 'draft_for_review', 'human');

-- CreateEnum
CREATE TYPE "TaskStatus" AS ENUM ('pending', 'in_progress', 'completed');

-- CreateEnum
CREATE TYPE "KPIPriority" AS ENUM ('primary', 'secondary');

-- CreateEnum
CREATE TYPE "EffortEstimate" AS ENUM ('small', 'medium', 'large');

-- CreateEnum
CREATE TYPE "ClaudeRating" AS ENUM ('stink_bomb', 'bunsen_burner', 'chain_reaction', 'nuclear_fusion');

-- CreateEnum
CREATE TYPE "BacklogStatus" AS ENUM ('backlog', 'promoted', 'archived');

-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "scientist_name" TEXT NOT NULL,
    "profile_pic_url" TEXT,
    "email" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "experiments" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "hypothesis" TEXT NOT NULL,
    "approach" TEXT,
    "status" "ExperimentStatus" NOT NULL DEFAULT 'draft',
    "start_date" TIMESTAMP(3) NOT NULL,
    "end_date" TIMESTAMP(3) NOT NULL,
    "budget_time" TEXT,
    "budget_money" DECIMAL(10,2),
    "results" TEXT,
    "key_learnings" TEXT,
    "high_learning_value" BOOLEAN NOT NULL DEFAULT false,
    "success_score" DECIMAL(5,2),
    "claude_rating" "ClaudeRating",
    "claude_rationale" TEXT,
    "suggested_experts" TEXT[],
    "created_by_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "experiments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tasks" (
    "id" TEXT NOT NULL,
    "experiment_id" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "task_type" "TaskType" NOT NULL,
    "owner_id" TEXT,
    "status" "TaskStatus" NOT NULL DEFAULT 'pending',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "tasks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "kpis" (
    "id" TEXT NOT NULL,
    "experiment_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "target_value" TEXT NOT NULL,
    "priority" "KPIPriority" NOT NULL,
    "actual_value" TEXT,
    "achieved_percentage" DECIMAL(5,2),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "kpis_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "backlog_ideas" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "suggested_by_id" TEXT,
    "effort_estimate" "EffortEstimate",
    "tags" TEXT[],
    "upvotes" INTEGER NOT NULL DEFAULT 0,
    "claude_quick_rating" "ClaudeRating",
    "status" "BacklogStatus" NOT NULL DEFAULT 'backlog',
    "promoted_to_experiment_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "backlog_ideas_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- AddForeignKey
ALTER TABLE "experiments" ADD CONSTRAINT "experiments_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_experiment_id_fkey" FOREIGN KEY ("experiment_id") REFERENCES "experiments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kpis" ADD CONSTRAINT "kpis_experiment_id_fkey" FOREIGN KEY ("experiment_id") REFERENCES "experiments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "backlog_ideas" ADD CONSTRAINT "backlog_ideas_suggested_by_id_fkey" FOREIGN KEY ("suggested_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "backlog_ideas" ADD CONSTRAINT "backlog_ideas_promoted_to_experiment_id_fkey" FOREIGN KEY ("promoted_to_experiment_id") REFERENCES "experiments"("id") ON DELETE SET NULL ON UPDATE CASCADE;
