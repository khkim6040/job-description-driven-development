# ---- build ----
FROM gradle:8.7-jdk21 AS build

WORKDIR /home/gradle/project
COPY settings.gradle.kts build.gradle.kts ./
COPY src ./src
RUN gradle --no-daemon --console=plain installDist

# ---- runtime ----
FROM eclipse-temurin:21-jre

# curl exists only for the container healthcheck (GET /healthz); the app itself needs nothing.
RUN apt-get update \
    && apt-get install -y --no-install-recommends curl \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY --from=build /home/gradle/project/build/install/feature-pipeline /app

ENV PIPELINE_HTTP_PORT=8081
EXPOSE 8081
ENTRYPOINT ["/app/bin/feature-pipeline"]
