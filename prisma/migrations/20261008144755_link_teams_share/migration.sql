/*
  Warnings:

  - The values [mail,team] on the enum `LinkAccessMode` will be removed. If these variants are still used in the database, this will fail.
  - You are about to drop the column `team_id` on the `files` table. All the data in the column will be lost.
  - You are about to drop the column `owner_id` on the `links` table. All the data in the column will be lost.
  - You are about to drop the column `team_id` on the `links` table. All the data in the column will be lost.
  - You are about to drop the column `plan` on the `users` table. All the data in the column will be lost.
  - You are about to drop the `link_files` table. If the table is not empty, all the data it contains will be lost.
  - Added the required column `file_id` to the `links` table without a default value. This is not possible if the table is not empty.

*/

-- CHECK constraint này phải bỏ trước khi đổi enum, nếu không Postgres báo
-- "operator does not exist: LinkAccessMode_new <> LinkAccessMode"
ALTER TABLE "links" DROP CONSTRAINT IF EXISTS "links_password_mode_requires_hash";

-- AlterEnum
BEGIN;
CREATE TYPE "LinkAccessMode_new" AS ENUM ('public', 'private', 'password');
ALTER TABLE "links" ALTER COLUMN "access_mode" TYPE "LinkAccessMode_new" USING ("access_mode"::text::"LinkAccessMode_new");
ALTER TYPE "LinkAccessMode" RENAME TO "LinkAccessMode_old";
ALTER TYPE "LinkAccessMode_new" RENAME TO "LinkAccessMode";
DROP TYPE "public"."LinkAccessMode_old";
COMMIT;

-- DropForeignKey
ALTER TABLE "files" DROP CONSTRAINT "files_team_id_fkey";

-- DropForeignKey
ALTER TABLE "link_files" DROP CONSTRAINT "link_files_file_id_fkey";

-- DropForeignKey
ALTER TABLE "link_files" DROP CONSTRAINT "link_files_link_id_fkey";

-- DropForeignKey
ALTER TABLE "links" DROP CONSTRAINT "links_owner_id_fkey";

-- DropForeignKey
ALTER TABLE "links" DROP CONSTRAINT "links_team_id_fkey";

-- DropIndex
DROP INDEX "files_team_id_idx";

-- DropIndex
DROP INDEX "links_owner_id_idx";

-- DropIndex
DROP INDEX "links_team_id_idx";

-- AlterTable
ALTER TABLE "files" DROP COLUMN "team_id";

-- AlterTable
ALTER TABLE "links" DROP COLUMN "owner_id",
DROP COLUMN "team_id",
ADD COLUMN     "file_id" INTEGER NOT NULL;

-- AlterTable
ALTER TABLE "users" DROP COLUMN "plan";

-- DropTable
DROP TABLE "link_files";

-- DropEnum
DROP TYPE "UserPlan";

-- CreateTable
CREATE TABLE "link_teams" (
    "link_id" INTEGER NOT NULL,
    "team_id" INTEGER NOT NULL,

    CONSTRAINT "link_teams_pkey" PRIMARY KEY ("link_id","team_id")
);

-- CreateIndex
CREATE INDEX "link_teams_team_id_idx" ON "link_teams"("team_id");

-- CreateIndex
CREATE INDEX "links_file_id_idx" ON "links"("file_id");

-- AddForeignKey
ALTER TABLE "links" ADD CONSTRAINT "links_file_id_fkey" FOREIGN KEY ("file_id") REFERENCES "files"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "link_teams" ADD CONSTRAINT "link_teams_link_id_fkey" FOREIGN KEY ("link_id") REFERENCES "links"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "link_teams" ADD CONSTRAINT "link_teams_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "teams"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Trả lại CHECK constraint đã bỏ ở đầu (định nghĩa y như trong init)
ALTER TABLE "links" ADD CONSTRAINT "links_password_mode_requires_hash"
    CHECK ("access_mode" <> 'password' OR "password_hash" IS NOT NULL);