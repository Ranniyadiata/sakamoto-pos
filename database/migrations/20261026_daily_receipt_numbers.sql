CREATE TABLE IF NOT EXISTS pos_transaction_number_sequences (
  sequence_date DATE NOT NULL,
  number_prefix VARCHAR(10) NOT NULL,
  last_sequence INT UNSIGNED NOT NULL,
  PRIMARY KEY (sequence_date, number_prefix)
);

INSERT INTO pos_transaction_number_sequences (sequence_date, number_prefix, last_sequence)
SELECT STR_TO_DATE(CONCAT(SUBSTRING(normalized_reference, 5, 2),
                          SUBSTRING(normalized_reference, 3, 2),
                          SUBSTRING(normalized_reference, 1, 2)), '%y%m%d') AS sequence_date,
       'RECEIPT' AS number_prefix,
       MAX(CAST(SUBSTRING_INDEX(normalized_reference, '-', -1) AS UNSIGNED)) AS last_sequence
FROM (
  SELECT REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(reference_number,
      '&#xA0;', ''), '&#xa0;', ''), '&#160;', ''), '&nbsp;', ''), CHAR(160), '') AS normalized_reference
  FROM cashier_transactions
) receipt_references
WHERE normalized_reference REGEXP '^[0-9]{6}-[0-9]{2,}$'
  AND STR_TO_DATE(CONCAT(SUBSTRING(normalized_reference, 5, 2),
                         SUBSTRING(normalized_reference, 3, 2),
                         SUBSTRING(normalized_reference, 1, 2)), '%y%m%d') IS NOT NULL
GROUP BY STR_TO_DATE(CONCAT(SUBSTRING(normalized_reference, 5, 2),
                            SUBSTRING(normalized_reference, 3, 2),
                            SUBSTRING(normalized_reference, 1, 2)), '%y%m%d')
ON DUPLICATE KEY UPDATE last_sequence = GREATEST(last_sequence, VALUES(last_sequence));
