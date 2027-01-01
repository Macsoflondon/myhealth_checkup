# Admin recovery runbook

**Owner:** Platform / Security Lead
**Cadence:** Drill once a quarter, and after any change to the email service or to `admin-recovery`.
**Purpose:** An admin who loses their authenticator gets back in without direct database access. The drill proves that before the day it is needed.

---

## 1. How recovery works

1. A second admin signs in to Crux Control with two-step sign-in and opens **Security → Security scan diff → Issue admin recovery token**.
2. They enter the locked-out admin's email and confirm. The `admin-recovery` function emails a single-use token to that address. The issuing admin never sees the token. It works for 15 minutes.
3. The locked-out admin opens `/admin/recovery` and enters the token, their email and a new password of 12 characters or more. The function resets the password, signs the account out of every browser, and removes their two-step devices and unused backup codes. They sign in and enrol a new device straight away.

Rules the function keeps:

- A token is emailed only to the address of the account it is for.
- A token whose email was not accepted never works, and the screen names the cause.
- A token the admin already holds stays valid until a newer one has been emailed. Then only the newest works.
- Every token email leaves a row in `alert_deliveries`. Crux Control shows it under **Notification centre → Latest alert emails** as "Admin recovery token", with the address it was sent from.
- One network address may make ten attempts at each action in an hour. Each leaves a row in `protected_call_log`: allowed, denied or error, with the action and a reason word. It holds no token, password or email address. Crux Control shows the rows under **Security → Audit console**, and SOC watch reads the denied ones.
- A request past the ten is refused with "Too many recovery attempts from this network" before anything is looked up. The first such refusal in the hour is logged (reason `too_many_attempts`). The ones after it are not, so a flood of requests cannot fill the log.
- Ten failed attempts on one account in an hour are also the limit, whatever network they come from. Each failure after that is refused with "Too many failed recovery attempts for this account" and logged (reason `too_many_failed_attempts`). A valid token is never refused for failures made by someone else.
- When a two-step device cannot be removed, the answer says how many are left. The password is already changed and the token is spent, so ask for a new token and redeem again.
- The admin role ends with the session. A browser that was signed in before the recovery can no longer read or change anything in Crux Control, and goes to the sign-in page when the page next checks its session or renews it, within an hour at most. Nobody is sent a message about it.

## 2. What must be true first: the sending domain

Until `myhealthcheckup.co.uk` is verified in Resend, Resend accepts email only for the address that owns the Resend account. A token for any other admin is refused. The screen then says: "The recovery email was not sent, so no token was issued: the sending domain is not verified in Resend".

- Check: the newest row in **Latest alert emails**. A sender of `onboarding@resend.dev` means the domain is not verified.
- Fix (owner): in the Resend dashboard open **Domains**, add `myhealthcheckup.co.uk`, publish the DNS records Resend lists for it, then press **Verify**.
- No code change follows. The function tries the real domain first on every email.

## 3. Quarterly drill (about 20 minutes, most of it waiting)

1. Sign in to Crux Control with two-step sign-in.
2. Open **Security → Security scan diff → Issue admin recovery token**. Enter your own admin email. Press **Email token** and confirm.
3. Expect "Recovery token emailed to the administrator". If the screen says the email was not sent, stop. Fix the cause it names (section 2) and start again.
4. Check the email arrives within two minutes. Note the address it came from.
5. Do not use the token. Wait 16 minutes.
6. Open `/admin/recovery`. Enter the token, your email and any new password of 12 characters. Expect "Recovery token is invalid, expired or already used". Your password and your two-step devices are unchanged.
7. In **Notification centre → Latest alert emails**, check the "Admin recovery token" row reads Accepted.
8. In **Security → Audit console**, check `admin-recovery` has one allowed row for the issue (reason `token_emailed`) and one denied row for the redeem (reason `invalid_token`).
9. Record the date, who ran the drill and the result with the Cyber Essentials evidence.

A drill that stops at step 3 or step 4 is a finding. Treat it as an incident until a later drill passes.

## 4. When recovery fails

| What you see                                                 | What to do                                                                                                                                                            |
| ------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| "The recovery email was not sent, so no token was issued: …" | The sentence names the cause. Fix it and issue again. A token that arrived earlier still works until it expires.                                                      |
| "Recovery token is invalid, expired or already used"         | Ask for a new token. Only the newest emailed token works, once, for 15 minutes.                                                                                       |
| "Too many recovery attempts from this network"               | Wait an hour or use another network. The limit is ten attempts an hour from one address.                                                                              |
| "Too many failed recovery attempts for this account"         | The token or email you entered did not match, and the account has had ten failed attempts this hour. A correct token still works. Check both, or ask for a new token. |
| "The password was changed, but N of M two-step devices …"    | Ask for a new token and redeem again. The first token is spent.                                                                                                       |
| "… could not be signed out of other browsers …"              | The password is new and the devices are still there. Ask for a new token and redeem again. If it happens twice, use the last row of this table.                       |
| "… may still be signed in on another browser …"              | Sign in with the new password, then sign out. That signs the account out everywhere. Then sign in and set up a device.                                                |
| "That password was not accepted …"                           | Choose another password, 12 to 72 characters, and use the same token again before its 15 minutes end.                                                                 |
| "The password could not be changed …"                        | The sign-in service failed. Ask for a new token and redeem again. The first token is spent.                                                                           |
| "Target account is not an active admin"                      | The account is suspended or has lost the admin role. Recovery restores access. It never grants it.                                                                    |
| The email service is down and no admin can sign in           | The project owner resets the password and removes the two-step devices for the account in the Supabase dashboard (Authentication, Users). Record it as an incident.   |
