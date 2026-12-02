ALTER TABLE pos_authorization_audit_logs
  ADD COLUMN offline_approval_id CHAR(36) DEFAULT NULL AFTER consumed_by_reference,
  ADD UNIQUE KEY uq_pos_auth_offline_approval_id (offline_approval_id);
