-- Run once in the existing Chat database before explicitly enabling the assistant.
-- New table only. This records capacity counters, not prompts or responses.
CREATE TABLE IF NOT EXISTS chat_assistant_quota (
  scope_key text NOT NULL,
  day_utc date NOT NULL,
  used integer NOT NULL,
  PRIMARY KEY (scope_key, day_utc)
);

-- Recommended periodic housekeeping, separately scheduled if desired:
-- DELETE FROM chat_assistant_quota WHERE day_utc < (now() AT TIME ZONE 'UTC')::date - 14;
