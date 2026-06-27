FROM node:20-alpine
WORKDIR /app
COPY services/api/package*.json ./
RUN npm install
COPY services/api ./
RUN npm run build
EXPOSE 3001
CMD ["npm", "start"]
