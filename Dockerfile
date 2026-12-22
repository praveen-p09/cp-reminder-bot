FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund
# Listed one by one so that .env can never end up in the image.
COPY bot.js relay.js reminders.js ./
USER node
EXPOSE 3000
CMD ["node", "bot.js"]
