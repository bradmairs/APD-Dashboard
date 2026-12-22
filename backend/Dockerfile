FROM node:24-alpine

# postgresql-client: for the nightly backup. Must be as new as the db or newer.
RUN apk add --no-cache openssl postgresql-client

WORKDIR /app

COPY package*.json ./
COPY prisma ./prisma
RUN npm install

COPY tsconfig.json ./
COPY src ./src

RUN npx prisma generate
RUN npm run build

EXPOSE 4000

CMD ["sh", "-c", "npx prisma migrate deploy && npx prisma db seed && exec node dist/index.js"]
