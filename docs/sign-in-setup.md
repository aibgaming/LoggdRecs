# Setting up sign-in and the database

One-time setup for whoever hosts the site. Everything here is free. Until it is done the site works as before, with ratings kept in each browser and no sign-in buttons. Either sign-in works without the other.

Replace `https://loggdrecs.autri12.workers.dev` with your own address if you host a copy.

## 1. Database

In the Cloudflare dashboard open **Storage & databases > D1**, create a database, and put its name and **Database ID** into `wrangler.jsonc` as `"database_name"` and `"database_id"`. The ID is not a secret. The tables make themselves at the first sign-in.

## 2. GitHub

Open <https://github.com/settings/applications/new>.

- Application name: `LoggdRecs`
- Homepage URL: `https://loggdrecs.autri12.workers.dev`
- Authorization callback URL: `https://loggdrecs.autri12.workers.dev/api/auth/github/callback`

Leave device flow off. Register, then press **Generate a new client secret**. It is shown once.

## 3. Google

Open <https://console.cloud.google.com/auth/clients> and create a project if asked. Google first asks you to register the app: name `LoggdRecs`, your email, audience **External**. Then **Create client**:

- Application type: Web application
- Authorized redirect URI: `https://loggdrecs.autri12.workers.dev/api/auth/google/callback`

Copy the client secret when it appears. It is shown once. Then open **Audience** and press **Publish app**, so anyone can sign in. The app asks only for a name and account number, which need no review by Google. If asked for a privacy policy, it is `https://loggdrecs.autri12.workers.dev/privacy.html`. Do not upload a logo, since that can start a review.

## 4. Secrets

After this code is live, open the `loggdrecs` Worker in Cloudflare, then **Settings > Runtime variables and secrets**, with **Production** selected. Add these four, then press **Deploy**. The name is the label below, typed exactly; what GitHub or Google gave you goes in the value.

| Name | Type | Value |
|---|---|---|
| `GITHUB_CLIENT_ID` | Variable or Secret | Client ID from GitHub |
| `GITHUB_CLIENT_SECRET` | Secret | Client secret from GitHub |
| `GOOGLE_CLIENT_ID` | Variable or Secret | Client ID from Google, ending in `.apps.googleusercontent.com` |
| `GOOGLE_CLIENT_SECRET` | Secret | Client secret from Google |

Previews get none of these on purpose. If Cloudflare says variables cannot be added to a Worker with only static assets, reload the page after the code is live.

Never put the secrets in the repository or in a chat.

## If a deploy fails on the database

The live site stays as it was. In the Worker's **Settings > Build**, check that the API token it uses has **D1: Edit**.

## Free plan limits

| Limit a day | Free plan | One use costs |
|---|---|---|
| Rows written | 100,000 | A first import: one per title. A changed rating: two |
| Rows read | 5 million | Opening the site signed in: about one per title |
| Requests to code | 100,000 | Opening the site: one, plus one per 300 titles |

Pages and scripts are static files and cost nothing. New accounts stop at 20 (`MAX_USERS` in `wrangler.jsonc`), and each person can write 20,000 rows a day. If a daily limit is ever hit, saving pauses until midnight UTC and nothing is charged.

## Try it on your own computer

`npm run dev` runs the site with a local database. To sign in there, put the four values in a file named `.dev.vars` and add `http://localhost:8787/api/auth/.../callback` to separate test apps at GitHub and Google.
