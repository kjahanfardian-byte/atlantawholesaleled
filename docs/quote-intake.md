# Quote intake (review only)

## Public flow
Catalog → product details → Request pricing adds a product line. Buyers supply contact details, line quantities and pickup/shipping. A real on-site success requires a dark-gated API response with a database-backed receipt; offline or not-yet-enabled builds leave the email **draft** fallback. The code itself never sends mail or calls QuickBooks.

## Staff
Home → Staff login → Quote requests opens the latest 100 submissions. The API uses the same unexpired signed admin session guard as Permits. The staff inbox never updates or sends to customers. Direct anonymous access gets no quote data. No third-party credentials or pricing changes.

## Rollout checklist
1. Use a nonproduction Supabase project to apply the included SQL and run synthetic requests: validate real PostgREST storage/retry, collision and grants for anon/service/admin; prove only authenticated permitted staff can retrieve.
2. Preserve production origins and existing staff signing method; deploy awl-quote-intake initially disabled. Configure public/non-JWT route as needed (the endpoint itself verifies staff inbox sessions). Set strong AWL_QUOTE_RATE_KEY only in the backend. Approve privacy/retention policy and test public endpoint limiting, honeypot, and traffic monitoring in a nonproduction fixture. The low-volume caps are not a substitute for an infrastructure-level bot shield; do not publicly enable until those controls and the staff operational process are accepted. Deploy review does not change live config.
3. After separately approved release, coordinate database, function and static UI; enable AWL_QUOTE_INTAKE_ENABLED only after verifying the matched version and a safe test strategy. A rollback disables the flag and preserves all saved requests. Authorized staff can still recover requests when public intake is off.

## Local verification
`node --test tests/awl-quote-intake.test.cjs tests/awl-quote-ui.test.cjs` uses only simulated provider/auth/data. No live quote, mail, auth, or database operations. Image-weight reduction is separate because existing photos feed both drawer and downloadable catalog; avoid breaking those paths in this slice.
