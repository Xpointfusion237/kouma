# KOUMA — Restriction de consommation des KeyPackages MLS

Date : 14 décembre 2026  
Projet Supabase : `orrznouulvodtltvhvnz`

## Risque corrigé

La fonction `private.consume_messaging_key_package(uuid)` consommait un KeyPackage public à usage unique après une simple authentification. Un compte connecté sans relation avec le destinataire pouvait donc consommer son paquet et provoquer un déni de service lors d'une future invitation.

## Règle appliquée

Le demandeur et le destinataire doivent être membres actifs d'au moins une même conversation avant toute consommation. La sélection du paquet reste atomique (`FOR UPDATE SKIP LOCKED`) et ignore les appareils révoqués ainsi que les paquets expirés.

## SQL appliqué

```sql
create or replace function private.consume_messaging_key_package(p_target_user_id uuid)
returns table (
  device_id uuid,
  protocol text,
  protocol_version smallint,
  ciphersuite text,
  public_package text,
  package_expires_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_requester uuid := (select auth.uid());
  v_package_id uuid;
begin
  if v_requester is null then
    raise exception 'Authentification requise';
  end if;

  if p_target_user_id is null or p_target_user_id = v_requester then
    raise exception 'Destinataire invalide';
  end if;

  if not exists (
    select 1
    from public.conversation_members requester
    join public.conversation_members target
      on target.conversation_id = requester.conversation_id
    where requester.user_id = v_requester
      and requester.left_at is null
      and target.user_id = p_target_user_id
      and target.left_at is null
  ) then
    raise exception 'Aucune conversation active avec ce destinataire';
  end if;

  select kp.id into v_package_id
  from public.messaging_key_packages kp
  join public.messaging_devices d
    on d.user_id = kp.user_id and d.device_id = kp.device_id
  where kp.user_id = p_target_user_id
    and kp.consumed_at is null
    and kp.expires_at > now()
    and d.revoked_at is null
  order by kp.created_at
  for update of kp skip locked
  limit 1;

  if v_package_id is null then
    return;
  end if;

  return query
  update public.messaging_key_packages kp
  set consumed_at = now(), consumed_by = v_requester
  where kp.id = v_package_id
  returning kp.device_id, kp.protocol, kp.protocol_version,
            kp.ciphersuite, kp.public_package, kp.expires_at;
end;
$function$;

revoke all on function private.consume_messaging_key_package(uuid) from public, anon;
grant execute on function private.consume_messaging_key_package(uuid) to authenticated;
revoke all on function public.consume_messaging_key_package(uuid) from public, anon;
grant execute on function public.consume_messaging_key_package(uuid) to authenticated;
```

## Vérification après application

- La définition active de la fonction contient le contrôle de conversation commune et active.
- `anon` ne peut pas exécuter la fonction publique ni la fonction interne.
- `authenticated` peut exécuter le wrapper public ; la fonction interne conserve le contrôle d'authentification et de relation.
- Aucun KeyPackage ni message existant n'a été modifié.
- Cette protection n'active pas à elle seule la messagerie E2EE : le raccordement applicatif MLS et les essais multi-appareils restent requis.
