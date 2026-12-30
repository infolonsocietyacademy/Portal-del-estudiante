-- Draft: apply only after communications, access and sync guards are verified.
-- No user records are changed by this migration.
BEGIN;
ALTER TABLE public.profiles DROP CONSTRAINT profiles_status_check;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_status_check
  CHECK (status IN ('pending','active','approved','suspended','expired')
         OR (role = 'student' AND status IN ('deleting','archived')));
COMMIT;
