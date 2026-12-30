# Changelog

## 0.2.1

- README: how to install on n8n 3 and later. No change to the node itself.

## 0.2.0

All new operations use the OxyPages API credential (account API key, `oxy_...`) and the API's REST routes.

- Project: **Update** (name, subdomain, password set or removed, Single-Page App mode, send missing pages to the home page, badge) with an **I Confirm Subdomain Change or Password Removal** toggle, and **Restore a Version** with an **I Confirm Making This Version Live** toggle.
- New resource **Domain**: Add, Check, Get Many and Remove (with an **I Confirm Removing This Domain** toggle) for a project's custom domains.
- Database: new **Authentication** choice. **Access Key** (the default, so existing workflows are unchanged) or **Account API Key**, which adds **Get Many** (the account's databases) and a **Database** picker for Execute Query, Get Tables and Insert.
- File Storage: the same **Authentication** choice. **Account API Key** adds **Get Many Buckets**, **Get a Download Link** (60 seconds to 7 days) and a **Bucket** picker for Upload (up to 5 MB), Get Many and Delete (with an **I Confirm Deleting This File** toggle). Download and Get stay on the access key.
- Refusals from the new routes (`confirm_required`, `forbidden`, `rate_limited`, plan limits with their Upgrade link) stop the node with OxyPages' own message, like every other operation.
- New example: [Store a file and share it by a download link](examples/share-a-file-by-link.json).

## 0.1.0

- First release: Project (Create, Deploy HTML, Deploy File, Get, Get Deployments, Get Files, Get Many), Database (Execute Query, Get Tables, Insert) and File Storage (Delete, Download, Get, Get Many, Upload).
