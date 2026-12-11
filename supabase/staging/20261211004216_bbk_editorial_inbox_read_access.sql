-- Allow verified newsroom editors to read complaint inbox records.
-- Existing editorial_complaints and editorial_complaint_communications RLS
-- policies restrict these SELECT grants to Chief and Assistant Chief Editors.
grant select on table public.editorial_complaints, public.editorial_complaint_communications to authenticated;
