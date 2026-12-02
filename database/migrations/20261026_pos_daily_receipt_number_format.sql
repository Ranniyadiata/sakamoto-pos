INSERT INTO pos_transaction_number_sequences (sequence_date, number_prefix, last_sequence)
SELECT STR_TO_DATE(SUBSTRING(reference_number, 5, 6), '%y%m%d') AS sequence_date,
       'POS' AS number_prefix,
       MAX(CAST(SUBSTRING_INDEX(reference_number, '-', -1) AS UNSIGNED)) AS last_sequence
FROM cashier_transactions
WHERE reference_number REGEXP '^POS-[0-9]{6}-[0-9]{6,}$'
  AND STR_TO_DATE(SUBSTRING(reference_number, 5, 6), '%y%m%d') IS NOT NULL
GROUP BY STR_TO_DATE(SUBSTRING(reference_number, 5, 6), '%y%m%d')
ON DUPLICATE KEY UPDATE last_sequence = GREATEST(last_sequence, VALUES(last_sequence));
