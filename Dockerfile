FROM node:22-alpine

# Install tzdata for Vietnam timezone
RUN apk add --no-cache tzdata
ENV TZ=Asia/Ho_Chi_Minh

WORKDIR /app

# Copy package config first to leverage Docker cache
COPY package*.json ./
RUN npm install --production

# Copy the rest of the application
COPY . .

# Ensure labels folder exists
RUN mkdir -p labels

# Expose port
EXPOSE 3001

CMD ["node", "src/ups-server.js"]
