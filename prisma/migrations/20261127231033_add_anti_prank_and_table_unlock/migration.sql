-- AlterTable
ALTER TABLE "Hotel" ADD COLUMN     "requireTableUnlock" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Table" ADD COLUMN     "isOpenForOrdering" BOOLEAN NOT NULL DEFAULT false;
