FROM node:22-alpine
WORKDIR /app
COPY package.json manifest.json ./
COPY bin ./bin
ENTRYPOINT ["node", "bin/on-call-postmortem-mcp.js"]
