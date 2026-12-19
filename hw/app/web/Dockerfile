# CoolerCheck web · Next.js (:3430) + Outbox Dispatcher (process แยกใน container เดียวกัน)
FROM node:20-alpine
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

COPY package.json package-lock.json* ./
RUN if [ -f package-lock.json ]; then npm ci --no-audit --no-fund; else npm install; fi

COPY . .
RUN npm run build

ENV NODE_ENV=production \
    PORT=3430 \
    HOSTNAME=0.0.0.0 \
    UPLOAD_DIR=/data/uploads
RUN mkdir -p /data/uploads
EXPOSE 3430
CMD ["sh", "scripts/start.sh"]
