https://learn-mcp-step-05.bushrashoukatwork.workers.dev/mcp

# Step 05 notes: Relational Databases and Normal Forms with Neon

- **Route** — On my own, with AI assistance
- **Dates** — 14–15 December 2026
- **Hours** — Build sessions ___ · at home ___ · total ___

## What I built and how to run it

The Stockroom sales assistant exposes three read-only tools through the live URL above. Connect it in ChatGPT using OAuth, choose your company and ask how the tables relate or which products sold the most units. New companies start empty. For local development, use `npm.cmd ci` and `npm.cmd run dev` from this folder with private development settings. See the local commands below for tests and database setup.

## My decisions

I followed the provided repository instructions and used Codex and ChatGPT for implementation, understanding technical concepts, debugging, deployment and verification. My primary focus was understanding relational databases, normalization, OAuth authentication, tenant isolation and practical MCP integration rather than writing every line of code manually.

The Step 05 Worker verifies OAuth access tokens and looks up current membership in its own AUTH_DB. D1 stores auth data only. Each sales request uses a pg Client with a connection error listener and a read-only transaction. The Worker binds the verified company to `$1` in every business query. Tool schemas reject caller SQL and caller-supplied identities. `describe_schema` shows shared structural metadata. The Worker has no notes KV binding or public SQL endpoint.

## From a spreadsheet to related tables

001_flat loads 365 fictional 2025 orders. Atlas Mart appears in Lahore on older rows and Karachi later. Updating just one copy leaves conflicting cities. A product cannot be recorded independently of a sale. Removing the only row for a new buyer would lose that buyer. Run these read-only checks against the dev branch. The second query shows mandatory order columns that prevent a standalone product insert. The last illustrates which customers disappear if all their sales disappear.

```sql
SELECT customer_name, array_agg(DISTINCT city)
FROM staging.flat_sales WHERE org_id='demo' GROUP BY customer_name
HAVING count(DISTINCT city)>1;

SELECT column_name FROM information_schema.columns
WHERE table_schema='staging' AND table_name='flat_sales' AND is_nullable='NO';

SELECT DISTINCT customer_name FROM staging.flat_sales WHERE org_id='demo'
EXCEPT SELECT customer_name FROM staging.flat_sales WHERE org_id='demo' AND customer_id<>1;
```

1. **1NF** requires atomic values. 002_atomic splits product_names at the pipe. Each item inherits the stated quantity and price. The synthetic example guarantees identical prices within each group and one occurrence of each product per order.
2. **2NF** requires dependence on the entire key. In atomic_sales the date depends on the order and product_name depends on the product. 003_whole_key separates order headers, catalog entries and lines. Quantity belongs to the combination of order and product within a company.
3. **3NF** removes transitive dependencies. In headers, customer_id determines email and city. In the catalog, category_id determines category_name. 004_normalized moves these to customers and categories. Revenue by city uses the customer's most recent city in the synthetic import. This design does not track historical shipping addresses. order_items.unit_price preserves the sale price even when products.price changes.

A row records one fact of the table's kind. A primary key identifies it within the company. A foreign key requires a matching parent with the same org_id. Orders and products relate many-to-many through order_items.

```mermaid
erDiagram
    customers ||--o{ orders : places
    categories ||--o{ products : groups
    orders ||--|{ order_items : contains
    products ||--o{ order_items : appears_in
    customers {
        text org_id PK
        int customer_id PK
        text name
        text email
        text city
    }
    categories {
        text org_id PK
        int category_id PK
        text name
    }
    products {
        text org_id PK,FK
        int product_id PK
        int category_id FK
        text name
        numeric price
    }
    orders {
        text org_id PK,FK
        int order_id PK
        int customer_id FK
        date sold_on
    }
    order_items {
        text org_id PK,FK
        int order_id PK,FK
        int product_id PK,FK
        int quantity
        numeric unit_price
    }
```

## Ten fixed questions

