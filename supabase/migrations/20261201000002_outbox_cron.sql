-- Deliver the outbox (push now, SMS once a provider is connected) every minute: pg_cron calls the
-- send-outbox edge function through pg_net. The project URL and the shared token live in Vault
-- (secrets `project_url` and `outbox_token`, set per environment, never in a migration); without
-- them, as on a local stack, the job does nothing.
create extension if not exists pg_net with schema extensions;

create function private.kick_outbox() returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_url text := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url');
  v_token text := (select decrypted_secret from vault.decrypted_secrets where name = 'outbox_token');
begin
  if v_url is null or v_token is null then return; end if;
  if not exists (select 1 from public.outbox where status = 'queued') then return; end if;
  perform net.http_post(
    url := v_url || '/functions/v1/send-outbox',
    headers := jsonb_build_object('content-type', 'application/json', 'x-outbox-token', v_token),
    body := '{}'::jsonb,
    timeout_milliseconds := 20000);
end $$;
revoke execute on function private.kick_outbox() from public;

select cron.schedule('winker-send-outbox', '* * * * *', $$select private.kick_outbox()$$);
