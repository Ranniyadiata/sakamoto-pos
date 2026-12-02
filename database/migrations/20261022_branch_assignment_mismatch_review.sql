CREATE TABLE IF NOT EXISTS branch_assignment_mismatch_cases (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  store_id INT UNSIGNED NOT NULL,
  manager_user_id INT UNSIGNED NOT NULL,
  status ENUM('open', 'reviewed', 'resolved') NOT NULL DEFAULT 'open',
  active_dedupe_key VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin DEFAULT NULL,
  first_has_user_store_assignment TINYINT(1) NOT NULL,
  last_has_user_store_assignment TINYINT(1) NOT NULL,
  first_store_manager_id INT UNSIGNED DEFAULT NULL,
  last_store_manager_id INT UNSIGNED DEFAULT NULL,
  first_observed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_observed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  occurrence_count INT UNSIGNED NOT NULL DEFAULT 1,
  last_reviewed_by_user_id INT UNSIGNED DEFAULT NULL,
  last_reviewed_at TIMESTAMP NULL DEFAULT NULL,
  resolution_action ENUM('assignment_corrected', 'false_positive') DEFAULT NULL,
  resolved_by_user_id INT UNSIGNED DEFAULT NULL,
  resolved_at TIMESTAMP NULL DEFAULT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_branch_assignment_mismatch_active (active_dedupe_key),
  INDEX idx_branch_assignment_mismatch_store_status (store_id, status, last_observed_at),
  INDEX idx_branch_assignment_mismatch_manager_status (manager_user_id, status),
  CONSTRAINT fk_branch_assignment_mismatch_store
    FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE RESTRICT,
  CONSTRAINT fk_branch_assignment_mismatch_manager
    FOREIGN KEY (manager_user_id) REFERENCES users(id) ON DELETE RESTRICT,
  CONSTRAINT fk_branch_assignment_mismatch_reviewer
    FOREIGN KEY (last_reviewed_by_user_id) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_branch_assignment_mismatch_resolver
    FOREIGN KEY (resolved_by_user_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS branch_assignment_mismatch_events (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  case_id BIGINT UNSIGNED NOT NULL,
  actor_user_id INT UNSIGNED DEFAULT NULL,
  actor_name VARCHAR(150) NOT NULL,
  actor_role VARCHAR(40) NOT NULL,
  action ENUM('reviewed', 'resolved') NOT NULL,
  resolution_action ENUM('assignment_corrected', 'false_positive') DEFAULT NULL,
  reason TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_branch_assignment_mismatch_events_case (case_id, created_at, id),
  INDEX idx_branch_assignment_mismatch_events_actor (actor_user_id, created_at),
  CONSTRAINT fk_branch_assignment_mismatch_event_case
    FOREIGN KEY (case_id) REFERENCES branch_assignment_mismatch_cases(id) ON DELETE RESTRICT,
  CONSTRAINT fk_branch_assignment_mismatch_event_actor
    FOREIGN KEY (actor_user_id) REFERENCES users(id) ON DELETE SET NULL
);
