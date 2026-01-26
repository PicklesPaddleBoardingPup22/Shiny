-- CreateEnum
CREATE TYPE "SignalUrgency" AS ENUM ('high', 'medium', 'low');

-- CreateEnum
CREATE TYPE "SignalStatus" AS ENUM ('new', 'acknowledged', 'dismissed');

-- CreateEnum
CREATE TYPE "ResurfaceStatus" AS ENUM ('new', 'acknowledged', 'dismissed', 'converted');

-- CreateTable
CREATE TABLE "experiment_watch_topics" (
    "id" TEXT NOT NULL,
    "experiment_id" TEXT NOT NULL,
    "topic" TEXT NOT NULL,
    "keywords" TEXT[],
    "reasoning" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "experiment_watch_topics_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "experiment_signals" (
    "id" TEXT NOT NULL,
    "experiment_id" TEXT NOT NULL,
    "watch_topic_id" TEXT,
    "signal_summary" TEXT NOT NULL,
    "impact_assessment" TEXT,
    "urgency" "SignalUrgency" NOT NULL,
    "source_url" TEXT,
    "status" "SignalStatus" NOT NULL DEFAULT 'new',
    "detected_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "acknowledged_by_id" TEXT,
    "acknowledged_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "experiment_signals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "experiment_resurface_suggestions" (
    "id" TEXT NOT NULL,
    "triggering_signal_id" TEXT NOT NULL,
    "suggested_experiment_id" TEXT NOT NULL,
    "reasoning" TEXT,
    "status" "ResurfaceStatus" NOT NULL DEFAULT 'new',
    "converted_to_experiment_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "experiment_resurface_suggestions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "slack_alert_logs" (
    "id" TEXT NOT NULL,
    "signal_id" TEXT NOT NULL,
    "sent_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "slack_alert_logs_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "experiment_watch_topics" ADD CONSTRAINT "experiment_watch_topics_experiment_id_fkey" FOREIGN KEY ("experiment_id") REFERENCES "experiments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "experiment_signals" ADD CONSTRAINT "experiment_signals_experiment_id_fkey" FOREIGN KEY ("experiment_id") REFERENCES "experiments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "experiment_signals" ADD CONSTRAINT "experiment_signals_watch_topic_id_fkey" FOREIGN KEY ("watch_topic_id") REFERENCES "experiment_watch_topics"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "experiment_signals" ADD CONSTRAINT "experiment_signals_acknowledged_by_id_fkey" FOREIGN KEY ("acknowledged_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "experiment_resurface_suggestions" ADD CONSTRAINT "experiment_resurface_suggestions_triggering_signal_id_fkey" FOREIGN KEY ("triggering_signal_id") REFERENCES "experiment_signals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "experiment_resurface_suggestions" ADD CONSTRAINT "experiment_resurface_suggestions_suggested_experiment_id_fkey" FOREIGN KEY ("suggested_experiment_id") REFERENCES "experiments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "slack_alert_logs" ADD CONSTRAINT "slack_alert_logs_signal_id_fkey" FOREIGN KEY ("signal_id") REFERENCES "experiment_signals"("id") ON DELETE CASCADE ON UPDATE CASCADE;
