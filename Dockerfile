# 1. Web client
FROM node:22-alpine AS web
WORKDIR /web
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# 2. Server, with the web client packed inside
FROM maven:3.9-eclipse-temurin-21 AS server
WORKDIR /src
COPY backend/pom.xml ./
RUN mvn -q dependency:go-offline
COPY backend/src ./src
COPY --from=web /web/dist ./src/main/resources/static
RUN mvn -q package -DskipTests

# 3. Runtime
FROM eclipse-temurin:21-jre
RUN useradd --system --uid 10001 ssd && mkdir -p /data/attachments && chown -R ssd /data
WORKDIR /app
COPY --from=server /src/target/ssd-incident-reporting.jar app.jar
USER ssd
ENV STORAGE_PATH=/data/attachments
VOLUME /data
EXPOSE 8080
ENTRYPOINT ["java", "-XX:MaxRAMPercentage=75", "-jar", "app.jar"]