| Name | Result |
|---|---|
| monthly_revenue | Sales by calendar month |
| top_products | Top ten products by units |
| best_customers | Top ten buyers by sales |
| city_revenue | Sales by current customer city |
| category_revenue | Sales by category |
| order_count | Number of orders |
| average_order_value | Mean of order totals |
| repeat_customers | Up to 50 buyers with multiple orders |
| quarterly_units | Units by quarter |
| largest_orders | Ten highest-value orders |

compare_designs runs city revenue on both designs and lists conflicting cities. On local PostgreSQL both totals were 440,550 while the city allocations differed.

## Database and build checks

The auth migration passed against local and remote Step 05 D1. Neon reported different branch IDs for the connections supplied as dev and step-05. Each database was empty before migration. Both now have all four numbered migrations and the same synthetic data for the demo company.

| Check | Verified result on each Neon branch |
|---|---|
| Sales rows | 5 customers, 2 categories, 6 products, 365 orders and 552 order items |
| Spreadsheet | 547 source rows spanning 2025, including grouped products |
| Reconciliation | Both designs total 440,550, with one conflicting customer city |
| Reports | All ten agreed with independent calculations from the spreadsheet and returned no other tenant's data for an empty company |
| Isolation | Two companies could share the same order ID and each saw only its own count |
| Constraints | Cross-company foreign keys, duplicate keys, duplicate tenant emails, null cities and zero quantities were rejected |
| Cleanup | Temporary verification rows were rolled back and the scratch order count was zero |

On 15 December 2026, type checking, all 19 automated tests across three test files, disposable PostgreSQL checks and the production build passed. The combined suite sends authenticated MCP requests for all three tools against temporary local PostgreSQL. It checks that another company sees zero orders and that a caller cannot supply an organization ID. The signed OAuth test uses a local test key and fixture client metadata.

The Worker enforces tenant isolation by binding the verified organization to each sales query. Composite foreign keys prevent links across companies. The read-only database login can read multiple companies, so application filtering is essential. Database row-level security is outside this step.

## Initial live API verification on 14 December 2026

Cloudflare deployed learn-mcp-step-05, version `7c0ab547-cf62-4df5-b88a-3e7d027493c4`, with its own AUTH_DB and the DATABASE_URL and BETTER_AUTH_SECRET bindings stored as Worker secrets. The deployment check verified distinct Neon branch IDs and read-only access to the sales tables on step-05. Only the operator seed used the migration connection.

- Missing and invalid bearer tokens both returned HTTP 401 with the resource discovery challenge. Both discovery documents returned HTTP 200 with the expected resource and issuer.
- Two fictional accounts completed OAuth with PKCE, company selection, consent and code exchange. Authenticated MCP discovery listed exactly three read-only tools.
- `describe_schema` matched all five tables, columns and keys from Neon.
- `answer_business_question` matched the reference demo rows queried directly on step-05 for all ten questions. The table above lists the verified questions. Monthly revenue returned 12 rows, quarterly units returned 4 and the order count was 365.
- `compare_designs` matched the reference results, including one conflicting customer city. Both totals were 440,550.
- The first company had zero orders before seeding. After seeding, it saw 365. The second company saw zero orders and empty comparison results. Passing the first company's orgId to the second company's report call returned a tool error. A final call for the first company still returned 365.

These were API checks. A newly registered account starts with its own empty company.

## ChatGPT connection and company data on 15 December 2026

The OAuth update in Worker version `538bc4f5-95a6-4c4f-8383-a217f438f167` aligned the client registration scopes with discovery and allowed retrieval of ChatGPT's public signing keys. Access to the sales tools still requires the MCP scope and current company membership.

ChatGPT connected successfully and called all three tools before seeding. `describe_schema` returned five tables. The `top_products` report returned no rows and `compare_designs` returned three empty arrays. The schema is shared, while the sales rows belong to a specific company. The migration loaded the reference company only.

