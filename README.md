# n8n-nodes-oxypages

The [OxyPages](https://oxypages.com) node for [n8n](https://n8n.io). Publish websites from a workflow, change their settings and custom domains, save data to an OxyPages Database and keep and share files in OxyPages File Storage.

- **Publish a page an AI model wrote:** pass the HTML to **Deploy HTML** and get the live address back.
- **Publish files:** an HTML file, a ZIP of a whole website, a PDF or an image. A PDF or image gets a simple page that shows it.
- **Store data:** insert form or webhook submissions into a database table, or run any SQL with parameters.
- **Store files:** upload backups, exports and attachments to a private bucket, then list, download or delete them, or share one by a download link that expires.
- **Manage websites:** rename a project, change its address, protect it with a password, turn on Single-Page App mode, restore an earlier version, and connect custom domains.

Every deploy creates a new version in the project's Deployment History, the same as publishing from the dashboard.

[Installation](#installation) · [Credentials](#credentials) · [Operations](#operations) · [Example Workflows](#example-workflows) · [Errors And Limits](#errors-and-limits) · [Compatibility](#compatibility)

## Installation

Follow the [community nodes installation guide](https://docs.n8n.io/integrations/community-nodes/installation/) in the n8n documentation.

In short, in n8n:

1. On n8n 3 and later, set `N8N_UNVERIFIED_PACKAGES_ENABLED=true` on the server and restart n8n. Without it there is no **Install** button, because n8n has not verified this node yet
2. Open **Settings**, then **Community nodes**
3. Select **Install**
4. Enter `n8n-nodes-oxypages`, tick the box about unverified code and confirm

Then search for **OxyPages** when adding a node to a workflow.

On a self-hosted n8n without the UI installer, run `npm install n8n-nodes-oxypages` in your n8n custom nodes folder (usually `~/.n8n/nodes`) and restart n8n.

## Credentials

There are three kinds of key. You only need the ones for the parts you use.

| Credential | Key | Used by | Where to create it |
|---|---|---|---|
| **OxyPages API** | `oxy_...` | Project, Domain, and Database or File Storage with **Authentication: Account API Key** | Dashboard, **Account Settings**, **API Keys**, **Create API Key** |
| **OxyPages Database API** | `oxy_db_...` | Database with **Authentication: Access Key** | Dashboard, **Database**, open the database, **Access Keys**, **Create Key** |
| **OxyPages File Storage API** | `oxy_fs_...` | File Storage with **Authentication: Access Key** | Dashboard, **File Storage**, open the bucket, **Access Keys**, **Create Key** |

Each key is shown once when you create it. Paste it into the credential in n8n and press **Save**: n8n tests it straight away.

- **API keys** reach your whole account: projects, domains, and every database and bucket. Every plan can create one once your email address is verified. A key with **Custom** access only does what its permissions allow; anything else stops with "This API key doesn't have permission to do this", naming the permission it needs. See [How Do I Create And Use An API Key?](https://oxypages.com/help/automation/api-keys)
- **Database and File Storage access keys** reach exactly one database or bucket, so there is nothing to pick in the node. Choose **Read Only** for workflows that only read, and **Read And Write** for workflows that insert, upload or delete. See [How Do I Create An Access Key For A Database Or Bucket?](https://oxypages.com/help/backend/access-keys-for-databases-and-buckets)

For Database and File Storage, choose with **Authentication**:

- **Access Key** (the default): one database or bucket, chosen by the key. It is the only way to **Download** a file or read its details with **Get**, and uploads can be larger.
- **Account API Key**: pick the database or bucket in the node from a list, list all of them (**Get Many**, **Get Many Buckets**), and make download links. One key for everything, so a workflow that works across several databases or buckets needs only one credential.

Use a separate key for n8n so you can revoke just that one.

## Operations

### Project

A project is one website.

| Operation | What it does |
|---|---|
| **Create** | Creates a project. Leave **Name** empty for a generated one. Outputs its ID, address and subdomain. |
| **Deploy HTML** | Publishes HTML text. **Publish Mode**: **Replace Whole Website** (the HTML becomes `index.html` and the only file of the new version) or **Add or Update One Page** (only the page at **Page Path** changes, everything else stays). An HTML fragment without `<html>` is wrapped into a full page. |
| **Deploy File** | Publishes binary data from earlier nodes. Put several field names in **Input Binary Field**, separated by commas, to publish several files together. A ZIP is unpacked and must have `index.html` at its top. A single HTML page that isn't called `index.html` is published as `index.html`. With no HTML at all (a PDF, an image, a recording), **Add Viewer Page** adds an `index.html` that shows the files. Every Deploy File replaces the whole website. |
| **Get** | One project: name, address, subdomain, status, storage used. |
| **Get Deployments** | The project's version history: number, source, size, page count and date. |
| **Get Files** | The live files: text files with their content, other files as links. Set **File Path** to read one file. |
| **Get Many** | Your projects. |
| **Restore a Version** | Makes an earlier version live again. **Deployment Number** is the `number` from **Get Deployments**. Turn on **I Confirm Making This Version Live**. Paid plans; a project that builds from GitHub rolls back from its Deployment History instead. |
| **Update** | Changes the settings you add under **Update Fields**: **Name**, **Subdomain** (the web address), **Password** (protect the whole website), **Remove Password**, **Single-Page App Mode** (every unknown address serves `index.html`, for React or Vue apps), **Send Missing Pages to Home Page** (paid plans) and **Show OxyPages Badge**. A new subdomain stops the old address at once, and removing the password makes the website public, so those two also need **I Confirm Subdomain Change or Password Removal**. Outputs the project as it is now, with `applied` listing what changed. |

Pick the project from the list, or switch to **By ID** and use an expression. The ID is in the project's address in the dashboard.

A project that builds from GitHub takes its files from the repository, so deploys to it are refused. Push to the repository instead.

### Domain

Custom domains of a project, for example `www.example.com`. Connecting one needs a paid plan. Custom domains connect by CNAME, so use a subdomain such as `www`, or an apex domain only where your DNS provider flattens CNAMEs.

| Operation | What it does |
|---|---|
| **Add** | Connects a domain to the project. Outputs the two DNS records to create at your DNS provider: the CNAME (set it to DNS only, not proxied) and a TXT record that proves you own the domain. A domain not verified within 7 days is removed. |
| **Check** | Checks the DNS records and certificate now and outputs the status (`state`, `verified`) and what to fix, if anything. Run it after creating the records. |
| **Get Many** | The project's custom domains with their status, whether they are serving, and the DNS records each needs. |
| **Remove** | Disconnects the domain. It stops serving the website at once, so turn on **I Confirm Removing This Domain**. |

### Database

A database is an SQLite database in your OxyPages account. With **Authentication: Access Key**, the key decides which one; with **Account API Key**, pick it in **Database**.

| Operation | What it does |
|---|---|
| **Execute Query** | Runs one SQL statement. Put `?` placeholders in **Query** and the values in **Query Parameters** as a JSON array, usually an expression such as `{{ [$json.email, $json.name] }}`. Never paste values into the SQL text. Returned rows become items (turn off **Split Rows Into Items** for one item with all rows). A statement with no rows (`INSERT`, `UPDATE`, `CREATE TABLE`) outputs what it changed. |
| **Insert** | Inserts one row per input item into **Table**. **Map Automatically** uses each top-level field of the item as a column of the same name (**Columns to Skip** leaves some out); **Map Each Column Manually** sets each column yourself. Outputs the row as stored, with its ID and defaults (**Return Inserted Row**). Objects and arrays are stored as JSON text. |
| **Get Tables** | Lists the tables with their `CREATE TABLE` statements. |
| **Get Many** | Account API Key only: your databases with their ID, status, size and table count. |

Read Only keys, and API keys with only read access to databases, run single `SELECT` statements only. Inserts and other changes need a Read And Write key. With the account API key, **Execute Query** can also run several statements separated by semicolons (without Query Parameters), for example a small migration; their rows come out in order and their counts are added up.

### File Storage

A bucket is private file storage in your OxyPages account. With **Authentication: Access Key**, the key decides which bucket; with **Account API Key**, pick it in **Bucket**.

| Operation | What it does |
|---|---|
| **Upload** | Uploads binary data to **File Path** (for example `backups/2026-12-11/export.csv`). A file at the same path is replaced. The content type comes from the binary data unless you set **Content Type**. With the account API key a file can be up to 5 MB; use an access key for larger files. |
| **Download** | Access Key only. Downloads a file into a binary field, named after the last part of its path. |
| **Get** | Access Key only. A file's size, content type, ETag and last change, without downloading it. |
| **Get Many** | Lists one folder level: set **Folder** (ending in `/`) or leave it empty for the top. Sub-folders come out as items with `type: "folder"` unless **Include Folders** is off. With the account API key each file also has `scan`: `pending`, `clean`, `held`, `review` or `blocked`. |
| **Delete** | Deletes the file at **File Path**. With the account API key, also turn on **I Confirm Deleting This File**. |
| **Get a Download Link** | Account API Key only. A link to one file that anyone with it can open, for **Expires In** seconds (60 to 604800, 7 days; 5 minutes if not set). It works only for the file as it is now: overwriting the file ends it. Programs and other files held by the safety check can't be shared by link; their owner downloads them from the dashboard. |
| **Get Many Buckets** | Account API Key only. Your buckets with their ID, size and file count. |

A file you just uploaded is checked for safety before it can be downloaded or shared, usually within a minute or two. Until then **Download**, **Get** and **Get a Download Link** stop with "being checked"; put a **Wait** node in between when a workflow uploads and then downloads or shares the same file.

Read Only keys can list and download only. File paths can contain letters, numbers, spaces, dashes, dots and slashes, and can't start with `/` or contain `.` or `..` as a folder name.

## Example Workflows

Import them in n8n with **Import from File** (or paste the JSON into the editor), then pick your credentials and fill in the placeholders.

| File | What it does |
|---|---|
| [examples/publish-ai-page-from-webhook.json](examples/publish-ai-page-from-webhook.json) | **Publish an AI-written page from a webhook.** POST `{"html": "...", "page": "blog/post.html"}` and get the live address back. Without `page`, the HTML replaces the whole website. Put an AI node in front of it to write the page. |
| [examples/save-webhook-data-to-database.json](examples/save-webhook-data-to-database.json) | **Save form or webhook data to an OxyPages Database.** Creates a `signups` table once, then inserts every POST (or HTML form submission) as a row and answers with the new row's ID. |
| [examples/back-up-files-to-file-storage.json](examples/back-up-files-to-file-storage.json) | **Back up files to File Storage.** Every night, downloads an export and uploads it to `backups/<date>/`, then removes backup folders older than 30 days. |
| [examples/share-a-file-by-link.json](examples/share-a-file-by-link.json) | **Store a file and share it by a download link.** POST `{"url": "..."}`: the file is downloaded, kept in your bucket under `shared/<date>/`, and the answer is a download link that works for 7 days. Uses the account API key. |


## Errors And Limits

When OxyPages refuses a request, the node stops with OxyPages' own message, for example a plan limit, a rate limit, a paused database, a read-only key, a change that needs one of the **I Confirm** toggles (code `confirm_required`) or an API key without the permission (code `forbidden`). The error details add the reason code, an **Upgrade** link when a higher plan would allow it, and how long to wait when a rate limit says so. A short per-second limit on an access key, which a workflow looping over many items can hit, is waited out and retried automatically, up to three times. Anything else is reported at once. Turn on the node's **On Error: Continue** setting to get the message as an item instead.

Limits are those of your OxyPages plans: hosting for projects and domains, and the separate Database and File Storage plans for the other two. The account API key also has its own hourly request budget per kind of request. See [What Happens When I Reach A Database, File Storage Or Functions Limit?](https://oxypages.com/help/backend/backend-usage-limits) Each database query and each file request counts as an API call, and listing files counts towards File Storage operations, so schedule repeating workflows sensibly.

Keys stay in n8n's encrypted credential store. Never put an access key in a page you publish.

## Compatibility

- Tested with n8n 2.49 (self-hosted, community nodes enabled). Built with `@n8n/node-cli` and `n8n-workflow` 3.5.
- The node also appears as a tool for n8n's AI Agent.

Not in this node: creating, deleting and backing up databases and buckets, their access keys, and projects that build from GitHub. Use the dashboard, or the [OxyPages connector for Claude and ChatGPT](https://oxypages.com/help/automation/connect-claude-or-chatgpt), for those.

## Resources

- [OxyPages help centre](https://oxypages.com/help)
- [Database HTTP API](https://oxypages.com/help/backend/database-http-api)
- [File Storage HTTP API](https://oxypages.com/help/backend/file-storage-http-api)
- [n8n community nodes documentation](https://docs.n8n.io/integrations/#community-nodes)

## Development

```bash
npm install
npm run lint      # n8n's community node rules
npm test          # builds, then runs the unit tests in test/
npm run scan      # n8n's security scan of the package
npm run dev       # starts a local n8n with this node loaded
```

Releases are listed in [CHANGELOG.md](CHANGELOG.md).

## License

[MIT](LICENSE.md)
