// The pipeline is plain Kotlin: kafka-clients for the stream, lettuce-core for Redis.
// There is no Spring, no WebFlux and no application server here — the HTTP face is the JDK's
// own HttpServer (see StatusServer.kt), because the posting's stack for this half of the system
// is "Kotlin" on a streaming pipeline, not a personal web framework.
plugins {
    kotlin("jvm") version "2.0.21"
    application
}

group = "demo.feature"
version = "0.3.0"

repositories {
    mavenCentral()
}

dependencies {
    implementation("org.apache.kafka:kafka-clients:3.7.1")
    implementation("io.lettuce:lettuce-core:6.3.2.RELEASE")
    // kafka-clients logs through SLF4J; without a binding it prints a warning on start.
    runtimeOnly("org.slf4j:slf4j-simple:1.7.36")

    testImplementation(kotlin("test"))
}

kotlin {
    jvmToolchain(21)
    compilerOptions {
        freeCompilerArgs.add("-Xjsr305=strict")
    }
}

application {
    mainClass.set("demo.feature.MainKt")
    applicationName = "feature-pipeline"
    // Kafka at INFO is one line per poll; the demo's own logger is the one worth reading.
    applicationDefaultJvmArgs = listOf("-Dorg.slf4j.simpleLogger.defaultLogLevel=warn")
}

tasks.test {
    useJUnitPlatform()
    testLogging {
        events("passed", "skipped", "failed")
        exceptionFormat = org.gradle.api.tasks.testing.logging.TestExceptionFormat.FULL
    }
}
