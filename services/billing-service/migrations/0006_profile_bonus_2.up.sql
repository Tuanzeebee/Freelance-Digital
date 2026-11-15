-- Profile levels (16/11/2026): a complete profile (L2) earns a Free account 2 extra places, not 1.
UPDATE billing.plans SET profile_bonus_slots = 2 WHERE code = 'free';
