# Permits checklist rollout

Apply the reviewed checklist schema in Supabase and deploy awl-permit-tasks with the gateway JWT option disabled because this endpoint verifies the existing signed staff session itself. The function relies on trusted server-side Supabase credentials and never embeds them in the browser. Deploy the site only after signed-out calls return 401 and the database grants exclude anon/authenticated.

The first release preserves imported task date gaps. Legacy task IDs follow the immutable order of the imported checklist; preserve that order if refreshing an existing project snapshot. Completed tasks are read-only.