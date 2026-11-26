# Assessment evidence

One folder per assessment. Each folder follows the same shape, so the submission package can be
produced without reorganising anything:

| File                  | Contents                                                                              |
| --------------------- | ------------------------------------------------------------------------------------- |
| `README.md`           | Objective, what was built, design decisions, acceptance-criteria mapping, limitations |
| `CHANGED-FILES.md`    | Exactly which files this assessment added or touched                                  |
| `DEMO.md`             | Step-by-step commands and what the reviewer should see                                |
| `REVIEW-QA.md`        | Likely review questions with answers                                                  |
| `PRACTICE-CHANGES.md` | Small changes an evaluator may ask for, and where to make them                        |
| `TEST-REPORT.txt`     | Captured output of a real test run                                                    |

| #   | Assessment                            | Evidence                                                                                          |
| --- | ------------------------------------- | ------------------------------------------------------------------------------------------------- |
| 01  | Financial customer frontend           | [`01-financial-customer-frontend/`](./01-financial-customer-frontend/README.md)                   |
| 02  | Financial REST APIs                   | [`02-financial-rest-apis/`](./02-financial-rest-apis/README.md)                                   |
| 03  | Double-entry ledger database          | [`03-double-entry-ledger/`](./03-double-entry-ledger/README.md)                                   |
| 04  | Financial identity and authorization  | [`04-financial-identity-and-authorization/`](./04-financial-identity-and-authorization/README.md) |
| 05  | Python financial calculations         | [`05-python-financial-calculations/`](./05-python-financial-calculations/README.md)               |
| 06  | FastAPI risk analytics                | [`06-fastapi-risk-analytics/`](./06-fastapi-risk-analytics/README.md)                             |
| 07  | Transfer consistency engine           | [`07-transfer-consistency-engine/`](./07-transfer-consistency-engine/README.md)                   |
| 08  | Payment and notification integrations | [`08-payment-notification-integrations/`](./08-payment-notification-integrations/README.md)       |
| 09  | Containerized financial stack         | [`09-containerized-financial-stack/`](./09-containerized-financial-stack/README.md)               |
| 10  | Git and change governance             | [`10-git-and-change-governance/`](./10-git-and-change-governance/README.md)                       |
| 11  | Secure financial CI/CD                | [`11-secure-financial-cicd/`](./11-secure-financial-cicd/README.md)                               |
| 12  | Ledger and payment testing            | [`12-ledger-and-payment-testing/`](./12-ledger-and-payment-testing/README.md)                     |
| 13  | Financial API contracts               | [`13-financial-api-contracts/`](./13-financial-api-contracts/README.md)                           |
| 14  | Secure deployment and recovery        | [`14-secure-deployment-and-recovery/`](./14-secure-deployment-and-recovery/README.md)             |
| 15  | Financial incident simulation         | [`15-financial-incident-simulation/`](./15-financial-incident-simulation/README.md)               |

Every folder contains the same six files: `README.md`, `CHANGED-FILES.md`, `DEMO.md`,
`REVIEW-QA.md`, `PRACTICE-CHANGES.md` and `TEST-REPORT.txt`. Assessment 10 states plainly that no
git repository was created, by request; its evidence describes the intended governance and the
local exception rather than pretending a history exists.