The operator verified the ChatGPT company's current admin membership and confirmed that all six target tables were empty. The seed copied the fictional dataset into that company in one transaction on the separate `step-05` branch. The combined order count of other companies stayed unchanged. **Do not repeat this seed for the connected company.**

| Post-seed check using the deployed read-only Neon login | Result |
|---|---|
| Schema and counts | 5 customers, 2 categories, 6 products, 365 orders, 552 order items and 547 spreadsheet rows |
| All ten business reports | Every result matched the reference company. The six-product ranking included Notebook and Packing tape at 854 units each. |
| City comparison | Four rows per design and one customer with conflicting cities. Revenue totalled 440,550. |

These checks ran the tool queries directly against Neon. The subsequent ChatGPT results are recorded below.

### Local commands from the Step 05 folder

- Run `npm.cmd test` for the disposable database and Worker suite. Use `npm.cmd run typecheck` and `npm.cmd run build` for the type and production checks.
- Keep the direct dev URL in `.dev.vars` and the direct deployment-branch migration URL in `.dev.vars.step-05`, both under DATABASE_URL. These files are Git-ignored. Keep BETTER_AUTH_SECRET in the local file. Never share these files or use either migration login in the deployed Worker.
- `npm.cmd run migrate` selects dev. `npm.cmd run migrate:step-05` checks that the target branch ID differs from dev before applying numbered migrations. The migration runner serializes changes with a transaction lock and checks previously recorded checksums.
- `npm.cmd run verify:dev` and `npm.cmd run verify:step-05` run the database checks in a transaction and roll back temporary data.
- `npm.cmd run prepare:step-05` created a dedicated read-only login for the five sales tables and staging.flat_sales. The fresh auth secret and runtime URL are in Git-ignored `.dev.vars.deploy`. Do not overwrite this file. `npm.cmd run check:reader` verifies the branch, permissions and reports. `npm.cmd run deploy:dry-run` passed with the private bindings.
- For a new, empty demo company only, an authorized operator can use `npm.cmd run seed:step-05 -- VERIFIED_ORG_ID` after checking membership and confirming the six tables are empty for that company. The seed script trusts the supplied ID. Never put an organization ID into a report call.

## Client evidence

ChatGPT is the only LLM client tested. Claude web and Claude Desktop are untested. The original checklist requires Claude verification and `claude.png`, so that requirement is incomplete.

After seeding, all three tools returned results through the authenticated ChatGPT connection.

| Evidence | Observed result |
|---|---|
| [Schema explanation](chatgpt.png) | `describe_schema` showed five tables, the composite keys and the relationships between customers, orders, products and order items. |
| [Sales reports](chatgpt-2.png) | `answer_business_question` returned 365 orders, total revenue of 440,550 and six ranked products. Notebook and Packing tape tied for first at 854 units each. |
| [City comparison](chatgpt-3.png) | `compare_designs` compared four cities. Atlas Mart appeared in both Karachi and Lahore. Using the latest customer city shifted 16,670 from Lahore to Karachi while keeping total revenue at 440,550. |

### Prompts to try

1. Explain how the order and product tables relate.
2. How much did we sell each month?
3. Which products sold the most units?
4. Who were our best customers by revenue?
5. Why did the spreadsheet give one customer two cities, and how does that affect city revenue?

## Reflection

- I learned how relational databases organize data using separate tables, primary keys and foreign keys. I understood how normalization reduces data duplication and inconsistencies. I also explored how MCP tools allow an AI assistant to retrieve structured business information from PostgreSQL through predefined queries.
- The most challenging part was connecting the MCP server to ChatGPT using OAuth. I worked through the authentication issues with AI-assisted debugging and learned about OAuth scopes and client registration. After establishing the connection, the business reports returned empty results. We identified that the newly registered company had no sales data and resolved the issue by seeding fictional records while maintaining tenant isolation.
- I want to develop a deeper understanding of SQL joins, database security, OAuth authentication and how multi-tenant applications prevent unauthorized access to data.
