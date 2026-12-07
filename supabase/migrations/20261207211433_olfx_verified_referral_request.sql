create function public.olfx_submit_verified_referral_request(p_email text,p_name text,p_ip_hash text,p_proof_hash text,p_referral_code text,p_referrer_id uuid,p_referrer_name text)
returns jsonb language plpgsql set search_path='' as $$
begin
 perform 1 from private.olfx_email_challenges where email=p_email and verified and proof_hash=p_proof_hash and proof_expires_at>now() and consumed_at is null for update;
 if not found then return jsonb_build_object('ok',false,'error','Verifica tu correo con un código nuevo.'); end if;
 if exists(select 1 from public.profiles where lower(email)=p_email) or exists(select 1 from public.access_requests where email=p_email and status='pending') then
  update private.olfx_email_challenges set consumed_at=now() where email=p_email;
  return jsonb_build_object('ok',true);
 end if;
 insert into public.access_requests(full_name,email,ip_hash,referral_code,referrer_id,referrer_name) values(p_name,p_email,p_ip_hash,p_referral_code,p_referrer_id,p_referrer_name);
 update private.olfx_email_challenges set consumed_at=now() where email=p_email;
 return jsonb_build_object('ok',true);
end $$;
revoke all on function public.olfx_submit_verified_referral_request(text,text,text,text,text,uuid,text) from public,anon,authenticated;
grant execute on function public.olfx_submit_verified_referral_request(text,text,text,text,text,uuid,text) to service_role;