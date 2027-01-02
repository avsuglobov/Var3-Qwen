-- TC-W5-004: Telegram chat ID is a first-class contact identity.
-- TC-0104 remains frozen; this additive constraint evolution permits a contact
-- with no username/phone when the provider supplies a stable chat identifier.
BEGIN;

ALTER TABLE app.contacts DROP CONSTRAINT IF EXISTS contacts_contact_meaning;
ALTER TABLE app.contacts
  ADD CONSTRAINT contacts_contact_meaning CHECK (
    email IS NOT NULL OR phone IS NOT NULL OR telegram_username IS NOT NULL
    OR NULLIF(btrim(data->>'telegram_chat_id'),'') IS NOT NULL
  );

COMMIT;
