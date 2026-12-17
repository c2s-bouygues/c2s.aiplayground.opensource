# Sage X3 plugin

Read-only access to Sage X3 through its REST web services (`api1`). Every user connects with their
own account, so each call runs under that user's own Sage X3 permissions: the plugin holds no
service account and never writes to Sage X3.

| Tool                               | What it does                                                                  |
| ---------------------------------- | ----------------------------------------------------------------------------- |
| `sage_x3_search_items`             | Searches items by beginning of code, text of the description, category        |
| `sage_x3_get_item`                 | One item record by its exact code                                             |
| `sage_x3_get_stock`                | Stock of one item on one site (both mandatory)                                |
| `sage_x3_search_business_partners` | Searches business partners (customers, suppliers) by beginning of code, name  |
| `sage_x3_get_business_partner`     | One business partner record by its exact code                                 |
| `sage_x3_list_sales_orders`        | Lists sales orders by customer, sales site, order date range, open / closed   |
| `sage_x3_get_sales_order`          | One sales order by its exact number: header and lines                         |

> **Validation status.** The plugin was written from the Sage X3 documentation and checked against
> a simulated server only. Everything marked _to confirm_ below must be verified on a real
> instance.

## Enabling

The plugin is opt-in: add `sage_x3` to `ENABLED_PLUGINS` when building AI Playground.

## How authentication works

1. The user clicks **Connect** in the Sage X3 category of the tool selector.
2. AI Playground runs an OAuth 2.0 authorization-code flow with PKCE against the identity provider
   set in the configuration, as a confidential client (client secret sent in the token request body).
3. The access token is stored per user and refreshed automatically when a refresh token was issued.
4. Each call to Sage X3 carries `Authorization: Bearer <access token>` and the request parameter
   `oauth2=<OAuth2 server name>`. Sage X3 validates the token and maps it to one of its users.

The plugin is identity-provider agnostic: the endpoints, client and scope are plain configuration.
Microsoft Entra is the typical case and is described below.

## Configuration

Admin → MCP tools → Sage X3. The configuration is read at every call, so a change takes effect
without a restart. There is no environment variable.

### Sage X3

| Config field        | Required | Default | Notes                                                                                           |
| ------------------- | -------- | ------- | ----------------------------------------------------------------------------------------------- |
| `x3BaseUrl`         | yes      |         | Base URL of the Sage X3 web server (Syracuse), without path, e.g. `https://x3.example.com:8124` |
| `x3Folder`          | yes      |         | Folder (endpoint) to query, e.g. `SEED`. One plugin instance targets a single folder            |
| `x3OAuthServerName` | no       |         | Name of the OAuth2 server entity in Sage X3, sent as `oauth2=`. Empty = parameter omitted       |
| `x3Language`        | no       | `fr-FR` | Sent as `Accept-Language`, for the labels returned by Sage X3 (_to confirm_)                    |

### OAuth

| Config field        | Required | Notes                                                                    |
| ------------------- | -------- | ------------------------------------------------------------------------ |
| `oauthAuthorizeUrl` | yes      | Authorization endpoint of the identity provider                          |
| `oauthTokenUrl`     | yes      | Token endpoint of the identity provider                                  |
| `oauthClientId`     | yes      | Client ID of the application registered for this plugin                  |
| `oauthClientSecret` | yes      | Its client secret                                                        |
| `oauthScope`        | yes      | Space-separated scopes; include `offline_access` to get a refresh token  |

### Limits

| Config field     | Default | Range   | Notes                                                                             |
| ---------------- | ------- | ------- | --------------------------------------------------------------------------------- |
| `pageSize`       | 20      | 1–200   | Rows returned per call by list and search tools. The model cannot change it       |
| `timeoutSeconds` | 30      | 5–300   | Maximum time for one call to Sage X3                                              |
| `excludedFields` |         |         | Comma-separated Sage X3 field names never returned, at any level (e.g. `ZMARGIN`) |

### Sage X3 objects

Each business object maps to a Sage X3 class and one of its representations. The representation
defaults to the class name.

| Object           | Class field            | Representation field            | Default class | Status       |
| ---------------- | ---------------------- | ------------------------------- | ------------- | ------------ |
| Item             | `itemClass`            | `itemRepresentation`            | `ITMMASTER`   | _to confirm_ |
| Stock            | `stockClass`           | `stockRepresentation`           | `STOCK`       | _to confirm_ |
| Business partner | `businessPartnerClass` | `businessPartnerRepresentation` | `BPARTNER`    | _to confirm_ |
| Sales order      | `salesOrderClass`      | `salesOrderRepresentation`      | `SORDER`      | _to confirm_ |

A representation decides which fields a tool returns: to add or hide a field, change the
representation in Sage X3 (or point the plugin at another one) — no plugin change is needed.

## Setting up Microsoft Entra

1. Register an application for the plugin (App registrations → New registration).
2. Add a **Web** redirect URI: `{AI Playground origin}/api/plugins/sage_x3/oauth/callback`.
3. Create a client secret (Certificates & secrets).
4. Grant the API permission matching the scope you will request (see below).
5. Fill in the plugin configuration:

| Config field        | Value                                                                    |
| ------------------- | ------------------------------------------------------------------------ |
| `oauthAuthorizeUrl` | `https://login.microsoftonline.com/<tenant-id>/oauth2/v2.0/authorize`    |
| `oauthTokenUrl`     | `https://login.microsoftonline.com/<tenant-id>/oauth2/v2.0/token`        |
| `oauthClientId`     | Application (client) ID                                                  |
| `oauthClientSecret` | The client secret value                                                  |
| `oauthScope`        | See below                                                                |

**Which scope** (_to confirm_). The token must be one Sage X3 accepts, which depends on how its
OAuth2 server entity validates it:

