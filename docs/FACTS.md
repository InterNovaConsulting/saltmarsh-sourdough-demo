# Facts checked against Google's own pages

Checked 2026-12-11 and 2026-12-12 (stored copy of each page).

| Claim used | Short quote | URL |
|---|---|---|
| A lock stops two runs of the same code at once | "Prevents concurrent access to sections of code." | https://developers.google.com/apps-script/reference/lock/lock-service |
| A script lock covers every user, not just one | "prevents any user from concurrently running a section of code" | https://developers.google.com/apps-script/reference/lock/lock-service |
| The lock is only taken when you ask for it | `Lock.tryLock(timeoutInMillis)` or `Lock.waitLock(timeoutInMillis)` must be called | https://developers.google.com/apps-script/reference/lock/lock-service |
| A web app needs doGet or doPost | "It contains a `doGet` or `doPost` function." | https://developers.google.com/apps-script/guides/web |
| "Execute as me" runs as the owner for every visitor | "Execute the app as me" (script runs as owner) | https://developers.google.com/apps-script/guides/web |
| Staff can be identified by running as the user | "the script runs under the identity of the active user using the web app." | https://developers.google.com/apps-script/guides/web |
| One project can have several deployments | "You can have multiple active versioned deployments at once." | https://developers.google.com/apps-script/concepts/deployments |
| The email can come back blank when the app runs as the owner | Reference says `User.getEmail()` can return a blank string | https://developers.google.com/apps-script/reference/base/session |

## Left out because not verified
- The exact wait time before `waitLock` gives up, and what error it raises. The code catches any error and shows "busy, try again".
- Daily email and run limits. The README tells the owner to check Google's current limits page before launch.
- Exact web app address format and redeploy steps. The README says "follow the Deploy menu in Apps Script".
