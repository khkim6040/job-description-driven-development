package com.example.mldataplatform.api

import com.example.mldataplatform.quality.DataQualityMonitor
import com.example.mldataplatform.quality.QualityReport
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController
import reactor.core.publisher.Mono

/** What an on-call dashboard would scrape: pipeline health, serving tail latency, store size. */
@RestController
@RequestMapping("/api/v1/quality")
class QualityController(private val quality: DataQualityMonitor) {

    @GetMapping("/metrics")
    fun metrics(): Mono<QualityReport> = quality.report()
}
