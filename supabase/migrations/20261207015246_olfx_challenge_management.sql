-- Recoverable removal preserves participant and payment history.
alter table public.olfx_challenges add column deleted_at timestamptz;
alter table public.olfx_challenges add column cover_path text not null default '';
alter table public.olfx_challenges add constraint olfx_challenge_not_active_deleted check(deleted_at is null or not active);
alter table public.olfx_challenges add constraint olfx_challenge_cover_path_check check(cover_path='' or cover_path ~ '^[a-f0-9-]{36}/[a-f0-9-]{36}\.(webp|png|jpg|jpeg)$');
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('olfx-challenge-covers','olfx-challenge-covers',false,5242880,array['image/jpeg','image/png','image/webp']);
create policy olfx_challenge_covers_admin_read on storage.objects for select to authenticated
using(bucket_id='olfx-challenge-covers' and (select private.is_olon_admin()));
create policy olfx_challenge_covers_admin_upload on storage.objects for insert to authenticated
with check(bucket_id='olfx-challenge-covers' and (storage.foldername(name))[1]=(select auth.uid())::text and (select private.is_olon_admin()));
-- No client UPDATE/DELETE: immutable uploads preserve covers referenced by saved competitions.
