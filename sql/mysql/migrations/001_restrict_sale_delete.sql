-- Apply to an existing FreezyStore database after taking a backup.
-- Review existing data consistency before migration. MySQL DDL implicitly commits.
USE freezystore;
ALTER TABLE sale_items
  DROP FOREIGN KEY fk_sale_items_sale,
  ADD CONSTRAINT fk_sale_items_sale FOREIGN KEY (sale_id)
    REFERENCES sales (sale_id) ON DELETE RESTRICT;