- `api://<sage-x3-sso-app-id>/access_as_user offline_access` — a token issued for the application
  Sage X3 already uses for single sign-on;
- `User.Read offline_access` — a Microsoft Graph token. Sage's own Microsoft set-up documents
  `https://graph.microsoft.com/v1.0/me` as "URL for requesting user data"; if the Sage X3 entity is
  configured that way, only a Graph token can pass.

Try the first; if Sage X3 rejects the authentication, switch to the second. Only the configuration
value changes.

## Required settings in Sage X3

To be done by the Sage X3 administrator.

- **OAuth2 server entity** (Administration → Settings → Authentication → OAuth2): enable **Batch
  authentication**. Its name goes in `x3OAuthServerName`. In batch mode Sage X3 uses "URL for
  requesting user data" and "User field in user name answer" to identify the caller.
- **Bearer authentication**: `bearer` must be listed in `session.auth` in the web server's
  `nodelocal.js` (e.g. `auth: ["oauth2", "bearer"]`), followed by a restart of the web server.
- **User mapping**: the `login` or `email` of each Sage X3 web user must exactly match the value
  the identity provider returns for them (typically `userPrincipalName`). A user without a match
  cannot use the tools.
- **Classes and representations**: those listed above must exist in the folder and be readable
  through `api1` by the users concerned.

Reference: Sage X3 online help, "OAuth2" (administration reference) and "How to set up Microsoft
account SSO".

## Answers

Every tool returns the same envelope:

| Key         | Content                                                                                    |
| ----------- | ------------------------------------------------------------------------------------------ |
| `success`   | `false` only when the call failed                                                          |
| `message`   | Human-readable summary, in the user's language (fr / en)                                   |
| `reason`    | `no_data`, `insufficient_rights` or `error`; absent on a nominal answer                    |
| `data`      | One record, or an array of rows                                                            |
| `source`    | Sage X3 class, representation, folder, record id or site, extraction timestamp             |
| `truncated` | `true` when more rows exist                                                                |
| `total`     | Total number of matching rows, when Sage X3 provides it                                    |
| `cursor`    | Value to pass back, with the same criteria, to get the next page                           |

"Nothing found" is a successful answer with `reason: "no_data"`, distinct from a refusal
(`insufficient_rights`) and from a failure (`error`), so the model never has to guess.

Record tools (`get_item`, `get_business_partner`, `get_sales_order`) return `data.fields` (standard
fields), `data.customFields` (fields whose name starts with X, Y or Z, the prefixes Sage reserves for
site-specific developments) and `data.labels`. Labels are read from the representation's prototype
(`$prototypes('<REP>.$details')`, _to confirm_) and cached for one hour; when Sage X3 does not serve
them, records are returned with technical field names only.

## Safeguards

- **No free-form filter.** The model only supplies typed values; the plugin writes the `where`
  clause itself, quotes every value and refuses `%` and `_` in text criteria.
- **Opaque cursor.** It carries only the paging key, never a URL, and is refused when altered.
- **No redirect followed.** A redirect from Sage X3 (typically to its login page) is treated as a
  rejected authentication; the bearer token never travels to another address.
- **Excluded fields** are removed from values and labels at every nesting level.
- **Logging.** One structured line per call — user, tool, parameters, status, row count, duration —
  and no business value. Identity-provider errors are reduced to their standard error fields, so no
  credential reaches the logs.

## Field names used by the tools

Search criteria rely on the standard Sage X3 field names below (_to confirm_). They must be exposed
by the `$query` facet of the representation; an unknown field makes Sage X3 answer with an error.

| Tool                               | Fields                                    |
| ---------------------------------- | ----------------------------------------- |
| `sage_x3_search_items`             | `ITMREF`, `DES1AXX`, `TCLCOD`             |
| `sage_x3_get_stock`                | `ITMREF`, `STOFCY`                        |
| `sage_x3_search_business_partners` | `BPRNUM`, `BPRNAM`                        |
| `sage_x3_list_sales_orders`        | `BPCORD`, `SALFCY`, `ORDDAT`, `ORDSTA`    |

Order status maps `open` to `ORDSTA = 1` and `closed` to `ORDSTA = 2` (standard values). Dates are
written `@YYYY-MM-DD@` in the filter.

## Known limits

- Read-only: no tool creates or modifies anything in Sage X3.
- One folder per plugin instance.
- No rate limiting and no circuit breaker: the only protection of Sage X3 is the per-call timeout
  and the fixed page size.
- `sage_x3_get_stock` returns the rows of the configured stock class as they are and computes no
  total. Depending on that class, a row is a total or one lot / location / status.
- No option to accept a self-signed TLS certificate.
- Tool names and descriptions in the tool selector are in English; messages returned to the user
  are in French or English.

## Troubleshooting

| Symptom                                               | Likely cause                                                                                  |
| ----------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| "Sage X3 not connected"                               | The user has not clicked Connect, or the refresh token expired                                |
| "Sage X3 rejected the user's authentication"          | Token not accepted: wrong scope, batch authentication or `bearer` not enabled, wrong `x3OAuthServerName`, or no matching Sage X3 user |
| "…does not have the Sage X3 permissions…"             | Sage X3 answered 403: the user's profile cannot read this object                              |
| "Sage X3 error: HTTP 500: …"                          | Usually an unknown class, representation or field; the message carries Sage X3's diagnosis    |
| "Sage X3 did not answer within N s"                   | Slow or unreachable server; check the network route and `timeoutSeconds`                      |
| Records without `labels`                              | The prototype is not served at the expected address, or not in the expected format            |
| `truncated: true` without `cursor`                    | The next-page link of Sage X3 is not in the expected format                                   |
