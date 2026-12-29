-- Regression test against a disposable, freshly seeded FreezyStore schema.
USE freezystore;
DELIMITER $$
CREATE PROCEDURE test_stock_integrity()
BEGIN
    DECLARE b INT UNSIGNED;
    DECLARE stock_before INT;
    DECLARE stock_after INT;
    DECLARE c INT UNSIGNED;
    DECLARE e INT UNSIGNED;
    DECLARE blocked BOOLEAN DEFAULT FALSE;
    SELECT book_id, stock_qty INTO b, stock_before FROM books
        WHERE stock_qty >= 1 ORDER BY book_id LIMIT 1;
    SELECT MIN(customer_id) INTO c FROM customers;
    SELECT MIN(employee_id) INTO e FROM employees;
    IF b IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Test requires stock'; END IF;
    CALL sp_record_sale(c,e,b,1,'Card',@test_sale);
    SELECT stock_qty INTO stock_after FROM books WHERE book_id=b;
    IF stock_after <> stock_before - 1 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Sale did not decrement stock'; END IF;
    BEGIN
        DECLARE CONTINUE HANDLER FOR 1451 SET blocked = TRUE;
        DELETE FROM sales WHERE sale_id=@test_sale;
    END;
    IF NOT blocked OR NOT EXISTS (SELECT 1 FROM sale_items WHERE sale_id=@test_sale)
        THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Unsafe direct sale deletion'; END IF;
    SELECT stock_qty INTO stock_after FROM books WHERE book_id=b;
    IF stock_after <> stock_before - 1 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Failed delete changed stock'; END IF;
    CALL sp_cancel_sale(@test_sale);
    SELECT stock_qty INTO stock_after FROM books WHERE book_id=b;
    IF stock_after <> stock_before OR EXISTS (SELECT 1 FROM sales WHERE sale_id=@test_sale)
        THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Cancellation did not restore stock'; END IF;
    BEGIN
        DECLARE CONTINUE HANDLER FOR SQLSTATE '45000' SET blocked = TRUE;
        SET blocked = FALSE;
        CALL sp_record_sale(c,e,b,stock_before+1,'Card',@rejected_sale);
    END;
    IF NOT blocked THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Oversell not blocked'; END IF;
    SELECT stock_qty INTO stock_after FROM books WHERE book_id=b;
    IF stock_after <> stock_before OR EXISTS(SELECT 1 FROM sales WHERE sale_id=@rejected_sale)
        THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Rejected sale left changes'; END IF;
    SELECT 'Stock integrity regression checks passed' AS result;
END$$
DELIMITER ;
CALL test_stock_integrity();
DROP PROCEDURE test_stock_integrity;
