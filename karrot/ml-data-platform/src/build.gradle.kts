import org.jetbrains.kotlin.gradle.tasks.KotlinCompile

plugins {
    kotlin("jvm") version "1.9.25"
    kotlin("plugin.spring") version "1.9.25"
    id("org.springframework.boot") version "3.3.5"
    id("io.spring.dependency-management") version "1.1.6"
}

group = "com.example"
version = "0.1.0"

java {
    toolchain {
        languageVersion = JavaLanguageVersion.of(21)
    }
}

repositories {
    mavenCentral()
}

dependencies {
    implementation("org.springframework.boot:spring-boot-starter-webflux")
    implementation("org.springframework.boot:spring-boot-starter-data-redis-reactive")
    implementation("org.springframework.kafka:spring-kafka")
    implementation("com.fasterxml.jackson.module:jackson-module-kotlin")
    implementation("org.jetbrains.kotlin:kotlin-reflect")

    testImplementation("org.springframework.boot:spring-boot-starter-test")
    testImplementation("org.springframework.kafka:spring-kafka-test")
    testImplementation("org.mockito.kotlin:mockito-kotlin:5.4.0")
    testImplementation("io.projectreactor:reactor-test")
    testImplementation("org.jetbrains.kotlin:kotlin-test-junit5")
}

tasks.withType<KotlinCompile> {
    kotlinOptions {
        freeCompilerArgs = listOf("-Xjsr305=strict", "-java-parameters")
        jvmTarget = "21"
    }
}

tasks.withType<Test> {
    useJUnitPlatform {
        // The embedded-Kafka test starts a real broker in-process: heavy and slow, so it is
        // opt-in. Run everything with: ./gradlew test -Pintegration
        if (!project.hasProperty("integration")) {
            excludeTags("integration")
        }
    }
    // The embedded-Kafka test starts a full Spring context; Mockito/Byte Buddy need to attach to
    // the test JVM on JVMs that restrict dynamic agent loading (e.g. hardened CI sandboxes).
    systemProperty("jdk.attach.allowAttachSelf", "true")
    maxParallelForks = 1
}
