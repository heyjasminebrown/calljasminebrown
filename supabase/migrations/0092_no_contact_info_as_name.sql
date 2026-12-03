-- A contact's name can't be a phone number or email address. (Contacts
-- auto-created from an unknown number used to get the number as their
-- first name.) Such a name is blanked instead - the contact shows
-- "No name" until a real name arrives.

create or replace function public.crm_is_contact_info(v text)
returns boolean
language sql
immutable
as $$
  select coalesce(
    btrim(v) ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
    or (btrim(v) ~ '^[0-9+[:space:]().-]+$' and length(regexp_replace(v, '[^0-9]', '', 'g')) >= 7),
    false
  );
$$;

create or replace function public.crm_blank_contact_info_names()
returns trigger
language plpgsql
as $$
begin
  if public.crm_is_contact_info(new.first_name) then new.first_name := ''; end if;
  if public.crm_is_contact_info(new.last_name) then new.last_name := ''; end if;
  return new;
end;
$$;

drop trigger if exists contacts_no_contact_info_names on public.contacts;
create trigger contacts_no_contact_info_names
  before insert or update of first_name, last_name on public.contacts
  for each row execute function public.crm_blank_contact_info_names();

-- Clean up the ones already in the CRM.
update public.contacts set first_name = '' where public.crm_is_contact_info(first_name);
update public.contacts set last_name = '' where public.crm_is_contact_info(last_name);
