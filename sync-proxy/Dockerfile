FROM node:22-alpine
WORKDIR /app
COPY package.json server.js ./
COPY api ./api
ENV HOST=0.0.0.0 PORT=8787
EXPOSE 8787
CMD ["node", "server.js"]
