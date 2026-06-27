FROM node:20-alpine
WORKDIR /app
COPY services/ingestion/package*.json ./
RUN npm install
COPY services/ingestion ./
RUN npm run build
CMD ["npm", "start"]
