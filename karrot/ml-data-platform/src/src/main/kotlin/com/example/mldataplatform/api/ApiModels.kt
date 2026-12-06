package com.example.mldataplatform.api

import com.example.mldataplatform.domain.UserFeatureView

data class BatchFeatureRequest(
    val userIds: List<String> = emptyList(),
)

data class BatchFeatureResponse(
    val requested: Int,
    val found: Int,
    val tookMs: Double,
    val features: List<UserFeatureView>,
)

data class SimulatedEventsResponse(
    val published: Int,
    val poison: Boolean,
)
