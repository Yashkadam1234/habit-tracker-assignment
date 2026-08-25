FROM node:20-alpine

WORKDIR /app

# better-sqlite3 has a native addon that needs to be compiled on install
RUN apk add --no-cache python3 make g++

COPY package*.json ./
RUN npm install --omit=dev

COPY . .

RUN mkdir -p /app/data

ENV PORT=4000
EXPOSE 4000

CMD ["node", "src/server.js"]
