# 06 · Glossary

Plain-English definitions of the words used in the brief and in this codebase.

| Term                       | Meaning in FinCore                                                                                                                       |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| **Account (wallet)**       | The customer-facing container for money. Maps 1:1 to a liability ledger account.                                                         |
| **Ledger account**         | A line in the chart of accounts. Its type (`asset`, `liability`, `equity`, `revenue`, `expense`) decides what a debit and a credit mean. |
| **Debit / credit**         | Directions, not "good" and "bad". Assets and expenses increase with debits; liabilities, equity and revenue increase with credits.       |
| **Posting**                | One debit line plus one credit line of equal amount, stored in `ledger_entries` inside one transaction.                                  |
| **Transaction**            | The business event header (`transactions`) that groups its posting lines.                                                                |
| **Double-entry**           | The rule that every posting has equal debits and credits, so the books always balance.                                                   |
| **Journal entry**          | Another name for a posting.                                                                                                              |
| **Hold (authorisation)**   | A reservation of available balance while a payment is being authorised. Not a ledger entry.                                              |
| **Available balance**      | Ledger balance minus active holds: what the customer can spend now.                                                                      |
| **Settlement**             | Money actually moved by the payment provider, arriving later and in batches. Reconciled against what FinCore expected.                   |
| **Reconciliation**         | Comparing FinCore's records with provider settlement records and explaining every difference.                                            |
| **Reversal**               | A new posting that exactly undoes an earlier one. The original entry is never edited.                                                    |
| **Refund**                 | Returning money to a customer for a completed payment. Modelled as its own transaction kind.                                             |
| **Payment intent**         | A request to collect money that moves through states until it succeeds or fails.                                                         |
| **Dispute / chargeback**   | A customer contesting a payment, with evidence and an outcome.                                                                           |
| **Idempotency key**        | A client-supplied key that makes a retried request return the original result instead of moving money twice.                             |
| **Outbox**                 | A table of events written in the same transaction as the business change, then published by a worker. Prevents "saved but never sent".   |
| **Webhook**                | An HTTP callback from a provider. Must be signature-verified and deduplicated by provider event ID.                                      |
| **RBAC**                   | Role-based access control: customer, support agent, operations analyst, finance administrator, platform administrator.                   |
| **Step-up authentication** | Re-proving identity (for example a one-time code) before a sensitive action such as a large transfer.                                    |
| **Audit trail**            | Append-only record of who changed what, when, and with which request ID.                                                                 |
| **Trial balance**          | Totals of all debits and credits. Equal means the ledger as a whole is consistent.                                                       |
| **Minor units**            | The smallest stored unit of money. FinCore stores 1/10,000 of a currency unit.                                                           |
| **Simulated funds**        | Money that exists only in this system. No real payment network is involved.                                                              |
