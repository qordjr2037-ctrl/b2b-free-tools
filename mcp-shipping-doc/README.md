# Ocean Import Shipping Document Cross-Check & ISF 10+2 MCP

Offline stdio MCP server for freight forwarders, customs brokers, and import operations teams. Runs 100% locally with zero API keys or external calls.

## Tools

1. `cross_check_shipping_docs` — Cross-checks Commercial Invoice, Packing List, and Bill of Lading (B/L) for package count, gross/net weight, CBM, container/seal number, shipper/consignee, and POL/POD discrepancies before customs filing.
2. `check_isf_10_plus_2` — Audits US Ocean Import ISF 10+2 mandatory 10 data elements and flags CBP $5,000/violation liquidated damages exposure.
3. `generate_ocean_job_file` — Extracts a structured Ocean Import Job File JSON, HBL draft header, and Arrival Notice draft.

## Free Browser Tool

Try it instantly in your browser (no login, client-side only):
https://qordjr2037-ctrl.github.io/b2b-free-tools/shipping-document-cross-checker/

## Managed Forwarder Workspace (ForwardDoc)

Need automated mailbox-to-job-file ingestion, HBL/Arrival Notice generation, and container tracking?
https://4eok.185.8.106.224.sslip.io/h/N103?utm_source=github-mcp-shipping-doc
