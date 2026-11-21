# Unique RFQ numbers across buyers

RFQ numbers now use one sequence across the system. Both draft creation and direct submission acquire the shared workflow transaction lock before allocating `MAX(Number) + 1`. The filtered unique index on `Rfqs.Number` rejects duplicate nonempty numbers across buyers.

Migration `20261119074514_GlobalRfqNumbers` keeps the earliest occurrence of each existing number. Later duplicates receive numbers above the existing numeric maximum, in creation order. Document IDs, states, revisions, snapshots and foreign-key links are preserved. Downgrading restores the buyer-scoped index without undoing assigned numbers.

Validation:

- 12 SQL Server integration tests passed for `RfqDocumentTests` and `RfqNumberMigrationTests`.
- Concurrent creation covers draft and direct-submission requests from different buyers, idempotent retries and continuation above the global maximum.
- Migration coverage verifies duplicate repair, preservation of unique numbers and snapshot links, and rejection of cross-buyer duplicates by SQL Server.
- Applied to the local VYGO database: 6 RFQs, 6 distinct numbers. DASUN changed from 1 to 6; the existing numbers 1 through 5 remained unchanged.

Command:

```powershell
dotnet test VYGO_BE/VYGO.Tests --configuration RfqVerification --filter 'FullyQualifiedName~RfqDocumentTests|FullyQualifiedName~RfqNumberMigrationTests'
```
