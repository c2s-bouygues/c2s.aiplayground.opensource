# GLPI plugin

IT ticketing through the GLPI Low-Level REST API (`apirest.php`), GLPI 10 and 11.

| Tool                  | What it does                                                                                       |
| --------------------- | -------------------------------------------------------------------------------------------------- |
| `glpi_create_ticket`  | Creates an incident (type 1) or a request (type 2)                                                 |
| `glpi_get_my_tickets` | Lists the current user's tickets, most recently updated first, optionally filtered by status       |
| `glpi_search_tickets` | Searches the current user's tickets by title text and/or status                                    |
| `glpi_get_ticket`     | Ticket details: description, assigned technicians and groups, public followups, solutions         |
| `glpi_add_followup`   | Adds a public comment (followup) to one of the user's tickets, authored by the user               |
| `glpi_list_forms`     | GLPI 11 native forms the user may answer (only when forms are enabled)                             |
| `glpi_get_form`       | Sections and questions of a form (label, type, mandatory, options) (only when forms are enabled)   |

## Enabling

The plugin is opt-in: add `glpi` to `ENABLED_PLUGINS` when building AI Playground.

## Configuration

Each setting can be set in the plugin configuration (Admin → MCP tools → GLPI) **or** through an
environment variable. **When the environment variable is set, it takes priority** over the value
stored in the database.

| Config field  | Environment variable | Required | Notes                                                         |
| ------------- | -------------------- | -------- | ------------------------------------------------------------- |
| `apiBaseUrl`  | `GLPI_API_BASE_URL`  | yes      | GLPI root URL, without `/apirest.php`                         |
| `userToken`   | `GLPI_USER_TOKEN`    | yes      | API token of the GLPI service account                         |
| `appToken`    | `GLPI_APP_TOKEN`     | yes      | API client token (Setup → General → API)                      |
| `ignoreSsl`   | `GLPI_IGNORE_SSL`    | no       | `true` / `false`; skip TLS verification (self-signed only)    |
| `formsEnabled`| `GLPI_FORMS_ENABLED` | no       | `true` / `false` (default `false`); offers the forms tools    |

Without a base URL and both tokens, the tools stay listed and answer "GLPI is not configured".
The configuration is read at every call, so a change in the admin takes effect without a restart.

## Service account rights

All calls run with one shared GLPI service account. Its profile needs to:

- read and create tickets, read their actors (`Ticket_User`, `Group_Ticket`), followups and solutions;
- create followups (`ITILFollowup`) on tickets it does not own;
- read users, their groups and profiles (`User`, `Group_User`, `Profile_User`, `Group`) — user lookup
  and form access evaluation;
- read forms, sections, questions and form access controls (GLPI 11).

At session start the plugin switches the session to **all the profile's entities, recursively**
(`changeActiveEntities`): without it, tickets outside the service account's default entity (created
directly in GLPI, by mail…) are invisible. The profile must therefore have access to the entities the
users' tickets live in.

## Identity and visibility

- **User lookup**: the chat user's e-mail is matched exactly against GLPI user e-mails; failing that,
  a single GLPI user with the same local part (before @) is accepted. Several candidates → no match
  (and a warning in the logs) rather than a guess.
- **Created tickets** get the calling user as requester and "written by"; a user unknown to GLPI
  becomes an anonymous requester notified through `alternative_email`.
- **Reads** are restricted to tickets where the user is **requester or observer** (as GLPI's own
  self-service "my tickets"). Another user's ticket answers "not found", indistinguishable from a
  missing one. A refusal is logged with whether the service account itself can read the ticket, to
  tell "not this user's ticket" from an entity / rights problem.
- **People are named "First name Last name"** (requesters, assigned technicians, observers, authors of
  followups and solutions), read from each user's record (`User/{id}`). GLPI's own dropdown expansion
  gives the login (the sAMAccountName with an LDAP directory); it is only the fallback for a user
  whose record the service account cannot read or that holds no name.
- **Private followups** (`is_private`) are support-internal notes and are never returned.
- **Comments** are posted as public followups with the user's GLPI account as author. Closed tickets
  are refused (the agent offers to create a new ticket). Consider adding `glpi_add_followup` (and
  `glpi_create_ticket`) to the approval list in the admin.

## Forms (GLPI 11)

Off by default. With `formsEnabled` (or `GLPI_FORMS_ENABLED=true`), `glpi_list_forms` and
`glpi_get_form` become available; otherwise they are hidden everywhere (admin grants, tool picker,
smart mode, agents) and `glpi_create_ticket` simply skips the form step. The switch is read from the
plugin config cache, so saving it in the admin applies without a restart.

The agent uses forms as a **guide**: it lists the forms the user may answer, reads one, asks its
questions, then creates the ticket with the answers in the description. The form itself is not
submitted through the API (no ticket category / assignment rules of the form apply).

Form access is evaluated by the plugin for the calling user, following GLPI's own rules: the form must
be active, published (not draft) and not deleted, and an active **allow list** must include the user,
"all users", one of their groups (or a parent group) or one of their profiles. Direct-access links
(token) never grant access. If the access controls cannot be read, the form is hidden. Difference with
GLPI: GLPI checks the session's active profile, the plugin any profile of the user.

Conditional questions (shown depending on previous answers) are returned like the others; the agent is
told to skip those that clearly do not apply.

## Migrating from the former core tools

These tools used to be built into AI Playground. The tool ids are unchanged (`glpi_*`), so group
grants, agents, conversations and the approval list keep working once the plugin is enabled. The three
new tools (`glpi_add_followup`, `glpi_list_forms`, `glpi_get_form`) must be granted to groups; the
forms tools also need `formsEnabled`.
