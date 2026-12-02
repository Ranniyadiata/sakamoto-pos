CREATE TABLE IF NOT EXISTS pos_transaction_number_sequences (
  sequence_date DATE NOT NULL,
  number_prefix VARCHAR(10) NOT NULL,
  last_sequence INT UNSIGNED NOT NULL,
  PRIMARY KEY (sequence_date, number_prefix)
);

INSERT INTO pos_transaction_number_sequences (sequence_date, number_prefix, last_sequence)
SELECT STR_TO_DATE(SUBSTRING(reference_number, 5, 6), '%y%m%d') AS sequence_date,
       'INV' AS number_prefix,
       MAX(CAST(SUBSTRING_INDEX(reference_number, '-', -1) AS UNSIGNED)) AS last_sequence
FROM cashier_transactions
WHERE reference_number REGEXP '^INV-[0-9]{6}-[0-9]{3,}$'
  AND STR_TO_DATE(SUBSTRING(reference_number, 5, 6), '%y%m%d') IS NOT NULL
GROUP BY STR_TO_DATE(SUBSTRING(reference_number, 5, 6), '%y%m%d')
ON DUPLICATE KEY UPDATE last_sequence = GREATEST(last_sequence, VALUES(last_sequence));

INSERT INTO pos_transaction_number_sequences (sequence_date, number_prefix, last_sequence)
SELECT STR_TO_DATE(SUBSTRING(reference_number, 6, 6), '%y%m%d') AS sequence_date,
       'HOLD' AS number_prefix,
       MAX(CAST(SUBSTRING_INDEX(reference_number, '-', -1) AS UNSIGNED)) AS last_sequence
FROM cashier_transactions
WHERE reference_number REGEXP '^HOLD-[0-9]{6}-[0-9]{3,}$'
  AND STR_TO_DATE(SUBSTRING(reference_number, 6, 6), '%y%m%d') IS NOT NULL
GROUP BY STR_TO_DATE(SUBSTRING(reference_number, 6, 6), '%y%m%d')
ON DUPLICATE KEY UPDATE last_sequence = GREATEST(last_sequence, VALUES(last_sequence));

INSERT INTO pos_transaction_number_sequences (sequence_date, number_prefix, last_sequence)
SELECT STR_TO_DATE(SUBSTRING(refund_reference, 4, 6), '%y%m%d') AS sequence_date,
       'RF' AS number_prefix,
       MAX(CAST(SUBSTRING_INDEX(refund_reference, '-', -1) AS UNSIGNED)) AS last_sequence
FROM cashier_refund_audit_entries
WHERE refund_reference REGEXP '^RF-[0-9]{6}-[0-9]{3,}$'
  AND STR_TO_DATE(SUBSTRING(refund_reference, 4, 6), '%y%m%d') IS NOT NULL
GROUP BY STR_TO_DATE(SUBSTRING(refund_reference, 4, 6), '%y%m%d')
ON DUPLICATE KEY UPDATE last_sequence = GREATEST(last_sequence, VALUES(last_sequence));
