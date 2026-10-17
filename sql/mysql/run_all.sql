-- Build the complete FreezyStore database in one go.
-- Run from the repository root:
--   mysql -u root -p < sql/mysql/run_all.sql
SOURCE sql/mysql/01_schema.sql;
SOURCE sql/mysql/02_objects.sql;
USE freezystore;
SOURCE sql/seed_data.sql;
