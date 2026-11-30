# Apple Shortcuts iPhone SMS-to-Expense Integration

Automatically forward bank transaction SMS alerts from your iPhone to Xpense using **Apple Shortcuts Personal Automations**.

---

## 1. Prerequisites & Generate a Device Token

1. Log in to your Xpense user account (`POST /api/auth/login`) to obtain a user JWT.
2. Register your iPhone device to generate a revocable SMS API Bearer token:

```bash
curl -X POST https://your-api-domain.com/api/sms/devices \
  -H "Authorization: Bearer <USER_JWT>" \
  -H "Content-Type: application/json" \
  -d '{"name": "My iPhone", "deviceId": "iphone_15_pro"}'
```

Copy the returned `data.token` (starts with `xps_sms_`). It is shown **only once** and stored as a SHA-256 hash in the database.

3. *(Optional)* Set `last4` (e.g. `"3454"`) on your bank `Account` via `PATCH /api/accounts/:id` so incoming SMS messages referencing `a/c X3454` are automatically routed to that exact account. Otherwise, expenses/incomes go into your default account.

---

## 2. Configure Apple Shortcuts on iPhone

1. Open the **Shortcuts** app on your iPhone.
2. Tap the **Automation** tab at the bottom → tap **+** (New Automation).
3. Select **Message** as the trigger:
   - **Sender** *(optional)*: Add bank sender IDs if desired (e.g., `FEDBNK`, `Federal Bank`). Leave blank if you want to filter by text instead.
   - **Message Contains**: Enter `Debited` (you can create a second automation for `Credited`, or use a broad keyword like `Federal Bank` / `a/c`).
   - Choose **Run Immediately** (so it executes automatically without asking for confirmation on every SMS).
   - Tap **Next** → **New Blank Automation**.
4. Tap **Add Action** → search for **Get Contents of URL** (under Web).
5. Expand the **Get Contents of URL** action and configure:
   - **URL**: `https://your-api-domain.com/api/sms/ingest`
   - **Method**: `POST`
   - **Headers**:
     - `Authorization`: `Bearer xps_sms_your_generated_token`
     - `Content-Type`: `application/json`
   - **Request Body**: Select **JSON** and add fields:
     - `message` *(Text)* → **Shortcut Input → Message** (the incoming SMS text)
     - `sender` *(Text)* → **Shortcut Input → Sender**
     - `receivedAt` *(Text)* → **Shortcut Input → Date Created** (sent as iOS date text such as `30 Nov 2026 at 11:12 AM`; no formatting needed)
6. *(Optional)* Handle the response:
   - Add **Get Dictionary Value** for `success` or `message` from **Contents of URL**.
   - Add an **If** block (`success` is `false`) → **Show Notification** `"Xpense SMS sync failed"` so you are alerted only when something goes wrong.
7. Tap **Done**.

---

## 3. API Endpoint Reference

### `POST /api/sms/ingest`

- **Auth**: `Authorization: Bearer <device_token>`
- **Rate Limit**: `30` requests/minute per device token (`SMS_RATE_LIMIT_MAX`).
- **HTTPS**: Enforced automatically when `NODE_ENV=production` (or `ENFORCE_HTTPS=true`) for non-localhost hosts.

#### Request Body
```json
{
  "message": "Debited Rs 100.00 from a/c X3454 on 22Nov26 21:03 via UPI to ALTHAF M J. Ref 632621380935.Bal Rs 88057.28. Not you?Call 18004251199 -Federal Bank",
  "sender": "Federal Bank",
  "receivedAt": "29 Nov 2026 at 3:30 PM",
  "source": "iphone_shortcut",
  "deviceId": "device_123"
}
```
Only `message` is required; `sender`, `receivedAt`, `source` (defaults to `iphone_shortcut`), and `deviceId` are optional.

`receivedAt` accepts ISO 8601 or the locale text Apple Shortcuts produces for **Date Created** (e.g. `30 Nov 2026 at 11:12 AM`, `Nov 30, 2026 at 11:12 AM`, `30/11/2026, 11:12`). Because iOS omits the timezone, such values are read in `SMS_DEFAULT_UTC_OFFSET` (default `+05:30`). An unparseable value does not reject the SMS; the server time is used instead.

#### Responses
- **Parsed (`201 Created` for debit/credit, `200 OK` for refund/reversal/transfer)**:
```json
{
  "success": true,
  "message": "SMS processed successfully",
  "data": {
    "status": "parsed",
    "transactionType": "debit",
    "amount": 100,
    "currency": "INR",
    "bank": "Federal Bank",
    "reference": "632621380935"
  }
}
```
- **Duplicate (`200 OK`)** — only when `SMS_DEDUPE_ENABLED=true` (off by default); an SMS whose Ref number was already received:
```json
{
  "success": true,
  "message": "Duplicate transaction detected",
  "data": {
    "status": "duplicate"
  }
}
```
- **Unrecognized / Pending Review (`202 Accepted`)**:
```json
{
  "success": true,
  "message": "SMS received but transaction could not be identified",
  "data": {
    "status": "pending_review"
  }
}
```

---

## 4. iOS & Apple Shortcuts Limitations

- **No historical inbox scanning**: iOS does not allow Shortcuts (or third-party apps) to read or export existing/past SMS messages from your Messages inbox. Automations only trigger on **newly arriving** messages after the automation is enabled.
- **Trigger keyword matching**: Apple Shortcuts' Message trigger supports simple *"Message Contains"* text matching (not regex), so creating one automation for `Federal Bank` (or separate ones for `Debited` and `Credited`) works best—our backend safely ignores OTPs/promos as `pending_review` without creating expenses.
- **Network / Low Power / Lock screen**: If the phone has no internet connection when an SMS arrives, the Shortcut run may fail (iOS does not automatically queue failed HTTP requests). Ensure **Run Immediately** is enabled and **Notify When Run** is configured as preferred.
- **Carrier / RCS vs SMS**: Standard bank alerts arrive as SMS and trigger the Message automation reliably.
