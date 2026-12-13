# Builds ml-features with Maven inside Docker (no local Maven needed) and runs it on a JRE.
FROM maven:3.10.2-eclipse-temurin-21 AS build
WORKDIR /src
COPY pom.xml .
RUN mvn -q -B dependency:copy-dependencies -DincludeScope=runtime -DoutputDirectory=/out/lib
COPY src src
RUN mvn -q -B package && cp target/ml-features.jar /out/

FROM eclipse-temurin:21-jre
COPY --from=build /out /app
ENTRYPOINT ["java", "-cp", "/app/ml-features.jar:/app/lib/*", "MlFeatures"]
