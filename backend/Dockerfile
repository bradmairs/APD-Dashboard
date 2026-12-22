FROM node:24-alpine

# postgresql16-client: pg_dump for the nightly backup (same version as the db).
RUN apk add --no-cache openssl postgresql16-client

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
