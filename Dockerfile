# ──────────────────────────────────────────────────────────────────────────────
# Stage 1 – Dependencias
# ──────────────────────────────────────────────────────────────────────────────
FROM node:22-alpine AS deps

WORKDIR /app

COPY package.json yarn.lock ./
RUN yarn install --frozen-lockfile

# ──────────────────────────────────────────────────────────────────────────────
# Stage 2 – Build
# ──────────────────────────────────────────────────────────────────────────────
FROM node:22-alpine AS builder

WORKDIR /app

COPY --from=deps /app/node_modules ./node_modules
COPY . .

RUN yarn build

# ──────────────────────────────────────────────────────────────────────────────
# Stage 3 – Runner (producción)
# ──────────────────────────────────────────────────────────────────────────────
FROM node:22-alpine AS runner

WORKDIR /app

# Instalar solo dependencias de producción
COPY package.json yarn.lock ./
RUN yarn install --frozen-lockfile --production && yarn cache clean

# Copiar el build compilado
COPY --from=builder /app/dist ./dist

# Usuario sin privilegios
RUN addgroup -g 1001 -S nestjs && \
    adduser  -S nestjs -u 1001 -G nestjs
USER nestjs

EXPOSE 3000

CMD ["node", "dist/main"]
