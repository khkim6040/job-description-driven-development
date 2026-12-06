package com.example.mldataplatform.config

import org.apache.kafka.clients.admin.NewTopic
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.kafka.config.TopicBuilder

/**
 * Declares the event topic so a fresh environment is ready on first start. KafkaAdmin
 * (auto-configured by Spring Boot) applies it; Redpanda serves the same admin API.
 */
@Configuration
class KafkaTopicConfig(private val props: DemoProperties) {

    @Bean
    fun feedEventsTopic(): NewTopic = TopicBuilder
        .name(props.kafka.topic)
        .partitions(props.kafka.partitions)
        .replicas(props.kafka.replicas)
        .build()
}
