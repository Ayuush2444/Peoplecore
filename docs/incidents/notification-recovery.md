# Failed notification recovery

The reproduction deliberately inserts an unsupported event into an isolated synthetic outbox row. It waits for four attempts to exhaust and records zero delivered previews. Next it corrects only that fixture to a permitted event and calls the normal administrator retry route. The retry increments the generation. The worker then inserts one mock email and one mock calendar preview, with a unique key per notification channel.

Run from the backend folder with `node --import tsx scripts/job-recovery.ts` while the local worker and API are running. Captured output records failed and recovered timestamps, retry count, and preview count. It omits access tokens and delivery destinations.

[Executed recovery evidence](../../evidence/assessments/assessment-15/job-recovery.txt)

