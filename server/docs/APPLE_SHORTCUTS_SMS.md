# Apple Shortcuts iPhone SMS-to-Expense Integration

Automatically forward bank transaction SMS alerts from your iPhone to Xpense using **Apple Shortcuts Personal Automations**.

---

## 1. Prerequisites & Generate a Device Token

1. Log in to your Xpense user account (`POST /api/auth/login`) to obtain a user JWT.
2. Register your iPhone device to generate a revocable SMS API Bearer token:

```bash
curl -X POST https://your-api-domain.com/api/v1/sms/devices \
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
   - **URL**: `https://your-api-domain.com/api/v1/sms/ingest`
   - **Method**: `POST`
   - **Headers**:
     - `Authorization`: `Bearer xps_sms_your_generated_token`
     - `Content-Type`: `application/json`
   - **Request Body**: Select **JSON** and add fields:
     - `message` *(Text)* → tap and choose **Shortcut Input** (the incoming SMS message text)
     - `source` *(Text)* → `iphone_shortcut`
     - `deviceId` *(Text, optional)* → e.g. `iphone_15_pro`
     - `sender` *(Text, optional)* → `Federal Bank` (if available)
6. *(Optional)* Handle the response:
   - Add **Get Dictionary Value** for `success` or `message` from **Contents of URL**.
   - Add an **If** block (`success` is `false`) → **Show Notification** `"Xpense SMS sync failed"` so you are alerted only when something goes wrong.
7. Tap **Done**.

---

## 3. API Endpoint Reference

### `POST /api/v1/sms/ingest`

- **Auth**: `Authorization: Bearer <device_token>`
- **Rate Limit**: `30` requests/minute per device token (`SMS_RATE_LIMIT_MAX`).
- **HTTPS**: Enforced automatically when `NODE_ENV=production` (or `ENFORCE_HTTPS=true`) for non-localhost hosts.

#### Request Body
```json
{
  "message": "Debited Rs 100.00 from a/c X3454 on 22Nov26 21:03 via UPI to ALTHAF M J. Ref 632621380935.Bal Rs 88057.28. Not you?Call 18004251199 -Federal Bank",
  "sender": "Federal Bank",
  "receivedAt": "2026-11-29T15:30:00+05:30",
  "source": "iphone_shortcut",
  "deviceId": "device_123"
}
```
Only `message` is required; `sender`, `receivedAt`, `source`, and `deviceId` are optional.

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
- **Duplicate (`200 OK`)**:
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
