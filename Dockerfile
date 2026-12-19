FROM node:22-alpine
WORKDIR /app
COPY mcp-product-review-audit/ ./mcp-product-review-audit/
COPY mcp-site-search-audit/ ./mcp-site-search-audit/
COPY mcp-email-header/ ./mcp-email-header/
COPY mcp-saas-churn/ ./mcp-saas-churn/
ENTRYPOINT ["node", "/app/mcp-product-review-audit/index.js"]
