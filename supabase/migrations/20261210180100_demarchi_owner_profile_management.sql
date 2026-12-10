-- Direct profile writes must be limited to the designated portal owner.
-- Service-role account operations still require the owner check in demarchi-accounts.
alter policy dem_people_write on public.dem_people using ((select dem_private.ops_role())='owner') with check ((select dem_private.ops_role())='owner');