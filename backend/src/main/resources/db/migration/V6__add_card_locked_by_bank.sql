-- =============================================================================
-- Migration V6: Add locked_by_bank flag to banking.cards
-- Prevents customers from self-unlocking cards locked by Bank Security/Support
-- =============================================================================

ALTER TABLE banking.cards
ADD COLUMN IF NOT EXISTS locked_by_bank BOOLEAN NOT NULL DEFAULT FALSE;

