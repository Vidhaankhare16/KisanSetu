# KisanSetu web platform + its EVM ledger node in one Cloud Run container.
FROM node:22-slim
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

COPY package.json package-lock.json ./
RUN npm ci

COPY chain/package.json chain/package-lock.json chain/
RUN cd chain && npm ci

COPY . .
RUN cd chain && npx hardhat compile && cd .. && npm run build

ENV NODE_ENV=production PORT=8080
EXPOSE 8080
CMD ["bash", "start.sh"]
