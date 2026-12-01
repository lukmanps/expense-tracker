# Gmail payment-email import

Users connect Gmail (read-only) from the dashboard's **Automated Entries** page. Bank alerts and receipts are parsed and land in the same review queue as SMS entries (`sms_events`, `source = 'gmail'`). Nothing becomes an expense or income until the user accepts it.

```
Gmail ──(new mail)──▶ Pub/Sub topic ──push──▶ POST /api/gmail/push
                                                  │ verify OIDC token
                                                  ▼
                       history.list since stored historyId ─▶ filter payment emails ─▶ parse ─▶ sms_events
```

"Sync now" and opening the page (if the last check is over 5 minutes old) run the same incremental sync, so missed pushes are always caught up.

## 1. OAuth client (Google Cloud Console → APIs & Services → Credentials)

On your **Web application** OAuth client add these **Authorized redirect URIs**:

- `http://localhost:3001/api/gmail/callback` (local)
- `https://<your-render-service>.onrender.com/api/gmail/callback` (production)

On the **OAuth consent screen**, keep the app in **Testing** and add every Gmail address that will connect as a **Test user**.

> `gmail.readonly` is a restricted scope. In Testing mode, refresh tokens expire after **7 days**. The dashboard then shows **Reconnect needed**, and one click fixes it. Removing that limit means publishing the app, which requires Google's verification and a CASA security assessment.

## 2. Pub/Sub for real-time push (optional; without it, use "Sync now")

```bash
PROJECT=<your-project-id>
gcloud services enable pubsub.googleapis.com --project $PROJECT
gcloud pubsub topics create gmail-push --project $PROJECT

# Allow Gmail to publish to the topic
gcloud pubsub topics add-iam-policy-binding gmail-push --project $PROJECT \
  --member=serviceAccount:gmail-api-push@system.gserviceaccount.com --role=roles/pubsub.publisher

# Service account whose identity Pub/Sub uses to sign push requests
gcloud iam service-accounts create gmail-push-invoker --project $PROJECT

# Authenticated push subscription to the server
gcloud pubsub subscriptions create gmail-push-sub --project $PROJECT \
  --topic=gmail-push \
  --push-endpoint=https://<your-render-service>.onrender.com/api/gmail/push \
  --push-auth-service-account=gmail-push-invoker@$PROJECT.iam.gserviceaccount.com \
  --push-auth-token-audience=https://<your-render-service>.onrender.com/api/gmail/push \
  --ack-deadline=60
```

Push needs a public HTTPS URL, so it only works on the deployed server. Locally, use "Sync now", or a tunnel such as `ngrok` pointed at port 3001.

## 3. Server environment

| Variable | Example |
|---|---|
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | from the OAuth client |
| `GOOGLE_REDIRECT_URI` | `https://<service>.onrender.com/api/gmail/callback` |
| `GMAIL_TOKEN_ENCRYPTION_KEY` | `openssl rand -hex 32` (do not change once users have connected) |
| `DASHBOARD_URL` | `https://<your-dashboard>.netlify.app` |
| `GMAIL_BACKFILL_DAYS` | `14` (past mail scanned on first connect) |
| `GMAIL_PUBSUB_TOPIC` | `projects/<project-id>/topics/gmail-push` |
| `GMAIL_PUSH_AUDIENCE` | same value as `--push-auth-token-audience` |
| `GMAIL_PUSH_SERVICE_ACCOUNT` | `gmail-push-invoker@<project-id>.iam.gserviceaccount.com` |

Gmail watches expire after 7 days. The server renews any that expire within 24 hours: on startup, every 6 hours while awake, and after each sync.

## Endpoints

| Method | Path | Auth |
|---|---|---|
| GET | `/api/gmail/status` | user JWT |
| POST | `/api/gmail/connect` → `{ url }` | user JWT |
| POST | `/api/gmail/sync` | user JWT |
| DELETE | `/api/gmail` | user JWT |
| GET | `/api/gmail/callback` | signed OAuth `state` |
| POST | `/api/gmail/push` | Pub/Sub OIDC token |
| * | `/api/admin/users/:userId/gmail/...` | admin |
